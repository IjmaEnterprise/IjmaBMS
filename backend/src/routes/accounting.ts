import { Hono } from 'hono';
import { authMiddleware, requireAnyPerm, requirePerm } from '../middleware/auth';
import { hasPerm, isAccountAllowed } from '../lib/permissions';
import { postJournalEntry, reverseJournalEntry, toPaisa } from '../lib/journal';
import { getGojPerCoil, parseReturnUnitTag, toDisplaySaleItem } from '../lib/units';
import { computeForwardCashLedger } from '../lib/cashflow';
import { getCashBookData } from '../lib/cashBook';
import { ensureSupplierCommissionsTable, STOCK_VALUE_SQL } from '../lib/supplierCommissions';
import { ensureFreeGiftColumns } from '../lib/inventory';
import type { AppVariables, Env } from '../types';

const accounting = new Hono<{ Bindings: Env; Variables: AppVariables }>();
accounting.use('*', authMiddleware, requireAnyPerm('page_reports', 'page_cash', 'page_capital'));

accounting.get('/coa', async (c) => {
  const { results } = await c.env.DB.prepare('SELECT * FROM chart_of_accounts ORDER BY code ASC').all();
  return c.json({ accounts: results });
});

accounting.post('/coa', requirePerm('page_reports'), async (c) => {
  const b = await c.req.json<{ code: string; name: string; type: string; normal_balance: string; parent_id?: number }>();
  if (!b.code || !b.name || !b.type || !b.normal_balance) {
    return c.json({ error: 'code, name, type, and normal_balance are required' }, 400);
  }
  const res = await c.env.DB.prepare(
    'INSERT INTO chart_of_accounts (code, name, type, parent_id, normal_balance) VALUES (?, ?, ?, ?, ?)'
  )
    .bind(b.code.trim(), b.name.trim(), b.type, b.parent_id ?? null, b.normal_balance)
    .run();
  return c.json({ id: res.meta.last_row_id }, 201);
});

accounting.patch('/coa/:id', requirePerm('page_reports'), async (c) => {
  const id = Number(c.req.param('id'));
  const b = await c.req.json<{ name?: string; is_active?: number }>();
  await c.env.DB.prepare(
    'UPDATE chart_of_accounts SET name = COALESCE(?, name), is_active = COALESCE(?, is_active) WHERE id = ?'
  )
    .bind(b.name?.trim() ?? null, b.is_active ?? null, id)
    .run();
  return c.json({ ok: true });
});

accounting.get('/journals', async (c) => {
  const { from, to, voucher_type } = c.req.query();
  const where: string[] = [];
  const params: unknown[] = [];
  if (from) { where.push('date >= ?'); params.push(from); }
  if (to) { where.push('date <= ?'); params.push(to); }
  if (voucher_type) { where.push('voucher_type = ?'); params.push(voucher_type); }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const { results } = await c.env.DB.prepare(
    `SELECT * FROM journal_entries ${whereSql} ORDER BY date DESC, id DESC LIMIT 200`
  )
    .bind(...params)
    .all();
  return c.json({ journals: results });
});

accounting.get('/journals/:id', async (c) => {
  const id = Number(c.req.param('id'));
  const entry = await c.env.DB.prepare('SELECT * FROM journal_entries WHERE id = ?').bind(id).first();
  if (!entry) return c.json({ error: 'Journal entry not found' }, 404);
  const { results: lines } = await c.env.DB.prepare(
    `SELECT jl.*, coa.code, coa.name as account_name, coa.type as account_type
     FROM journal_lines jl
     JOIN chart_of_accounts coa ON coa.id = jl.account_id
     WHERE jl.journal_id = ?`
  )
    .bind(id)
    .all();
  return c.json({ entry, lines });
});

accounting.post('/journals', requirePerm('page_reports'), async (c) => {
  const user = c.get('user');
  const b = await c.req.json<{
    voucher_no?: string;
    date: string;
    voucher_type?: string;
    description?: string;
    lines: Array<{ account_id: number; dr: number; cr: number; note?: string }>;
  }>();

  try {
    const voucherNo = b.voucher_no?.trim() || `JV-${Date.now().toString().slice(-6)}`;
    const journalId = await postJournalEntry(c.env.DB, {
      voucher_no: voucherNo,
      date: b.date || new Date().toISOString().slice(0, 10),
      voucher_type: b.voucher_type || 'manual',
      description: b.description || '',
      created_by: user.id,
      lines: (b.lines || []).map((l) => ({
        account_id: Number(l.account_id),
        dr_paisa: toPaisa(l.dr || 0),
        cr_paisa: toPaisa(l.cr || 0),
        note: l.note || '',
      })),
    });
    return c.json({ id: journalId, voucher_no: voucherNo }, 201);
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Invalid journal entry' }, 400);
  }
});

accounting.post('/journals/:id/reverse', requirePerm('edit_delete_records'), async (c) => {
  const user = c.get('user');
  const id = Number(c.req.param('id'));
  const b = await c.req.json<{ reason?: string }>().catch(() => ({ reason: 'Manual reversal' }));
  try {
    const revId = await reverseJournalEntry(c.env.DB, id, user.id, b.reason || 'Manual reversal');
    return c.json({ ok: true, reversal_id: revId });
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Reversal failed' }, 400);
  }
});

accounting.get('/periods', async (c) => {
  const { results } = await c.env.DB.prepare('SELECT * FROM accounting_periods ORDER BY year_month DESC').all();
  return c.json({ periods: results });
});

accounting.post('/periods/lock', requirePerm('tab_settings_controls'), async (c) => {
  const user = c.get('user');
  const { year_month, status } = await c.req.json<{ year_month: string; status: 'open' | 'locked' }>();
  if (!year_month) return c.json({ error: 'year_month required (YYYY-MM)' }, 400);
  await c.env.DB.prepare(
    `INSERT INTO accounting_periods (year_month, status, locked_by, locked_at)
     VALUES (?, ?, ?, datetime('now'))
     ON CONFLICT(year_month) DO UPDATE SET status = excluded.status, locked_by = excluded.locked_by, locked_at = datetime('now')`
  )
    .bind(year_month, status === 'open' ? 'open' : 'locked', user.id)
    .run();
  return c.json({ ok: true });
});

accounting.get('/audit-logs', requireAnyPerm('tab_settings_controls', 'page_reports'), async (c) => {
  const { results } = await c.env.DB.prepare('SELECT * FROM audit_logs ORDER BY id DESC LIMIT 200').all();
  return c.json({ logs: results });
});

accounting.get('/opening-audit', requirePerm('tab_reports_opening'), async (c) => {
  const { results: stockItems } = await c.env.DB.prepare(
    `SELECT v.id, p.name_en as product_name, v.name_en as variant_name, COALESCE(v.unit, 'Pcs') as unit, v.stock_qty as qty,
            COALESCE(NULLIF(v.cost_wac, 0), v.last_purchase_cost, 0) as unit_cost,
            ROUND(MAX(0, v.stock_qty) * COALESCE(NULLIF(v.cost_wac, 0), v.last_purchase_cost, 0), 2) as value
     FROM variants v
     JOIN products p ON p.id = v.product_id
     WHERE v.is_active = 1 AND v.stock_qty > 0
     ORDER BY value DESC`
  ).all<{ id: number; product_name: string; variant_name: string; unit: string; qty: number; unit_cost: number; value: number }>();

  const { results: accounts } = await c.env.DB.prepare(
    'SELECT id, name, type, opening_balance FROM accounts WHERE is_active = 1 ORDER BY id ASC'
  ).all<{ id: number; name: string; type: string; opening_balance: number }>();

  const { results: customers } = await c.env.DB.prepare(
    'SELECT id, name, opening_due FROM customers WHERE opening_due != 0 ORDER BY opening_due DESC'
  ).all<{ id: number; name: string; opening_due: number }>();

  const { results: suppliers } = await c.env.DB.prepare(
    'SELECT id, name, opening_due FROM suppliers WHERE opening_due != 0 ORDER BY opening_due DESC'
  ).all<{ id: number; name: string; opening_due: number }>();

  const { results: capRows } = await c.env.DB.prepare(
    "SELECT id, date, category, amount, accounting_type, note FROM expenses WHERE accounting_type IN ('fixed_asset', 'owner_capital') ORDER BY date ASC"
  ).all<{ id: number; date: string; category: string; amount: number; accounting_type: string; note: string }>();

  const stockTotal = +stockItems.reduce((s, r) => s + Number(r.value || 0), 0).toFixed(2);
  const cashMfsTotal = +accounts.reduce((s, r) => s + Number(r.opening_balance || 0), 0).toFixed(2);
  const custDueTotal = +customers.reduce((s, r) => s + Number(r.opening_due || 0), 0).toFixed(2);
  const supDueTotal = +suppliers.reduce((s, r) => s + Number(r.opening_due || 0), 0).toFixed(2);
  const fixedAssetsTotal = +capRows.filter((r) => r.accounting_type === 'fixed_asset').reduce((s, r) => s + Number(r.amount || 0), 0).toFixed(2);
  const capitalTotal = +capRows.filter((r) => r.accounting_type === 'owner_capital').reduce((s, r) => s + Number(r.amount || 0), 0).toFixed(2);

  const totalAssets = +(stockTotal + cashMfsTotal + custDueTotal + fixedAssetsTotal).toFixed(2);
  const totalLiabilities = supDueTotal;
  const netWorth = +(totalAssets - totalLiabilities).toFixed(2);
  const difference = +(netWorth - capitalTotal).toFixed(2);

  const openingEntry = await c.env.DB.prepare(
    "SELECT * FROM journal_entries WHERE voucher_type = 'opening' AND status = 'posted' LIMIT 1"
  ).first();

  return c.json({
    stock_items: stockItems,
    accounts,
    customers,
    suppliers,
    fixed_assets: capRows.filter((r) => r.accounting_type === 'fixed_asset'),
    capital_entries: capRows.filter((r) => r.accounting_type === 'owner_capital'),
    totals: {
      stock: stockTotal,
      cash_mfs: cashMfsTotal,
      customer_dues: custDueTotal,
      fixed_assets: fixedAssetsTotal,
      total_assets: totalAssets,
      total_liabilities: totalLiabilities,
      net_worth: netWorth,
      opening_capital: capitalTotal,
      difference,
      is_balanced: Math.abs(difference) < 0.01,
    },
    opening_entry: openingEntry,
  });
});

