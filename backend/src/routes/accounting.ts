import { Hono } from 'hono';
import { authMiddleware, requireRole } from '../middleware/auth';
import { postJournalEntry, reverseJournalEntry, toPaisa } from '../lib/journal';
import { getGojPerCoil, parseReturnUnitTag, toDisplaySaleItem } from '../lib/units';
import { computeForwardCashLedger } from '../lib/cashflow';
import { getCashBookData } from '../lib/cashBook';
import type { AppVariables, Env } from '../types';

const accounting = new Hono<{ Bindings: Env; Variables: AppVariables }>();
accounting.use('*', authMiddleware, requireRole('admin', 'accounts'));

accounting.get('/coa', async (c) => {
  const { results } = await c.env.DB.prepare('SELECT * FROM chart_of_accounts ORDER BY code ASC').all();
  return c.json({ accounts: results });
});

accounting.post('/coa', requireRole('admin', 'accounts'), async (c) => {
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

accounting.patch('/coa/:id', requireRole('admin', 'accounts'), async (c) => {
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

accounting.post('/journals', requireRole('admin', 'accounts'), async (c) => {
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

accounting.post('/journals/:id/reverse', requireRole('admin', 'accounts'), async (c) => {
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

accounting.post('/periods/lock', requireRole('admin'), async (c) => {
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

accounting.get('/audit-logs', requireRole('admin', 'accounts'), async (c) => {
  const { results } = await c.env.DB.prepare('SELECT * FROM audit_logs ORDER BY id DESC LIMIT 200').all();
  return c.json({ logs: results });
});

accounting.get('/opening-audit', async (c) => {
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

accounting.post('/opening-lock', requireRole('admin'), async (c) => {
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
accounting.get('/cash-book', async (c) => {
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
    return c.json({ error: err instanceof Error ? err.message : String(err) }, 500);
  }
});

// Forward Cash Summary & Historical Date Opening/Closing Checker
accounting.get('/cash-summary', async (c) => {
  const today = new Date().toISOString().slice(0, 10);
  const date = c.req.query('date') || today;
  const [openingLedger, closingLedger] = await Promise.all([
    computeForwardCashLedger(c.env.DB, { beforeDate: date }),
    computeForwardCashLedger(c.env.DB, { upToDate: date }),
  ]);

  const accounts = closingLedger.accounts
    .filter((a) => a.is_active)
    .map((a) => {
      const openBal = openingLedger.balances[a.id] ?? 0;
      const closeBal = a.balance;
      return {
        id: a.id,
        name: a.name,
        type: a.type,
        opening_balance: openBal,
        day_change: +(closeBal - openBal).toFixed(2),
        closing_balance: closeBal,
      };
    });

  return c.json({
    date,
    opening_cash: openingLedger.cash_and_bank_total,
    closing_cash: closingLedger.cash_and_bank_total,
    day_net_cash: +(closingLedger.cash_and_bank_total - openingLedger.cash_and_bank_total).toFixed(2),
    opening_mfs: openingLedger.mfs_total,
    closing_mfs: closingLedger.mfs_total,
    opening_total_liquid: openingLedger.all_liquid_total,
    closing_total_liquid: closingLedger.all_liquid_total,
    accounts,
    opening_breakdown: openingLedger.cash_breakdown,
    closing_breakdown: closingLedger.cash_breakdown,
  });
});

// T-Account Cash & Wallet Book (Dr. Left = Receipts, Cr. Right = Payments)
accounting.get('/t-ledger', async (c) => {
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
       AND COALESCE(memo_type, '') != 'return'
     ORDER BY id ASC`
  ).bind(from, to).all<{ id: number; date: string; party_type: string; amount: number; payment_type: string; memo_no: string | null; note: string; account_id: number }>();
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
    return c.json({ error: err instanceof Error ? err.message : String(err) }, 500);
  }
});

// Financial Statements: P&L (COGS = Actual Cost of Goods Sold) & Balance Sheet Summary
accounting.get('/statements', async (c) => {
  const today = new Date().toISOString().slice(0, 10);
  const from = c.req.query('from') || today.slice(0, 4) + '-01-01';
  const to = c.req.query('to') || today;

  const salesAgg = await c.env.DB.prepare(
    'SELECT COALESCE(SUM(net_total), 0) as net_sales, COALESCE(SUM(total_profit), 0) as gross_profit FROM sales WHERE date >= ? AND date <= ?'
  ).bind(from, to).first<{ net_sales: number; gross_profit: number }>();

  const mfsAgg = await c.env.DB.prepare(
    "SELECT COALESCE(SUM(profit_amount), 0) as mfs_profit FROM mobile_transactions WHERE date >= ? AND date <= ? AND status = 'completed' AND COALESCE(sub_type, '') != 'reversal'"
  ).bind(from, to).first<{ mfs_profit: number }>();

  const cardAgg = await c.env.DB.prepare(
    "SELECT COALESCE(SUM(profit_amount), 0) as card_profit FROM card_transactions WHERE date >= ? AND date <= ? AND tx_type = 'sell'"
  ).bind(from, to).first<{ card_profit: number }>();

  const expAgg = await c.env.DB.prepare(
    "SELECT COALESCE(SUM(amount), 0) as op_exp FROM expenses WHERE date >= ? AND date <= ? AND accounting_type NOT IN ('fixed_asset', 'security_deposit', 'owner_capital', 'owner_drawing')"
  ).bind(from, to).first<{ op_exp: number }>();

  const netSales = +(salesAgg?.net_sales ?? 0).toFixed(2);
  const salesGrossProfit = +(salesAgg?.gross_profit ?? 0).toFixed(2);
  const cogs = +(netSales - salesGrossProfit).toFixed(2);
  const otherIncome = +((mfsAgg?.mfs_profit ?? 0) + (cardAgg?.card_profit ?? 0)).toFixed(2);
  const totalGrossProfit = +(salesGrossProfit + otherIncome).toFixed(2);
  const operatingExpenses = +(expAgg?.op_exp ?? 0).toFixed(2);
  const netProfit = +(totalGrossProfit - operatingExpenses).toFixed(2);

  return c.json({
    from,
    to,
    pnl: {
      net_sales: netSales,
      cogs,
      sales_gross_profit: salesGrossProfit,
      mfs_card_profit: otherIncome,
      total_gross_profit: totalGrossProfit,
      operating_expenses: operatingExpenses,
      net_profit: netProfit,
    },
  });
});

// Monthly & Yearly Performance
accounting.get('/performance', async (c) => {
  const mode = c.req.query('mode') === 'yearly' ? 'yearly' : 'monthly';
  const year = c.req.query('year') || new Date().toISOString().slice(0, 4);
  const groupExpr = mode === 'yearly' ? "substr(date, 1, 4)" : "substr(date, 1, 7)";
  const whereYear = mode === 'monthly' ? "WHERE substr(date, 1, 4) = ?" : "";
  const bindArgs = mode === 'monthly' ? [year] : [];

  const { results: salesRows } = await c.env.DB.prepare(
    `SELECT ${groupExpr} as period, COALESCE(SUM(net_total), 0) as net_sales, COALESCE(SUM(total_profit), 0) as gross_profit
     FROM sales ${whereYear} GROUP BY period ORDER BY period ASC`
  ).bind(...bindArgs).all<{ period: string; net_sales: number; gross_profit: number }>();

  const { results: expRows } = await c.env.DB.prepare(
    `SELECT ${groupExpr} as period, COALESCE(SUM(amount), 0) as expenses
     FROM expenses ${whereYear ? whereYear + " AND" : "WHERE"} accounting_type NOT IN ('fixed_asset', 'security_deposit', 'owner_capital', 'owner_drawing')
     GROUP BY period ORDER BY period ASC`
  ).bind(...bindArgs).all<{ period: string; expenses: number }>();

  const expMap = new Map(expRows.map((r) => [r.period, Number(r.expenses || 0)]));
  const rows = salesRows.map((r, idx) => {
    const netSales = +Number(r.net_sales || 0).toFixed(2);
    const grossProfit = +Number(r.gross_profit || 0).toFixed(2);
    const cogs = +(netSales - grossProfit).toFixed(2);
    const expenses = +(expMap.get(r.period) || 0).toFixed(2);
    const netProfit = +(grossProfit - expenses).toFixed(2);
    const grossMargin = netSales > 0 ? +((grossProfit / netSales) * 100).toFixed(1) : 0;
    const netMargin = netSales > 0 ? +((netProfit / netSales) * 100).toFixed(1) : 0;
    const prevSales = idx > 0 ? Number(salesRows[idx - 1].net_sales || 0) : 0;
    const growthPct = prevSales > 0 ? +(((netSales - prevSales) / prevSales) * 100).toFixed(1) : null;
    return { period: r.period, net_sales: netSales, cogs, gross_profit: grossProfit, gross_margin: grossMargin, expenses, net_profit: netProfit, net_margin: netMargin, growth_pct: growthPct };
  });

  return c.json({ mode, year, rows });
});

// Sales Analytics: Executive Summary, Top Categories, Top Companies, Top Customers & Best-Selling Products
accounting.get('/analytics', async (c) => {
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

  return c.json({
    from,
    to,
    goj_per_coil: gojPerCoil,
    summary: {
      total_sales: totalSales,
      total_profit: totalProfit,
      margin_pct: totalSales > 0.005 ? +((totalProfit / totalSales) * 100).toFixed(1) : 0,
      memo_count: memoCount,
      avg_bill: memoCount > 0 ? +(totalSales / memoCount).toFixed(2) : 0,
      unique_customers: Number(sumRow?.unique_customers || 0),
    },
    top_categories: catRes.results,
    top_brands: brandRes.results,
    top_customers: custRes.results,
    top_products: prodRes.results,
  });
});

// Product Ledger (Complete Kardex): Opening, Purchases, Sales, Returns & Manual Adjustments with exact chronological Running Balance
accounting.get('/product-ledger/:variantId', async (c) => {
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
              pi.qty as base_qty, pi.exact_unit_cost as unit_cost, pi.net_value as total
       FROM purchase_items pi
       JOIN purchases p ON p.id = pi.purchase_id
       WHERE pi.variant_id = ?
       ORDER BY p.date ASC, pi.id ASC`
    )
      .bind(variantId)
      .all<{ id: number; date: string; ref: string; party: string; base_qty: number; unit_cost: number; total: number }>(),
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
    const tot = Number(p.total || 0);
    totalPurchasedVal += tot;
    events.push({
      date: String(p.date || '').slice(0, 10),
      priority: 1,
      seqId: p.id,
      kind: 'purchase',
      type: 'Purchase',
      ref: p.ref || `PUR-${p.id}`,
      party: p.party,
      qty_in: +q.toFixed(4),
      qty_out: 0,
      base_delta: q,
      unit: baseUnit,
      unit_cost: +Number(p.unit_cost || 0).toFixed(2),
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
    items: withBalance.reverse(),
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
          cost_wac: +costWac.toFixed(2),
          sell_price: +Number(variantRow.sell_price ?? 0).toFixed(2),
          stock_value: +(Math.max(0, stockQty) * costWac).toFixed(2),
          total_in_qty: +totalInBase.toFixed(4),
          total_out_qty: +totalOutBase.toFixed(4),
          total_purchased_val: +totalPurchasedVal.toFixed(2),
          total_sales_val: +totalSalesVal.toFixed(2),
          total_profit: +totalProfit.toFixed(2),
        }
      : null,
  });
});

export default accounting;
