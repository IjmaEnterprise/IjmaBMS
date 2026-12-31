import { Hono } from 'hono';
import { authMiddleware, requireAnyPerm, requirePerm } from '../middleware/auth';
import { hasPerm, isAccountAllowed } from '../lib/permissions';
import { assertPeriodOpen } from '../lib/journal';
import { getPreviousDueForMemo, recalculatePartyLedger } from '../lib/partyLedger';
import { syncAccountBalances } from '../lib/cashflow';
import { logAudit } from '../lib/audit';
import {
  enableOrSyncCustomerShare,
  getCustomerShareStatus,
  regenerateCustomerShare,
  revokeCustomerShare,
  triggerCustomerShareAutoSync,
} from '../lib/customerShare';
import { triggerPortalShareAutoSync } from '../lib/portalShare';
import {
  buildSupplierCommissionTitle,
  ensureSupplierCommissionsTable,
  getEarnedDateForMonth,
} from '../lib/supplierCommissions';
import {
  autoAllocateFifo,
  computeMemoAllocationSummary,
  getAllocationsByPaymentForParty,
  getLaterPaidTotalsByMemo,
  getPartyOpenMemos,
  savePaymentAllocations,
  validateAllocations,
  type AllocationRequestItem,
  type ResolvedAllocation,
} from '../lib/paymentAllocations';
import type { AppVariables, Env } from '../types';

const parties = new Hono<{ Bindings: Env; Variables: AppVariables }>();
parties.use('*', authMiddleware);

let payIdemColEnsured = false;
async function ensurePartyPaymentIdemCol(db: D1Database) {
  if (payIdemColEnsured) return;
  try {
    const info = await db.prepare('PRAGMA table_info(party_payments)').all<{ name: string }>();
    const cols = new Set(info.results.map((r) => r.name));
    if (!cols.has('client_request_id')) {
      await db.prepare('ALTER TABLE party_payments ADD COLUMN client_request_id TEXT').run();
    }
    await db
      .prepare(
        'CREATE UNIQUE INDEX IF NOT EXISTS idx_party_payments_client_req ON party_payments(client_request_id) WHERE client_request_id IS NOT NULL'
      )
      .run();
    payIdemColEnsured = true;
  } catch {
    payIdemColEnsured = true;
  }
}

// Dynamic chronological Previous Due lookup for Sales & Purchase forms (New & Edit)
parties.get('/previous-due', requireAnyPerm('page_sales', 'page_purchases', 'tab_khata_customers', 'tab_khata_suppliers'), async (c) => {
  const user = c.get('user');
  const type = c.req.query('type');
  const partyId = Number(c.req.query('party_id') || 0);
  const date = (c.req.query('date') || new Date().toISOString().slice(0, 10)).slice(0, 10);
  const excludeIdRaw = c.req.query('exclude_id');
  const excludeMemoId = excludeIdRaw ? Number(excludeIdRaw) : null;

  if (type !== 'customer' && type !== 'supplier') {
    return c.json({ error: 'type must be customer or supplier' }, 400);
  }
  if (type === 'supplier' && !hasPerm(user, 'page_purchases') && !hasPerm(user, 'tab_khata_suppliers') && !hasPerm(user, 'tab_capital_sources')) {
    return c.json({ error: 'Forbidden' }, 403);
  }
  if (type === 'customer' && !hasPerm(user, 'page_sales') && !hasPerm(user, 'tab_khata_customers') && !hasPerm(user, 'page_returns')) {
    return c.json({ error: 'Forbidden' }, 403);
  }
  if (!partyId) {
    return c.json({ previous_due: 0, current_due: 0, date });
  }

  const res = await getPreviousDueForMemo(c.env.DB, {
    partyType: type,
    partyId,
    date,
    excludeMemoId,
  });
  return c.json({ ...res, date });
});

// --- Customers (Retailers) ---
parties.get('/customers', requireAnyPerm('tab_khata_customers', 'page_sales', 'page_returns'), async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT c.*,
       ROUND(
         COALESCE(c.opening_due, 0)
         + COALESCE((SELECT SUM(net_total - paid_amount) FROM sales WHERE customer_id = c.id), 0)
         - COALESCE((SELECT SUM(amount) FROM party_payments WHERE party_type = 'customer' AND party_id = c.id AND payment_type != 'cash_paid'), 0),
         2
       ) as current_due,
       COALESCE((SELECT COUNT(*) FROM sales WHERE customer_id = c.id), 0) as memos_count,
       ROUND(COALESCE((SELECT SUM(net_total) FROM sales WHERE customer_id = c.id), 0), 2) as total_billed,
       COALESCE((SELECT COUNT(*) FROM party_payments WHERE party_type = 'customer' AND party_id = c.id), 0) as payments_count,
       MAX(
         COALESCE((SELECT MAX(date) FROM sales WHERE customer_id = c.id), ''),
         COALESCE((SELECT MAX(substr(paid_at, 1, 10)) FROM party_payments WHERE party_type = 'customer' AND party_id = c.id), '')
       ) as last_tx_date
     FROM customers c
     ORDER BY c.id DESC`
  ).all();
  return c.json({ items: results });
});

parties.post('/customers', requireAnyPerm('tab_khata_customers', 'page_sales'), async (c) => {
  const user = c.get('user');
  const body = await c.req.json<{
    name: string;
    shop?: string;
    phone?: string;
    address?: string;
    route?: string;
    point?: string;
    opening_due?: number;
  }>();
  const cleanName = (body.name || '').trim();
  if (!cleanName) return c.json({ error: 'name is required' }, 400);

  const due = Number(body.opening_due ?? 0);
  if (!Number.isFinite(due)) return c.json({ error: 'Invalid opening_due amount' }, 400);

  const res = await c.env.DB.prepare(
    `INSERT INTO customers (name, shop, phone, address, route, point, opening_due, current_due)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      cleanName,
      (body.shop ?? '').trim(),
      (body.phone ?? '').trim(),
      (body.address ?? '').trim(),
      (body.route ?? '').trim(),
      (body.point ?? '').trim(),
      due,
      due
    )
    .run();

  const newId = Number(res.meta.last_row_id);
  await logAudit(c.env.DB, user.id, 'create', 'customers', newId, JSON.stringify({ name: cleanName, opening_due: due }));
  return c.json({ id: newId }, 201);
});