accounting.post('/opening-lock', requirePerm('tab_settings_controls'), async (c) => {
  const user = c.get('user');
  const existing = await c.env.DB.prepare(
    "SELECT id FROM journal_entries WHERE voucher_type = 'opening' AND status = 'posted' LIMIT 1"
  ).first();
  if (existing) return c.json({ error: 'Opening balance is already locked' }, 400);

  const b = await c.req.json<{
    date: string;
    cash_mfs: number;
    inventory: number;
    receivables: number;
    fixed_assets: number;
    payables: number;
    capital: number;
  }>();

  const totalAssets = toPaisa(b.cash_mfs) + toPaisa(b.inventory) + toPaisa(b.receivables) + toPaisa(b.fixed_assets);
  const totalLiabCap = toPaisa(b.payables) + toPaisa(b.capital);
  if (totalAssets !== totalLiabCap) {
    return c.json({ error: `Opening unbalanced: Assets (${totalAssets / 100}) != Liabilities + Capital (${totalLiabCap / 100})` }, 400);
  }

  const coaRows = await c.env.DB.prepare('SELECT id, code FROM chart_of_accounts').all<{ id: number; code: string }>();
  const coaByCode = new Map(coaRows.results.map((r) => [r.code, r.id]));

  const lines: Array<{ account_id: number; dr_paisa: number; cr_paisa: number; note: string }> = [];
  if (b.cash_mfs > 0) lines.push({ account_id: coaByCode.get('1010')!, dr_paisa: toPaisa(b.cash_mfs), cr_paisa: 0, note: 'Opening Cash & MFS' });
  if (b.inventory > 0) lines.push({ account_id: coaByCode.get('1200')!, dr_paisa: toPaisa(b.inventory), cr_paisa: 0, note: 'Opening Inventory' });
  if (b.receivables > 0) lines.push({ account_id: coaByCode.get('1100')!, dr_paisa: toPaisa(b.receivables), cr_paisa: 0, note: 'Opening Customer Dues' });
  if (b.fixed_assets > 0) lines.push({ account_id: coaByCode.get('1500')!, dr_paisa: toPaisa(b.fixed_assets), cr_paisa: 0, note: 'Opening Fixed Assets' });
  if (b.payables > 0) lines.push({ account_id: coaByCode.get('2010')!, dr_paisa: 0, cr_paisa: toPaisa(b.payables), note: 'Opening Supplier Dues' });
  if (b.capital > 0) lines.push({ account_id: coaByCode.get('3010')!, dr_paisa: 0, cr_paisa: toPaisa(b.capital), note: 'Opening Capital' });

  const id = await postJournalEntry(c.env.DB, {
    voucher_no: 'OPEN-0001',
    date: b.date || new Date().toISOString().slice(0, 10),
    voucher_type: 'opening',
    description: 'Locked Opening Balance Entry',
    created_by: user.id,
    lines,
  });

  return c.json({ ok: true, id }, 201);
});

// Daily Cash & Credit Book (2-Page Notebook Spread + Whole Week / Date Range Register)
accounting.get('/cash-book', requireAnyPerm('page_cash', 'tab_reports_monthly'), async (c) => {
  try {
    const today = new Date().toISOString().slice(0, 10);
    const defaultFromDate = new Date();
    defaultFromDate.setDate(defaultFromDate.getDate() - 6);
    const from = (c.req.query('from') || defaultFromDate.toISOString().slice(0, 10)).slice(0, 10);
    const to = (c.req.query('to') || today).slice(0, 10);
    const accountIdRaw = c.req.query('account_id');
    const accountId = accountIdRaw ? Number(accountIdRaw) : null;

    if (from > to) {
      return c.json({ error: '`from` date cannot be after `to` date' }, 400);
    }

    const [openingLedger, closingLedger] = await Promise.all([
      computeForwardCashLedger(c.env.DB, { beforeDate: from }),
      computeForwardCashLedger(c.env.DB, { upToDate: to }),
    ]);
    const data = await getCashBookData(c.env.DB, {
      from,
      to,
      accountId,
      openingLedger,
      closingLedger,
    });
    return c.json(data);
  } catch (err) {
    console.error('Cash book error:', err);
    return c.json({ error: 'Failed to load cash book' }, 500);
  }
});

// Forward Cash Summary & Historical Date Opening/Closing Checker
accounting.get('/cash-summary', requireAnyPerm('page_cash', 'tab_capital_balance', 'tab_reports_monthly'), async (c) => {
  const user = c.get('user');
  const hideCash = !hasPerm(user, 'view_cash_balance');
  const today = new Date().toISOString().slice(0, 10);
  const date = c.req.query('date') || today;
  const [openingLedger, closingLedger] = await Promise.all([
    computeForwardCashLedger(c.env.DB, { beforeDate: date }),
    computeForwardCashLedger(c.env.DB, { upToDate: date }),
  ]);

  const accounts = closingLedger.accounts
    .filter((a) => a.is_active && isAccountAllowed(user, a.id))
    .map((a) => {
      const openBal = openingLedger.balances[a.id] ?? 0;
      const closeBal = a.balance;
      return {
        id: a.id,
        name: a.name,
        type: a.type,
        opening_balance: hideCash ? 0 : openBal,
        day_change: hideCash ? 0 : +(closeBal - openBal).toFixed(2),
        closing_balance: hideCash ? 0 : closeBal,
      };
    });

  return c.json({
    date,
    opening_cash: hideCash ? 0 : openingLedger.cash_and_bank_total,
    closing_cash: hideCash ? 0 : closingLedger.cash_and_bank_total,
    day_net_cash: hideCash ? 0 : +(closingLedger.cash_and_bank_total - openingLedger.cash_and_bank_total).toFixed(2),
    opening_mfs: hideCash ? 0 : openingLedger.mfs_total,
    closing_mfs: hideCash ? 0 : closingLedger.mfs_total,
    opening_total_liquid: hideCash ? 0 : openingLedger.all_liquid_total,
    closing_total_liquid: hideCash ? 0 : closingLedger.all_liquid_total,
    accounts,
    opening_breakdown: hideCash ? null : openingLedger.cash_breakdown,
    closing_breakdown: hideCash ? null : closingLedger.cash_breakdown,
  });
});

