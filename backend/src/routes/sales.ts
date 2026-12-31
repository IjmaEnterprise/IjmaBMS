import { Hono } from 'hono';
import { authMiddleware, requireAnyPerm, requirePerm } from '../middleware/auth';
import { hasPerm, isAccountAllowed } from '../lib/permissions';
import { recalculateVariants } from '../lib/inventory';
import { assertPeriodOpen } from '../lib/journal';
import { logAudit } from '../lib/audit';
import { syncAccountBalances } from '../lib/cashflow';
import { triggerCustomerShareAutoSync } from '../lib/customerShare';
import { triggerPortalShareAutoSync } from '../lib/portalShare';
import { getGojPerCoil, getUnitFactor, resolveLinePricing, toDisplaySaleItem } from '../lib/units';
import { computeAllPartyMemosLedger, getMemoLedgerSnapshot, getPreviousDueForMemo, recalculatePartyLedger } from '../lib/partyLedger';
import {
  capAllocationsForMemo,
  computeMemoAllocationSummary,
  getLaterPaidTotalsByMemo,
  getLinkedPaymentsForMemo,
} from '../lib/paymentAllocations';
import {
  computeDraftTotals,
  consolidateCashCounterItems,
  ensureDraftAndCounterTables,
  summarizeUnclosedDates,
  type CashCounterItemRow,
  type DraftLineItem,
} from '../lib/salesDrafts';
import { ensureReferrerTables } from '../lib/referrers';
import { assertStockAvailable, StockShortageError } from '../lib/stockGuard';
import type { AppVariables, Env } from '../types';

const sales = new Hono<{ Bindings: Env; Variables: AppVariables }>();
sales.use('*', authMiddleware, requireAnyPerm('page_sales', 'page_returns', 'tab_khata_customers'));

let salesIdempChecked = false;
async function ensureSalesIdempotencyCol(db: D1Database) {
  if (salesIdempChecked) return;
  try {
    const info = await db.prepare('PRAGMA table_info(sales)').all<{ name: string }>();
    const cols = new Set(info.results.map((r) => r.name));
    if (!cols.has('client_request_id')) {
      await db.prepare("ALTER TABLE sales ADD COLUMN client_request_id TEXT NOT NULL DEFAULT ''").run();
    }
    await db
      .prepare("CREATE UNIQUE INDEX IF NOT EXISTS idx_sales_client_request_id ON sales(client_request_id) WHERE client_request_id != ''")
      .run();
    salesIdempChecked = true;
  } catch {
    salesIdempChecked = true;
  }
}

async function getNextMemoNo(db: D1Database): Promise<{ memoNo: string; nextSeq: number }> {
  const rows = await db
    .prepare("SELECT key, value FROM settings WHERE key IN ('memo_series_prefix', 'memo_next_seq')")
    .all<{ key: string; value: string }>();

  const map: Record<string, string> = {};
  for (const r of rows.results) map[r.key] = r.value;

  const prefix = Number(map.memo_series_prefix || '1');
  let seq = Math.max(1, Number(map.memo_next_seq || '1'));

  // Guarantee the suggested memo_no is NEVER already used in sales (prevents collisions!)
  const { results: existingRows } = await db.prepare('SELECT memo_no FROM sales').all<{ memo_no: string }>();
  const used = new Set(existingRows.map((r) => String(r.memo_no || '').trim()));
  let memoNo = String(prefix * 100 + seq);
  let guard = 0;
  while (used.has(memoNo) && guard < 10000) {
    seq += 1;
    memoNo = String(prefix * 100 + seq);
    guard += 1;
  }
  return { memoNo, nextSeq: seq };
}

sales.get('/next-memo-no', async (c) => {
  const { memoNo } = await getNextMemoNo(c.env.DB);
  return c.json({ memo_no: memoNo });
});

sales.get('/', async (c) => {
  const user = c.get('user');
  const { results } = await c.env.DB.prepare(
    `SELECT s.*, c.name as customer_display_name
     FROM sales s
     LEFT JOIN customers c ON c.id = s.customer_id
     ORDER BY s.id DESC LIMIT 500`
  ).all<Record<string, unknown>>();

  const [ledgerByMemoId, laterPaidByMemo] = await Promise.all([
    computeAllPartyMemosLedger(c.env.DB, 'customer'),
    getLaterPaidTotalsByMemo(c.env.DB, 'sale'),
  ]);

  const enriched = results.map((r) => {
    const id = Number(r.id);
    const snap = r.customer_id ? ledgerByMemoId.get(id) : undefined;
    const net = Number(r.net_total || 0);
    const paid = Number(r.paid_amount || 0);
    const laterPaid = laterPaidByMemo.get(id) || 0;
    const alloc = computeMemoAllocationSummary(net, paid, laterPaid);
    if (snap) {
      return {
        ...r,
        previous_balance: snap.previous_balance,
        total_receivable: snap.total_balance,
        closing_balance: snap.closing_balance,
        paid_at_memo: alloc.paid_at_memo,
        later_paid: alloc.later_paid,
        total_paid: alloc.total_paid,
        bill_due: alloc.bill_due,
        payment_status: alloc.payment_status,
      };
    }
    return {
      ...r,
      previous_balance: 0,
      total_receivable: +net.toFixed(2),
      closing_balance: +(net - paid).toFixed(2),
      paid_at_memo: alloc.paid_at_memo,
      later_paid: alloc.later_paid,
      total_paid: alloc.total_paid,
      bill_due: alloc.bill_due,
      payment_status: alloc.payment_status,
    };
  });

  const items = !hasPerm(user, 'view_profit')
    ? enriched.map((r) => ({ ...r, total_profit: undefined }))
    : enriched;

  return c.json({ items });
});