parties.patch('/customers/:id', requirePerm('tab_khata_customers'), async (c) => {
  const user = c.get('user');
  const id = Number(c.req.param('id'));
  const existing = await c.env.DB.prepare('SELECT id, name, opening_due FROM customers WHERE id = ?')
    .bind(id)
    .first<{ id: number; name: string; opening_due: number }>();
  if (!existing) return c.json({ error: 'Customer not found' }, 404);

  const body = await c.req.json<{
    name?: string;
    shop?: string;
    phone?: string;
    address?: string;
    route?: string;
    point?: string;
    opening_due?: number;
  }>();

  if (body.name !== undefined && !body.name.trim()) {
    return c.json({ error: 'Customer name cannot be empty' }, 400);
  }
  const nextOpening = body.opening_due !== undefined ? Number(body.opening_due) : null;
  if (nextOpening !== null && !Number.isFinite(nextOpening)) {
    return c.json({ error: 'Invalid opening_due amount' }, 400);
  }

  await c.env.DB.prepare(
    `UPDATE customers
     SET name = COALESCE(?, name),
         shop = COALESCE(?, shop),
         phone = COALESCE(?, phone),
         address = COALESCE(?, address),
         route = COALESCE(?, route),
         point = COALESCE(?, point),
         opening_due = COALESCE(?, opening_due)
     WHERE id = ?`
  )
    .bind(
      body.name !== undefined ? body.name.trim() : null,
      body.shop !== undefined ? body.shop.trim() : null,
      body.phone !== undefined ? body.phone.trim() : null,
      body.address !== undefined ? body.address.trim() : null,
      body.route !== undefined ? body.route.trim() : null,
      body.point !== undefined ? body.point.trim() : null,
      nextOpening,
      id
    )
    .run();

  if (body.name?.trim()) {
    await c.env.DB.prepare('UPDATE sales SET customer_name = ? WHERE customer_id = ?')
      .bind(body.name.trim(), id)
      .run();
  }
  if (nextOpening !== null && Math.abs(nextOpening - Number(existing.opening_due || 0)) >= 0.005) {
    await recalculatePartyLedger(c.env.DB, 'customer', [id]);
  }
  await logAudit(c.env.DB, user.id, 'edit', 'customers', id, JSON.stringify(body));
  triggerCustomerShareAutoSync(c.env.DB, c.env, id, c.executionCtx);

  return c.json({ ok: true });
});