// T-Account Cash & Wallet Book (Dr. Left = Receipts, Cr. Right = Payments)
accounting.get('/t-ledger', requirePerm('page_cash'), async (c) => {
  try {
  const today = new Date().toISOString().slice(0, 10);
  const from = c.req.query('from') || today.slice(0, 8) + '01';
  const to = c.req.query('to') || today;

  // Deterministic Forward Cash & Bank opening balance strictly before `from` (from Capital + all prior transactions)
  const openingLedger = await computeForwardCashLedger(c.env.DB, { beforeDate: from });
  const cashBankIds = new Set(
    openingLedger.accounts.filter((a) => a.is_active && (a.type === 'cash' || a.type === 'bank')).map((a) => a.id)
  );
  const isCashBank = (accId: number | null | undefined) => cashBankIds.has(Number(accId || 1));

  const { results: salesRows } = await c.env.DB.prepare('SELECT id, date, memo_no, customer_name, paid_amount, COALESCE(account_id, 1) as account_id FROM sales WHERE date >= ? AND date <= ? AND paid_amount > 0 ORDER BY date ASC').bind(from, to).all<{ id: number; date: string; memo_no: string; customer_name: string; paid_amount: number; account_id: number }>();
  const { results: purRows } = await c.env.DB.prepare('SELECT id, date, memo_no, supplier_name, paid_amount, COALESCE(account_id, 1) as account_id FROM purchases WHERE date >= ? AND date <= ? AND paid_amount > 0 ORDER BY date ASC').bind(from, to).all<{ id: number; date: string; memo_no: string; supplier_name: string; paid_amount: number; account_id: number }>();
  const { results: expRows } = await c.env.DB.prepare('SELECT id, date, category, amount, accounting_type, note, COALESCE(account_id, 1) as account_id FROM expenses WHERE date >= ? AND date <= ? ORDER BY date ASC').bind(from, to).all<{ id: number; date: string; category: string; amount: number; accounting_type: string; note: string; account_id: number }>();
  const { results: capRows } = await c.env.DB.prepare('SELECT id, date, source, amount, note, COALESCE(account_id, 1) as account_id FROM capital_entries WHERE date >= ? AND date <= ? ORDER BY date ASC').bind(from, to).all<{ id: number; date: string; source: string; amount: number; note: string; account_id: number }>().catch(() => ({ results: [] as Array<{ id: number; date: string; source: string; amount: number; note: string; account_id: number }> }));
  const { results: payRows } = await c.env.DB.prepare(
    `SELECT id, substr(COALESCE(NULLIF(paid_at, ''), created_at), 1, 10) as date, party_type, amount, payment_type, memo_no, note, COALESCE(account_id, 1) as account_id
     FROM party_payments
     WHERE substr(COALESCE(NULLIF(paid_at, ''), created_at), 1, 10) >= ?
       AND substr(COALESCE(NULLIF(paid_at, ''), created_at), 1, 10) <= ?
       AND payment_type != 'cash_paid'
       AND COALESCE(memo_type, '') NOT IN ('return', 'commission')
     ORDER BY id ASC`
  ).bind(from, to).all<{ id: number; date: string; party_type: string; amount: number; payment_type: string; memo_no: string | null; note: string; account_id: number }>();
  const { results: supCommCashRows } = await c.env.DB.prepare(
    `SELECT id, date, title, amount, note, COALESCE(account_id, 1) as account_id
     FROM supplier_commissions
     WHERE settlement_mode = 'cash_received' AND date >= ? AND date <= ?
     ORDER BY date ASC, id ASC`
  ).bind(from, to).all<{ id: number; date: string; title: string; amount: number; note: string; account_id: number }>().catch(() => ({ results: [] as Array<{ id: number; date: string; title: string; amount: number; note: string; account_id: number }> }));
  const { results: retRows } = await c.env.DB.prepare(
    "SELECT id, date, return_type, party_name, product_name, total_amount, COALESCE(account_id, 1) as account_id FROM returns WHERE date >= ? AND date <= ? AND refund_method = 'cash_refund' ORDER BY date ASC"
  ).bind(from, to).all<{ id: number; date: string; return_type: string; party_name: string; product_name: string; total_amount: number; account_id: number }>().catch(() => ({ results: [] as Array<{ id: number; date: string; return_type: string; party_name: string; product_name: string; total_amount: number; account_id: number }> }));
  const { results: mobRows } = await c.env.DB.prepare("SELECT id, date, tx_type, sub_type, account_name, COALESCE(account_id, 1) as account_id, COALESCE(source_account_id, 1) as source_account_id, amount, cash_amount, note FROM mobile_transactions WHERE date >= ? AND date <= ? AND status = 'completed' AND COALESCE(sub_type, '') != 'reversal' AND cash_amount > 0 ORDER BY date ASC").bind(from, to).all<{ id: number; date: string; tx_type: string; sub_type: string; account_name: string; account_id: number; source_account_id: number; amount: number; cash_amount: number; note: string }>();
  const { results: cardRows } = await c.env.DB.prepare("SELECT ct.id, ct.date, ct.tx_type, ct.paid_amount, COALESCE(ct.account_id, 1) as account_id, rc.operator, rc.name as card_name FROM card_transactions ct LEFT JOIN recharge_cards rc ON rc.id = ct.card_id WHERE ct.date >= ? AND ct.date <= ? AND ct.paid_amount > 0 ORDER BY ct.date ASC").bind(from, to).all<{ id: number; date: string; tx_type: string; paid_amount: number; account_id: number; operator: string; card_name: string }>();
  const { results: recRows } = await c.env.DB.prepare("SELECT id, date, COALESCE(account_id, 1) as account_id, difference, reason FROM account_reconciliations WHERE date >= ? AND date <= ? ORDER BY date ASC").bind(from, to).all<{ id: number; date: string; account_id: number; difference: number; reason: string }>().catch(() => ({ results: [] as Array<{ id: number; date: string; account_id: number; difference: number; reason: string }> }));
  const { results: fundRows } = await c.env.DB.prepare(
    `SELECT ft.id, ft.date, ft.direction, ft.amount, COALESCE(ft.account_id, 1) as account_id, COALESCE(ft.note, '') as note, COALESCE(fh.name, 'Member') as holder_name
     FROM fund_transactions ft
     LEFT JOIN fund_holders fh ON fh.id = ft.holder_id
     WHERE ft.date >= ? AND ft.date <= ?
     ORDER BY ft.date ASC, ft.id ASC`
  ).bind(from, to).all<{ id: number; date: string; direction: string; amount: number; account_id: number; note: string; holder_name: string }>().catch(() => ({ results: [] as Array<{ id: number; date: string; direction: string; amount: number; account_id: number; note: string; holder_name: string }> }));

  const periodDr: Array<{ date: string; voucher: string; particulars: string; amount: number }> = [];
  const periodCr: Array<{ date: string; voucher: string; particulars: string; amount: number }> = [];

  for (const r of salesRows) if (isCashBank(r.account_id)) periodDr.push({ date: r.date, voucher: r.memo_no, particulars: `Cash Sale (${r.customer_name || 'Walk-in'})`, amount: r.paid_amount });
  for (const r of capRows) if (isCashBank(r.account_id)) periodDr.push({ date: r.date, voucher: `CAP-${r.id}`, particulars: `Capital: ${r.source}${r.note ? ` - ${r.note}` : ''}`, amount: r.amount });
  for (const r of payRows) {
    if (!isCashBank(r.account_id)) continue;
    if (r.party_type === 'customer') {
      periodDr.push({ date: r.date, voucher: r.memo_no || r.payment_type || `REC-${r.id}`, particulars: `Customer Due Received${r.note ? ` - ${r.note}` : ''}`, amount: r.amount });
    } else {
      periodCr.push({ date: r.date, voucher: r.memo_no || r.payment_type || `PAY-${r.id}`, particulars: `Supplier Due Paid${r.note ? ` - ${r.note}` : ''}`, amount: r.amount });
    }
  }
  for (const r of purRows) if (isCashBank(r.account_id)) periodCr.push({ date: r.date, voucher: r.memo_no, particulars: `Purchase Paid (${r.supplier_name || 'Supplier'})`, amount: r.paid_amount });
  for (const r of expRows) {
    if (!isCashBank(r.account_id)) continue;
    if (r.accounting_type === 'owner_capital') periodDr.push({ date: r.date, voucher: `CAP-${r.id}`, particulars: `Capital: ${r.category}`, amount: r.amount });
    else periodCr.push({ date: r.date, voucher: `EXP-${r.id}`, particulars: `${r.category}${r.note ? ` - ${r.note}` : ''}`, amount: r.amount });
  }
  for (const r of retRows) {
    if (!isCashBank(r.account_id)) continue;
    if (r.return_type === 'purchase_return') {
      periodDr.push({ date: r.date, voucher: `RET-${r.id}`, particulars: `Purchase Return Refund (${r.product_name})`, amount: r.total_amount });
    } else {
      periodCr.push({ date: r.date, voucher: `RET-${r.id}`, particulars: `Sale Return Refund (${r.product_name})`, amount: r.total_amount });
    }
  }
  for (const r of mobRows) {
    if (r.tx_type === 'transfer' || r.sub_type === 'transfer') {
      if (isCashBank(r.source_account_id) && !isCashBank(r.account_id)) {
        periodCr.push({ date: r.date, voucher: `TRF-${r.id}`, particulars: `Transfer Out (${r.account_name})`, amount: r.amount });
      } else if (!isCashBank(r.source_account_id) && isCashBank(r.account_id)) {
        periodDr.push({ date: r.date, voucher: `TRF-${r.id}`, particulars: `Transfer In (${r.account_name})`, amount: r.amount });
      }
      continue;
    }
    if (!isCashBank(r.source_account_id)) continue;
    if (r.sub_type === 'cash_out') periodCr.push({ date: r.date, voucher: `MFS-${r.id}`, particulars: `MFS Cash-Out (${r.account_name})`, amount: r.cash_amount });
    else if (r.tx_type === 'sale') periodDr.push({ date: r.date, voucher: `MFS-${r.id}`, particulars: `${r.sub_type || 'MFS'} (${r.account_name})`, amount: r.cash_amount });
    else if (r.tx_type === 'load') periodCr.push({ date: r.date, voucher: `LOAD-${r.id}`, particulars: `Wallet Load (${r.account_name})`, amount: r.cash_amount });
  }
  for (const r of cardRows) {
    if (!isCashBank(r.account_id)) continue;
    if (r.tx_type === 'sell') periodDr.push({ date: r.date, voucher: `CRD-${r.id}`, particulars: `Card Sale (${r.operator} ${r.card_name})`, amount: r.paid_amount });
    else periodCr.push({ date: r.date, voucher: `CRD-${r.id}`, particulars: `Card Buy (${r.operator} ${r.card_name})`, amount: r.paid_amount });
  }
  for (const r of recRows) {
    if (!isCashBank(r.account_id) || r.difference === 0) continue;
    if (r.difference > 0) periodDr.push({ date: r.date, voucher: `ADJ-${r.id}`, particulars: `Cash Adjustment: ${r.reason}`, amount: r.difference });
    else periodCr.push({ date: r.date, voucher: `ADJ-${r.id}`, particulars: `Cash Adjustment: ${r.reason}`, amount: Math.abs(r.difference) });
  }
  for (const r of fundRows) {
    if (!isCashBank(r.account_id) || Number(r.amount) <= 0) continue;
    if (r.direction === 'in') {
      periodDr.push({ date: r.date, voucher: `FND-${r.id}`, particulars: `Member Deposit: ${r.holder_name}${r.note ? ` - ${r.note}` : ''}`, amount: r.amount });
    } else {
      periodCr.push({ date: r.date, voucher: `FRT-${r.id}`, particulars: `Deposit Return: ${r.holder_name}${r.note ? ` - ${r.note}` : ''}`, amount: r.amount });
    }
  }
  for (const r of supCommCashRows) {
    if (!isCashBank(r.account_id) || Number(r.amount) <= 0) continue;
    periodDr.push({ date: r.date, voucher: `COM-${r.id}`, particulars: `${r.title}${r.note ? ` - ${r.note}` : ''}`, amount: r.amount });
  }

  const openingBal = openingLedger.cash_and_bank_total;
  const periodDrSum = periodDr.reduce((s, x) => s + Number(x.amount || 0), 0);
  const periodCrSum = periodCr.reduce((s, x) => s + Number(x.amount || 0), 0);
  const closingBal = +(openingBal + periodDrSum - periodCrSum).toFixed(2);

  const dr: Array<{ date: string; voucher: string; particulars: string; amount: number }> = [];
  const cr: Array<{ date: string; voucher: string; particulars: string; amount: number }> = [];

  if (openingBal >= 0) dr.push({ date: from, voucher: 'OPEN', particulars: 'Opening Balance b/d', amount: openingBal });
  else cr.push({ date: from, voucher: 'OPEN', particulars: 'Opening Overdraft b/d', amount: Math.abs(openingBal) });

  dr.push(...periodDr);
  cr.push(...periodCr);

  if (closingBal >= 0) cr.push({ date: to, voucher: 'CLOSE', particulars: 'Closing Balance c/d', amount: closingBal });
  else dr.push({ date: to, voucher: 'CLOSE', particulars: 'Closing Overdraft c/d', amount: Math.abs(closingBal) });

  const totalDr = +dr.reduce((s, x) => s + Number(x.amount || 0), 0).toFixed(2);
  const totalCr = +cr.reduce((s, x) => s + Number(x.amount || 0), 0).toFixed(2);

  return c.json({ from, to, opening_balance: openingBal, dr, cr, total_dr: totalDr, total_cr: totalCr, closing_balance: closingBal, is_balanced: Math.abs(totalDr - totalCr) < 0.01 });
  } catch (err) {
    console.error('T-ledger error:', err);
    return c.json({ error: 'Failed to load T-ledger' }, 500);
  }
});

