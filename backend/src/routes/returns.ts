import { Hono } from 'hono';
import type { AppVariables, Env } from '../types';
import { authMiddleware, requirePerm } from '../middleware/auth';
import { hasPerm, isAccountAllowed } from '../lib/permissions';
import { recalculateVariants } from '../lib/inventory';
import { assertPeriodOpen } from '../lib/journal';
import { getGojPerCoil, parseReturnUnitTag, resolveLinePricing, toDisplaySaleItem } from '../lib/units';
import { recalculatePartyLedger } from '../lib/partyLedger';
import { assertStockAvailable, StockShortageError } from '../lib/stockGuard';
import { syncAccountBalances } from '../lib/cashflow';
import { logAudit } from '../lib/audit';
import { triggerCustomerShareAutoSync } from '../lib/customerShare';
import { triggerPortalShareAutoSync } from '../lib/portalShare';

const returns = new Hono<{ Bindings: Env; Variables: AppVariables }>();
returns.use('*', authMiddleware, requirePerm('page_returns'));

let returnsColsEnsured = false;
async function ensureReturnsHardeningCols(db: D1Database) {
  if (returnsColsEnsured) return;
  try {
    const info = await db.prepare('PRAGMA table_info(returns)').all<{ name: string }>();
    const names = new Set(info.results.map((c) => c.name));
    if (!names.has('memo_id')) {
      await db.prepare('ALTER TABLE returns ADD COLUMN memo_id INTEGER').run();
    }
    if (!names.has('memo_no')) {
      await db.prepare("ALTER TABLE returns ADD COLUMN memo_no TEXT NOT NULL DEFAULT ''").run();
    }
    if (!names.has('client_request_id')) {
      await db.prepare('ALTER TABLE returns ADD COLUMN client_request_id TEXT').run();
    }
    await db
      .prepare(
        'CREATE UNIQUE INDEX IF NOT EXISTS idx_returns_client_req ON returns(client_request_id) WHERE client_request_id IS NOT NULL'
      )
      .run();
    returnsColsEnsured = true;
  } catch {
    // ignore if concurrent ALTER already succeeded
  }
}