// --- Suppliers ---
parties.get('/suppliers', requireAnyPerm('tab_khata_suppliers', 'page_purchases', 'tab_capital_sources'), async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT s.*,
       ROUND(
         COALESCE(s.opening_due, 0)
         + COALESCE((SELECT SUM(final_payable - paid_amount) FROM purchases WHERE supplier_id = s.id), 0)
         - COALESCE((SELECT SUM(amount) FROM party_payments WHERE party_type = 'supplier' AND party_id = s.id AND payment_type != 'cash_paid'), 0),
         2
       ) as current_due,
       COALESCE((SELECT COUNT(*) FROM purchases WHERE supplier_id = s.id), 0) as memos_count,
       ROUND(COALESCE((SELECT SUM(final_payable) FROM purchases WHERE supplier_id = s.id), 0), 2) as total_billed,
       COALESCE((SELECT COUNT(*) FROM party_payments WHERE party_type = 'supplier' AND party_id = s.id), 0) as payments_count,
       MAX(
         COALESCE((SELECT MAX(date) FROM purchases WHERE supplier_id = s.id), ''),
         COALESCE((SELECT MAX(substr(paid_at, 1, 10)) FROM party_payments WHERE party_type = 'supplier' AND party_id = s.id), '')
       ) as last_tx_date
     FROM suppliers s
     ORDER BY s.id DESC`
  ).all();
  return c.json({ items: results });
});

parties.post('/suppliers', requireAnyPerm('tab_khata_suppliers', 'page_purchases'), async (c) => {
  const user = c.get('user');
  const body = await c.req.json<{
    name: string;
    shop?: string;
    phone?: string;
    address?: string;
    opening_due?: number;
  }>();
  const cleanName = (body.name || '').trim();
  if (!cleanName) return c.json({ error: 'name is required' }, 400);

  const due = Number(body.opening_due ?? 0);
  if (!Number.isFinite(due)) return c.json({ error: 'Invalid opening_due amount' }, 400);

  const res = await c.env.DB.prepare(
    `INSERT INTO suppliers (name, shop, phone, address, opening_due, current_due)
     VALUES (?, ?, ?, ?, ?, ?)`
  )
    .bind(
      cleanName,
      (body.shop ?? '').trim(),
      (body.phone ?? '').trim(),
      (body.address ?? '').trim(),
      due,
      due
    )
    .run();

  const newId = Number(res.meta.last_row_id);
  await logAudit(c.env.DB, user.id, 'create', 'suppliers', newId, JSON.stringify({ name: cleanName, opening_due: due }));
  return c.json({ id: newId }, 201);
});

parties.patch('/suppliers/:id', requirePerm('tab_khata_suppliers'), async (c) => {
  const user = c.get('user');
  const id = Number(c.req.param('id'));
  const existing = await c.env.DB.prepare('SELECT id, name, opening_due FROM suppliers WHERE id = ?')
    .bind(id)
    .first<{ id: number; name: string; opening_due: number }>();
  if (!existing) return c.json({ error: 'Supplier not found' }, 404);

  const body = await c.req.json<{
    name?: string;
    shop?: string;
    phone?: string;
    address?: string;
    opening_due?: number;
  }>();

  if (body.name !== undefined && !body.name.trim()) {
    return c.json({ error: 'Supplier name cannot be empty' }, 400);
  }
  const nextOpening = body.opening_due !== undefined ? Number(body.opening_due) : null;
  if (nextOpening !== null && !Number.isFinite(nextOpening)) {
    return c.json({ error: 'Invalid opening_due amount' }, 400);
  }

  await c.env.DB.prepare(
    `UPDATE suppliers
     SET name = COALESCE(?, name),
         shop = COALESCE(?, shop),
         phone = COALESCE(?, phone),
         address = COALESCE(?, address),
         opening_due = COALESCE(?, opening_due)
     WHERE id = ?`
  )
    .bind(
      body.name !== undefined ? body.name.trim() : null,
      body.shop !== undefined ? body.shop.trim() : null,
      body.phone !== undefined ? body.phone.trim() : null,
      body.address !== undefined ? body.address.trim() : null,
      nextOpening,
      id
    )
    .run();

  if (body.name?.trim()) {
    await c.env.DB.prepare('UPDATE purchases SET supplier_name = ? WHERE supplier_id = ?')
      .bind(body.name.trim(), id)
      .run();
  }
  if (nextOpening !== null && Math.abs(nextOpening - Number(existing.opening_due || 0)) >= 0.005) {
    await recalculatePartyLedger(c.env.DB, 'supplier', [id]);
  }
  await logAudit(c.env.DB, user.id, 'edit', 'suppliers', id, JSON.stringify(body));
  triggerPortalShareAutoSync(c.env.DB, c.env, 'supplier', id, c.executionCtx);

  return c.json({ ok: true });
});

// Admin-only Safe Delete for Customers / Suppliers (ONLY allowed when 0 memos, 0 payments, 0 returns & ৳0 opening due)
parties.delete('/:type/:id', requirePerm('edit_delete_records'), async (c) => {
  const user = c.get('user');
  const rawType = c.req.param('type');
  const type = rawType === 'suppliers' || rawType === 'supplier' ? 'supplier' : rawType === 'customers' || rawType === 'customer' ? 'customer' : null;
  const id = Number(c.req.param('id'));
  if (!type || !id) return c.json({ error: 'Invalid party type or id' }, 400);

  const table = type === 'supplier' ? 'suppliers' : 'customers';
  const existing = await c.env.DB.prepare(`SELECT id, name, opening_due FROM ${table} WHERE id = ?`)
    .bind(id)
    .first<{ id: number; name: string; opening_due: number }>();
  if (!existing) return c.json({ error: 'Party not found' }, 404);

  const [memoC, payC, retC] = await Promise.all([
    type === 'supplier'
      ? c.env.DB.prepare('SELECT COUNT(*) as c FROM purchases WHERE supplier_id = ?').bind(id).first<{ c: number }>()
      : c.env.DB.prepare('SELECT COUNT(*) as c FROM sales WHERE customer_id = ?').bind(id).first<{ c: number }>(),
    c.env.DB.prepare('SELECT COUNT(*) as c FROM party_payments WHERE party_type = ? AND party_id = ?')
      .bind(type, id)
      .first<{ c: number }>(),
    c.env.DB.prepare('SELECT COUNT(*) as c FROM returns WHERE return_type = ? AND party_id = ?')
      .bind(type === 'supplier' ? 'purchase_return' : 'sale_return', id)
      .first<{ c: number }>()
      .catch(() => ({ c: 0 })),
  ]);

  const memosCnt = Number(memoC?.c || 0);
  const paysCnt = Number(payC?.c || 0);
  const retsCnt = Number(retC?.c || 0);
  if (memosCnt > 0 || paysCnt > 0 || retsCnt > 0 || Math.abs(Number(existing.opening_due || 0)) > 0.005) {
    const parts: string[] = [];
    if (memosCnt > 0) parts.push(`${memosCnt} memo${memosCnt > 1 ? 's' : ''}`);
    if (paysCnt > 0) parts.push(`${paysCnt} payment${paysCnt > 1 ? 's' : ''}`);
    if (retsCnt > 0) parts.push(`${retsCnt} return${retsCnt > 1 ? 's' : ''}`);
    if (Math.abs(Number(existing.opening_due || 0)) > 0.005) parts.push(`non-zero opening balance`);
    return c.json(
      { error: `Cannot delete "${existing.name}" because they have transaction history (${parts.join(', ')}).` },
      400
    );
  }

  await c.env.DB.prepare(`DELETE FROM ${table} WHERE id = ?`).bind(id).run();
  await logAudit(c.env.DB, user.id, 'delete', table, id, JSON.stringify(existing));
  return c.json({ ok: true, deleted: true });
});

// --- Party Payments & Advance History (with Bill-by-Bill Payment Allocations) ---
parties.get('/:type/:id/payments', async (c) => {
  const user = c.get('user');
  const type = c.req.param('type');
  const id = Number(c.req.param('id'));
  if (type !== 'supplier' && type !== 'customer') {
    return c.json({ error: 'Invalid party type' }, 400);
  }
  if (type === 'supplier' && !hasPerm(user, 'tab_khata_suppliers') && !hasPerm(user, 'page_purchases') && !hasPerm(user, 'tab_capital_sources')) {
    return c.json({ error: 'Forbidden' }, 403);
  }
  if (type === 'customer' && !hasPerm(user, 'tab_khata_customers') && !hasPerm(user, 'page_sales') && !hasPerm(user, 'page_returns')) {
    return c.json({ error: 'Forbidden' }, 403);
  }
  const memoType = type === 'supplier' ? 'purchase' : 'sale';
  const hideProfit = !hasPerm(user, 'view_profit');
  const partyTable = type === 'supplier' ? 'suppliers' : 'customers';
  const retType = type === 'supplier' ? 'purchase_return' : 'sale_return';

  const [partyRow, payRes, memoRes, retRow, allocByPay, laterByMemo] = await Promise.all([
    c.env.DB.prepare(`SELECT * FROM ${partyTable} WHERE id = ?`)
      .bind(id)
      .first<Record<string, unknown>>(),
    c.env.DB.prepare(
      `SELECT pp.*, a.name as account_name
       FROM party_payments pp
       LEFT JOIN accounts a ON a.id = pp.account_id
       WHERE pp.party_type = ? AND pp.party_id = ?
       ORDER BY pp.paid_at DESC, pp.id DESC`
    )
      .bind(type, id)
      .all<Record<string, unknown>>(),
    type === 'supplier'
      ? c.env.DB.prepare(
          `SELECT id, memo_no, date, final_payable as total_amount, paid_amount, due_amount
           FROM purchases WHERE supplier_id = ? ORDER BY date DESC, id DESC`
        )
          .bind(id)
          .all<Record<string, unknown>>()
      : c.env.DB.prepare(
          `SELECT id, memo_no, date, net_total as total_amount, paid_amount, closing_balance as due_amount,
                  COALESCE(total_profit, 0) as total_profit
           FROM sales WHERE customer_id = ? ORDER BY date DESC, id DESC`
        )
          .bind(id)
          .all<Record<string, unknown>>(),
    c.env.DB.prepare(
      `SELECT COALESCE(SUM(r.total_amount), 0) as ret_total,
              COALESCE(SUM(r.total_amount - r.qty * COALESCE(NULLIF(v.cost_wac, 0), v.last_purchase_cost, r.unit_price, 0)), 0) as ret_profit,
              COUNT(*) as ret_count
       FROM returns r
       LEFT JOIN variants v ON v.id = r.variant_id
       WHERE r.return_type = ? AND r.party_id = ?`
    )
      .bind(retType, id)
      .first<{ ret_total: number; ret_profit: number; ret_count: number }>()
      .catch(() => ({ ret_total: 0, ret_profit: 0, ret_count: 0 })),
    getAllocationsByPaymentForParty(c.env.DB, type, id),
    getLaterPaidTotalsByMemo(c.env.DB, memoType),
  ]);

  const enrichedPayments = payRes.results.map((p) => {
    const pid = Number(p.id);
    const amt = Number(p.amount || 0);
    const allocs = allocByPay.get(pid) || [];
    const isDay1OrReturn = p.payment_type === 'cash_paid' || p.memo_type === 'return' || p.memo_type === 'commission';
    const allocTotal = isDay1OrReturn
      ? amt
      : Math.round(allocs.reduce((s, a) => s + Number(a.amount || 0), 0) * 100) / 100;
    const unallocated = isDay1OrReturn
      ? 0
      : Math.max(0, Math.round((amt - allocTotal) * 100) / 100);
    return {
      ...p,
      allocations: allocs,
      allocated_total: allocTotal,
      unallocated_amount: unallocated,
    };
  });

  const enrichedMemos = memoRes.results.map((m) => {
    const mid = Number(m.id);
    const bill = Number(m.total_amount || 0);
    const day1 = Number(m.paid_amount || 0);
    const later = laterByMemo.get(mid) || 0;
    const summary = computeMemoAllocationSummary(bill, day1, later);
    const out: Record<string, unknown> = {
      ...m,
      paid_at_memo: summary.paid_at_memo,
      later_paid: summary.later_paid,
      total_paid: summary.total_paid,
      bill_due: summary.bill_due,
      due_amount: summary.bill_due,
      payment_status: summary.payment_status,
    };
    if (hideProfit || type === 'supplier') {
      delete out.total_profit;
    } else {
      out.total_profit = Math.round(Number(m.total_profit || 0) * 100) / 100;
    }
    return out;
  });

  // Compute authoritative executive summary for top KPI cards
  const openingDue = Math.round(Number(partyRow?.opening_due || 0) * 100) / 100;
  const totalBilled = Math.round(memoRes.results.reduce((s, m) => s + Number(m.total_amount || 0), 0) * 100) / 100;
  const memoDay1Paid = Math.round(memoRes.results.reduce((s, m) => s + Number(m.paid_amount || 0), 0) * 100) / 100;
  const standalonePaid = Math.round(
    payRes.results
      .filter((p) => p.payment_type !== 'cash_paid')
      .reduce((s, p) => s + Number(p.amount || 0), 0) * 100
  ) / 100;
  const totalPaid = Math.round((memoDay1Paid + standalonePaid) * 100) / 100;
  const currentDue = Math.round((openingDue + totalBilled - totalPaid) * 100) / 100;
  const advanceAmount = currentDue < -0.005 ? Math.round(Math.abs(currentDue) * 100) / 100 : 0;
  const returnsTotal = Math.round(Number(retRow?.ret_total || 0) * 100) / 100;
  const returnsCount = Number(retRow?.ret_count || 0);
  const unpaidMemoCount = enrichedMemos.filter((m) => Number(m.bill_due || 0) > 0.005).length;

  const grossSalesProfit =
    type === 'customer' && !hideProfit
      ? memoRes.results.reduce((s, m) => s + Number(m.total_profit || 0), 0)
      : null;
  const netProfit =
    grossSalesProfit !== null
      ? Math.round((grossSalesProfit - Number(retRow?.ret_profit || 0)) * 100) / 100
      : null;
  const netSalesForMargin = Math.max(0, totalBilled - returnsTotal);
  const profitMarginPct =
    netProfit !== null && netSalesForMargin > 0.005
      ? Math.round((netProfit / netSalesForMargin) * 1000) / 10
      : netProfit !== null
      ? 0
      : null;

  const commRow =
    type === 'supplier'
      ? await c.env.DB.prepare(
          'SELECT COALESCE(SUM(amount), 0) as total, COUNT(*) as cnt FROM supplier_commissions WHERE supplier_id = ?'
        )
          .bind(id)
          .first<{ total: number; cnt: number }>()
          .catch(() => ({ total: 0, cnt: 0 }))
      : { total: 0, cnt: 0 };

  return c.json({
    items: enrichedPayments,
    memos: enrichedMemos,
    summary: {
      opening_due: openingDue,
      total_billed: totalBilled,
      memo_paid: memoDay1Paid,
      due_paid: standalonePaid,
      total_paid: totalPaid,
      returns_total: returnsTotal,
      returns_count: returnsCount,
      total_commissions: type === 'supplier' ? Math.round(Number(commRow?.total || 0) * 100) / 100 : 0,
      commissions_count: type === 'supplier' ? Number(commRow?.cnt || 0) : 0,
      current_due: currentDue,
      advance_amount: advanceAmount,
      memo_count: enrichedMemos.length,
      unpaid_memo_count: unpaidMemoCount,
      payment_count: enrichedPayments.length,
      total_profit: netProfit,
      profit_margin_pct: profitMarginPct,
    },
  });
});

parties.post('/:type/:id/payments', requireAnyPerm('tab_khata_customers', 'tab_khata_suppliers', 'page_sales'), async (c) => {
  await ensurePartyPaymentIdemCol(c.env.DB);
  const user = c.get('user');
  const type = c.req.param('type');
  const id = Number(c.req.param('id'));
  if (type !== 'supplier' && type !== 'customer') {
    return c.json({ error: 'Invalid party type' }, 400);
  }
  if (type === 'supplier' && !hasPerm(user, 'tab_khata_suppliers')) {
    return c.json({ error: 'Forbidden' }, 403);
  }

  const body = await c.req.json<{
    client_request_id?: string;
    amount: number;
    account_id?: number;
    paid_at?: string;
    payment_type?: string;
    memo_type?: string | null;
    memo_id?: number | null;
    memo_no?: string | null;
    allocations?: AllocationRequestItem[];
    auto_fifo?: boolean;
    note?: string;
  }>();

  // Idempotency guard: prevent duplicate payments on double-click or network retry
  const clientReqId = (body.client_request_id || '').trim() || null;
  if (clientReqId) {
    const dup = await c.env.DB.prepare('SELECT id, amount FROM party_payments WHERE client_request_id = ?')
      .bind(clientReqId)
      .first<{ id: number; amount: number }>();
    if (dup) {
      return c.json({ id: dup.id, amount: dup.amount, deduplicated: true, allocations: [] }, 200);
    }
  }

  const amount = Math.round(Number(body.amount || 0) * 100) / 100;
  if (!Number.isFinite(amount) || amount <= 0) return c.json({ error: 'Amount must be > 0' }, 400);

  // Verify party & account actually exist
  const partyRow = await c.env.DB.prepare(
    `SELECT id, name FROM ${type === 'supplier' ? 'suppliers' : 'customers'} WHERE id = ?`
  )
    .bind(id)
    .first<{ id: number; name: string }>();
  if (!partyRow) return c.json({ error: `${type === 'supplier' ? 'Supplier' : 'Customer'} not found` }, 404);

  const accountId = Number(body.account_id || 1);
  if (!isAccountAllowed(user, accountId)) {
    return c.json({ error: 'Forbidden: you do not have access to the selected payment account' }, 403);
  }
  const accRow = await c.env.DB.prepare('SELECT id FROM accounts WHERE id = ?').bind(accountId).first<{ id: number }>();
  if (!accRow) return c.json({ error: 'Selected account not found' }, 400);

  const paidAt = (body.paid_at || new Date().toISOString().slice(0, 16)).replace('T', ' ');
  const paymentType = body.payment_type || 'due_payment';

  try {
    await assertPeriodOpen(c.env.DB, paidAt.slice(0, 10));
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Accounting period is locked' }, 400);
  }

  // Validate requested bill-by-bill allocations BEFORE writing any payment row
  let resolvedAllocs: ResolvedAllocation[] = [];
  let allocatedTotal = 0;
  let unallocatedAmount = amount;
  try {
    const hasExplicit = Array.isArray(body.allocations) && body.allocations.length > 0;
    const hasSingleMemo = !hasExplicit && body.memo_id && Number(body.memo_id) > 0;
    if (body.auto_fifo || hasExplicit || hasSingleMemo) {
      const openMemos = await getPartyOpenMemos(c.env.DB, type, id);
      if (body.auto_fifo) {
        const res = autoAllocateFifo(amount, openMemos);
        resolvedAllocs = res.allocations;
        allocatedTotal = res.allocated_total;
        unallocatedAmount = res.unallocated_amount;
      } else {
        const reqList: AllocationRequestItem[] = hasExplicit
          ? body.allocations!
          : [{ memo_id: Number(body.memo_id), amount }];
        const res = validateAllocations(amount, reqList, openMemos);
        resolvedAllocs = res.allocations;
        allocatedTotal = res.allocated_total;
        unallocatedAmount = res.unallocated_amount;
      }
    }
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Invalid memo allocation' }, 400);
  }

  const memoType = type === 'supplier' ? 'purchase' : 'sale';
  const summaryMemoType = resolvedAllocs.length > 0 ? memoType : (body.memo_type ?? null);
  const summaryMemoId = resolvedAllocs.length === 1 ? resolvedAllocs[0].memo_id : null;
  const summaryMemoNo =
    resolvedAllocs.length > 0
      ? resolvedAllocs.map((a) => a.memo_no).join(', ')
      : (body.memo_no ?? null);

  const res = await c.env.DB.prepare(
    `INSERT INTO party_payments
       (party_type, party_id, memo_type, memo_id, memo_no, payment_type, amount, account_id, paid_at, note, client_request_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      type,
      id,
      summaryMemoType,
      summaryMemoId,
      summaryMemoNo,
      paymentType,
      amount,
      accountId,
      paidAt,
      (body.note ?? '').trim(),
      clientReqId
    )
    .run();

  const paymentId = Number(res.meta.last_row_id);
  if (resolvedAllocs.length > 0) {
    await savePaymentAllocations(c.env.DB, {
      paymentId,
      partyType: type,
      allocations: resolvedAllocs,
    });
  }

  // Chronologically replay party ledger AND sync live account balances from cashflow (single source of truth!)
  await recalculatePartyLedger(c.env.DB, type, [id]);
  await syncAccountBalances(c.env.DB);
  await logAudit(
    c.env.DB,
    user.id,
    'create',
    'party_payments',
    paymentId,
    JSON.stringify({ party_type: type, party_id: id, party_name: partyRow.name, amount, account_id: accountId, paid_at: paidAt, allocations: resolvedAllocs })
  );
  if (type === 'customer') {
    triggerCustomerShareAutoSync(c.env.DB, c.env, id, c.executionCtx);
    for (const a of resolvedAllocs) {
      triggerPortalShareAutoSync(c.env.DB, c.env, 'sale_memo', a.memo_id, c.executionCtx);
    }
  } else {
    triggerPortalShareAutoSync(c.env.DB, c.env, 'supplier', id, c.executionCtx);
    for (const a of resolvedAllocs) {
      triggerPortalShareAutoSync(c.env.DB, c.env, 'purchase_memo', a.memo_id, c.executionCtx);
    }
  }

  return c.json(
    {
      id: paymentId,
      allocations: resolvedAllocs,
      allocated_total: allocatedTotal,
      unallocated_amount: unallocatedAmount,
    },
    201
  );
});