// Financial Statements: P&L (COGS = Actual Cost of Goods Sold) & Balance Sheet Summary
accounting.get('/statements', requireAnyPerm('page_cash', 'page_reports'), async (c) => {
  const user = c.get('user');
  const hideProfit = !hasPerm(user, 'view_profit');
  const today = new Date().toISOString().slice(0, 10);
  const from = c.req.query('from') || today.slice(0, 4) + '-01-01';
  const to = c.req.query('to') || today;

  await ensureSupplierCommissionsTable(c.env.DB);
  const [salesAgg, saleRetAgg, mfsAgg, cardAgg, supCommAgg, expAgg] = await Promise.all([
    c.env.DB.prepare(
      'SELECT COALESCE(SUM(net_total), 0) as net_sales, COALESCE(SUM(total_profit), 0) as gross_profit FROM sales WHERE date >= ? AND date <= ?'
    ).bind(from, to).first<{ net_sales: number; gross_profit: number }>(),
    c.env.DB.prepare(
      `SELECT COALESCE(SUM(r.total_amount), 0) as ret_rev,
              COALESCE(SUM(r.total_amount - r.qty * COALESCE(NULLIF(v.cost_wac, 0), v.last_purchase_cost, r.unit_price, 0)), 0) as ret_prof
       FROM returns r
       LEFT JOIN variants v ON v.id = r.variant_id
       WHERE r.return_type = 'sale_return' AND r.date >= ? AND r.date <= ?`
    ).bind(from, to).first<{ ret_rev: number; ret_prof: number }>().catch(() => ({ ret_rev: 0, ret_prof: 0 })),
    c.env.DB.prepare(
      "SELECT COALESCE(SUM(profit_amount), 0) as mfs_profit FROM mobile_transactions WHERE date >= ? AND date <= ? AND status = 'completed' AND COALESCE(sub_type, '') != 'reversal'"
    ).bind(from, to).first<{ mfs_profit: number }>(),
    c.env.DB.prepare(
      "SELECT COALESCE(SUM(profit_amount), 0) as card_profit FROM card_transactions WHERE date >= ? AND date <= ? AND tx_type = 'sell'"
    ).bind(from, to).first<{ card_profit: number }>(),
    c.env.DB.prepare(
      'SELECT COALESCE(SUM(amount), 0) as sup_comm_profit FROM supplier_commissions WHERE earned_date >= ? AND earned_date <= ?'
    ).bind(from, to).first<{ sup_comm_profit: number }>().catch(() => ({ sup_comm_profit: 0 })),
    c.env.DB.prepare(
      "SELECT COALESCE(SUM(amount), 0) as op_exp FROM expenses WHERE date >= ? AND date <= ? AND COALESCE(accounting_type, 'operating_expense') NOT IN ('fixed_asset', 'security_deposit', 'owner_capital', 'owner_drawing')"
    ).bind(from, to).first<{ op_exp: number }>(),
  ]);

  const netSales = +((salesAgg?.net_sales ?? 0) - (saleRetAgg?.ret_rev ?? 0)).toFixed(2);
  const salesGrossProfit = +((salesAgg?.gross_profit ?? 0) - (saleRetAgg?.ret_prof ?? 0)).toFixed(2);
  const cogs = +(netSales - salesGrossProfit).toFixed(2);
  const otherIncome = +((mfsAgg?.mfs_profit ?? 0) + (cardAgg?.card_profit ?? 0)).toFixed(2);
  const supplierCommissionProfit = +(supCommAgg?.sup_comm_profit ?? 0).toFixed(2);
  const totalGrossProfit = +(salesGrossProfit + otherIncome + supplierCommissionProfit).toFixed(2);
  const operatingExpenses = +(expAgg?.op_exp ?? 0).toFixed(2);
  const netProfit = +(totalGrossProfit - operatingExpenses).toFixed(2);

  return c.json({
    from,
    to,
    pnl: {
      net_sales: netSales,
      cogs: hideProfit ? 0 : cogs,
      sales_gross_profit: hideProfit ? 0 : salesGrossProfit,
      mfs_card_profit: hideProfit ? 0 : otherIncome,
      supplier_commission_profit: hideProfit ? 0 : supplierCommissionProfit,
      total_gross_profit: hideProfit ? 0 : totalGrossProfit,
      operating_expenses: operatingExpenses,
      net_profit: hideProfit ? 0 : netProfit,
    },
  });
});

// Monthly & Yearly Performance
accounting.get('/performance', requirePerm('tab_reports_growth'), async (c) => {
  const user = c.get('user');
  const hideProfit = !hasPerm(user, 'view_profit');
  const mode = c.req.query('mode') === 'yearly' ? 'yearly' : 'monthly';
  const year = c.req.query('year') || new Date().toISOString().slice(0, 4);
  const groupExpr = mode === 'yearly' ? "substr(date, 1, 4)" : "substr(date, 1, 7)";
  const whereYear = mode === 'monthly' ? "WHERE substr(date, 1, 4) = ?" : "";
  const bindArgs = mode === 'monthly' ? [year] : [];

  await ensureSupplierCommissionsTable(c.env.DB);
  const [salesRes, retRes, mfsRes, cardRes, supCommRes, expRes] = await Promise.all([
    c.env.DB.prepare(
      `SELECT ${groupExpr} as period, COALESCE(SUM(net_total), 0) as net_sales, COALESCE(SUM(total_profit), 0) as gross_profit
       FROM sales ${whereYear} GROUP BY period ORDER BY period ASC`
    ).bind(...bindArgs).all<{ period: string; net_sales: number; gross_profit: number }>(),
    c.env.DB.prepare(
      `SELECT ${mode === 'yearly' ? "substr(r.date, 1, 4)" : "substr(r.date, 1, 7)"} as period,
              COALESCE(SUM(r.total_amount), 0) as ret_rev,
              COALESCE(SUM(r.total_amount - r.qty * COALESCE(NULLIF(v.cost_wac, 0), v.last_purchase_cost, r.unit_price, 0)), 0) as ret_prof
       FROM returns r
       LEFT JOIN variants v ON v.id = r.variant_id
       WHERE r.return_type = 'sale_return' ${mode === 'monthly' ? "AND substr(r.date, 1, 4) = ?" : ""}
       GROUP BY period`
    ).bind(...bindArgs).all<{ period: string; ret_rev: number; ret_prof: number }>().catch(() => ({ results: [] as Array<{ period: string; ret_rev: number; ret_prof: number }> })),
    c.env.DB.prepare(
      `SELECT ${groupExpr} as period, COALESCE(SUM(profit_amount), 0) as profit
       FROM mobile_transactions
       WHERE status = 'completed' AND COALESCE(sub_type, '') != 'reversal' ${mode === 'monthly' ? "AND substr(date, 1, 4) = ?" : ""}
       GROUP BY period`
    ).bind(...bindArgs).all<{ period: string; profit: number }>().catch(() => ({ results: [] as Array<{ period: string; profit: number }> })),
    c.env.DB.prepare(
      `SELECT ${groupExpr} as period, COALESCE(SUM(profit_amount), 0) as profit
       FROM card_transactions
       WHERE tx_type = 'sell' ${mode === 'monthly' ? "AND substr(date, 1, 4) = ?" : ""}
       GROUP BY period`
    ).bind(...bindArgs).all<{ period: string; profit: number }>().catch(() => ({ results: [] as Array<{ period: string; profit: number }> })),
    c.env.DB.prepare(
      `SELECT ${mode === 'yearly' ? "substr(earned_date, 1, 4)" : "target_month"} as period, COALESCE(SUM(amount), 0) as profit
       FROM supplier_commissions
       ${mode === 'monthly' ? "WHERE substr(earned_date, 1, 4) = ?" : ""}
       GROUP BY period`
    ).bind(...bindArgs).all<{ period: string; profit: number }>().catch(() => ({ results: [] as Array<{ period: string; profit: number }> })),
    c.env.DB.prepare(
      `SELECT ${groupExpr} as period, COALESCE(SUM(amount), 0) as expenses
       FROM expenses ${whereYear ? whereYear + " AND" : "WHERE"} COALESCE(accounting_type, 'operating_expense') NOT IN ('fixed_asset', 'security_deposit', 'owner_capital', 'owner_drawing')
       GROUP BY period ORDER BY period ASC`
    ).bind(...bindArgs).all<{ period: string; expenses: number }>(),
  ]);

  const salesRows = salesRes.results;
  const retMap = new Map(retRes.results.map((r) => [r.period, r]));
  const mfsMap = new Map(mfsRes.results.map((r) => [r.period, Number(r.profit || 0)]));
  const cardMap = new Map(cardRes.results.map((r) => [r.period, Number(r.profit || 0)]));
  const supCommMap = new Map(supCommRes.results.map((r) => [r.period, Number(r.profit || 0)]));
  const expMap = new Map(expRes.results.map((r) => [r.period, Number(r.expenses || 0)]));
  const rows = salesRows.map((r, idx) => {
    const ret = retMap.get(r.period);
    const netSales = +(Number(r.net_sales || 0) - Number(ret?.ret_rev || 0)).toFixed(2);
    const prodProfit = Number(r.gross_profit || 0) - Number(ret?.ret_prof || 0);
    const grossProfit = +(prodProfit + (mfsMap.get(r.period) || 0) + (cardMap.get(r.period) || 0) + (supCommMap.get(r.period) || 0)).toFixed(2);
    const cogs = +(netSales - prodProfit).toFixed(2);
    const expenses = +(expMap.get(r.period) || 0).toFixed(2);
    const netProfit = +(grossProfit - expenses).toFixed(2);
    const grossMargin = netSales > 0 ? +((grossProfit / netSales) * 100).toFixed(1) : 0;
    const netMargin = netSales > 0 ? +((netProfit / netSales) * 100).toFixed(1) : 0;
    const prevSales = idx > 0 ? Number(salesRows[idx - 1].net_sales || 0) : 0;
    const growthPct = prevSales > 0 ? +(((netSales - prevSales) / prevSales) * 100).toFixed(1) : null;
    return {
      period: r.period,
      net_sales: netSales,
      cogs: hideProfit ? 0 : cogs,
      gross_profit: hideProfit ? 0 : grossProfit,
      gross_margin: hideProfit ? 0 : grossMargin,
      expenses,
      net_profit: hideProfit ? 0 : netProfit,
      net_margin: hideProfit ? 0 : netMargin,
      growth_pct: growthPct,
    };
  });

  return c.json({ mode, year, rows });
});

