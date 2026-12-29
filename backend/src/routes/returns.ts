import { Hono } from 'hono';
import type { AppVariables, Env } from '../types';
import { authMiddleware } from '../middleware/auth';
import { recalculateVariants } from '../lib/inventory';
import { assertPeriodOpen } from '../lib/journal';
import { getGojPerCoil, parseReturnUnitTag, resolveLinePricing, toDisplaySaleItem } from '../lib/units';
import { recalculatePartyLedger } from '../lib/partyLedger';
import { assertStockAvailable, StockShortageError } from '../lib/stockGuard';

const returns = new Hono<{ Bindings: Env; Variables: AppVariables }>();
returns.use('*', authMiddleware);

returns.get('/', async (c) => {
  const gojPerCoil = await getGojPerCoil(c.env.DB);
  const { results } = await c.env.DB.prepare(
    `SELECT r.*, COALESCE(v.unit, 'Pcs') as base_unit
     FROM returns r
     LEFT JOIN variants v ON v.id = r.variant_id
     ORDER BY r.date DESC, r.id DESC LIMIT 100`
  ).all<Record<string, unknown>>();
  const items = results.map((r) => {
    const baseUnit = String(r.base_unit || 'Pcs');
    const taggedUnit = parseReturnUnitTag(String(r.product_name || ''));
    const disp = toDisplaySaleItem(
      Number(r.qty || 0),
      Number(r.unit_price || 0),
      taggedUnit || baseUnit,
      baseUnit,
      gojPerCoil
    );
    return {
      ...r,
      display_qty: disp.display_qty,
      display_unit: disp.display_unit,
      display_price: disp.display_price,
    };
  });
  return c.json({ items, goj_per_coil: gojPerCoil });
});