// Admin-only Safe Reverse / Delete a Standalone Khata Payment (replays Party Ledger + Cash Book cleanly!)
parties.delete('/:type/:id/payments/:payId', requirePerm('edit_delete_records'), async (c) => {
  const user = c.get('user');
  const type = c.req.param('type');
  const id = Number(c.req.param('id'));
  const payId = Number(c.req.param('payId'));
  if (type !== 'supplier' && type !== 'customer') {
    return c.json({ error: 'Invalid party type' }, 400);
  }
  let reason = '';
  try {
    const b = await c.req.json<{ reason?: string }>();
    reason = (b?.reason || '').trim();
  } catch {
    // optional body
  }

  const pay = await c.env.DB.prepare(
    'SELECT * FROM party_payments WHERE id = ? AND party_type = ? AND party_id = ?'
  )
    .bind(payId, type, id)
    .first<{
      id: number;
      amount: number;
      payment_type: string;
      memo_type: string | null;
      account_id: number;
      paid_at: string;
      note: string;
    }>();
  if (!pay) return c.json({ error: 'Payment not found' }, 404);
  if (pay.payment_type === 'cash_paid' || pay.memo_type === 'return' || pay.memo_type === 'commission') {
    return c.json(
      { error: 'Day-1 memo cash, returns, and commission credits cannot be deleted here. Manage them from their original section.' },
      400
    );
  }

  const payDate = String(pay.paid_at || '').slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(payDate)) {
    try {
      await assertPeriodOpen(c.env.DB, payDate);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : 'Accounting period is locked' }, 400);
    }
  }

  const oldAllocs = await c.env.DB.prepare('SELECT memo_id FROM payment_allocations WHERE payment_id = ?')
    .bind(payId)
    .all<{ memo_id: number }>()
    .catch(() => ({ results: [] as Array<{ memo_id: number }> }));

  await c.env.DB.batch([
    c.env.DB.prepare('DELETE FROM payment_allocations WHERE payment_id = ?').bind(payId),
    c.env.DB.prepare('DELETE FROM party_payments WHERE id = ?').bind(payId),
  ]);

  await recalculatePartyLedger(c.env.DB, type, [id]);
  await syncAccountBalances(c.env.DB);
  await logAudit(
    c.env.DB,
    user.id,
    'delete',
    'party_payments',
    payId,
    JSON.stringify({ party_type: type, party_id: id, amount: pay.amount, paid_at: pay.paid_at, note: pay.note, reason })
  );
  if (type === 'customer') {
    triggerCustomerShareAutoSync(c.env.DB, c.env, id, c.executionCtx);
    for (const a of oldAllocs.results) {
      triggerPortalShareAutoSync(c.env.DB, c.env, 'sale_memo', a.memo_id, c.executionCtx);
    }
  } else {
    triggerPortalShareAutoSync(c.env.DB, c.env, 'supplier', id, c.executionCtx);
    for (const a of oldAllocs.results) {
      triggerPortalShareAutoSync(c.env.DB, c.env, 'purchase_memo', a.memo_id, c.executionCtx);
    }
  }

  return c.json({ ok: true, deleted_payment_id: payId });
});