// Sales Analytics: Executive Summary, Top Categories, Top Companies, Top Customers & Best-Selling Products
accounting.get('/analytics', requireAnyPerm('tab_reports_analytics', 'tab_reports_ledger'), async (c) => {
  const user = c.get('user');
  const hideProfit = !hasPerm(user, 'view_profit');
  const today = new Date().toISOString().slice(0, 10);
  const from = c.req.query('from') || today.slice(0, 4) + '-01-01';
  const to = c.req.query('to') || today;

  const [sumRow, catRes, brandRes, custRes, prodRes, gojPerCoil] = await Promise.all([
    c.env.DB.prepare(
      `SELECT COUNT(*) as memo_count,
              COUNT(DISTINCT customer_id) as unique_customers,
              ROUND(COALESCE(SUM(net_total), 0), 2) as total_sales,
              ROUND(COALESCE(SUM(total_profit), 0), 2) as total_profit
       FROM sales
       WHERE date >= ? AND date <= ?`
    )
      .bind(from, to)
      .first<{ memo_count: number; unique_customers: number; total_sales: number; total_profit: number }>(),
    c.env.DB.prepare(
      `SELECT COALESCE(sc.name_en, 'Uncategorized') as name,
              COALESCE(SUM(si.qty), 0) as qty_sold,
              ROUND(COALESCE(SUM(si.line_total), 0), 2) as revenue,
              ROUND(COALESCE(SUM(si.line_profit), 0), 2) as profit
       FROM sale_items si
       JOIN sales s ON s.id = si.sale_id
       JOIN variants v ON v.id = si.variant_id
       JOIN products p ON p.id = v.product_id
       LEFT JOIN sub_categories sc ON sc.id = p.sub_category_id
       WHERE s.date >= ? AND s.date <= ?
       GROUP BY sc.id, sc.name_en
       ORDER BY revenue DESC LIMIT 15`
    )
      .bind(from, to)
      .all(),
    c.env.DB.prepare(
      `SELECT COALESCE(b.name_en, 'No Company') as name,
              COALESCE(SUM(si.qty), 0) as qty_sold,
              ROUND(COALESCE(SUM(si.line_total), 0), 2) as revenue,
              ROUND(COALESCE(SUM(si.line_profit), 0), 2) as profit
       FROM sale_items si
       JOIN sales s ON s.id = si.sale_id
       JOIN variants v ON v.id = si.variant_id
       JOIN products p ON p.id = v.product_id
       LEFT JOIN brands b ON b.id = p.brand_id
       WHERE s.date >= ? AND s.date <= ?
       GROUP BY b.id, b.name_en
       ORDER BY revenue DESC LIMIT 15`
    )
      .bind(from, to)
      .all(),
    c.env.DB.prepare(
      `SELECT COALESCE(NULLIF(TRIM(s.customer_name), ''), 'Walk-in Customer') as name,
              COUNT(*) as memo_count,
              ROUND(COALESCE(SUM(s.net_total), 0), 2) as revenue,
              ROUND(COALESCE(SUM(s.total_profit), 0), 2) as profit
       FROM sales s
       WHERE s.date >= ? AND s.date <= ?
       GROUP BY COALESCE(s.customer_id, 0), COALESCE(NULLIF(TRIM(s.customer_name), ''), 'Walk-in Customer')
       ORDER BY revenue DESC LIMIT 15`
    )
      .bind(from, to)
      .all(),
    c.env.DB.prepare(
      `SELECT v.id as variant_id, p.name_en as product_name, v.name_en as variant_name, COALESCE(v.unit, 'Pcs') as unit, v.stock_qty, v.reorder_qty,
              COALESCE(SUM(si.qty), 0) as qty_sold,
              ROUND(COALESCE(SUM(si.line_total), 0), 2) as revenue,
              ROUND(COALESCE(SUM(si.line_profit), 0), 2) as profit
       FROM sale_items si
       JOIN sales s ON s.id = si.sale_id
       JOIN variants v ON v.id = si.variant_id
       JOIN products p ON p.id = v.product_id
       WHERE s.date >= ? AND s.date <= ?
       GROUP BY v.id
       ORDER BY revenue DESC LIMIT 50`
    )
      .bind(from, to)
      .all(),
    getGojPerCoil(c.env.DB),
  ]);

  const totalSales = Number(sumRow?.total_sales || 0);
  const totalProfit = Number(sumRow?.total_profit || 0);
  const memoCount = Number(sumRow?.memo_count || 0);

  const stripProfit = <T extends Record<string, unknown>>(rows: T[]) =>
    hideProfit ? rows.map((r) => ({ ...r, profit: 0 })) : rows;

  return c.json({
    from,
    to,
    goj_per_coil: gojPerCoil,
    summary: {
      total_sales: totalSales,
      total_profit: hideProfit ? 0 : totalProfit,
      margin_pct: hideProfit ? 0 : totalSales > 0.005 ? +((totalProfit / totalSales) * 100).toFixed(1) : 0,
      memo_count: memoCount,
      avg_bill: memoCount > 0 ? +(totalSales / memoCount).toFixed(2) : 0,
      unique_customers: Number(sumRow?.unique_customers || 0),
    },
    top_categories: stripProfit(catRes.results as Record<string, unknown>[]),
    top_brands: stripProfit(brandRes.results as Record<string, unknown>[]),
    top_customers: stripProfit(custRes.results as Record<string, unknown>[]),
    top_products: stripProfit(prodRes.results as Record<string, unknown>[]),
  });
});

