import { Hono } from 'hono';
import type { AppVariables, Env } from '../types';
import { authMiddleware } from '../middleware/auth';
import { recalculateVariants } from '../lib/inventory';
import { assertPeriodOpen } from '../lib/journal';

const returns = new Hono<{ Bindings: Env; Variables: AppVariables }>();
returns.use('*', authMiddleware);

returns.get('/', async (c) => {
  const { results } = await c.env.DB.prepare(
    'SELECT * FROM returns ORDER BY date DESC, id DESC LIMIT 100'
  ).all();
  return c.json({ items: results });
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
    refund_method?: 'due_adjust' | 'cash_refund';
    account_id?: number;
    note?: string;
  }>();

  const returnType = body.return_type === 'purchase_return' ? 'purchase_return' : 'sale_return';
  const variantId = Number(body.variant_id);
  const qty = Number(body.qty || 0);
  const unitPrice = Number(body.unit_price || 0);
  if (!variantId || qty <= 0) return c.json({ error: 'Product and qty > 0 required' }, 400);

  const variant = await c.env.DB.prepare(
    'SELECT v.id, v.cost_wac, p.name_en as product_en, v.name_en as variant_en FROM variants v JOIN products p ON p.id = v.product_id WHERE v.id = ?'
  )
    .bind(variantId)
    .first<{ id: number; cost_wac: number; product_en: string; variant_en: string }>();
  if (!variant) return c.json({ error: 'Product not found' }, 404);

  const productName = `${variant.product_en}${variant.variant_en !== 'Standard' ? ` — ${variant.variant_en}` : ''}`;
  const totalAmount = +(qty * unitPrice).toFixed(2);
  const date = body.date || new Date().toISOString().slice(0, 10);
  try {
    await assertPeriodOpen(c.env.DB, date);
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Accounting period is locked' }, 400);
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

  return c.json({ id: returnId }, 201);
});

export default returns;