returns.post('/', async (c) => {
  const user = c.get('user');
  const body = await c.req.json<{
    date?: string;
    return_type: 'sale_return' | 'purchase_return';
    party_id?: number | null;
    party_name?: string;
    variant_id: number;
    qty: number;
    unit_price: number;
    sell_qty?: number;
    sell_price?: number;
    sell_unit?: string;
    refund_method?: 'due_adjust' | 'cash_refund';
    account_id?: number;
    note?: string;
  }>();

  const returnType = body.return_type === 'purchase_return' ? 'purchase_return' : 'sale_return';
  const variantId = Number(body.variant_id);
  const rawQty = Number(body.sell_qty ?? body.qty ?? 0);
  if (!variantId || rawQty <= 0) return c.json({ error: 'Product and qty > 0 required' }, 400);

  const variant = await c.env.DB.prepare(
    "SELECT v.id, v.cost_wac, COALESCE(v.unit, 'Pcs') as unit, p.name_en as product_en, v.name_en as variant_en FROM variants v JOIN products p ON p.id = v.product_id WHERE v.id = ?"
  )
    .bind(variantId)
    .first<{ id: number; cost_wac: number; unit: string; product_en: string; variant_en: string }>();
  if (!variant) return c.json({ error: 'Product not found' }, 404);

  const gojPerCoil = await getGojPerCoil(c.env.DB);
  const priced = resolveLinePricing(
    {
      qty: Number(body.qty || 0),
      unit_price: Number(body.unit_price || 0),
      sell_qty: body.sell_qty,
      sell_price: body.sell_price,
      sell_unit: body.sell_unit,
    },
    variant.unit,
    gojPerCoil
  );
  const qty = priced.base_qty;
  const unitPrice = priced.base_unit_price;
  const totalAmount = priced.line_total;
  const unitNoteSuffix =
    priced.sell_unit !== variant.unit ? ` [${priced.display_qty} ${priced.sell_unit} @ ৳${priced.display_price}]` : '';
  const productName = `${variant.product_en}${variant.variant_en !== 'Standard' ? ` — ${variant.variant_en}` : ''}${unitNoteSuffix}`;
  const date = body.date || new Date().toISOString().slice(0, 10);
  try {
    await assertPeriodOpen(c.env.DB, date);
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Accounting period is locked' }, 400);
  }

  if (returnType === 'purchase_return') {
    try {
      await assertStockAvailable(c.env.DB, [{ variant_id: variantId, qty }]);
    } catch (err) {
      if (err instanceof StockShortageError) {
        return c.json({ error: err.message, shortfalls: err.shortfalls }, 400);
      }
      throw err;
    }
  }
  const refundMethod = body.refund_method === 'cash_refund' ? 'cash_refund' : 'due_adjust';
  const accountId = Number(body.account_id || 1);
  const partyId = body.party_id ? Number(body.party_id) : null;
  const partyName = (body.party_name || '').trim();
  const note = (body.note || '').trim();

  const res = await c.env.DB.prepare(
    `INSERT INTO returns (date, return_type, party_id, party_name, variant_id, product_name, qty, unit_price, total_amount, refund_method, account_id, note, user_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(date, returnType, partyId, partyName, variantId, productName, qty, unitPrice, totalAmount, refundMethod, accountId, note, user.id)
    .run();

  const returnId = res.meta.last_row_id;

  if (returnType === 'sale_return') {
    await c.env.DB.prepare(
      "INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (?, ?, 'return', ?, ?, 'return', ?, ?)"
    )
      .bind(variantId, date, qty, variant.cost_wac || unitPrice, returnId, `Sales Return${partyName ? ' from ' + partyName : ''}`)
      .run();

    if (refundMethod === 'due_adjust' && partyId) {
      await c.env.DB.prepare('UPDATE customers SET current_due = current_due - ? WHERE id = ?').bind(totalAmount, partyId).run();
      await c.env.DB.prepare(
        "INSERT INTO party_payments (party_type, party_id, memo_type, memo_id, memo_no, payment_type, amount, account_id, paid_at, note) VALUES ('customer', ?, 'return', ?, ?, 'due_payment', ?, ?, ?, ?)"
      )
        .bind(partyId, returnId, `RET-${returnId}`, totalAmount, accountId, date + ' 00:00', `Sales Return: ${productName}`)
        .run();
    } else if (refundMethod === 'cash_refund') {
      await c.env.DB.prepare('UPDATE accounts SET opening_balance = opening_balance - ? WHERE id = ?').bind(totalAmount, accountId).run();
    }
  } else {
    await c.env.DB.prepare(
      "INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (?, ?, 'return', ?, ?, 'return', ?, ?)"
    )
      .bind(variantId, date, -qty, variant.cost_wac || unitPrice, returnId, `Purchase Return${partyName ? ' to ' + partyName : ''}`)
      .run();

    if (refundMethod === 'due_adjust' && partyId) {
      await c.env.DB.prepare('UPDATE suppliers SET current_due = current_due - ? WHERE id = ?').bind(totalAmount, partyId).run();
      await c.env.DB.prepare(
        "INSERT INTO party_payments (party_type, party_id, memo_type, memo_id, memo_no, payment_type, amount, account_id, paid_at, note) VALUES ('supplier', ?, 'return', ?, ?, 'due_payment', ?, ?, ?, ?)"
      )
        .bind(partyId, returnId, `RET-${returnId}`, totalAmount, accountId, date + ' 00:00', `Purchase Return: ${productName}`)
        .run();
    } else if (refundMethod === 'cash_refund') {
      await c.env.DB.prepare('UPDATE accounts SET opening_balance = opening_balance + ? WHERE id = ?').bind(totalAmount, accountId).run();
    }
  }

  await recalculateVariants(c.env.DB, [variantId]);
  if (refundMethod === 'due_adjust' && partyId) {
    await recalculatePartyLedger(
      c.env.DB,
      returnType === 'sale_return' ? 'customer' : 'supplier',
      [partyId]
    );
  }

  return c.json({ id: returnId }, 201);
});

export default returns;