// Product Ledger (Complete Kardex): Opening, Purchases, Sales, Returns & Manual Adjustments with exact chronological Running Balance
accounting.get('/product-ledger/:variantId', requirePerm('tab_reports_ledger'), async (c) => {
  const user = c.get('user');
  const hideProfit = !hasPerm(user, 'view_profit');
  const hideCost = !hasPerm(user, 'view_cost');
  const variantId = Number(c.req.param('variantId'));
  const gojPerCoil = await getGojPerCoil(c.env.DB);

  const [variantRow, moveRes, purRes, salRes, retRes] = await Promise.all([
    c.env.DB.prepare(
      `SELECT v.id, COALESCE(v.unit, 'Pcs') as unit, v.stock_qty, v.reorder_qty,
              COALESCE(NULLIF(v.cost_wac, 0), v.last_purchase_cost, 0) as cost_wac,
              COALESCE(v.sale_price, 0) as sell_price,
              v.name_en as variant_en, p.name_en as product_en, COALESCE(b.name_en, '') as brand_en
       FROM variants v
       JOIN products p ON p.id = v.product_id
       LEFT JOIN brands b ON b.id = p.brand_id
       WHERE v.id = ?`
    )
      .bind(variantId)
      .first<{
        id: number;
        unit: string;
        stock_qty: number;
        reorder_qty: number;
        cost_wac: number;
        sell_price: number;
        variant_en: string;
        product_en: string;
        brand_en: string;
      }>(),
    c.env.DB.prepare(
      `SELECT id, date, type, qty_delta, unit_cost, note
       FROM stock_moves
       WHERE variant_id = ? AND type IN ('opening', 'adjust')
       ORDER BY id ASC`
    )
      .bind(variantId)
      .all<{ id: number; date: string; type: string; qty_delta: number; unit_cost: number; note: string | null }>(),
    c.env.DB.prepare(
      `SELECT pi.id, p.date, p.memo_no as ref, COALESCE(p.supplier_name, 'Supplier') as party,
              pi.qty as base_qty, pi.exact_unit_cost as unit_cost, pi.net_value as total,
              COALESCE(pi.is_free_gift, 0) as is_free_gift
       FROM purchase_items pi
       JOIN purchases p ON p.id = pi.purchase_id
       WHERE pi.variant_id = ?
       ORDER BY p.date ASC, pi.id ASC`
    )
      .bind(variantId)
      .all<{ id: number; date: string; ref: string; party: string; base_qty: number; unit_cost: number; total: number; is_free_gift: number }>(),
    c.env.DB.prepare(
      `SELECT si.id, s.date, s.memo_no as ref, COALESCE(NULLIF(TRIM(s.customer_name), ''), 'Walk-in') as party,
              si.qty as base_qty, si.unit_price as base_price, COALESCE(si.sell_unit, '') as sell_unit,
              si.line_total as total, COALESCE(si.line_profit, 0) as line_profit
       FROM sale_items si
       JOIN sales s ON s.id = si.sale_id
       WHERE si.variant_id = ?
       ORDER BY s.date ASC, si.id ASC`
    )
      .bind(variantId)
      .all<{
        id: number;
        date: string;
        ref: string;
        party: string;
        base_qty: number;
        base_price: number;
        sell_unit: string;
        total: number;
        line_profit: number;
      }>(),
    c.env.DB.prepare(
      `SELECT id, date, return_type, COALESCE(party_name, '') as party, product_name, qty, unit_price, total_amount
       FROM returns
       WHERE variant_id = ?
       ORDER BY date ASC, id ASC`
    )
      .bind(variantId)
      .all<{
        id: number;
        date: string;
        return_type: string;
        party: string;
        product_name: string;
        qty: number;
        unit_price: number;
        total_amount: number;
      }>()
      .catch(() => ({ results: [] })),
  ]);

  const baseUnit = variantRow?.unit || 'Pcs';

  interface RawLedgerEvent {
    date: string;
    priority: number;
    seqId: number;
    kind: 'opening' | 'purchase' | 'sale' | 'return' | 'adjust';
    type: string;
    ref: string;
    party: string;
    qty_in: number;
    qty_out: number;
    base_delta: number;
    unit: string;
    unit_cost: number;
    total: number;
    profit: number | null;
  }

  const events: RawLedgerEvent[] = [];

  for (const mv of moveRes.results) {
    const delta = Number(mv.qty_delta || 0);
    if (Math.abs(delta) < 1e-6) continue;
    const isOpening = mv.type === 'opening';
    const isIn = delta > 0;
    const absQty = Math.abs(delta);
    const rate = Number(mv.unit_cost || 0);
    events.push({
      date: String(mv.date || '').slice(0, 10),
      priority: isOpening ? 0 : isIn ? 3 : 6,
      seqId: mv.id,
      kind: isOpening ? 'opening' : 'adjust',
      type: isOpening ? 'Opening' : isIn ? 'Adjust (+)' : 'Adjust (−)',
      ref: isOpening ? 'OPEN' : `ADJ-${mv.id}`,
      party: (mv.note || '').trim() || (isOpening ? 'Opening stock' : 'Manual stock adjustment'),
      qty_in: isIn ? +absQty.toFixed(4) : 0,
      qty_out: isIn ? 0 : +absQty.toFixed(4),
      base_delta: delta,
      unit: baseUnit,
      unit_cost: +rate.toFixed(2),
      total: +(absQty * rate).toFixed(2),
      profit: null,
    });
  }

  let totalPurchasedVal = 0;
  for (const p of purRes.results) {
    const q = Number(p.base_qty || 0);
    const isGift = Number(p.is_free_gift || 0) === 1;
    const tot = isGift ? 0 : Number(p.total || 0);
    totalPurchasedVal += tot;
    events.push({
      date: String(p.date || '').slice(0, 10),
      priority: 1,
      seqId: p.id,
      kind: 'purchase',
      type: isGift ? '🎁 Free Gift' : 'Purchase',
      ref: p.ref || `PUR-${p.id}`,
      party: isGift ? `${p.party} (Company Gift)` : p.party,
      qty_in: +q.toFixed(4),
      qty_out: 0,
      base_delta: q,
      unit: baseUnit,
      unit_cost: isGift ? 0 : +Number(p.unit_cost || 0).toFixed(2),
      total: +tot.toFixed(2),
      profit: null,
    });
  }

  let totalSalesVal = 0;
  let totalProfit = 0;
  for (const s of salRes.results) {
    const baseQty = Number(s.base_qty || 0);
    const disp = toDisplaySaleItem(baseQty, Number(s.base_price || 0), s.sell_unit || baseUnit, baseUnit, gojPerCoil);
    const tot = Number(s.total || 0);
    const prof = Number(s.line_profit || 0);
    totalSalesVal += tot;
    totalProfit += prof;
    events.push({
      date: String(s.date || '').slice(0, 10),
      priority: 4,
      seqId: s.id,
      kind: 'sale',
      type: 'Sale',
      ref: `#${s.ref || s.id}`,
      party: s.party,
      qty_in: 0,
      qty_out: +Number(disp.display_qty || 0).toFixed(4),
      base_delta: -baseQty,
      unit: disp.display_unit || baseUnit,
      unit_cost: +Number(disp.display_price || 0).toFixed(2),
      total: +tot.toFixed(2),
      profit: +prof.toFixed(2),
    });
  }

  for (const r of retRes.results) {
    const taggedUnit = parseReturnUnitTag(r.product_name || '');
    const baseQty = Number(r.qty || 0);
    const disp = toDisplaySaleItem(baseQty, Number(r.unit_price || 0), taggedUnit || baseUnit, baseUnit, gojPerCoil);
    const isSaleRet = r.return_type === 'sale_return';
    events.push({
      date: String(r.date || '').slice(0, 10),
      priority: isSaleRet ? 2 : 5,
      seqId: r.id,
      kind: 'return',
      type: isSaleRet ? 'Sale Return' : 'Purchase Return',
      ref: `RET-${r.id}`,
      party: r.party || 'Return',
      qty_in: isSaleRet ? +Number(disp.display_qty || 0).toFixed(4) : 0,
      qty_out: isSaleRet ? 0 : +Number(disp.display_qty || 0).toFixed(4),
      base_delta: isSaleRet ? baseQty : -baseQty,
      unit: disp.display_unit || baseUnit,
      unit_cost: +Number(disp.display_price || 0).toFixed(2),
      total: +Number(r.total_amount || 0).toFixed(2),
      profit: null,
    });
  }

  events.sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    if (a.priority !== b.priority) return a.priority - b.priority;
    return a.seqId - b.seqId;
  });

  let running = 0;
  let totalInBase = 0;
  let totalOutBase = 0;
  const withBalance = events.map((ev) => {
    if (ev.base_delta > 0) totalInBase += ev.base_delta;
    else totalOutBase += Math.abs(ev.base_delta);
    running = Math.round((running + ev.base_delta) * 1e6) / 1e6;
    return {
      date: ev.date,
      kind: ev.kind,
      type: ev.type,
      ref: ev.ref,
      party: ev.party,
      qty_in: ev.qty_in,
      qty_out: ev.qty_out,
      unit: ev.unit,
      unit_cost: ev.unit_cost,
      total: ev.total,
      profit: ev.profit,
      running_balance: running,
    };
  });

  const stockQty = Number(variantRow?.stock_qty ?? running);
  const costWac = Number(variantRow?.cost_wac ?? 0);

  return c.json({
    items: withBalance
      .reverse()
      .map((it) => ({
        ...it,
        unit_cost: hideCost && (it.kind === 'purchase' || it.kind === 'opening' || it.kind === 'adjust') ? 0 : it.unit_cost,
        profit: hideProfit ? null : it.profit,
      })),
    base_unit: baseUnit,
    goj_per_coil: gojPerCoil,
    product: variantRow
      ? {
          id: variantRow.id,
          name: variantRow.product_en,
          variant: variantRow.variant_en,
          brand: variantRow.brand_en,
          unit: baseUnit,
          stock_qty: stockQty,
          reorder_qty: Number(variantRow.reorder_qty ?? 5),
          cost_wac: hideCost ? 0 : +costWac.toFixed(2),
          sell_price: +Number(variantRow.sell_price ?? 0).toFixed(2),
          stock_value: hideCost ? 0 : +(Math.max(0, stockQty) * costWac).toFixed(2),
          total_in_qty: +totalInBase.toFixed(4),
          total_out_qty: +totalOutBase.toFixed(4),
          total_purchased_val: hideCost ? 0 : +totalPurchasedVal.toFixed(2),
          total_sales_val: +totalSalesVal.toFixed(2),
          total_profit: hideProfit ? 0 : +totalProfit.toFixed(2),
        }
      : null,
  });
});