// Retroactively assign or update memo allocations on an existing standalone payment (ZERO impact on Cash Book or total due!)
parties.post('/:type/:id/payments/:payId/allocate', requireAnyPerm('tab_khata_customers', 'tab_khata_suppliers'), async (c) => {
  const user = c.get('user');
  const type = c.req.param('type');
  const id = Number(c.req.param('id'));
  const payId = Number(c.req.param('payId'));
  if (type !== 'supplier' && type !== 'customer') {
    return c.json({ error: 'Invalid party type' }, 400);
  }

  const pay = await c.env.DB.prepare(
    'SELECT id, amount, payment_type, memo_type FROM party_payments WHERE id = ? AND party_type = ? AND party_id = ?'
  )
    .bind(payId, type, id)
    .first<{ id: number; amount: number; payment_type: string; memo_type: string | null }>();

  if (!pay) return c.json({ error: 'Payment not found' }, 404);
  if (pay.payment_type === 'cash_paid' || pay.memo_type === 'return' || pay.memo_type === 'commission') {
    return c.json({ error: 'Cannot re-allocate Day-1 memo cash, return adjustments, or commission credits' }, 400);
  }

  const body = await c.req.json<{
    allocations?: AllocationRequestItem[];
    auto_fifo?: boolean;
  }>();

  try {
    const openMemos = await getPartyOpenMemos(c.env.DB, type, id, payId);
    const resolved = body.auto_fifo
      ? autoAllocateFifo(Number(pay.amount), openMemos)
      : validateAllocations(Number(pay.amount), body.allocations || [], openMemos);

    const prevAllocs = await c.env.DB.prepare('SELECT memo_id FROM payment_allocations WHERE payment_id = ?')
      .bind(payId)
      .all<{ memo_id: number }>()
      .catch(() => ({ results: [] as Array<{ memo_id: number }> }));

    await savePaymentAllocations(c.env.DB, {
      paymentId: payId,
      partyType: type,
      allocations: resolved.allocations,
    });
    await logAudit(
      c.env.DB,
      user.id,
      'allocate',
      'party_payments',
      payId,
      JSON.stringify({ party_type: type, party_id: id, allocations: resolved.allocations })
    );
    const affectedMemoIds = new Set<number>([
      ...prevAllocs.results.map((r) => Number(r.memo_id)),
      ...resolved.allocations.map((a) => Number(a.memo_id)),
    ]);
    if (type === 'customer') {
      triggerCustomerShareAutoSync(c.env.DB, c.env, id, c.executionCtx);
      for (const mid of affectedMemoIds) {
        triggerPortalShareAutoSync(c.env.DB, c.env, 'sale_memo', mid, c.executionCtx);
      }
    } else {
      triggerPortalShareAutoSync(c.env.DB, c.env, 'supplier', id, c.executionCtx);
      for (const mid of affectedMemoIds) {
        triggerPortalShareAutoSync(c.env.DB, c.env, 'purchase_memo', mid, c.executionCtx);
      }
    }

    return c.json({
      ok: true,
      payment_id: payId,
      allocations: resolved.allocations,
      allocated_total: resolved.allocated_total,
      unallocated_amount: resolved.unallocated_amount,
    });
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Allocation failed' }, 400);
  }
});