sales.post('/', requirePerm('tab_sales_memo'), async (c) => {
  await Promise.all([ensureReferrerTables(c.env.DB), ensureSalesIdempotencyCol(c.env.DB)]);
  const user = c.get('user');
  const body = await c.req.json<{
    client_request_id?: string;
    memo_no?: string;
    memo_no_manual?: boolean;
    customer_id?: number | null;
    customer_name?: string;
    customer_phone?: string;
    customer_address?: string;
    reference?: string;
    referrer_id?: number | null;
    date?: string;
    less_commission?: number;
    delivery_cost?: number;
    paid_amount?: number;
    account_id?: number | null;
    notes?: string;
    draft_id?: number | null;
    items: Array<{
      variant_id: number;
      qty: number;
      unit_price: number;
      sell_qty?: number;
      sell_price?: number;
      discount_pct?: number;
      sell_unit?: string;
    }>;
  }>();

  // 0. Idempotency check: if a network-dropped retry arrives with the same client_request_id, return the ALREADY-SAVED memo!
  const clientReqId = (body.client_request_id || '').trim().slice(0, 80);
  if (clientReqId) {
    const dup = await c.env.DB.prepare(
      'SELECT id, memo_no, net_total, previous_balance, closing_balance FROM sales WHERE client_request_id = ?'
    )
      .bind(clientReqId)
      .first<{ id: number; memo_no: string; net_total: number; previous_balance: number; closing_balance: number }>();
    if (dup) {
      return c.json({ ...dup, deduplicated: true }, 200);
    }
  }

  if (!body.items?.length) {
    return c.json({ error: 'At least one item is required' }, 400);
  }

  // Strict server-side numeric validation
  for (const item of body.items) {
    const vid = Number(item.variant_id || 0);
    const q = Number(item.sell_qty ?? item.qty);
    const up = Number(item.sell_price ?? item.unit_price);
    const dp = Number(item.discount_pct ?? 0);
    if (!vid || !Number.isFinite(q) || q <= 0) {
      return c.json({ error: 'Every item must have a valid product and quantity > 0' }, 400);
    }
    if (!Number.isFinite(up) || up < 0) {
      return c.json({ error: 'Item price cannot be negative' }, 400);
    }
    if (!Number.isFinite(dp) || dp < 0 || dp > 100) {
      return c.json({ error: 'Item discount % must be between 0 and 100' }, 400);
    }
  }

  const lessCommission = Number(body.less_commission ?? 0);
  const deliveryCost = Number(body.delivery_cost ?? 0);
  const paidAmount = Number(body.paid_amount ?? 0);
  if (!Number.isFinite(lessCommission) || lessCommission < 0) {
    return c.json({ error: 'Less / commission cannot be negative' }, 400);
  }
  if (!Number.isFinite(deliveryCost) || deliveryCost < 0) {
    return c.json({ error: 'Delivery cost cannot be negative' }, 400);
  }
  if (!Number.isFinite(paidAmount) || paidAmount < 0) {
    return c.json({ error: 'Cash received cannot be negative' }, 400);
  }

  const date = (body.date || new Date().toISOString().slice(0, 10)).slice(0, 10);
  try {
    await assertPeriodOpen(c.env.DB, date);
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Accounting period is locked' }, 400);
  }

  const canEditPrice = hasPerm(user, 'edit_price_margin');
  const canDiscount = hasPerm(user, 'manage_discount');
  if (!canDiscount && lessCommission > 0.005) {
    return c.json({ error: 'Forbidden: you do not have permission to apply bill-level discount / less' }, 403);
  }
  if (!canDiscount && body.items.some((it) => Number(it.discount_pct ?? 0) > 0.005)) {
    return c.json({ error: 'Forbidden: you do not have permission to apply item discounts' }, 403);
  }
  const reqAccountId = paidAmount > 0 ? Number(body.account_id || 1) : null;
  if (reqAccountId && !isAccountAllowed(user, reqAccountId)) {
    return c.json({ error: 'Forbidden: you do not have access to the selected payment account' }, 403);
  }

  const gojPerCoil = await getGojPerCoil(c.env.DB);
  const variantIds = Array.from(new Set(body.items.map((it) => Number(it.variant_id)).filter((n) => n > 0)));
  const unitByVariant = new Map<number, string>();
  const priceByVariant = new Map<number, number>();
  if (variantIds.length > 0) {
    const placeholders = variantIds.map(() => '?').join(', ');
    const { results: vRows } = await c.env.DB.prepare(
      `SELECT id, unit, sale_price FROM variants WHERE id IN (${placeholders})`
    )
      .bind(...variantIds)
      .all<{ id: number; unit: string; sale_price: number }>();
    for (const v of vRows) {
      unitByVariant.set(v.id, v.unit || 'Pcs');
      priceByVariant.set(v.id, Number(v.sale_price || 0));
    }
  }

  let subtotal = 0;
  let itemDiscount = 0;

  const resolvedLines: Array<{
    variant_id: number;
    qty: number;
    unit_price: number;
    discount_pct: number;
    line_total: number;
    sell_unit: string;
  }> = [];

  for (const item of body.items) {
    const baseUnit = unitByVariant.get(Number(item.variant_id)) || 'Pcs';
    const masterPrice = priceByVariant.get(Number(item.variant_id)) || 0;
    const discPct = canDiscount ? Math.min(100, Math.max(0, Number(item.discount_pct ?? 0))) : 0;
    const effectiveItem =
      !canEditPrice && masterPrice > 0
        ? {
            ...item,
            discount_pct: discPct,
            unit_price: masterPrice,
            sell_price:
              Math.round((masterPrice / getUnitFactor(item.sell_unit, baseUnit, gojPerCoil)) * 100) / 100,
          }
        : { ...item, discount_pct: discPct };
    const priced = resolveLinePricing(effectiveItem, baseUnit, gojPerCoil);

    subtotal += priced.gross;
    itemDiscount += priced.discount_amount;

    resolvedLines.push({
      variant_id: Number(item.variant_id),
      qty: priced.base_qty,
      unit_price: priced.base_unit_price,
      discount_pct: discPct,
      line_total: priced.line_total,
      sell_unit: priced.sell_unit,
    });
  }

  const netTotal = Number(Math.max(0, subtotal - itemDiscount - lessCommission + deliveryCost).toFixed(2));

  // Prevent vanishing unpaid due on Walk-in (No Customer) sales!
  if (!body.customer_id && netTotal - paidAmount > 0.01) {
    return c.json(
      { error: 'Please select a Customer when leaving an unpaid Due balance (or collect the Full Bill for Walk-in sales).' },
      400
    );
  }

  // Strict stock check BEFORE saving sale memo (prevents negative stock & protects open Cash Counter reservations!)
  try {
    await assertStockAvailable(
      c.env.DB,
      resolvedLines.map((l) => ({ variant_id: l.variant_id, qty: l.qty })),
      { includeOpenCounter: true }
    );
  } catch (err) {
    if (err instanceof StockShortageError) {
      return c.json({ error: err.message, shortfalls: err.shortfalls }, 400);
    }
    throw err;
  }

  let previousBalance = 0;
  let resolvedCustomerName = (body.customer_name ?? '').trim();
  if (body.customer_id) {
    const [prevInfo, custRow] = await Promise.all([
      getPreviousDueForMemo(c.env.DB, {
        partyType: 'customer',
        partyId: Number(body.customer_id),
        date,
      }),
      !resolvedCustomerName
        ? c.env.DB.prepare('SELECT name FROM customers WHERE id = ?').bind(Number(body.customer_id)).first<{ name: string }>()
        : Promise.resolve(null),
    ]);
    previousBalance = prevInfo.previous_due;
    if (custRow?.name) resolvedCustomerName = custRow.name;
  }

  const totalReceivable = Number((netTotal + previousBalance).toFixed(2));
  const closingBalance = Number((totalReceivable - paidAmount).toFixed(2));
  const payAccountId = paidAmount > 0 ? Number(body.account_id || 1) : (body.account_id ? Number(body.account_id) : null);

  // Collision-proof memo number assignment
  const { memoNo: autoMemoNo, nextSeq } = await getNextMemoNo(c.env.DB);
  let memoNo = (body.memo_no || autoMemoNo).trim();
  const memoConflict = await c.env.DB.prepare('SELECT id FROM sales WHERE memo_no = ?').bind(memoNo).first<{ id: number }>();
  if (memoConflict) {
    if (body.memo_no_manual) {
      return c.json({ error: `Memo #${memoNo} already exists. Please use a different Memo No or click Refresh.` }, 409);
    }
    memoNo = autoMemoNo;
  }

  const saleRes = await c.env.DB.prepare(
    `INSERT INTO sales (
       memo_no, client_request_id, customer_id, customer_name, customer_phone, customer_address,
       reference, referrer_id, date, subtotal, item_discount, less_commission, delivery_cost,
       net_total, previous_balance, total_receivable, paid_amount, closing_balance,
       total_profit, account_id, notes, user_id
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      memoNo,
      clientReqId,
      body.customer_id || null,
      resolvedCustomerName,
      (body.customer_phone ?? '').trim(),
      (body.customer_address ?? '').trim(),
      (body.reference ?? '').trim(),
      body.referrer_id ? Number(body.referrer_id) : null,
      date,
      subtotal,
      itemDiscount,
      lessCommission,
      deliveryCost,
      netTotal,
      previousBalance,
      totalReceivable,
      paidAmount,
      closingBalance,
      0,
      payAccountId,
      (body.notes ?? '').trim(),
      user.id
    )
    .run();

  const saleId = Number(saleRes.meta.last_row_id);

  // Increment memo_next_seq
  await c.env.DB.prepare(
    "INSERT INTO settings (key, value) VALUES ('memo_next_seq', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value"
  )
    .bind(String(nextSeq + 1))
    .run();

  for (const line of resolvedLines) {
    await c.env.DB.prepare(
      `INSERT INTO sale_items (
         sale_id, variant_id, qty, unit_price, discount_pct,
         cost_snapshot, line_total, line_profit, sell_unit
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(
        saleId,
        line.variant_id,
        line.qty,
        line.unit_price,
        line.discount_pct,
        0,
        line.line_total,
        0,
        line.sell_unit || 'Pcs'
      )
      .run();

    await c.env.DB.prepare(
      "INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (?, ?, 'sale', ?, ?, 'sale', ?, ?)"
    )
      .bind(line.variant_id, date, -line.qty, 0, saleId, `Sale ${memoNo}`)
      .run();
  }

  // Compute exact chronological FIFO cost_snapshot, line_profit, total_profit, stock_batches, and WAC
  const recalc = await recalculateVariants(
    c.env.DB,
    resolvedLines.map((l) => l.variant_id)
  );
  await c.env.DB.prepare(
    `UPDATE sales
     SET total_profit = ROUND(COALESCE((SELECT SUM(line_profit) FROM sale_items WHERE sale_id = sales.id), 0) - less_commission, 2)
     WHERE id = ?`
  )
    .bind(saleId)
    .run();

  const partyRecalc = body.customer_id
    ? await recalculatePartyLedger(c.env.DB, 'customer', [body.customer_id], saleId)
    : { affected_later_memos_count: 0 };

  if (paidAmount > 0 && payAccountId) {
    const todayStr = new Date().toISOString().slice(0, 10);
    const paidAtTs = date === todayStr ? new Date().toISOString().slice(0, 16).replace('T', ' ') : `${date} 12:00`;
    await c.env.DB.prepare(
      "INSERT INTO account_transactions (account_id, date, direction, category, amount, party_type, party_id, ref_type, ref_id, note, user_id) VALUES (?, ?, 'in', 'sale_payment', ?, 'customer', ?, 'sale', ?, ?, ?)"
    )
      .bind(
        payAccountId,
        date,
        paidAmount,
        body.customer_id || null,
        saleId,
        `Sale ${memoNo}`,
        user.id
      )
      .run();
    if (body.customer_id) {
      await c.env.DB.prepare(
        "INSERT INTO party_payments (party_type, party_id, memo_type, memo_id, memo_no, payment_type, amount, account_id, paid_at, note) VALUES ('customer', ?, 'sale', ?, ?, 'cash_paid', ?, ?, ?, ?)"
      )
        .bind(
          body.customer_id,
          saleId,
          memoNo,
          paidAmount,
          payAccountId,
          paidAtTs,
          `Cash received on Sale ${memoNo}`
        )
        .run();
    }
  }

  await syncAccountBalances(c.env.DB);
  await logAudit(
    c.env.DB,
    user.id,
    'create',
    'sales',
    saleId,
    JSON.stringify({ memo_no: memoNo, date, customer_id: body.customer_id || null, net_total: netTotal, paid_amount: paidAmount })
  );
  if (body.customer_id) {
    triggerCustomerShareAutoSync(c.env.DB, c.env, body.customer_id, c.executionCtx);
  }

  if (body.draft_id && Number(body.draft_id) > 0) {
    try {
      await c.env.DB.prepare('DELETE FROM sale_drafts WHERE id = ?').bind(Number(body.draft_id)).run();
    } catch {
      // Ignore if sale_drafts table doesn't exist yet
    }
  }

  return c.json(
    {
      id: saleId,
      memo_no: memoNo,
      net_total: netTotal,
      previous_balance: previousBalance,
      closing_balance: closingBalance,
      recalc: {
        estimated_sales_count: recalc.estimated_sales_count,
      },
      party_recalc: partyRecalc,
    },
    201
  );
});

// ============================================================================
// DRAFT MEMOS / QUOTATIONS (Zero impact on stock, cash, due, or profit)
// ============================================================================

sales.get('/drafts', async (c) => {
  await Promise.all([ensureDraftAndCounterTables(c.env.DB), ensureReferrerTables(c.env.DB)]);
  const { results } = await c.env.DB.prepare(
    `SELECT id, draft_no, title, date, customer_id, customer_name, customer_phone,
            customer_address, reference, referrer_id, less_commission, delivery_cost, paid_amount,
            account_id, notes, items_json, subtotal, net_total, status, updated_at, created_at
     FROM sale_drafts
     WHERE status = 'draft'
     ORDER BY updated_at DESC, id DESC`
  ).all<Record<string, unknown>>();

  const items = results.map((r) => {
    let parsed: DraftLineItem[] = [];
    try {
      parsed = JSON.parse(String(r.items_json || '[]'));
    } catch {
      parsed = [];
    }
    return {
      ...r,
      items: parsed,
      items_count: parsed.length,
    };
  });

  return c.json({ items });
});

sales.post('/drafts', requirePerm('tab_sales_drafts'), async (c) => {
  await ensureDraftAndCounterTables(c.env.DB);
  await ensureReferrerTables(c.env.DB);
  const user = c.get('user');
  const body = await c.req.json<{
    title?: string;
    date?: string;
    customer_id?: number | null;
    customer_name?: string;
    customer_phone?: string;
    customer_address?: string;
    reference?: string;
    referrer_id?: number | null;
    less_commission?: number;
    delivery_cost?: number;
    paid_amount?: number;
    account_id?: number | null;
    notes?: string;
    items: DraftLineItem[];
  }>();

  const validItems = (body.items || []).filter((it) => Number(it.variant_id) > 0 && Number(it.qty) > 0);
  if (validItems.length === 0) {
    return c.json({ error: 'Add at least one product with qty > 0 to save a draft' }, 400);
  }

  const maxRow = await c.env.DB.prepare('SELECT COALESCE(MAX(id), 0) as max_id FROM sale_drafts').first<{ max_id: number }>();
  const draftNo = `DRF-${String(Number(maxRow?.max_id || 0) + 1).padStart(4, '0')}`;
  const date = body.date || new Date().toISOString().slice(0, 10);
  const deliveryCost = Number(body.delivery_cost || 0);
  const lessCommission = Number(body.less_commission || 0);
  const totals = computeDraftTotals(validItems, deliveryCost, lessCommission);

  const res = await c.env.DB.prepare(
    `INSERT INTO sale_drafts (
       draft_no, title, date, customer_id, customer_name, customer_phone,
       customer_address, reference, referrer_id, less_commission, delivery_cost, paid_amount,
       account_id, notes, items_json, subtotal, net_total, status, created_by
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?)`
  )
    .bind(
      draftNo,
      (body.title ?? '').trim(),
      date,
      body.customer_id || null,
      (body.customer_name ?? '').trim(),
      (body.customer_phone ?? '').trim(),
      (body.customer_address ?? '').trim(),
      (body.reference ?? '').trim(),
      body.referrer_id ? Number(body.referrer_id) : null,
      lessCommission,
      deliveryCost,
      Number(body.paid_amount || 0),
      body.account_id || 1,
      (body.notes ?? '').trim(),
      JSON.stringify(validItems),
      totals.subtotal,
      totals.net_total,
      user.id
    )
    .run();

  return c.json({ id: Number(res.meta.last_row_id), draft_no: draftNo, ...totals }, 201);
});

sales.put('/drafts/:id', requirePerm('tab_sales_drafts'), async (c) => {
  await ensureDraftAndCounterTables(c.env.DB);
  await ensureReferrerTables(c.env.DB);
  const id = Number(c.req.param('id'));
  const existing = await c.env.DB.prepare('SELECT id, draft_no FROM sale_drafts WHERE id = ?').bind(id).first<{ id: number; draft_no: string }>();
  if (!existing) return c.json({ error: 'Draft not found' }, 404);

  const body = await c.req.json<{
    title?: string;
    date?: string;
    customer_id?: number | null;
    customer_name?: string;
    customer_phone?: string;
    customer_address?: string;
    reference?: string;
    referrer_id?: number | null;
    less_commission?: number;
    delivery_cost?: number;
    paid_amount?: number;
    account_id?: number | null;
    notes?: string;
    items: DraftLineItem[];
  }>();

  const validItems = (body.items || []).filter((it) => Number(it.variant_id) > 0 && Number(it.qty) > 0);
  if (validItems.length === 0) {
    return c.json({ error: 'Add at least one product with qty > 0' }, 400);
  }

  const deliveryCost = Number(body.delivery_cost || 0);
  const lessCommission = Number(body.less_commission || 0);
  const totals = computeDraftTotals(validItems, deliveryCost, lessCommission);

  await c.env.DB.prepare(
    `UPDATE sale_drafts
     SET title = ?, date = ?, customer_id = ?, customer_name = ?, customer_phone = ?,
         customer_address = ?, reference = ?, referrer_id = ?, less_commission = ?, delivery_cost = ?,
         paid_amount = ?, account_id = ?, notes = ?, items_json = ?,
         subtotal = ?, net_total = ?, updated_at = datetime('now')
     WHERE id = ?`
  )
    .bind(
      (body.title ?? '').trim(),
      body.date || new Date().toISOString().slice(0, 10),
      body.customer_id || null,
      (body.customer_name ?? '').trim(),
      (body.customer_phone ?? '').trim(),
      (body.customer_address ?? '').trim(),
      (body.reference ?? '').trim(),
      body.referrer_id ? Number(body.referrer_id) : null,
      lessCommission,
      deliveryCost,
      Number(body.paid_amount || 0),
      body.account_id || 1,
      (body.notes ?? '').trim(),
      JSON.stringify(validItems),
      totals.subtotal,
      totals.net_total,
      id
    )
    .run();

  return c.json({ id, draft_no: existing.draft_no, ...totals });
});

sales.delete('/drafts/:id', requirePerm('tab_sales_drafts'), async (c) => {
  await ensureDraftAndCounterTables(c.env.DB);
  const id = Number(c.req.param('id'));
  await c.env.DB.prepare('DELETE FROM sale_drafts WHERE id = ?').bind(id).run();
  return c.json({ ok: true });
});

// ============================================================================
// DAILY WALK-IN CASH COUNTER (নগদ বিক্রি — log all day, close into 1 final memo)
// ============================================================================

sales.get('/cash-counter', async (c) => {
  await ensureDraftAndCounterTables(c.env.DB);
  const date = (c.req.query('date') || new Date().toISOString().slice(0, 10)).slice(0, 10);

  const [openRes, allOpenRes, closedRes] = await Promise.all([
    c.env.DB.prepare(
      `SELECT * FROM daily_cash_counter
       WHERE date = ? AND status = 'open'
       ORDER BY id ASC`
    )
      .bind(date)
      .all<CashCounterItemRow>(),
    c.env.DB.prepare(
      `SELECT date, line_total FROM daily_cash_counter WHERE status = 'open'`
    ).all<{ date: string; line_total: number }>(),
    c.env.DB.prepare(
      `SELECT dc.closed_sale_id as sale_id, s.memo_no, s.net_total, s.date,
              COUNT(dc.id) as entries_count
       FROM daily_cash_counter dc
       JOIN sales s ON s.id = dc.closed_sale_id
       WHERE dc.date = ? AND dc.status = 'closed'
       GROUP BY dc.closed_sale_id
       ORDER BY dc.closed_sale_id DESC`
    )
      .bind(date)
      .all<{ sale_id: number; memo_no: string; net_total: number; date: string; entries_count: number }>(),
  ]);

  const openItems = openRes.results;
  const openTotal = Math.round(openItems.reduce((s, r) => s + Number(r.line_total || 0), 0) * 100) / 100;
  const unclosedDates = summarizeUnclosedDates(allOpenRes.results, date);

  return c.json({
    date,
    open_items: openItems,
    open_count: openItems.length,
    open_total: openTotal,
    unclosed_dates: unclosedDates,
    closed_memos: closedRes.results,
  });
});

sales.post('/cash-counter', requirePerm('tab_sales_counter'), async (c) => {
  await ensureDraftAndCounterTables(c.env.DB);
  const user = c.get('user');
  const body = await c.req.json<{
    date?: string;
    logged_time?: string;
    variant_id: number;
    sell_unit?: string;
    sell_qty: number;
    sell_price: number;
    discount_pct?: number;
    account_id?: number;
    note?: string;
  }>();

  const variantId = Number(body.variant_id || 0);
  const sellQty = Number(body.sell_qty || 0);
  const sellPrice = Number(body.sell_price || 0);
  const discPct = Number(body.discount_pct || 0);
  if (!variantId || sellQty <= 0 || sellPrice < 0) {
    return c.json({ error: 'Product, qty > 0, and valid rate are required' }, 400);
  }

  const variant = await c.env.DB.prepare(
    `SELECT v.id, v.name_en as variant_en, COALESCE(v.unit, 'Pcs') as unit, COALESCE(v.sale_price, 0) as sale_price, p.name_en as product_en
     FROM variants v
     JOIN products p ON p.id = v.product_id
     WHERE v.id = ?`
  )
    .bind(variantId)
    .first<{ id: number; variant_en: string; unit: string; sale_price: number; product_en: string }>();

  if (!variant) return c.json({ error: 'Product not found' }, 404);
  if (!isAccountAllowed(user, Number(body.account_id || 1))) {
    return c.json({ error: 'Forbidden: you do not have access to the selected payment account' }, 403);
  }
  const canEditPrice = hasPerm(user, 'edit_price_margin');
  const canDiscount = hasPerm(user, 'manage_discount');
  if (!canDiscount && discPct > 0.005) {
    return c.json({ error: 'Forbidden: you do not have permission to apply discounts' }, 403);
  }

  const date = (body.date || new Date().toISOString().slice(0, 10)).slice(0, 10);
  const gojPerCoil = await getGojPerCoil(c.env.DB);
  const effectiveSellPrice =
    !canEditPrice && variant.sale_price > 0
      ? Math.round((variant.sale_price / getUnitFactor(body.sell_unit, variant.unit, gojPerCoil)) * 100) / 100
      : sellPrice;
  const priced = resolveLinePricing(
    { qty: sellQty, unit_price: effectiveSellPrice, sell_qty: sellQty, sell_price: effectiveSellPrice, sell_unit: body.sell_unit, discount_pct: canDiscount ? discPct : 0 },
    variant.unit,
    gojPerCoil
  );

  // Check stock including already-open walk-in Cash Counter entries for this product
  try {
    await assertStockAvailable(c.env.DB, [{ variant_id: variantId, qty: priced.base_qty }], {
      includeOpenCounter: true,
    });
  } catch (err) {
    if (err instanceof StockShortageError) {
      return c.json({ error: err.message, shortfalls: err.shortfalls }, 400);
    }
    throw err;
  }

  const label = `${variant.product_en}${variant.variant_en !== 'Standard' ? ` — ${variant.variant_en}` : ''}`;
  const loggedTime =
    (body.logged_time || '').trim() ||
    new Date().toISOString().slice(11, 16);

  const res = await c.env.DB.prepare(
    `INSERT INTO daily_cash_counter (
       date, logged_time, variant_id, product_label, sell_unit, sell_qty, sell_price,
       discount_pct, line_total, account_id, note, status, created_by
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', ?)`
  )
    .bind(
      date,
      loggedTime,
      variantId,
      label,
      priced.sell_unit,
      priced.display_qty,
      priced.display_price,
      discPct,
      priced.line_total,
      Number(body.account_id || 1),
      (body.note ?? '').trim(),
      user.id
    )
    .run();

  return c.json({ id: Number(res.meta.last_row_id), line_total: priced.line_total }, 201);
});

sales.delete('/cash-counter/:id', requirePerm('tab_sales_counter'), async (c) => {
  await ensureDraftAndCounterTables(c.env.DB);
  const id = Number(c.req.param('id'));
  const res = await c.env.DB.prepare("DELETE FROM daily_cash_counter WHERE id = ? AND status = 'open'").bind(id).run();
  if (!res.meta.changes) {
    return c.json({ error: 'Open counter item not found (already closed?)' }, 404);
  }
  return c.json({ ok: true });
});

sales.post('/cash-counter/close', requirePerm('tab_sales_counter'), async (c) => {
  await ensureDraftAndCounterTables(c.env.DB);
  const user = c.get('user');
  const body = await c.req.json<{
    date?: string;
    account_id?: number;
    customer_name?: string;
    notes?: string;
  }>();

  const date = (body.date || new Date().toISOString().slice(0, 10)).slice(0, 10);
  const accountId = Number(body.account_id || 1);
  if (!isAccountAllowed(user, accountId)) {
    return c.json({ error: 'Forbidden: you do not have access to the selected payment account' }, 403);
  }
  const customerName = (body.customer_name || 'নগদ বিক্রি').trim() || 'নগদ বিক্রি';

  try {
    await assertPeriodOpen(c.env.DB, date);
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Accounting period is locked' }, 400);
  }

  const { results: openRows } = await c.env.DB.prepare(
    "SELECT * FROM daily_cash_counter WHERE date = ? AND status = 'open' ORDER BY id ASC"
  )
    .bind(date)
    .all<CashCounterItemRow>();

  if (openRows.length === 0) {
    return c.json({ error: `No open cash counter entries found for ${date}` }, 400);
  }

  // Merge identical (variant_id, sell_unit, sell_price, discount_pct) lines into clean consolidated rows
  const consolidated = consolidateCashCounterItems(openRows);
  const gojPerCoil = await getGojPerCoil(c.env.DB);

  const variantIds = Array.from(new Set(consolidated.lines.map((l) => l.variant_id)));
  const unitByVariant = new Map<number, string>();
  if (variantIds.length > 0) {
    const placeholders = variantIds.map(() => '?').join(', ');
    const { results: vRows } = await c.env.DB.prepare(
      `SELECT id, unit FROM variants WHERE id IN (${placeholders})`
    )
      .bind(...variantIds)
      .all<{ id: number; unit: string }>();
    for (const v of vRows) unitByVariant.set(v.id, v.unit || 'Pcs');
  }

  let subtotal = 0;
  let itemDiscount = 0;
  const resolvedLines: Array<{
    variant_id: number;
    qty: number;
    unit_price: number;
    discount_pct: number;
    line_total: number;
    sell_unit: string;
  }> = [];

  for (const line of consolidated.lines) {
    const baseUnit = unitByVariant.get(line.variant_id) || 'Pcs';
    const priced = resolveLinePricing(
      {
        qty: line.sell_qty,
        unit_price: line.sell_price,
        sell_qty: line.sell_qty,
        sell_price: line.sell_price,
        sell_unit: line.sell_unit,
        discount_pct: line.discount_pct,
      },
      baseUnit,
      gojPerCoil
    );
    subtotal += priced.gross;
    itemDiscount += priced.discount_amount;
    resolvedLines.push({
      variant_id: line.variant_id,
      qty: priced.base_qty,
      unit_price: priced.base_unit_price,
      discount_pct: line.discount_pct,
      line_total: priced.line_total,
      sell_unit: priced.sell_unit,
    });
  }

  // Final stock verification before closing the day into an official sale memo
  try {
    await assertStockAvailable(
      c.env.DB,
      resolvedLines.map((l) => ({ variant_id: l.variant_id, qty: l.qty }))
    );
  } catch (err) {
    if (err instanceof StockShortageError) {
      return c.json({ error: err.message, shortfalls: err.shortfalls }, 400);
    }
    throw err;
  }

  const netTotal = Number((subtotal - itemDiscount).toFixed(2));
  const { memoNo, nextSeq } = await getNextMemoNo(c.env.DB);
  const closeNote =
    (body.notes ?? '').trim() ||
    `Daily Cash Counter (${openRows.length} walk-in sale${openRows.length > 1 ? 's' : ''} merged into ${resolvedLines.length} line${resolvedLines.length > 1 ? 's' : ''})`;

  const saleRes = await c.env.DB.prepare(
    `INSERT INTO sales (
       memo_no, customer_id, customer_name, customer_phone, customer_address,
       reference, date, subtotal, item_discount, less_commission, delivery_cost,
       net_total, previous_balance, total_receivable, paid_amount, closing_balance,
       total_profit, account_id, notes, user_id
     ) VALUES (?, NULL, ?, '', '', 'Daily Cash Counter', ?, ?, ?, 0, 0, ?, 0, ?, ?, 0, 0, ?, ?, ?)`
  )
    .bind(
      memoNo,
      customerName,
      date,
      Number(subtotal.toFixed(2)),
      Number(itemDiscount.toFixed(2)),
      netTotal,
      netTotal,
      netTotal,
      accountId,
      closeNote,
      user.id
    )
    .run();

  const saleId = Number(saleRes.meta.last_row_id);

  await c.env.DB.prepare(
    "INSERT INTO settings (key, value) VALUES ('memo_next_seq', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value"
  )
    .bind(String(nextSeq + 1))
    .run();

  for (const line of resolvedLines) {
    await c.env.DB.prepare(
      `INSERT INTO sale_items (sale_id, variant_id, qty, unit_price, discount_pct, line_total, cost_snapshot, line_profit, sell_unit)
       VALUES (?, ?, ?, ?, ?, ?, 0, 0, ?)`
    )
      .bind(saleId, line.variant_id, line.qty, line.unit_price, line.discount_pct, line.line_total, line.sell_unit || 'Pcs')
      .run();

    await c.env.DB.prepare(
      "INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (?, ?, 'sale', ?, ?, 'sale', ?, ?)"
    )
      .bind(line.variant_id, date, -line.qty, 0, saleId, `Cash Counter Sale ${memoNo}`)
      .run();
  }

  // Exact chronological FIFO COGS, stock batches & WAC
  await recalculateVariants(
    c.env.DB,
    resolvedLines.map((l) => l.variant_id)
  );
  await c.env.DB.prepare(
    `UPDATE sales
     SET total_profit = ROUND(COALESCE((SELECT SUM(line_profit) FROM sale_items WHERE sale_id = sales.id), 0) - less_commission, 2)
     WHERE id = ?`
  )
    .bind(saleId)
    .run();

  // Record Cash In to chosen account & sync full ledger
  if (netTotal > 0) {
    await c.env.DB.prepare(
      "INSERT INTO account_transactions (account_id, date, direction, category, amount, party_type, party_id, ref_type, ref_id, note, user_id) VALUES (?, ?, 'in', 'sale_payment', ?, 'customer', NULL, 'sale', ?, ?, ?)"
    )
      .bind(accountId, date, netTotal, saleId, `Cash Counter Sale ${memoNo}`, user.id)
      .run();
  }
  await syncAccountBalances(c.env.DB);

  // Mark all open entries for this date as closed
  await c.env.DB.prepare(
    "UPDATE daily_cash_counter SET status = 'closed', closed_sale_id = ? WHERE date = ? AND status = 'open'"
  )
    .bind(saleId, date)
    .run();

  await logAudit(
    c.env.DB,
    user.id,
    'close_cash_counter',
    'sales',
    saleId,
    JSON.stringify({ memo_no: memoNo, date, entries: openRows.length, merged_lines: resolvedLines.length, net_total: netTotal })
  );

  return c.json(
    {
      sale_id: saleId,
      memo_no: memoNo,
      date,
      original_entries_count: openRows.length,
      merged_lines_count: resolvedLines.length,
      net_total: netTotal,
    },
    201
  );
});

sales.get('/:id', async (c) => {
  const user = c.get('user');
  const hideCost = !hasPerm(user, 'view_cost');
  const hideProfit = !hasPerm(user, 'view_profit');
  const id = Number(c.req.param('id'));
  const sale = await c.env.DB.prepare('SELECT * FROM sales WHERE id = ?').bind(id).first<Record<string, unknown>>();
  if (!sale) return c.json({ error: 'Not found' }, 404);
  if (sale.customer_id) {
    const snap = await getMemoLedgerSnapshot(c.env.DB, 'customer', Number(sale.customer_id), id);
    if (snap) {
      sale.previous_balance = snap.previous_balance;
      sale.total_receivable = snap.total_balance;
      sale.closing_balance = snap.closing_balance;
    }
  } else {
    const net = Number(sale.net_total || 0);
    const paid = Number(sale.paid_amount || 0);
    sale.previous_balance = 0;
    sale.total_receivable = +net.toFixed(2);
    sale.closing_balance = +(net - paid).toFixed(2);
  }
  const gojPerCoil = await getGojPerCoil(c.env.DB);
  const { results: rawItems } = await c.env.DB.prepare(
    `SELECT si.*, v.name_en as variant_en, p.name_en as product_en, v.unit
     FROM sale_items si
     JOIN variants v ON v.id = si.variant_id
     JOIN products p ON p.id = v.product_id
     WHERE si.sale_id = ?`
  )
    .bind(id)
    .all<Record<string, unknown>>();

  const items = rawItems.map((it) => {
    const disp = toDisplaySaleItem(
      Number(it.qty || 0),
      Number(it.unit_price || 0),
      String(it.sell_unit || ''),
      String(it.unit || 'Pcs'),
      gojPerCoil
    );
    return {
      ...it,
      ...(hideCost ? { cost_snapshot: undefined } : {}),
      ...(hideProfit ? { line_profit: undefined } : {}),
      sell_unit: disp.display_unit,
      display_qty: disp.display_qty,
      display_unit: disp.display_unit,
      display_price: disp.display_price,
      unit_factor: disp.unit_factor,
    };
  });
  const linkedPayments = await getLinkedPaymentsForMemo(c.env.DB, 'sale', id);
  const laterPaid = Math.round(linkedPayments.reduce((s, p) => s + Number(p.amount || 0), 0) * 100) / 100;
  const alloc = computeMemoAllocationSummary(Number(sale.net_total || 0), Number(sale.paid_amount || 0), laterPaid);
  sale.paid_at_memo = alloc.paid_at_memo;
  sale.later_paid = alloc.later_paid;
  sale.total_paid = alloc.total_paid;
  sale.bill_due = alloc.bill_due;
  sale.payment_status = alloc.payment_status;
  if (hideProfit) {
    sale.total_profit = undefined;
  }

  return c.json({ sale, items, linked_payments: linkedPayments, goj_per_coil: gojPerCoil });
});

sales.put('/:id', requirePerm('tab_sales_memo'), requirePerm('edit_delete_records'), async (c) => {
  await ensureReferrerTables(c.env.DB);
  const id = Number(c.req.param('id'));
  const user = c.get('user');
  const old = await c.env.DB.prepare('SELECT * FROM sales WHERE id = ?').bind(id).first<{
    customer_id: number | null;
    previous_balance: number;
    net_total: number;
    paid_amount: number;
    account_id: number | null;
    memo_no: string;
    date: string;
  }>();
  if (!old) return c.json({ error: 'Sale not found' }, 404);

  const body = await c.req.json<{
    memo_no?: string;
    customer_id?: number | null;
    customer_name?: string;
    customer_phone?: string;
    customer_address?: string;
    reference?: string;
    referrer_id?: number | null;
    date?: string;
    less_commission?: number;
    delivery_cost?: number;
    paid_amount?: number;
    account_id?: number | null;
    notes?: string;
    draft_id?: number | null;
    items: Array<{
      variant_id: number;
      qty: number;
      unit_price: number;
      sell_qty?: number;
      sell_price?: number;
      discount_pct?: number;
      sell_unit?: string;
    }>;
  }>();

  if (!body.items?.length) return c.json({ error: 'At least one item is required' }, 400);

  // Strict server-side input validation BEFORE touching existing sale rows!
  for (const item of body.items) {
    const vid = Number(item.variant_id || 0);
    const q = Number(item.sell_qty ?? item.qty);
    const up = Number(item.sell_price ?? item.unit_price);
    const dp = Number(item.discount_pct ?? 0);
    if (!vid || !Number.isFinite(q) || q <= 0) {
      return c.json({ error: 'Every item must have a valid product and quantity > 0' }, 400);
    }
    if (!Number.isFinite(up) || up < 0) {
      return c.json({ error: 'Item price cannot be negative' }, 400);
    }
    if (!Number.isFinite(dp) || dp < 0 || dp > 100) {
      return c.json({ error: 'Item discount % must be between 0 and 100' }, 400);
    }
  }
  const lessCommission = Number(body.less_commission ?? 0);
  const deliveryCost = Number(body.delivery_cost ?? 0);
  const paidAmount = Number(body.paid_amount ?? 0);
  if (!Number.isFinite(lessCommission) || lessCommission < 0) {
    return c.json({ error: 'Less / commission cannot be negative' }, 400);
  }
  if (!Number.isFinite(deliveryCost) || deliveryCost < 0) {
    return c.json({ error: 'Delivery cost cannot be negative' }, 400);
  }
  if (!Number.isFinite(paidAmount) || paidAmount < 0) {
    return c.json({ error: 'Cash received cannot be negative' }, 400);
  }

  const date = (body.date || new Date().toISOString().slice(0, 10)).slice(0, 10);
  try {
    await assertPeriodOpen(c.env.DB, old.date);
    if (date.slice(0, 7) !== String(old.date || '').slice(0, 7)) {
      await assertPeriodOpen(c.env.DB, date);
    }
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Accounting period is locked' }, 400);
  }

  const memoNo = (body.memo_no || old.memo_no).trim();
  if (memoNo !== old.memo_no) {
    const dupMemo = await c.env.DB.prepare('SELECT id FROM sales WHERE memo_no = ? AND id != ?')
      .bind(memoNo, id)
      .first<{ id: number }>();
    if (dupMemo) {
      return c.json({ error: `Memo #${memoNo} is already used by another sale.` }, 409);
    }
  }

  const canEditPrice = hasPerm(user, 'edit_price_margin');
  const canDiscount = hasPerm(user, 'manage_discount');
  if (!canDiscount && lessCommission > 0.005) {
    return c.json({ error: 'Forbidden: you do not have permission to apply bill-level discount / less' }, 403);
  }
  if (!canDiscount && body.items.some((it) => Number(it.discount_pct ?? 0) > 0.005)) {
    return c.json({ error: 'Forbidden: you do not have permission to apply item discounts' }, 403);
  }
  const editReqAccountId = paidAmount > 0 ? Number(body.account_id || 1) : (body.account_id ? Number(body.account_id) : null);
  if (editReqAccountId && !isAccountAllowed(user, editReqAccountId)) {
    return c.json({ error: 'Forbidden: you do not have access to the selected payment account' }, 403);
  }

  // 1. Resolve new lines & verify stock availability BEFORE modifying/deleting old lines!
  const gojPerCoil = await getGojPerCoil(c.env.DB);
  const editVariantIds = Array.from(new Set(body.items.map((it) => Number(it.variant_id)).filter((n) => n > 0)));
  const unitByVariant = new Map<number, string>();
  const priceByVariant = new Map<number, number>();
  if (editVariantIds.length > 0) {
    const placeholders = editVariantIds.map(() => '?').join(', ');
    const { results: vRows } = await c.env.DB.prepare(
      `SELECT id, unit, sale_price FROM variants WHERE id IN (${placeholders})`
    )
      .bind(...editVariantIds)
      .all<{ id: number; unit: string; sale_price: number }>();
    for (const v of vRows) {
      unitByVariant.set(v.id, v.unit || 'Pcs');
      priceByVariant.set(v.id, Number(v.sale_price || 0));
    }
  }

  let subtotal = 0;
  let itemDiscount = 0;
  const resolvedLines: Array<{
    variant_id: number;
    qty: number;
    unit_price: number;
    discount_pct: number;
    line_total: number;
    sell_unit: string;
  }> = [];

  for (const item of body.items) {
    const baseUnit = unitByVariant.get(Number(item.variant_id)) || 'Pcs';
    const masterPrice = priceByVariant.get(Number(item.variant_id)) || 0;
    const discPct = canDiscount ? Math.min(100, Math.max(0, Number(item.discount_pct ?? 0))) : 0;
    const effectiveItem =
      !canEditPrice && masterPrice > 0
        ? {
            ...item,
            discount_pct: discPct,
            unit_price: masterPrice,
            sell_price:
              Math.round((masterPrice / getUnitFactor(item.sell_unit, baseUnit, gojPerCoil)) * 100) / 100,
          }
        : { ...item, discount_pct: discPct };
    const priced = resolveLinePricing(effectiveItem, baseUnit, gojPerCoil);
    subtotal += priced.gross;
    itemDiscount += priced.discount_amount;
    resolvedLines.push({
      variant_id: Number(item.variant_id),
      qty: priced.base_qty,
      unit_price: priced.base_unit_price,
      discount_pct: discPct,
      line_total: priced.line_total,
      sell_unit: priced.sell_unit,
    });
  }

  const netTotal = Number(Math.max(0, subtotal - itemDiscount - lessCommission + deliveryCost).toFixed(2));
  if (!body.customer_id && netTotal - paidAmount > 0.01) {
    return c.json(
      { error: 'Please select a Customer when leaving an unpaid Due balance (or collect the Full Bill for Walk-in sales).' },
      400
    );
  }

  try {
    await assertStockAvailable(
      c.env.DB,
      resolvedLines.map((l) => ({ variant_id: l.variant_id, qty: l.qty })),
      { excludeSaleId: id, includeOpenCounter: true }
    );
  } catch (err) {
    if (err instanceof StockShortageError) {
      return c.json({ error: err.message, shortfalls: err.shortfalls }, 400);
    }
    throw err;
  }

  // 2. Capture old variants and clear old lines/moves
  const { results: oldItems } = await c.env.DB.prepare(
    'SELECT variant_id, qty FROM sale_items WHERE sale_id = ?'
  )
    .bind(id)
    .all<{ variant_id: number; qty: number }>();

  await c.env.DB.prepare("DELETE FROM stock_moves WHERE ref_type = 'sale' AND ref_id = ?").bind(id).run();
  await c.env.DB.prepare("DELETE FROM account_transactions WHERE ref_type = 'sale' AND ref_id = ?").bind(id).run();
  await c.env.DB.prepare("DELETE FROM party_payments WHERE memo_type = 'sale' AND memo_id = ? AND payment_type = 'cash_paid'").bind(id).run();
  await c.env.DB.prepare('DELETE FROM sale_items WHERE sale_id = ?').bind(id).run();

  let previousBalance = 0;
  let resolvedCustomerName = (body.customer_name ?? '').trim();
  if (body.customer_id) {
    const [prevInfo, custRow] = await Promise.all([
      getPreviousDueForMemo(c.env.DB, {
        partyType: 'customer',
        partyId: Number(body.customer_id),
        date,
        excludeMemoId: id,
      }),
      !resolvedCustomerName
        ? c.env.DB.prepare('SELECT name FROM customers WHERE id = ?').bind(Number(body.customer_id)).first<{ name: string }>()
        : Promise.resolve(null),
    ]);
    previousBalance = prevInfo.previous_due;
    if (custRow?.name) resolvedCustomerName = custRow.name;
  }

  const totalReceivable = Number((netTotal + previousBalance).toFixed(2));
  const closingBalance = Number((totalReceivable - paidAmount).toFixed(2));
  const payAccountId = paidAmount > 0 ? Number(body.account_id || 1) : (body.account_id ? Number(body.account_id) : null);

  await c.env.DB.prepare(
    `UPDATE sales SET
       memo_no = ?, customer_id = ?, customer_name = ?, customer_phone = ?,
       customer_address = ?, reference = ?, referrer_id = ?, date = ?, subtotal = ?, item_discount = ?,
       less_commission = ?, delivery_cost = ?, net_total = ?, previous_balance = ?,
       total_receivable = ?, paid_amount = ?, closing_balance = ?, total_profit = ?,
       account_id = ?, notes = ?
     WHERE id = ?`
  )
    .bind(
      memoNo, body.customer_id || null, resolvedCustomerName,
      (body.customer_phone ?? '').trim(), (body.customer_address ?? '').trim(),
      (body.reference ?? '').trim(), body.referrer_id ? Number(body.referrer_id) : null,
      date, subtotal, itemDiscount, lessCommission,
      deliveryCost, netTotal, previousBalance, totalReceivable, paidAmount,
      closingBalance, 0, payAccountId, (body.notes ?? '').trim(), id
    )
    .run();

  for (const line of resolvedLines) {
    await c.env.DB.prepare(
      `INSERT INTO sale_items (sale_id, variant_id, qty, unit_price, discount_pct, cost_snapshot, line_total, line_profit, sell_unit)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(id, line.variant_id, line.qty, line.unit_price, line.discount_pct, 0, line.line_total, 0, line.sell_unit || 'Pcs')
      .run();
    await c.env.DB.prepare(
      "INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (?, ?, 'sale', ?, ?, 'sale', ?, ?)"
    )
      .bind(line.variant_id, date, -line.qty, 0, id, `Sale ${memoNo} (Edited)`)
      .run();
  }

  // 3. Replay chronological FIFO batches & COGS using historical prices as of sale date
  const affectedVariantIds = [
    ...oldItems.map((oi) => oi.variant_id),
    ...resolvedLines.map((l) => l.variant_id),
  ];
  const recalc = await recalculateVariants(c.env.DB, affectedVariantIds);
  await c.env.DB.prepare(
    `UPDATE sales
     SET total_profit = ROUND(COALESCE((SELECT SUM(line_profit) FROM sale_items WHERE sale_id = sales.id), 0) - less_commission, 2)
     WHERE id = ?`
  )
    .bind(id)
    .run();

  await capAllocationsForMemo(c.env.DB, 'sale', id, netTotal, paidAmount);

  const partyRecalc = await recalculatePartyLedger(
    c.env.DB,
    'customer',
    [old.customer_id, body.customer_id],
    id
  );

  if (paidAmount > 0 && payAccountId) {
    const todayStr = new Date().toISOString().slice(0, 10);
    const paidAtTs = date === todayStr ? new Date().toISOString().slice(0, 16).replace('T', ' ') : `${date} 12:00`;
    await c.env.DB.prepare(
      "INSERT INTO account_transactions (account_id, date, direction, category, amount, party_type, party_id, ref_type, ref_id, note, user_id) VALUES (?, ?, 'in', 'sale_payment', ?, 'customer', ?, 'sale', ?, ?, ?)"
    )
      .bind(payAccountId, date, paidAmount, body.customer_id || null, id, `Sale ${memoNo} (Edited)`, user.id)
      .run();
    if (body.customer_id) {
      await c.env.DB.prepare(
        "INSERT INTO party_payments (party_type, party_id, memo_type, memo_id, memo_no, payment_type, amount, account_id, paid_at, note) VALUES ('customer', ?, 'sale', ?, ?, 'cash_paid', ?, ?, ?, ?)"
      )
        .bind(
          body.customer_id,
          id,
          memoNo,
          paidAmount,
          payAccountId,
          paidAtTs,
          `Cash received on Sale ${memoNo}`
        )
        .run();
    }
  }

  await syncAccountBalances(c.env.DB);

  await logAudit(
    c.env.DB,
    user.id,
    'edit',
    'sales',
    id,
    JSON.stringify({
      memo_no: memoNo,
      date,
      affected_sales_count: recalc.affected_sales_count,
      profit_delta: recalc.profit_delta,
    })
  );
  triggerPortalShareAutoSync(c.env.DB, c.env, 'sale_memo', id, c.executionCtx);
  if (old.customer_id) triggerCustomerShareAutoSync(c.env.DB, c.env, old.customer_id, c.executionCtx);
  if (body.customer_id && body.customer_id !== old.customer_id) {
    triggerCustomerShareAutoSync(c.env.DB, c.env, body.customer_id, c.executionCtx);
  }

  return c.json({
    id,
    memo_no: memoNo,
    net_total: netTotal,
    previous_balance: previousBalance,
    closing_balance: closingBalance,
    recalc: {
      affected_sales_count: recalc.affected_sales_count,
      profit_delta: !hasPerm(user, 'view_profit') ? undefined : recalc.profit_delta,
    },
    party_recalc: partyRecalc,
  });
});

// Safe Cancel / Delete Sale Memo (requires edit_delete_records)
sales.delete('/:id', requirePerm('tab_sales_memo'), requirePerm('edit_delete_records'), async (c) => {
  const id = Number(c.req.param('id'));
  const user = c.get('user');
  let reason = '';
  try {
    const body = await c.req.json<{ reason?: string }>();
    reason = (body?.reason || '').trim();
  } catch {
    // optional body
  }

  const old = await c.env.DB.prepare('SELECT * FROM sales WHERE id = ?')
    .bind(id)
    .first<{
      id: number;
      memo_no: string;
      customer_id: number | null;
      customer_name: string;
      date: string;
      net_total: number;
      paid_amount: number;
    }>();
  if (!old) return c.json({ error: 'Sale memo not found' }, 404);

  try {
    await assertPeriodOpen(c.env.DB, old.date);
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Accounting period is locked' }, 400);
  }

  // Block deleting if later Khata payments or Sales Returns are linked to this memo
  const linked = await getLinkedPaymentsForMemo(c.env.DB, 'sale', id);
  if (linked.length > 0) {
    return c.json(
      {
        error: `Cannot delete Memo #${old.memo_no} because ${linked.length} later Khata receipt(s) are linked to it. Remove or unlink those payment(s) in Customers first.`,
      },
      400
    );
  }
  const linkedReturns = await c.env.DB.prepare(
    "SELECT COUNT(*) as c FROM returns WHERE return_type = 'sale_return' AND memo_id = ?"
  )
    .bind(id)
    .first<{ c: number }>()
    .catch(() => ({ c: 0 }));
  if (Number(linkedReturns?.c || 0) > 0) {
    return c.json(
      {
        error: `Cannot delete Memo #${old.memo_no} because ${linkedReturns!.c} Sales Return(s) are linked to it. Cancel the linked return(s) in Returns first.`,
      },
      400
    );
  }

  const { results: oldItems } = await c.env.DB.prepare('SELECT variant_id, qty FROM sale_items WHERE sale_id = ?')
    .bind(id)
    .all<{ variant_id: number; qty: number }>();

  // If this sale was closed from Daily Cash Counter, reopen those counter entries cleanly so they aren't orphaned
  try {
    await c.env.DB.prepare(
      "UPDATE daily_cash_counter SET status = 'open', closed_sale_id = NULL WHERE closed_sale_id = ?"
    )
      .bind(id)
      .run();
  } catch {
    // ignore if table not initialized
  }

  await c.env.DB.prepare("DELETE FROM stock_moves WHERE ref_type = 'sale' AND ref_id = ?").bind(id).run();
  await c.env.DB.prepare("DELETE FROM account_transactions WHERE ref_type = 'sale' AND ref_id = ?").bind(id).run();
  await c.env.DB.prepare("DELETE FROM party_payments WHERE memo_type = 'sale' AND memo_id = ? AND payment_type = 'cash_paid'").bind(id).run();
  await c.env.DB.prepare('DELETE FROM sale_items WHERE sale_id = ?').bind(id).run();
  await c.env.DB.prepare('DELETE FROM sales WHERE id = ?').bind(id).run();

  const affectedVariantIds = oldItems.map((oi) => oi.variant_id);
  if (affectedVariantIds.length > 0) {
    await recalculateVariants(c.env.DB, affectedVariantIds);
  }
  const partyRecalc = old.customer_id
    ? await recalculatePartyLedger(c.env.DB, 'customer', [old.customer_id])
    : { affected_later_memos_count: 0 };

  await syncAccountBalances(c.env.DB);
  await logAudit(
    c.env.DB,
    user.id,
    'delete',
    'sales',
    id,
    JSON.stringify({
      memo_no: old.memo_no,
      date: old.date,
      customer_name: old.customer_name,
      net_total: old.net_total,
      paid_amount: old.paid_amount,
      items_count: oldItems.length,
      reason,
    })
  );
  if (old.customer_id) {
    triggerCustomerShareAutoSync(c.env.DB, c.env, old.customer_id, c.executionCtx);
  }

  return c.json({ ok: true, deleted_memo_no: old.memo_no, party_recalc: partyRecalc });
});

export default sales;