// Corporate Monthly / Period Financial Statement (5 Reconciled Accounting Schedules: IAS 1 + IAS 7 + Position)
accounting.get('/monthly-statement', requirePerm('tab_reports_monthly'), async (c) => {
  await Promise.all([ensureSupplierCommissionsTable(c.env.DB), ensureFreeGiftColumns(c.env.DB)]);
  const user = c.get('user');
  const hideProfit = !hasPerm(user, 'view_profit');
  const today = new Date().toISOString().slice(0, 10);
  const from = (c.req.query('from') || `${today.slice(0, 7)}-01`).slice(0, 10);
  const to = (c.req.query('to') || today).slice(0, 10);
  if (from > to) {
    return c.json({ error: '"From" date cannot be after "To" date' }, 400);
  }

  const r2 = (n: number) => Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;

  const [
    shopRows,
    openingLedger,
    closingLedger,
    purMemosRes,
    saleMemosRes,
    purRetRow,
    saleRetRow,
    supDuePaidPeriodRow,
    custDueRecPeriodRow,
    supOpeningRow,
    supPurUpToRow,
    supPayUpToRow,
    custOpeningRow,
    custSaleUpToRow,
    custPayUpToRow,
    opexCatRes,
    nonOpexPeriodRes,
    nonOpexUpToRes,
    mfsProfitRow,
    cardProfitRow,
    supCommEarnedRes,
    capPeriodRow,
    capUpToRow,
    fundTxUpToRes,
    stockRow,
  ] = await Promise.all([
    c.env.DB.prepare("SELECT key, value FROM settings WHERE key IN ('shop_name_en', 'shop_name_bn', 'shop_address', 'shop_phone')")
      .all<{ key: string; value: string }>(),
    computeForwardCashLedger(c.env.DB, { beforeDate: from }),
    computeForwardCashLedger(c.env.DB, { upToDate: to }),
    c.env.DB.prepare(
      `SELECT pur.id, pur.memo_no, pur.date,
              COALESCE(NULLIF(TRIM(sup.name), ''), NULLIF(TRIM(pur.supplier_name), ''), 'Supplier') as supplier_name,
              ROUND(COALESCE(pur.final_payable, 0), 2) as final_payable,
              ROUND(COALESCE(pur.paid_amount, 0), 2) as paid_amount,
              ROUND(COALESCE(pur.final_payable, 0) - COALESCE(pur.paid_amount, 0), 2) as memo_due
       FROM purchases pur
       LEFT JOIN suppliers sup ON sup.id = pur.supplier_id
       WHERE pur.date >= ? AND pur.date <= ?
       ORDER BY pur.date DESC, pur.id DESC`
    )
      .bind(from, to)
      .all<{ id: number; memo_no: string; date: string; supplier_name: string; final_payable: number; paid_amount: number; memo_due: number }>(),
    c.env.DB.prepare(
      `SELECT s.id, s.memo_no, s.date,
              COALESCE(NULLIF(TRIM(cust.name), ''), NULLIF(TRIM(s.customer_name), ''), 'Walk-in') as customer_name,
              ROUND(COALESCE(s.net_total, 0), 2) as net_total,
              ROUND(COALESCE(s.paid_amount, 0), 2) as paid_amount,
              ROUND(COALESCE(s.net_total, 0) - COALESCE(s.paid_amount, 0), 2) as memo_due,
              ROUND(COALESCE(s.total_profit, 0), 2) as total_profit
       FROM sales s
       LEFT JOIN customers cust ON cust.id = s.customer_id
       WHERE s.date >= ? AND s.date <= ?
       ORDER BY s.date DESC, s.id DESC`
    )
      .bind(from, to)
      .all<{ id: number; memo_no: string; date: string; customer_name: string; net_total: number; paid_amount: number; memo_due: number; total_profit: number }>(),
    c.env.DB.prepare(
      "SELECT COALESCE(SUM(total_amount), 0) as total, COUNT(*) as cnt FROM returns WHERE return_type = 'purchase_return' AND date >= ? AND date <= ?"
    )
      .bind(from, to)
      .first<{ total: number; cnt: number }>()
      .catch(() => ({ total: 0, cnt: 0 })),
    c.env.DB.prepare(
      `SELECT COALESCE(SUM(r.total_amount), 0) as total,
              COALESCE(SUM(r.total_amount - r.qty * COALESCE(NULLIF(v.cost_wac, 0), v.last_purchase_cost, r.unit_price, 0)), 0) as ret_profit,
              COUNT(*) as cnt
       FROM returns r
       LEFT JOIN variants v ON v.id = r.variant_id
       WHERE r.return_type = 'sale_return' AND r.date >= ? AND r.date <= ?`
    )
      .bind(from, to)
      .first<{ total: number; ret_profit: number; cnt: number }>()
      .catch(() => ({ total: 0, ret_profit: 0, cnt: 0 })),
    c.env.DB.prepare(
      `SELECT COALESCE(SUM(amount), 0) as total
       FROM party_payments
       WHERE party_type = 'supplier' AND payment_type != 'cash_paid' AND COALESCE(memo_type, '') != 'return'
         AND substr(COALESCE(NULLIF(paid_at, ''), created_at), 1, 10) >= ?
         AND substr(COALESCE(NULLIF(paid_at, ''), created_at), 1, 10) <= ?`
    )
      .bind(from, to)
      .first<{ total: number }>(),
    c.env.DB.prepare(
      `SELECT COALESCE(SUM(amount), 0) as total
       FROM party_payments
       WHERE party_type = 'customer' AND payment_type != 'cash_paid' AND COALESCE(memo_type, '') != 'return'
         AND substr(COALESCE(NULLIF(paid_at, ''), created_at), 1, 10) >= ?
         AND substr(COALESCE(NULLIF(paid_at, ''), created_at), 1, 10) <= ?`
    )
      .bind(from, to)
      .first<{ total: number }>(),
    c.env.DB.prepare('SELECT COALESCE(SUM(opening_due), 0) as total FROM suppliers').first<{ total: number }>(),
    c.env.DB.prepare(
      'SELECT COALESCE(SUM(final_payable - paid_amount), 0) as total FROM purchases WHERE supplier_id IS NOT NULL AND date <= ?'
    )
      .bind(to)
      .first<{ total: number }>(),
    c.env.DB.prepare(
      "SELECT COALESCE(SUM(amount), 0) as total FROM party_payments WHERE party_type = 'supplier' AND payment_type != 'cash_paid' AND substr(COALESCE(NULLIF(paid_at, ''), created_at), 1, 10) <= ?"
    )
      .bind(to)
      .first<{ total: number }>(),
    c.env.DB.prepare('SELECT COALESCE(SUM(opening_due), 0) as total FROM customers').first<{ total: number }>(),
    c.env.DB.prepare(
      'SELECT COALESCE(SUM(net_total - paid_amount), 0) as total FROM sales WHERE customer_id IS NOT NULL AND date <= ?'
    )
      .bind(to)
      .first<{ total: number }>(),
    c.env.DB.prepare(
      "SELECT COALESCE(SUM(amount), 0) as total FROM party_payments WHERE party_type = 'customer' AND payment_type != 'cash_paid' AND substr(COALESCE(NULLIF(paid_at, ''), created_at), 1, 10) <= ?"
    )
      .bind(to)
      .first<{ total: number }>(),
    c.env.DB.prepare(
      `SELECT category, COUNT(*) as cnt, ROUND(COALESCE(SUM(amount), 0), 2) as total
       FROM expenses
       WHERE date >= ? AND date <= ?
         AND COALESCE(accounting_type, 'operating_expense') = 'operating_expense'
       GROUP BY category
       ORDER BY total DESC`
    )
      .bind(from, to)
      .all<{ category: string; cnt: number; total: number }>(),
    c.env.DB.prepare(
      `SELECT accounting_type, ROUND(COALESCE(SUM(amount), 0), 2) as total
       FROM expenses
       WHERE date >= ? AND date <= ?
         AND accounting_type IN ('fixed_asset', 'security_deposit', 'owner_drawing', 'owner_capital')
       GROUP BY accounting_type`
    )
      .bind(from, to)
      .all<{ accounting_type: string; total: number }>(),
    c.env.DB.prepare(
      `SELECT accounting_type, ROUND(COALESCE(SUM(amount), 0), 2) as total
       FROM expenses
       WHERE date <= ?
         AND accounting_type IN ('fixed_asset', 'security_deposit', 'owner_drawing', 'owner_capital')
       GROUP BY accounting_type`
    )
      .bind(to)
      .all<{ accounting_type: string; total: number }>(),
    c.env.DB.prepare(
      `SELECT COALESCE(SUM(profit_amount), 0) as profit
       FROM mobile_transactions
       WHERE date >= ? AND date <= ? AND status = 'completed' AND COALESCE(sub_type, '') != 'reversal'`
    )
      .bind(from, to)
      .first<{ profit: number }>()
      .catch(() => ({ profit: 0 })),
    c.env.DB.prepare(
      `SELECT COALESCE(SUM(profit_amount), 0) as profit
       FROM card_transactions
       WHERE date >= ? AND date <= ? AND tx_type = 'sell'`
    )
      .bind(from, to)
      .first<{ profit: number }>()
      .catch(() => ({ profit: 0 })),
    c.env.DB.prepare(
      `SELECT sc.id, sc.supplier_id, COALESCE(s.name, 'Supplier') as supplier_name,
              sc.date, sc.target_month, sc.earned_date, sc.title, sc.memo_nos_summary,
              ROUND(sc.amount, 2) as amount, sc.settlement_mode,
              COALESCE(a.name, '') as account_name, COALESCE(sc.note, '') as note
       FROM supplier_commissions sc
       LEFT JOIN suppliers s ON s.id = sc.supplier_id
       LEFT JOIN accounts a ON a.id = sc.account_id
       WHERE sc.earned_date >= ? AND sc.earned_date <= ?
       ORDER BY sc.earned_date ASC, sc.id ASC`
    )
      .bind(from, to)
      .all<{
        id: number;
        supplier_id: number;
        supplier_name: string;
        date: string;
        target_month: string;
        earned_date: string;
        title: string;
        memo_nos_summary: string;
        amount: number;
        settlement_mode: string;
        account_name: string;
        note: string;
      }>()
      .catch(() => ({ results: [] })),
    c.env.DB.prepare('SELECT COALESCE(SUM(amount), 0) as total FROM capital_entries WHERE date >= ? AND date <= ?')
      .bind(from, to)
      .first<{ total: number }>(),
    c.env.DB.prepare('SELECT COALESCE(SUM(amount), 0) as total FROM capital_entries WHERE date <= ?')
      .bind(to)
      .first<{ total: number }>(),
    c.env.DB.prepare(
      `SELECT ft.holder_id, COALESCE(fh.name, 'Member') as name, COALESCE(fh.holder_type, 'member_deposit') as holder_type,
              ft.date, ft.direction, ft.amount
       FROM fund_transactions ft
       LEFT JOIN fund_holders fh ON fh.id = ft.holder_id
       WHERE ft.date <= ?
       ORDER BY ft.date ASC, ft.id ASC`
    )
      .bind(to)
      .all<{ holder_id: number; name: string; holder_type: string; date: string; direction: 'in' | 'out'; amount: number }>()
      .catch(() => ({ results: [] })),
    c.env.DB.prepare(
      `SELECT ${STOCK_VALUE_SQL}
            + COALESCE((SELECT SUM(MAX(0, stock_qty) * COALESCE(avg_cost, 0)) FROM recharge_cards), 0) as total`
    ).first<{ total: number }>(),
  ]);

  const shopMap: Record<string, string> = {};
  for (const s of shopRows.results) shopMap[s.key] = s.value;

  const nonOpPeriod: Record<string, number> = {};
  for (const r of nonOpexPeriodRes.results) nonOpPeriod[r.accounting_type] = Number(r.total || 0);
  const nonOpUpTo: Record<string, number> = {};
  for (const r of nonOpexUpToRes.results) nonOpUpTo[r.accounting_type] = Number(r.total || 0);

  // Schedule 1: Purchases & Supplier Payables
  const purMemos = purMemosRes.results;
  const purBilled = r2(purMemos.reduce((s, p) => s + Number(p.final_payable || 0), 0));
  const purMemoPaid = r2(purMemos.reduce((s, p) => s + Number(p.paid_amount || 0), 0));
  const purReturns = r2(Number(purRetRow?.total || 0));
  const purNet = r2(purBilled - purReturns);
  const purDuePaid = r2(Number(supDuePaidPeriodRow?.total || 0));
  const purTotalPaid = r2(purMemoPaid + purDuePaid);
  const purPeriodCredit = r2(purBilled - purMemoPaid);
  const supplierDueClosing = r2(
    Number(supOpeningRow?.total || 0) + Number(supPurUpToRow?.total || 0) - Number(supPayUpToRow?.total || 0)
  );

  // Schedule 2: Sales & Collections
  const saleMemos = saleMemosRes.results;
  const salesGross = r2(saleMemos.reduce((s, x) => s + Number(x.net_total || 0), 0));
  const salesMemoCash = r2(saleMemos.reduce((s, x) => s + Number(x.paid_amount || 0), 0));
  const salesGrossProfitRaw = saleMemos.reduce((s, x) => s + Number(x.total_profit || 0), 0);
  const salesReturns = r2(Number(saleRetRow?.total || 0));
  const salesNet = r2(salesGross - salesReturns);
  const custDueCollected = r2(Number(custDueRecPeriodRow?.total || 0));
  const salesTotalCashReceived = r2(salesMemoCash + custDueCollected);
  const salesPeriodDue = r2(salesGross - salesMemoCash);
  const customerDueClosing = r2(
    Number(custOpeningRow?.total || 0) + Number(custSaleUpToRow?.total || 0) - Number(custPayUpToRow?.total || 0)
  );

  // Schedule 3: Income, Expenses & Profit (IAS 1 P&L)
  const productGrossProfit = r2(salesGrossProfitRaw - Number(saleRetRow?.ret_profit || 0));
  const cogs = r2(salesNet - productGrossProfit);
  const grossMarginPct = salesNet > 0.005 ? +((productGrossProfit / salesNet) * 100).toFixed(1) : 0;
  const mfsCardProfit = r2(Number(mfsProfitRow?.profit || 0) + Number(cardProfitRow?.profit || 0));
  const supplierCommissionsList = supCommEarnedRes.results;
  const supplierCommissionProfit = r2(supplierCommissionsList.reduce((s, r) => s + Number(r.amount || 0), 0));
  const totalGrossIncome = r2(productGrossProfit + mfsCardProfit + supplierCommissionProfit);
  const expenseCategories = opexCatRes.results;
  const totalOpex = r2(expenseCategories.reduce((s, e) => s + Number(e.total || 0), 0));
  const netProfit = r2(totalGrossIncome - totalOpex);
  const netMarginPct = salesNet > 0.005 ? +((netProfit / salesNet) * 100).toFixed(1) : 0;

  // Schedule 4: Loans, Member Deposits & Total Liabilities (point-in-time as of `to`)
  const holderMap = new Map<
    number,
    { holder_id: number; name: string; holder_type: string; period_in: number; period_out: number; closing_liability: number }
  >();
  let loansPeriodIn = 0;
  let loansPeriodOut = 0;
  let loansClosing = 0;
  for (const ft of fundTxUpToRes.results) {
    const amt = Number(ft.amount || 0);
    const inPeriod = ft.date >= from && ft.date <= to;
    const rec = holderMap.get(ft.holder_id) || {
      holder_id: ft.holder_id,
      name: ft.name,
      holder_type: ft.holder_type,
      period_in: 0,
      period_out: 0,
      closing_liability: 0,
    };
    if (ft.direction === 'in') {
      rec.closing_liability = r2(rec.closing_liability + amt);
      loansClosing = r2(loansClosing + amt);
      if (inPeriod) {
        rec.period_in = r2(rec.period_in + amt);
        loansPeriodIn = r2(loansPeriodIn + amt);
      }
    } else {
      rec.closing_liability = r2(rec.closing_liability - amt);
      loansClosing = r2(loansClosing - amt);
      if (inPeriod) {
        rec.period_out = r2(rec.period_out + amt);
        loansPeriodOut = r2(loansPeriodOut + amt);
      }
    }
    holderMap.set(ft.holder_id, rec);
  }
  const loanHolders = Array.from(holderMap.values())
    .filter((h) => Math.abs(h.closing_liability) > 0.005 || h.period_in > 0 || h.period_out > 0)
    .sort((a, b) => b.closing_liability - a.closing_liability);

  const totalLiabilitiesClosing = r2(supplierDueClosing + loansClosing);
  const capitalPeriodIn = r2(Number(capPeriodRow?.total || 0) + (nonOpPeriod.owner_capital || 0));
  const capitalClosing = r2(Number(capUpToRow?.total || 0) + (nonOpUpTo.owner_capital || 0));
  const fixedAssetsPeriod = r2(nonOpPeriod.fixed_asset || 0);
  const securityDepositsPeriod = r2(nonOpPeriod.security_deposit || 0);
  const ownerDrawingsPeriod = r2(nonOpPeriod.owner_drawing || 0);
  const capitalOutflowsPeriod = r2(fixedAssetsPeriod + securityDepositsPeriod + ownerDrawingsPeriod);

  // Schedule 5: Direct Cash Flow Reconciliation & Final Closing Balance (exact Forward Cash Ledger math!)
  const ob = openingLedger.cash_breakdown;
  const cb = closingLedger.cash_breakdown;
  const diffB = (k: keyof typeof cb) => r2(Number(cb[k] || 0) - Number(ob[k] || 0));

  const openingCashBank = r2(openingLedger.cash_and_bank_total);
  const periodCashIn = diffB('total_in');
  const periodCashOut = diffB('total_out');
  const periodReconcilAdj = diffB('reconciliation_adj');
  const netCashChange = r2(periodCashIn - periodCashOut + periodReconcilAdj);
  const closingCashBank = r2(closingLedger.cash_and_bank_total);

  const cashInHandClosing = r2(
    closingLedger.accounts.filter((a) => a.type === 'cash').reduce((s, a) => s + Number(a.balance || 0), 0)
  );
  const bankClosing = r2(
    closingLedger.accounts.filter((a) => a.type === 'bank').reduce((s, a) => s + Number(a.balance || 0), 0)
  );
  const mfsClosing = r2(closingLedger.mfs_total);
  const totalLiquidClosing = r2(closingLedger.all_liquid_total);

  const stockValueCurrent = r2(Number(stockRow?.total || 0));
  const fixedAssetsClosing = r2(nonOpUpTo.fixed_asset || 0);
  const securityDepositsClosing = r2(nonOpUpTo.security_deposit || 0);
  const totalAssetsSnapshot = r2(
    totalLiquidClosing + stockValueCurrent + customerDueClosing + fixedAssetsClosing + securityDepositsClosing
  );
  const netBusinessWorth = r2(totalAssetsSnapshot - totalLiabilitiesClosing);

  return c.json({
    from,
    to,
    shop: {
      name: shopMap.shop_name_en || 'Ijma Enterprise',
      name_bn: shopMap.shop_name_bn || '',
      address: shopMap.shop_address || '',
      phone: shopMap.shop_phone || '',
    },
    purchases: {
      memo_count: purMemos.length,
      total_billed: purBilled,
      returns: purReturns,
      net_purchases: purNet,
      memo_paid: purMemoPaid,
      due_paid: purDuePaid,
      total_paid: purTotalPaid,
      period_credit: purPeriodCredit,
      closing_supplier_due: supplierDueClosing,
      memos: purMemos,
    },
    sales: {
      memo_count: saleMemos.length,
      gross_sales: salesGross,
      returns: salesReturns,
      net_sales: salesNet,
      memo_cash_received: salesMemoCash,
      due_collected: custDueCollected,
      total_cash_received: salesTotalCashReceived,
      period_due_sales: salesPeriodDue,
      closing_customer_due: customerDueClosing,
      memos: hideProfit ? saleMemos.map((m) => ({ ...m, total_profit: 0 })) : saleMemos,
    },
    profit_loss: {
      net_sales: salesNet,
      cogs: hideProfit ? 0 : cogs,
      product_gross_profit: hideProfit ? 0 : productGrossProfit,
      gross_margin_pct: hideProfit ? 0 : grossMarginPct,
      mfs_card_profit: hideProfit ? 0 : mfsCardProfit,
      supplier_commission_profit: hideProfit ? 0 : supplierCommissionProfit,
      supplier_commissions: hideProfit ? [] : supplierCommissionsList,
      total_gross_income: hideProfit ? 0 : totalGrossIncome,
      operating_expenses: totalOpex,
      net_profit: hideProfit ? 0 : netProfit,
      net_margin_pct: hideProfit ? 0 : netMarginPct,
      expense_categories: expenseCategories,
    },
    liabilities_funding: {
      supplier_due_closing: supplierDueClosing,
      loans_period_in: loansPeriodIn,
      loans_period_out: loansPeriodOut,
      loans_closing: loansClosing,
      total_liabilities_closing: totalLiabilitiesClosing,
      loan_holders: loanHolders,
      capital_period_in: capitalPeriodIn,
      capital_closing: capitalClosing,
      fixed_assets_period: fixedAssetsPeriod,
      security_deposits_period: securityDepositsPeriod,
      owner_drawings_period: ownerDrawingsPeriod,
      capital_outflows_period: capitalOutflowsPeriod,
    },
    cash_flow: {
      opening_cash_bank: openingCashBank,
      opening_mfs: r2(openingLedger.mfs_total),
      opening_total_liquid: r2(openingLedger.all_liquid_total),
      total_in: periodCashIn,
      total_out: periodCashOut,
      reconciliation_adj: periodReconcilAdj,
      net_cash_change: netCashChange,
      closing_cash_bank: closingCashBank,
      cash_in_hand: cashInHandClosing,
      bank_balance: bankClosing,
      mfs_wallets: mfsClosing,
      total_liquid_closing: totalLiquidClosing,
      reconciled: Math.abs(openingCashBank + netCashChange - closingCashBank) <= 0.02,
      inflows: {
        sales_cash: diffB('sales_cash_in'),
        customer_due: diffB('customer_due_in'),
        capital_in: diffB('capital_in'),
        loans_deposits_in: diffB('fund_deposit_in'),
        supplier_commission_in: diffB('supplier_commission_in'),
        mobile_mfs_in: diffB('mobile_cash_in'),
        card_sales_in: diffB('card_cash_in'),
        purchase_return_in: diffB('purchase_return_in'),
      },
      outflows: {
        purchases_paid: diffB('purchases_paid_out'),
        supplier_due_paid: diffB('supplier_due_out'),
        operating_expenses: diffB('operating_expenses_out'),
        fixed_assets: diffB('fixed_assets_out'),
        security_deposits: diffB('security_deposit_out'),
        owner_drawings: diffB('owner_drawings_out'),
        loans_deposits_out: diffB('fund_return_out'),
        mobile_mfs_out: diffB('mobile_cash_out'),
        card_purchase_out: diffB('card_cash_out'),
        sale_return_out: diffB('sale_return_out'),
      },
    },
    position: {
      total_liquid: totalLiquidClosing,
      stock_value: stockValueCurrent,
      customer_due: customerDueClosing,
      fixed_assets: fixedAssetsClosing,
      security_deposits: securityDepositsClosing,
      total_assets: totalAssetsSnapshot,
      total_liabilities: totalLiabilitiesClosing,
      net_worth: netBusinessWorth,
    },
  });
});

export default accounting;