// --- Post-Month Supplier Commissions / Target Rebates ---
parties.get('/supplier/:id/commissions', requireAnyPerm('tab_khata_suppliers', 'page_purchases'), async (c) => {
  await ensureSupplierCommissionsTable(c.env.DB);
  const id = Number(c.req.param('id'));
  if (!id) return c.json({ error: 'Invalid supplier id' }, 400);
  const user = c.get('user');
  const hideProfit = !hasPerm(user, 'view_profit');

  const { results } = await c.env.DB.prepare(
    `SELECT sc.*, COALESCE(a.name, '') as account_name, COALESCE(s.name, 'Supplier') as supplier_name
     FROM supplier_commissions sc
     LEFT JOIN accounts a ON a.id = sc.account_id
     LEFT JOIN suppliers s ON s.id = sc.supplier_id
     WHERE sc.supplier_id = ?
     ORDER BY sc.target_month DESC, sc.date DESC, sc.id DESC`
  )
    .bind(id)
    .all<Record<string, unknown>>();

  const total = Math.round(results.reduce((s, r) => s + Number(r.amount || 0), 0) * 100) / 100;
  return c.json({
    items: hideProfit ? results.map((r) => ({ ...r, amount: 0 })) : results,
    total: hideProfit ? 0 : total,
  });
});