returns.get('/', async (c) => {
  await ensureReturnsHardeningCols(c.env.DB);
  const user = c.get('user');
  const gojPerCoil = await getGojPerCoil(c.env.DB);

  // Only users with Purchases access can see supplier purchase returns
  const whereClause = !hasPerm(user, 'page_purchases') ? "WHERE r.return_type = 'sale_return'" : '';

  const { results } = await c.env.DB.prepare(
    `SELECT r.*,
            COALESCE(v.unit, 'Pcs') as base_unit,
            COALESCE(a.name, 'Cash in Hand') as account_name
     FROM returns r
     LEFT JOIN variants v ON v.id = r.variant_id
     LEFT JOIN accounts a ON a.id = r.account_id
     ${whereClause}
     ORDER BY r.date DESC, r.id DESC
     LIMIT 500`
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

// Returns already-returned base quantities per variant for a specific Sale or Purchase Memo
returns.get('/memo-returned', async (c) => {
  await ensureReturnsHardeningCols(c.env.DB);
  const user = c.get('user');
  const returnType = c.req.query('return_type') === 'purchase_return' ? 'purchase_return' : 'sale_return';
  if (returnType === 'purchase_return' && !hasPerm(user, 'page_purchases')) {
    return c.json({ error: 'Forbidden' }, 403);
  }
  const memoId = Number(c.req.query('memo_id') || 0);
  if (!memoId) return c.json({ returned_by_variant: {} });

  const { results } = await c.env.DB.prepare(
    `SELECT variant_id, COALESCE(SUM(qty), 0) as returned_qty
     FROM returns
     WHERE return_type = ? AND memo_id = ?
     GROUP BY variant_id`
  )
    .bind(returnType, memoId)
    .all<{ variant_id: number; returned_qty: number }>();

  const map: Record<number, number> = {};
  for (const r of results) {
    map[Number(r.variant_id)] = Number(r.returned_qty || 0);
  }
  return c.json({ returned_by_variant: map });
});

returns.post('/', async (c) => {
  await ensureReturnsHardeningCols(c.env.DB);
  const user = c.get('user');
  const body = await c.req.json<{
    client_request_id?: string;
    date?: string;
    return_type: 'sale_return' | 'purchase_return';
    party_id?: number | null;
    party_name?: string;
    memo_id?: number | null;
    memo_no?: string;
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

  if (returnType === 'purchase_return' && !hasPerm(user, 'page_purchases')) {
    return c.json({ error: 'Forbidden: you do not have permission to record Purchase Returns' }, 403);
  }
  if (body.refund_method === 'cash_refund' && !isAccountAllowed(user, Number(body.account_id || 1))) {
    return c.json({ error: 'Forbidden: you do not have access to the selected payment account' }, 403);
  }

  // Idempotency guard: safe retry on network drop
  const clientReqId = (body.client_request_id || '').trim() || null;
  if (clientReqId) {
    const dup = await c.env.DB.prepare('SELECT id, total_amount FROM returns WHERE client_request_id = ?')
      .bind(clientReqId)
      .first<{ id: number; total_amount: number }>();
    if (dup) {
      return c.json({ id: dup.id, total_amount: dup.total_amount, deduplicated: true }, 200);
    }
  }

  const variantId = Number(body.variant_id);
  const rawQty = Number(body.sell_qty ?? body.qty ?? 0);
  const rawPrice = Number(body.sell_price ?? body.unit_price ?? 0);
  if (!variantId || !Number.isFinite(rawQty) || rawQty <= 0) {
    return c.json({ error: 'Valid product and quantity > 0 are required' }, 400);
  }
  if (!Number.isFinite(rawPrice) || rawPrice < 0) {
    return c.json({ error: 'Unit price cannot be negative' }, 400);
  }

  const variant = await c.env.DB.prepare(
    "SELECT v.id, v.cost_wac, v.last_purchase_cost, COALESCE(v.unit, 'Pcs') as unit, p.name_en as product_en, v.name_en as variant_en FROM variants v JOIN products p ON p.id = v.product_id WHERE v.id = ?"
  )
    .bind(variantId)
    .first<{
      id: number;
      cost_wac: number;
      last_purchase_cost: number;
      unit: string;
      product_en: string;
      variant_en: string;
    }>();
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
  if (!Number.isFinite(qty) || qty <= 0 || !Number.isFinite(totalAmount) || totalAmount < 0) {
    return c.json({ error: 'Invalid return quantity or price calculation' }, 400);
  }

  const date = (body.date || new Date().toISOString().slice(0, 10)).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return c.json({ error: 'Invalid return date format (expected YYYY-MM-DD)' }, 400);
  }
  try {
    await assertPeriodOpen(c.env.DB, date);
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Accounting period is locked' }, 400);
  }

  const refundMethod = body.refund_method === 'cash_refund' ? 'cash_refund' : 'due_adjust';
  const partyId = body.party_id ? Number(body.party_id) : null;
  let partyName = (body.party_name || '').trim();

  // Prevent silent money loss: due_adjust MUST belong to a real Customer or Supplier
  if (refundMethod === 'due_adjust' && !partyId) {
    return c.json(
      {
        error: `Select a ${returnType === 'sale_return' ? 'Customer' : 'Supplier'} to Adjust Due, or switch to Cash Refund for walk-in returns.`,
      },
      400
    );
  }

  // Verify party exists & auto-resolve authoritative name
  if (partyId) {
    const pTable = returnType === 'sale_return' ? 'customers' : 'suppliers';
    const partyRow = await c.env.DB.prepare(`SELECT id, name FROM ${pTable} WHERE id = ?`)
      .bind(partyId)
      .first<{ id: number; name: string }>();
    if (!partyRow) {
      return c.json({ error: `${returnType === 'sale_return' ? 'Customer' : 'Supplier'} not found` }, 404);
    }
    partyName = partyRow.name;
  }

  // Verify account exists when cash_refund is chosen
  const accountId = Number(body.account_id || 1);
  if (refundMethod === 'cash_refund') {
    const acc = await c.env.DB.prepare('SELECT id FROM accounts WHERE id = ?')
      .bind(accountId)
      .first<{ id: number }>();
    if (!acc) return c.json({ error: 'Selected cash/bank account not found' }, 400);
  }

  // Optional Memo link + Over-Return protection!
  const memoId = body.memo_id ? Number(body.memo_id) : null;
  let memoNo = (body.memo_no || '').trim();
  if (memoId) {
    const isSale = returnType === 'sale_return';
    const memoRow = await c.env.DB.prepare(
      `SELECT id, memo_no FROM ${isSale ? 'sales' : 'purchases'} WHERE id = ?`
    )
      .bind(memoId)
      .first<{ id: number; memo_no: string }>();
    if (!memoRow) return c.json({ error: 'Selected memo not found' }, 404);
    memoNo = memoRow.memo_no;

    const origLine = await c.env.DB.prepare(
      `SELECT COALESCE(SUM(qty), 0) as orig_qty
       FROM ${isSale ? 'sale_items' : 'purchase_items'}
       WHERE ${isSale ? 'sale_id' : 'purchase_id'} = ? AND variant_id = ?`
    )
      .bind(memoId, variantId)
      .first<{ orig_qty: number }>();
    const origQty = Number(origLine?.orig_qty || 0);
    if (origQty <= 0) {
      return c.json({ error: `This product was not found on Memo #${memoNo}` }, 400);
    }

    const prevRet = await c.env.DB.prepare(
      `SELECT COALESCE(SUM(qty), 0) as ret_qty
       FROM returns
       WHERE return_type = ? AND memo_id = ? AND variant_id = ?`
    )
      .bind(returnType, memoId, variantId)
      .first<{ ret_qty: number }>();
    const alreadyReturned = Number(prevRet?.ret_qty || 0);
    const remainingAllowed = Math.max(0, origQty - alreadyReturned);
    if (qty > remainingAllowed + 1e-4) {
      return c.json(
        {
          error: `Cannot return more than purchased/sold on Memo #${memoNo}. Already returned: ${+alreadyReturned.toFixed(3)}, Remaining allowed: ${+remainingAllowed.toFixed(3)} ${variant.unit}.`,
        },
        400
      );
    }
  }

  // Stock Guard for Purchase Returns (Shop -> Supplier deducts stock; also protects open Cash Counter reservations!)
  if (returnType === 'purchase_return') {
    try {
      await assertStockAvailable(c.env.DB, [{ variant_id: variantId, qty }], { includeOpenCounter: true });
    } catch (err) {
      if (err instanceof StockShortageError) {
        return c.json({ error: err.message, shortfalls: err.shortfalls }, 400);
      }
      throw err;
    }
  }

  const unitNoteSuffix =
    priced.sell_unit !== variant.unit ? ` [${priced.display_qty} ${priced.sell_unit} @ ৳${priced.display_price}]` : '';
  const productName = `${variant.product_en}${variant.variant_en !== 'Standard' ? ` — ${variant.variant_en}` : ''}${unitNoteSuffix}`;
  const note = (body.note || '').trim();
  const moveUnitCost =
    returnType === 'sale_return'
      ? Number(variant.cost_wac || variant.last_purchase_cost || 0)
      : Number(unitPrice || variant.cost_wac || 0);

  const res = await c.env.DB.prepare(
    `INSERT INTO returns
       (date, return_type, party_id, party_name, memo_id, memo_no, variant_id, product_name, qty, unit_price, total_amount, refund_method, account_id, note, user_id, client_request_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      date,
      returnType,
      partyId,
      partyName,
      memoId,
      memoNo,
      variantId,
      productName,
      qty,
      unitPrice,
      totalAmount,
      refundMethod,
      refundMethod === 'cash_refund' ? accountId : null,
      note,
      user.id,
      clientReqId
    )
    .run();

  const returnId = Number(res.meta.last_row_id);
  const qtyDelta = returnType === 'sale_return' ? qty : -qty;
  const moveNote = `${returnType === 'sale_return' ? 'Sales Return' : 'Purchase Return'}${partyName ? (returnType === 'sale_return' ? ' from ' : ' to ') + partyName : ''}${memoNo ? ` (Memo #${memoNo})` : ''}`;

  await c.env.DB.prepare(
    "INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (?, ?, 'return', ?, ?, 'return', ?, ?)"
  )
    .bind(variantId, date, qtyDelta, moveUnitCost, returnId, moveNote)
    .run();

  // For due_adjust: record a credit note in party_payments with midday timestamp so same-day returns sort after memos
  // For cash_refund: NEVER mutate accounts.opening_balance — cashflow.ts computes live balances from returns directly!
  if (refundMethod === 'due_adjust' && partyId) {
    const pType = returnType === 'sale_return' ? 'customer' : 'supplier';
    await c.env.DB.prepare(
      `INSERT INTO party_payments
         (party_type, party_id, memo_type, memo_id, memo_no, payment_type, amount, account_id, paid_at, note)
       VALUES (?, ?, 'return', ?, ?, 'due_payment', ?, ?, ?, ?)`
    )
      .bind(
        pType,
        partyId,
        returnId,
        `RET-${returnId}`,
        totalAmount,
        accountId,
        `${date} 12:00`,
        `${returnType === 'sale_return' ? 'Sales' : 'Purchase'} Return${memoNo ? ` (Memo #${memoNo})` : ''}: ${productName}`
      )
      .run();
  }

  await recalculateVariants(c.env.DB, [variantId]);
  const partyRecalc =
    refundMethod === 'due_adjust' && partyId
      ? await recalculatePartyLedger(c.env.DB, returnType === 'sale_return' ? 'customer' : 'supplier', [partyId])
      : { affected_later_memos_count: 0 };

  await syncAccountBalances(c.env.DB);
  await logAudit(
    c.env.DB,
    user.id,
    'create',
    'returns',
    returnId,
    JSON.stringify({
      return_type: returnType,
      date,
      party_id: partyId,
      party_name: partyName,
      memo_no: memoNo,
      variant_id: variantId,
      qty,
      total_amount: totalAmount,
      refund_method: refundMethod,
    })
  );
  if (returnType === 'sale_return' && partyId) {
    triggerCustomerShareAutoSync(c.env.DB, c.env, partyId, c.executionCtx);
  }
  if (returnType === 'purchase_return' && partyId) {
    triggerPortalShareAutoSync(c.env.DB, c.env, 'supplier', partyId, c.executionCtx);
  }
  if (memoId) {
    triggerPortalShareAutoSync(c.env.DB, c.env, returnType === 'sale_return' ? 'sale_memo' : 'purchase_memo', memoId, c.executionCtx);
  }

  return c.json({ id: returnId, total_amount: totalAmount, party_recalc: partyRecalc }, 201);
});

// Admin-only Safe Cancel / Reverse Return
returns.delete('/:id', requirePerm('edit_delete_records'), async (c) => {
  await ensureReturnsHardeningCols(c.env.DB);
  const id = Number(c.req.param('id'));
  const user = c.get('user');
  let reason = '';
  try {
    const body = await c.req.json<{ reason?: string }>();
    reason = (body?.reason || '').trim();
  } catch {
    // optional body
  }

  const row = await c.env.DB.prepare('SELECT * FROM returns WHERE id = ?')
    .bind(id)
    .first<{
      id: number;
      date: string;
      return_type: 'sale_return' | 'purchase_return';
      party_id: number | null;
      party_name: string;
      memo_id: number | null;
      variant_id: number;
      product_name: string;
      qty: number;
      total_amount: number;
      refund_method: string;
    }>();
  if (!row) return c.json({ error: 'Return record not found' }, 404);

  try {
    await assertPeriodOpen(c.env.DB, row.date);
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Accounting period is locked' }, 400);
  }

  // Reversing a Sales Return removes stock back out -> block if those returned items were already re-sold!
  if (row.return_type === 'sale_return') {
    try {
      await assertStockAvailable(c.env.DB, [{ variant_id: row.variant_id, qty: Number(row.qty || 0) }]);
    } catch (err) {
      if (err instanceof StockShortageError) {
        return c.json(
          {
            error: `Cannot cancel Sales Return RET-${row.id} because the returned stock has already been sold (${err.message}).`,
            shortfalls: err.shortfalls,
          },
          400
        );
      }
      throw err;
    }
  }

  await c.env.DB.batch([
    c.env.DB.prepare("DELETE FROM stock_moves WHERE ref_type = 'return' AND ref_id = ?").bind(id),
    c.env.DB.prepare("DELETE FROM party_payments WHERE memo_type = 'return' AND memo_id = ?").bind(id),
    c.env.DB.prepare('DELETE FROM returns WHERE id = ?').bind(id),
  ]);

  await recalculateVariants(c.env.DB, [row.variant_id]);
  const partyRecalc =
    row.refund_method === 'due_adjust' && row.party_id
      ? await recalculatePartyLedger(c.env.DB, row.return_type === 'sale_return' ? 'customer' : 'supplier', [row.party_id])
      : { affected_later_memos_count: 0 };

  await syncAccountBalances(c.env.DB);
  await logAudit(
    c.env.DB,
    user.id,
    'delete',
    'returns',
    id,
    JSON.stringify({
      return_type: row.return_type,
      date: row.date,
      party_name: row.party_name,
      product_name: row.product_name,
      qty: row.qty,
      total_amount: row.total_amount,
      refund_method: row.refund_method,
      reason,
    })
  );
  if (row.return_type === 'sale_return' && row.party_id) {
    triggerCustomerShareAutoSync(c.env.DB, c.env, row.party_id, c.executionCtx);
  }
  if (row.return_type === 'purchase_return' && row.party_id) {
    triggerPortalShareAutoSync(c.env.DB, c.env, 'supplier', row.party_id, c.executionCtx);
  }
  if (row.memo_id) {
    triggerPortalShareAutoSync(c.env.DB, c.env, row.return_type === 'sale_return' ? 'sale_memo' : 'purchase_memo', row.memo_id, c.executionCtx);
  }

  return c.json({ ok: true, deleted_id: id, party_recalc: partyRecalc });
});

export default returns;