parties.post('/supplier/:id/commissions', requirePerm('tab_khata_suppliers'), async (c) => {
  await ensureSupplierCommissionsTable(c.env.DB);
  const user = c.get('user');
  const supplierId = Number(c.req.param('id'));
  if (!supplierId) return c.json({ error: 'Invalid supplier id' }, 400);

  const supplier = await c.env.DB.prepare('SELECT id, name FROM suppliers WHERE id = ?')
    .bind(supplierId)
    .first<{ id: number; name: string }>();
  if (!supplier) return c.json({ error: 'Supplier not found' }, 404);

  const body = await c.req.json<{
    client_request_id?: string;
    date?: string;
    target_month: string;
    memo_ids?: number[];
    amount: number;
    settlement_mode: 'due_adjust' | 'cash_received';
    account_id?: number | null;
    note?: string;
  }>();

  const clientReqId = (body.client_request_id || '').trim().slice(0, 80) || null;
  if (clientReqId) {
    const dup = await c.env.DB.prepare('SELECT id, title, amount FROM supplier_commissions WHERE client_request_id = ?')
      .bind(clientReqId)
      .first<{ id: number; title: string; amount: number }>();
    if (dup) return c.json({ ...dup, deduplicated: true }, 200);
  }

  const amount = Math.round(Number(body.amount || 0) * 100) / 100;
  if (!Number.isFinite(amount) || amount <= 0) {
    return c.json({ error: 'Commission amount must be greater than 0' }, 400);
  }

  const targetMonth = String(body.target_month || '').trim().slice(0, 7);
  if (!/^\d{4}-\d{2}$/.test(targetMonth)) {
    return c.json({ error: 'Target earned month must be YYYY-MM' }, 400);
  }

  const date = (body.date || new Date().toISOString().slice(0, 10)).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return c.json({ error: 'Invalid received date format (YYYY-MM-DD)' }, 400);
  }

  const settlementMode = body.settlement_mode === 'cash_received' ? 'cash_received' : 'due_adjust';
  const accountId = settlementMode === 'cash_received' ? Number(body.account_id || 1) : null;
  if (settlementMode === 'cash_received' && accountId) {
    if (!isAccountAllowed(user, accountId)) {
      return c.json({ error: 'Forbidden: you do not have access to the selected account' }, 403);
    }
    const acc = await c.env.DB.prepare('SELECT id FROM accounts WHERE id = ?').bind(accountId).first();
    if (!acc) return c.json({ error: 'Selected account not found' }, 400);
  }

  const earnedDate = getEarnedDateForMonth(targetMonth);
  try {
    await assertPeriodOpen(c.env.DB, date);
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Accounting period is locked' }, 400);
  }

  const reqMemoIds = Array.isArray(body.memo_ids)
    ? Array.from(new Set(body.memo_ids.map(Number).filter((n) => n > 0)))
    : [];
  let validMemoIds: number[] = [];
  let memoNosSummary = '';
  if (reqMemoIds.length > 0) {
    const ph = reqMemoIds.map(() => '?').join(', ');
    const { results: memoRows } = await c.env.DB.prepare(
      `SELECT id, memo_no FROM purchases WHERE supplier_id = ? AND id IN (${ph}) ORDER BY date ASC, id ASC`
    )
      .bind(supplierId, ...reqMemoIds)
      .all<{ id: number; memo_no: string }>();
    validMemoIds = memoRows.map((m) => Number(m.id));
    memoNosSummary = memoRows.map((m) => m.memo_no).join(', ');
  }

  const title = buildSupplierCommissionTitle(supplier.name, targetMonth, memoNosSummary);
  const note = (body.note || '').trim();

  let partyPaymentId: number | null = null;
  if (settlementMode === 'due_adjust') {
    const ppRes = await c.env.DB.prepare(
      `INSERT INTO party_payments
         (party_type, party_id, memo_type, memo_id, memo_no, payment_type, amount, account_id, paid_at, note)
       VALUES ('supplier', ?, 'commission', NULL, ?, 'due_payment', ?, NULL, ?, ?)`
    )
      .bind(
        supplierId,
        memoNosSummary ? `COM (${targetMonth}) · ${memoNosSummary}` : `COM (${targetMonth})`,
        amount,
        `${date} 12:00`,
        `${title}${note ? ` — ${note}` : ''}`
      )
      .run();
    partyPaymentId = Number(ppRes.meta.last_row_id);
  }

  const res = await c.env.DB.prepare(
    `INSERT INTO supplier_commissions
       (supplier_id, date, target_month, earned_date, title, memo_ids_json, memo_nos_summary,
        amount, settlement_mode, account_id, party_payment_id, note, user_id, client_request_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      supplierId,
      date,
      targetMonth,
      earnedDate,
      title,
      JSON.stringify(validMemoIds),
      memoNosSummary,
      amount,
      settlementMode,
      accountId,
      partyPaymentId,
      note,
      user.id,
      clientReqId
    )
    .run();

  const commId = Number(res.meta.last_row_id);
  if (settlementMode === 'due_adjust') {
    await recalculatePartyLedger(c.env.DB, 'supplier', [supplierId]);
  }
  await syncAccountBalances(c.env.DB);
  await logAudit(
    c.env.DB,
    user.id,
    'create',
    'supplier_commissions',
    commId,
    JSON.stringify({ supplier_id: supplierId, supplier_name: supplier.name, target_month: targetMonth, date, amount, settlement_mode: settlementMode, memo_nos_summary: memoNosSummary })
  );
  triggerPortalShareAutoSync(c.env.DB, c.env, 'supplier', supplierId, c.executionCtx);

  return c.json({ id: commId, title, amount, target_month: targetMonth, earned_date: earnedDate }, 201);
});

parties.delete('/supplier/:id/commissions/:commId', requirePerm('tab_khata_suppliers'), requirePerm('edit_delete_records'), async (c) => {
  await ensureSupplierCommissionsTable(c.env.DB);
  const user = c.get('user');
  const supplierId = Number(c.req.param('id'));
  const commId = Number(c.req.param('commId'));

  const row = await c.env.DB.prepare(
    'SELECT * FROM supplier_commissions WHERE id = ? AND supplier_id = ?'
  )
    .bind(commId, supplierId)
    .first<{ id: number; date: string; title: string; amount: number; settlement_mode: string; party_payment_id: number | null }>();
  if (!row) return c.json({ error: 'Commission record not found' }, 404);

  try {
    await assertPeriodOpen(c.env.DB, String(row.date || '').slice(0, 10));
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Accounting period is locked' }, 400);
  }

  const stmts = [c.env.DB.prepare('DELETE FROM supplier_commissions WHERE id = ?').bind(commId)];
  if (row.party_payment_id) {
    stmts.push(c.env.DB.prepare('DELETE FROM party_payments WHERE id = ?').bind(row.party_payment_id));
  }
  await c.env.DB.batch(stmts);

  if (row.settlement_mode === 'due_adjust') {
    await recalculatePartyLedger(c.env.DB, 'supplier', [supplierId]);
  }
  await syncAccountBalances(c.env.DB);
  await logAudit(c.env.DB, user.id, 'delete', 'supplier_commissions', commId, JSON.stringify(row));
  triggerPortalShareAutoSync(c.env.DB, c.env, 'supplier', supplierId, c.executionCtx);

  return c.json({ ok: true, deleted_id: commId });
});

// --- Isolated Cloudflare Customer Share Portal Controls ---
parties.get('/customer/:id/share', requirePerm('share_links'), async (c) => {
  const id = Number(c.req.param('id'));
  if (!id) return c.json({ error: 'Invalid customer id' }, 400);
  const exists = await c.env.DB.prepare('SELECT id FROM customers WHERE id = ?').bind(id).first();
  if (!exists) return c.json({ error: 'Customer not found' }, 404);
  const status = await getCustomerShareStatus(c.env.DB, c.env, id);
  return c.json(status);
});

parties.post('/customer/:id/share', requirePerm('share_links'), async (c) => {
  const user = c.get('user');
  const id = Number(c.req.param('id'));
  if (!id) return c.json({ error: 'Invalid customer id' }, 400);
  const exists = await c.env.DB.prepare('SELECT id, name FROM customers WHERE id = ?')
    .bind(id)
    .first<{ id: number; name: string }>();
  if (!exists) return c.json({ error: 'Customer not found' }, 404);
  const res = await enableOrSyncCustomerShare(c.env.DB, c.env, id);
  await logAudit(c.env.DB, user.id, 'share_sync', 'customer_share_links', id, JSON.stringify({ name: exists.name, sync_ok: res.sync_ok }));
  return c.json(res);
});

parties.post('/customer/:id/share/regenerate', requirePerm('share_links'), async (c) => {
  const user = c.get('user');
  const id = Number(c.req.param('id'));
  if (!id) return c.json({ error: 'Invalid customer id' }, 400);
  const exists = await c.env.DB.prepare('SELECT id, name FROM customers WHERE id = ?')
    .bind(id)
    .first<{ id: number; name: string }>();
  if (!exists) return c.json({ error: 'Customer not found' }, 404);
  const res = await regenerateCustomerShare(c.env.DB, c.env, id);
  await logAudit(c.env.DB, user.id, 'share_regenerate', 'customer_share_links', id, JSON.stringify({ name: exists.name, sync_ok: res.sync_ok }));
  return c.json(res);
});

parties.delete('/customer/:id/share', requirePerm('share_links'), async (c) => {
  const user = c.get('user');
  const id = Number(c.req.param('id'));
  if (!id) return c.json({ error: 'Invalid customer id' }, 400);
  const res = await revokeCustomerShare(c.env.DB, c.env, id);
  await logAudit(c.env.DB, user.id, 'share_revoke', 'customer_share_links', id, JSON.stringify({ revoke_warning: res.revoke_warning }));
  return c.json(res);
});

export default parties;
