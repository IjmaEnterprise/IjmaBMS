import { Hono } from 'hono';
import type { AppVariables, Env } from '../types';
import { authMiddleware, requireAnyPerm, requirePerm } from '../middleware/auth';
import { hasPerm, isAccountAllowed } from '../lib/permissions';
import { syncAccountBalances } from '../lib/cashflow';
import { assertPeriodOpen } from '../lib/journal';
import { logAudit } from '../lib/audit';
import { triggerPortalShareAutoSync } from '../lib/portalShare';
import { ALL_STOCK_VALUE_SQL, ensureSupplierCommissionsTable } from '../lib/supplierCommissions';
import {
  ensureLiabilityFundTables,
  summarizeFundHolders,
  computeMemberStatement,
  validateFundReturn,
  type FundHolderRow,
  type FundTransactionRow,
  type HolderType,
} from '../lib/liabilityFunds';

const expenses = new Hono<{ Bindings: Env; Variables: AppVariables }>();
expenses.use('*', authMiddleware);

expenses.get('/categories', requirePerm('page_expenses'), async (c) => {
  const { results } = await c.env.DB.prepare(
    'SELECT * FROM expense_categories ORDER BY accounting_type ASC, name ASC'
  ).all();
  return c.json({ items: results });
});

expenses.post('/categories', requirePerm('page_expenses'), async (c) => {
  const body = await c.req.json<{ name: string; accounting_type?: string }>();
  const name = (body.name || '').trim();
  if (!name) return c.json({ error: 'Category name required' }, 400);
  const accountingType =
    body.accounting_type === 'fixed_asset' || body.accounting_type === 'security_deposit'
      ? body.accounting_type
      : 'operating_expense';
  try {
    const res = await c.env.DB.prepare(
      'INSERT INTO expense_categories (name, accounting_type) VALUES (?, ?)'
    )
      .bind(name, accountingType)
      .run();
    return c.json({ id: res.meta.last_row_id, name, accounting_type: accountingType }, 201);
  } catch {
    return c.json({ error: 'Category already exists' }, 400);
  }
});

expenses.get('/', requirePerm('page_expenses'), async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT e.*, a.name as account_name
     FROM expenses e
     LEFT JOIN accounts a ON a.id = e.account_id
     ORDER BY e.date DESC, e.id DESC`
  ).all<{ accounting_type: string; amount: number }>();

  let totalOperating = 0;
  let totalFixedAsset = 0;
  let totalSecurityDeposit = 0;
  let totalOwnerDrawing = 0;
  for (const r of results) {
    const amt = Number(r.amount || 0);
    if (r.accounting_type === 'fixed_asset') totalFixedAsset += amt;
    else if (r.accounting_type === 'security_deposit') totalSecurityDeposit += amt;
    else if (r.accounting_type === 'owner_drawing') totalOwnerDrawing += amt;
    else if (r.accounting_type === 'owner_capital') {
      // owner_capital is an inflow, not an operating expense
    } else {
      totalOperating += amt;
    }
  }

  return c.json({
    items: results,
    summary: {
      total_operating_expense: +totalOperating.toFixed(2),
      total_fixed_asset: +totalFixedAsset.toFixed(2),
      total_security_deposit: +totalSecurityDeposit.toFixed(2),
      total_owner_drawing: +totalOwnerDrawing.toFixed(2),
      grand_total: +(totalOperating + totalFixedAsset + totalSecurityDeposit + totalOwnerDrawing).toFixed(2),
    },
  });
});

expenses.post('/', requirePerm('page_expenses'), async (c) => {
  const user = c.get('user');
  const body = await c.req.json<{
    date?: string;
    category: string;
    accounting_type?: string;
    amount: number;
    account_id?: number;
    note?: string;
  }>();

  const amount = Math.round(Number(body.amount || 0) * 100) / 100;
  if (!Number.isFinite(amount) || amount <= 0) return c.json({ error: 'Amount must be > 0' }, 400);
  const category = (body.category || '').trim();
  if (!category) return c.json({ error: 'Category is required' }, 400);

  const accountingType = ['fixed_asset', 'owner_drawing', 'owner_capital', 'security_deposit'].includes(body.accounting_type || '')
    ? (body.accounting_type as string)
    : 'operating_expense';
  const accountId = Number(body.account_id || 1);
  if (!isAccountAllowed(user, accountId)) {
    return c.json({ error: 'Forbidden: you do not have access to the selected payment account' }, 403);
  }
  const acc = await c.env.DB.prepare('SELECT id FROM accounts WHERE id = ?').bind(accountId).first();
  if (!acc) return c.json({ error: 'Invalid account' }, 400);

  const date = (body.date || new Date().toISOString().slice(0, 10)).slice(0, 10);
  try {
    await assertPeriodOpen(c.env.DB, date);
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Accounting period is locked' }, 400);
  }

  const note = (body.note || '').trim();

  const res = await c.env.DB.prepare(
    `INSERT INTO expenses (date, category, accounting_type, amount, account_id, paid_by, note, user_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(date, category, accountingType, amount, accountId, String(accountId), note, user.id)
    .run();

  const expenseId = Number(res.meta.last_row_id);
  const isInflow = accountingType === 'owner_capital';

  await c.env.DB.prepare(
    "INSERT INTO account_transactions (account_id, date, direction, category, amount, ref_type, ref_id, note, user_id) VALUES (?, ?, ?, ?, ?, 'expense', ?, ?, ?)"
  )
    .bind(accountId, date, isInflow ? 'in' : 'out', accountingType, amount, expenseId, `${category}${note ? ': ' + note : ''}`, user.id)
    .run();

  await syncAccountBalances(c.env.DB);
  await logAudit(c.env.DB, user.id, 'create', 'expenses', expenseId, JSON.stringify({ date, category, accounting_type: accountingType, amount, account_id: accountId, note }));

  return c.json({ id: expenseId }, 201);
});

expenses.put('/:id', requirePerm('page_expenses'), requirePerm('edit_delete_records'), async (c) => {
  const user = c.get('user');
  const id = Number(c.req.param('id'));
  const existing = await c.env.DB.prepare('SELECT date, amount, account_id, accounting_type, category FROM expenses WHERE id = ?')
    .bind(id)
    .first<{ date: string; amount: number; account_id: number; accounting_type: string; category: string }>();
  if (!existing) return c.json({ error: 'Expense not found' }, 404);

  const body = await c.req.json<{
    date?: string;
    category: string;
    accounting_type?: string;
    amount: number;
    account_id?: number;
    note?: string;
  }>();

  const amount = Math.round(Number(body.amount || 0) * 100) / 100;
  if (!Number.isFinite(amount) || amount <= 0) return c.json({ error: 'Amount must be > 0' }, 400);
  const category = (body.category || '').trim();
  if (!category) return c.json({ error: 'Category is required' }, 400);

  const accountingType = ['fixed_asset', 'owner_drawing', 'owner_capital', 'security_deposit'].includes(body.accounting_type || '')
    ? (body.accounting_type as string)
    : 'operating_expense';
  const accountId = Number(body.account_id || 1);
  if (!isAccountAllowed(user, accountId)) {
    return c.json({ error: 'Forbidden: you do not have access to the selected payment account' }, 403);
  }
  const acc = await c.env.DB.prepare('SELECT id FROM accounts WHERE id = ?').bind(accountId).first();
  if (!acc) return c.json({ error: 'Invalid account' }, 400);

  const date = (body.date || new Date().toISOString().slice(0, 10)).slice(0, 10);
  try {
    await assertPeriodOpen(c.env.DB, existing.date);
    if (date !== existing.date) await assertPeriodOpen(c.env.DB, date);
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Accounting period is locked' }, 400);
  }

  const note = (body.note || '').trim();
  const isInflow = accountingType === 'owner_capital';

  await c.env.DB.prepare(
    'UPDATE expenses SET date = ?, category = ?, accounting_type = ?, amount = ?, account_id = ?, paid_by = ?, note = ? WHERE id = ?'
  )
    .bind(date, category, accountingType, amount, accountId, String(accountId), note, id)
    .run();

  await c.env.DB.prepare("DELETE FROM account_transactions WHERE ref_type = 'expense' AND ref_id = ?").bind(id).run();
  await c.env.DB.prepare(
    "INSERT INTO account_transactions (account_id, date, direction, category, amount, ref_type, ref_id, note, user_id) VALUES (?, ?, ?, ?, ?, 'expense', ?, ?, ?)"
  )
    .bind(accountId, date, isInflow ? 'in' : 'out', accountingType, amount, id, `${category}${note ? ': ' + note : ''}`, user.id)
    .run();

  await syncAccountBalances(c.env.DB);
  await logAudit(c.env.DB, user.id, 'edit', 'expenses', id, JSON.stringify({ old: existing, next: { date, category, accounting_type: accountingType, amount, account_id: accountId, note } }));

  return c.json({ ok: true });
});

expenses.delete('/:id', requirePerm('page_expenses'), requirePerm('edit_delete_records'), async (c) => {
  const user = c.get('user');
  const id = Number(c.req.param('id'));
  const existing = await c.env.DB.prepare('SELECT date, category, amount, account_id, accounting_type, note FROM expenses WHERE id = ?')
    .bind(id)
    .first<{ date: string; category: string; amount: number; account_id: number; accounting_type: string; note: string }>();
  if (!existing) return c.json({ error: 'Expense not found' }, 404);

  try {
    await assertPeriodOpen(c.env.DB, existing.date);
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Accounting period is locked' }, 400);
  }

  await c.env.DB.batch([
    c.env.DB.prepare("DELETE FROM account_transactions WHERE ref_type = 'expense' AND ref_id = ?").bind(id),
    c.env.DB.prepare('DELETE FROM expenses WHERE id = ?').bind(id),
  ]);

  await syncAccountBalances(c.env.DB);
  await logAudit(c.env.DB, user.id, 'delete', 'expenses', id, JSON.stringify(existing));

  return c.json({ ok: true });
});

// --- Staff & Salary ---
expenses.get('/staff', requirePerm('page_expenses'), async (c) => {
  const month = new Date().toISOString().slice(0, 7);
  const { results: staff } = await c.env.DB.prepare('SELECT * FROM staff_members WHERE is_active = 1 ORDER BY name ASC').all();
  const { results: pays } = await c.env.DB.prepare(
    `SELECT sp.*, a.name as account_name
     FROM staff_payments sp
     LEFT JOIN accounts a ON a.id = sp.account_id
     WHERE sp.date LIKE ?
     ORDER BY sp.date DESC, sp.id DESC`
  )
    .bind(`${month}%`)
    .all();
  return c.json({ staff, payments: pays, month });
});

expenses.post('/staff', requirePerm('page_expenses'), async (c) => {
  const body = await c.req.json<{ name: string; phone?: string; role?: string; monthly_salary?: number }>();
  if (!body.name?.trim()) return c.json({ error: 'Name required' }, 400);
  const res = await c.env.DB.prepare(
    'INSERT INTO staff_members (name, phone, role, monthly_salary) VALUES (?, ?, ?, ?)'
  )
    .bind(body.name.trim(), (body.phone || '').trim(), (body.role || '').trim(), Number(body.monthly_salary || 0))
    .run();
  return c.json({ id: res.meta.last_row_id }, 201);
});

expenses.post('/staff/:id/pay', requirePerm('page_expenses'), async (c) => {
  const staffId = Number(c.req.param('id'));
  const user = c.get('user');
  const body = await c.req.json<{ amount: number; payment_type?: string; account_id?: number; date?: string; note?: string }>();
  const amount = Math.round(Number(body.amount || 0) * 100) / 100;
  if (!Number.isFinite(amount) || amount <= 0) return c.json({ error: 'Amount must be > 0' }, 400);
  const accountId = Number(body.account_id || 1);
  if (!isAccountAllowed(user, accountId)) {
    return c.json({ error: 'Forbidden: you do not have access to the selected payment account' }, 403);
  }
  const date = (body.date || new Date().toISOString().slice(0, 10)).slice(0, 10);
  try {
    await assertPeriodOpen(c.env.DB, date);
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Accounting period is locked' }, 400);
  }
  const paymentType = body.payment_type === 'salary' ? 'salary' : 'advance';

  const staff = await c.env.DB.prepare('SELECT name FROM staff_members WHERE id = ?').bind(staffId).first<{ name: string }>();
  const staffName = staff?.name || 'Staff';

  await c.env.DB.prepare(
    'INSERT INTO staff_payments (staff_id, date, payment_type, amount, account_id, note) VALUES (?, ?, ?, ?, ?, ?)'
  )
    .bind(staffId, date, paymentType, amount, accountId, (body.note || '').trim())
    .run();

  const expNote = `${staffName} (${paymentType})${body.note ? ': ' + body.note : ''}`;
  const expRes = await c.env.DB.prepare(
    "INSERT INTO expenses (date, category, accounting_type, amount, account_id, paid_by, note, user_id) VALUES (?, 'Salary', 'operating_expense', ?, ?, ?, ?, ?)"
  )
    .bind(date, amount, accountId, String(accountId), expNote, user.id)
    .run();
  const expId = Number(expRes.meta.last_row_id);
  await c.env.DB.prepare(
    "INSERT INTO account_transactions (account_id, date, direction, category, amount, ref_type, ref_id, note, user_id) VALUES (?, ?, 'out', 'operating_expense', ?, 'expense', ?, ?, ?)"
  )
    .bind(accountId, date, amount, expId, `Salary: ${expNote}`, user.id)
    .run();

  await syncAccountBalances(c.env.DB);
  await logAudit(c.env.DB, user.id, 'staff_pay', 'expenses', expId, JSON.stringify({ staff_id: staffId, staff_name: staffName, payment_type: paymentType, amount, date }));
  return c.json({ ok: true }, 201);
});

// --- Recurring Bills ---
expenses.get('/bills', requirePerm('page_expenses'), async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT rb.*, a.name as account_name
     FROM recurring_bills rb
     LEFT JOIN accounts a ON a.id = rb.account_id
     ORDER BY rb.due_day ASC, rb.name ASC`
  ).all();
  return c.json({ items: results, current_month: new Date().toISOString().slice(0, 7) });
});

expenses.post('/bills', requirePerm('page_expenses'), async (c) => {
  const body = await c.req.json<{ name: string; category?: string; amount: number; account_id?: number; due_day?: number }>();
  if (!body.name?.trim() || Number(body.amount) <= 0) return c.json({ error: 'Name and amount required' }, 400);
  const res = await c.env.DB.prepare(
    'INSERT INTO recurring_bills (name, category, amount, account_id, due_day) VALUES (?, ?, ?, ?, ?)'
  )
    .bind(body.name.trim(), (body.category || body.name).trim(), Number(body.amount), Number(body.account_id || 1), Number(body.due_day || 1))
    .run();
  return c.json({ id: res.meta.last_row_id }, 201);
});

expenses.post('/bills/:id/pay', requirePerm('page_expenses'), async (c) => {
  const id = Number(c.req.param('id'));
  const user = c.get('user');
  const bill = await c.env.DB.prepare('SELECT * FROM recurring_bills WHERE id = ?').bind(id).first<{
    name: string;
    category: string;
    amount: number;
    account_id: number;
  }>();
  if (!bill) return c.json({ error: 'Bill not found' }, 404);
  if (!isAccountAllowed(user, bill.account_id)) {
    return c.json({ error: 'Forbidden: you do not have access to the bill payment account' }, 403);
  }

  const date = new Date().toISOString().slice(0, 10);
  const month = date.slice(0, 7);
  try {
    await assertPeriodOpen(c.env.DB, date);
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Accounting period is locked' }, 400);
  }

  const billNote = `Monthly bill: ${bill.name} (${month})`;
  const expRes = await c.env.DB.prepare(
    "INSERT INTO expenses (date, category, accounting_type, amount, account_id, paid_by, note, user_id) VALUES (?, ?, 'operating_expense', ?, ?, ?, ?, ?)"
  )
    .bind(date, bill.category, bill.amount, bill.account_id, String(bill.account_id), billNote, user.id)
    .run();
  const expId = Number(expRes.meta.last_row_id);
  await c.env.DB.prepare(
    "INSERT INTO account_transactions (account_id, date, direction, category, amount, ref_type, ref_id, note, user_id) VALUES (?, ?, 'out', 'operating_expense', ?, 'expense', ?, ?, ?)"
  )
    .bind(bill.account_id, date, bill.amount, expId, `${bill.category}: ${billNote}`, user.id)
    .run();
  await c.env.DB.prepare('UPDATE recurring_bills SET last_paid_month = ? WHERE id = ?').bind(month, id).run();

  await syncAccountBalances(c.env.DB);
  await logAudit(c.env.DB, user.id, 'bill_pay', 'expenses', expId, JSON.stringify({ bill_id: id, name: bill.name, amount: bill.amount, month }));

  return c.json({ ok: true });
});

expenses.delete('/bills/:id', requirePerm('page_expenses'), requirePerm('edit_delete_records'), async (c) => {
  const id = Number(c.req.param('id'));
  await c.env.DB.prepare('DELETE FROM recurring_bills WHERE id = ?').bind(id).run();
  return c.json({ ok: true });
});

// --- Profit & Loss (P&L) ---
expenses.get('/pnl', requireAnyPerm('page_expenses', 'page_cash', 'page_reports'), async (c) => {
  const user = c.get('user');
  const hideProfit = !hasPerm(user, 'view_profit');
  const from = c.req.query('from') || new Date().toISOString().slice(0, 7) + '-01';
  const to = c.req.query('to') || new Date().toISOString().slice(0, 10);

  await ensureSupplierCommissionsTable(c.env.DB);
  const [salesRow, retRow, mfsRow, cardRow, supCommRow, expRes] = await Promise.all([
    c.env.DB.prepare(
      `SELECT COALESCE(SUM(net_total), 0) as total_sales, COALESCE(SUM(total_profit), 0) as gross_profit
       FROM sales WHERE date >= ? AND date <= ?`
    )
      .bind(from, to)
      .first<{ total_sales: number; gross_profit: number }>(),
    c.env.DB.prepare(
      `SELECT COALESCE(SUM(r.total_amount), 0) as ret_rev,
              COALESCE(SUM(r.total_amount - r.qty * COALESCE(NULLIF(v.cost_wac, 0), v.last_purchase_cost, r.unit_price, 0)), 0) as ret_prof
       FROM returns r
       LEFT JOIN variants v ON v.id = r.variant_id
       WHERE r.return_type = 'sale_return' AND r.date >= ? AND date <= ?`
    )
      .bind(from, to)
      .first<{ ret_rev: number; ret_prof: number }>()
      .catch(() => ({ ret_rev: 0, ret_prof: 0 })),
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
      `SELECT COALESCE(SUM(amount), 0) as profit
       FROM supplier_commissions
       WHERE earned_date >= ? AND earned_date <= ?`
    )
      .bind(from, to)
      .first<{ profit: number }>()
      .catch(() => ({ profit: 0 })),
    c.env.DB.prepare(
      `SELECT COALESCE(accounting_type, 'operating_expense') as accounting_type, COALESCE(SUM(amount), 0) as total
       FROM expenses WHERE date >= ? AND date <= ? GROUP BY COALESCE(accounting_type, 'operating_expense')`
    )
      .bind(from, to)
      .all<{ accounting_type: string; total: number }>(),
  ]);

  const map: Record<string, number> = {};
  for (const r of expRes.results) map[r.accounting_type] = Number(r.total || 0);

  const totalSales = Math.max(0, Number(salesRow?.total_sales || 0) - Number(retRow?.ret_rev || 0));
  const grossProfit =
    Number(salesRow?.gross_profit || 0) -
    Number(retRow?.ret_prof || 0) +
    Number(mfsRow?.profit || 0) +
    Number(cardRow?.profit || 0) +
    Number(supCommRow?.profit || 0);
  const operatingExpenses = map['operating_expense'] || 0;
  const fixedAssets = map['fixed_asset'] || 0;
  const ownerDrawings = map['owner_drawing'] || 0;
  const ownerCapital = map['owner_capital'] || 0;

  return c.json({
    from,
    to,
    total_sales: +totalSales.toFixed(2),
    gross_profit: hideProfit ? 0 : +grossProfit.toFixed(2),
    operating_expenses: +operatingExpenses.toFixed(2),
    net_profit: hideProfit ? 0 : +(grossProfit - operatingExpenses).toFixed(2),
    fixed_assets: +fixedAssets.toFixed(2),
    owner_drawings: +ownerDrawings.toFixed(2),
    owner_capital: +ownerCapital.toFixed(2),
  });
});

// --- Account-to-Account Transfer (Cash -> GP/BL Flexiload, bKash, Bank, etc.) ---
expenses.get('/transfers', requireAnyPerm('page_cash', 'page_expenses'), async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT t.id, t.date, t.amount, t.note, a_from.name as from_account, a_to.name as to_account
     FROM account_transactions t
     JOIN accounts a_from ON a_from.id = t.account_id
     LEFT JOIN accounts a_to ON a_to.id = t.ref_id
     WHERE t.category = 'transfer' AND t.direction = 'out'
     ORDER BY t.date DESC, t.id DESC LIMIT 50`
  ).all();
  return c.json({ items: results });
});

expenses.post('/transfer', requireAnyPerm('page_cash', 'page_expenses'), async (c) => {
  const user = c.get('user');
  const body = await c.req.json<{
    from_account_id: number;
    to_account_id: number;
    amount: number;
    date?: string;
    note?: string;
  }>();

  const fromId = Number(body.from_account_id);
  const toId = Number(body.to_account_id);
  const amount = Math.round(Number(body.amount || 0) * 100) / 100;
  if (!fromId || !toId || fromId === toId) return c.json({ error: 'Select two different accounts' }, 400);
  if (!Number.isFinite(amount) || amount <= 0) return c.json({ error: 'Amount must be > 0' }, 400);
  if (!isAccountAllowed(user, fromId) || !isAccountAllowed(user, toId)) {
    return c.json({ error: 'Forbidden: you do not have access to one of the selected accounts' }, 403);
  }

  const date = (body.date || new Date().toISOString().slice(0, 10)).slice(0, 10);
  try {
    await assertPeriodOpen(c.env.DB, date);
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Accounting period is locked' }, 400);
  }
  const note = (body.note || '').trim();

  await c.env.DB.prepare(
    "INSERT INTO account_transactions (account_id, date, direction, category, amount, ref_type, ref_id, note, user_id) VALUES (?, ?, 'out', 'transfer', ?, 'account', ?, ?, ?)"
  )
    .bind(fromId, date, amount, toId, note || 'Account transfer', user.id)
    .run();

  await c.env.DB.prepare(
    "INSERT INTO account_transactions (account_id, date, direction, category, amount, ref_type, ref_id, note, user_id) VALUES (?, ?, 'in', 'transfer', ?, 'account', ?, ?, ?)"
  )
    .bind(toId, date, amount, fromId, note || 'Account transfer', user.id)
    .run();

  await syncAccountBalances(c.env.DB);
  await logAudit(c.env.DB, user.id, 'transfer', 'account_transactions', null, JSON.stringify({ from_account_id: fromId, to_account_id: toId, amount, date, note }));
  return c.json({ ok: true }, 201);
});

// --- Capital & Fund Inflow ---
expenses.get('/capital', requirePerm('tab_capital_sources'), async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT ce.*, a.name as account_name
     FROM capital_entries ce
     LEFT JOIN accounts a ON a.id = ce.account_id
     ORDER BY ce.date DESC, ce.id DESC`
  ).all<{ amount: number }>();
  const total = results.reduce((s, r) => s + Number(r.amount || 0), 0);
  return c.json({ items: results, total: +total.toFixed(2) });
});

expenses.post('/capital', requirePerm('tab_capital_sources'), async (c) => {
  const user = c.get('user');
  const body = await c.req.json<{ date?: string; source: string; amount: number; account_id?: number; note?: string }>();
  const source = (body.source || '').trim();
  const amount = Math.round(Number(body.amount || 0) * 100) / 100;
  if (!source || !Number.isFinite(amount) || amount <= 0) {
    return c.json({ error: 'Source and amount > 0 required' }, 400);
  }
  const accountId = Number(body.account_id || 1);
  if (!isAccountAllowed(user, accountId)) {
    return c.json({ error: 'Forbidden: you do not have access to the selected account' }, 403);
  }
  const acc = await c.env.DB.prepare('SELECT id FROM accounts WHERE id = ?').bind(accountId).first<{ id: number }>();
  if (!acc) return c.json({ error: 'Selected account not found' }, 400);

  const date = (body.date || new Date().toISOString().slice(0, 10)).slice(0, 10);
  try {
    await assertPeriodOpen(c.env.DB, date);
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Accounting period is locked' }, 400);
  }
  const note = (body.note || '').trim();

  const res = await c.env.DB.prepare(
    'INSERT INTO capital_entries (date, source, amount, account_id, note, user_id) VALUES (?, ?, ?, ?, ?, ?)'
  )
    .bind(date, source, amount, accountId, note, user.id)
    .run();

  const capId = Number(res.meta.last_row_id);
  await syncAccountBalances(c.env.DB);
  await logAudit(c.env.DB, user.id, 'create', 'capital_entries', capId, JSON.stringify({ date, source, amount, account_id: accountId, note }));
  triggerPortalShareAutoSync(c.env.DB, c.env, 'capital_source', source, c.executionCtx);

  return c.json({ id: capId }, 201);
});

expenses.delete('/capital/:id', requirePerm('tab_capital_sources'), requirePerm('edit_delete_records'), async (c) => {
  const user = c.get('user');
  const id = Number(c.req.param('id'));
  const existing = await c.env.DB.prepare('SELECT id, date, source, amount, account_id, note FROM capital_entries WHERE id = ?')
    .bind(id)
    .first<{ id: number; date: string; source: string; amount: number; account_id: number; note: string }>();
  if (!existing) return c.json({ error: 'Capital entry not found' }, 404);

  try {
    await assertPeriodOpen(c.env.DB, String(existing.date || '').slice(0, 10));
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Accounting period is locked' }, 400);
  }

  await c.env.DB.prepare('DELETE FROM capital_entries WHERE id = ?').bind(id).run();
  await syncAccountBalances(c.env.DB);
  await logAudit(c.env.DB, user.id, 'delete', 'capital_entries', id, JSON.stringify(existing));
  triggerPortalShareAutoSync(c.env.DB, c.env, 'capital_source', existing.source, c.executionCtx);

  return c.json({ ok: true });
});

expenses.put('/capital/:id', requirePerm('tab_capital_sources'), requirePerm('edit_delete_records'), async (c) => {
  const user = c.get('user');
  const id = Number(c.req.param('id'));
  const existing = await c.env.DB.prepare('SELECT id, date, source, amount, account_id, note FROM capital_entries WHERE id = ?')
    .bind(id)
    .first<{ id: number; date: string; source: string; amount: number; account_id: number; note: string }>();
  if (!existing) return c.json({ error: 'Capital entry not found' }, 404);

  const body = await c.req.json<{ date?: string; source: string; amount: number; account_id?: number; note?: string }>();
  const source = (body.source || '').trim();
  const amount = Math.round(Number(body.amount || 0) * 100) / 100;
  if (!source || !Number.isFinite(amount) || amount <= 0) {
    return c.json({ error: 'Source and amount > 0 required' }, 400);
  }
  const accountId = Number(body.account_id || 1);
  if (!isAccountAllowed(user, accountId)) {
    return c.json({ error: 'Forbidden: you do not have access to the selected account' }, 403);
  }
  const acc = await c.env.DB.prepare('SELECT id FROM accounts WHERE id = ?').bind(accountId).first<{ id: number }>();
  if (!acc) return c.json({ error: 'Selected account not found' }, 400);

  const date = (body.date || new Date().toISOString().slice(0, 10)).slice(0, 10);
  try {
    await assertPeriodOpen(c.env.DB, String(existing.date || '').slice(0, 10));
    await assertPeriodOpen(c.env.DB, date);
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Accounting period is locked' }, 400);
  }
  const note = (body.note || '').trim();

  await c.env.DB.prepare(
    'UPDATE capital_entries SET date = ?, source = ?, amount = ?, account_id = ?, note = ? WHERE id = ?'
  )
    .bind(date, source, amount, accountId, note, id)
    .run();

  await syncAccountBalances(c.env.DB);
  await logAudit(c.env.DB, user.id, 'edit', 'capital_entries', id, JSON.stringify({ old: existing, next: { date, source, amount, account_id: accountId, note } }));
  triggerPortalShareAutoSync(c.env.DB, c.env, 'capital_source', source, c.executionCtx);
  if (existing.source && existing.source.trim() !== source) {
    triggerPortalShareAutoSync(c.env.DB, c.env, 'capital_source', existing.source, c.executionCtx);
  }

  return c.json({ ok: true });
});

// Reclassify a Capital entry (Owner Equity) -> Member Deposit / Liability (0.00 cash impact)
expenses.post('/capital/:id/move-to-liability', requirePerm('tab_capital_sources'), requirePerm('tab_capital_funds'), async (c) => {
  await ensureLiabilityFundTables(c.env.DB);
  const id = Number(c.req.param('id'));
  const user = c.get('user');
  const existing = await c.env.DB.prepare(
    'SELECT id, date, source, amount, COALESCE(account_id, 1) as account_id, COALESCE(note, \'\') as note FROM capital_entries WHERE id = ?'
  )
    .bind(id)
    .first<{ id: number; date: string; source: string; amount: number; account_id: number; note: string }>();
  if (!existing) return c.json({ error: 'Capital entry not found' }, 404);

  try {
    await assertPeriodOpen(c.env.DB, existing.date);
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Accounting period is locked' }, 400);
  }

  const holderName = (existing.source || 'Member').trim();
  let holder = await c.env.DB.prepare('SELECT id, name FROM fund_holders WHERE LOWER(TRIM(name)) = LOWER(TRIM(?)) LIMIT 1')
    .bind(holderName)
    .first<{ id: number; name: string }>();

  let holderId = holder?.id ?? 0;
  if (!holderId) {
    const insHolder = await c.env.DB.prepare(
      "INSERT INTO fund_holders (name, phone, holder_type, note) VALUES (?, '', 'member_deposit', 'Reclassified from Capital & Fund Sources')"
    )
      .bind(holderName)
      .run();
    holderId = Number(insHolder.meta.last_row_id);
  }

  const txNote = existing.note ? `${existing.note} (moved from Capital)` : 'Moved from Capital & Fund Sources';
  await c.env.DB.prepare(
    "INSERT INTO fund_transactions (holder_id, date, direction, amount, account_id, note, user_id) VALUES (?, ?, 'in', ?, ?, ?, ?)"
  )
    .bind(holderId, existing.date, existing.amount, existing.account_id, txNote, user.id)
    .run();

  await c.env.DB.prepare('DELETE FROM capital_entries WHERE id = ?').bind(id).run();
  await syncAccountBalances(c.env.DB);
  await logAudit(c.env.DB, user.id, 'move_to_liability', 'capital_entries', id, JSON.stringify({ holder_id: holderId, holder_name: holderName, amount: existing.amount }));
  triggerPortalShareAutoSync(c.env.DB, c.env, 'capital_source', existing.source, c.executionCtx);
  triggerPortalShareAutoSync(c.env.DB, c.env, 'fund_holder', holderId, c.executionCtx);

  return c.json({ ok: true, holder_id: holderId, holder_name: holderName, amount: existing.amount });
});

// --- Member Deposits, Temporary Funds & Loans (Liabilities) ---
expenses.get('/funds', requirePerm('tab_capital_funds'), async (c) => {
  await ensureLiabilityFundTables(c.env.DB);
  const holderIdParam = c.req.query('holder_id');
  const filterHolderId = holderIdParam ? Number(holderIdParam) : null;

  const [{ results: holderRows }, { results: txRows }] = await Promise.all([
    c.env.DB.prepare('SELECT id, name, COALESCE(phone, \'\') as phone, holder_type, COALESCE(note, \'\') as note, is_active, created_at FROM fund_holders WHERE is_active = 1 ORDER BY name ASC').all<FundHolderRow>(),
    c.env.DB.prepare(
      `SELECT ft.id, ft.holder_id, ft.date, ft.direction, ft.amount, COALESCE(ft.account_id, 1) as account_id,
              COALESCE(ft.note, '') as note, ft.created_at,
              COALESCE(fh.name, 'Member') as holder_name,
              COALESCE(fh.holder_type, 'member_deposit') as holder_type,
              COALESCE(a.name, 'Cash in Hand') as account_name
       FROM fund_transactions ft
       LEFT JOIN fund_holders fh ON fh.id = ft.holder_id
       LEFT JOIN accounts a ON a.id = ft.account_id
       ORDER BY ft.date DESC, ft.id DESC`
    ).all<FundTransactionRow>(),
  ]);

  const summary = summarizeFundHolders(holderRows, txRows);
  const statement = filterHolderId
    ? computeMemberStatement(txRows.filter((t) => Number(t.holder_id) === filterHolderId))
    : undefined;

  return c.json({
    holders: summary.holders,
    transactions: txRows,
    statement,
    summary: {
      total_in: summary.total_in,
      total_out: summary.total_out,
      total_liability: summary.total_liability,
      active_count: summary.active_count,
    },
  });
});

expenses.post('/funds/holders', requirePerm('tab_capital_funds'), async (c) => {
  await ensureLiabilityFundTables(c.env.DB);
  const body = await c.req.json<{ name: string; phone?: string; holder_type?: string; note?: string }>();
  const name = (body.name || '').trim();
  if (!name) return c.json({ error: 'Member / lender name is required' }, 400);
  const holderType: HolderType =
    body.holder_type === 'loan' || body.holder_type === 'temporary_fund' ? body.holder_type : 'member_deposit';
  const phone = (body.phone || '').trim();
  const note = (body.note || '').trim();

  const res = await c.env.DB.prepare(
    'INSERT INTO fund_holders (name, phone, holder_type, note) VALUES (?, ?, ?, ?)'
  )
    .bind(name, phone, holderType, note)
    .run();

  return c.json({ id: Number(res.meta.last_row_id), name, phone, holder_type: holderType, note }, 201);
});

expenses.post('/funds/tx', requirePerm('tab_capital_funds'), async (c) => {
  await ensureLiabilityFundTables(c.env.DB);
  const user = c.get('user');
  const body = await c.req.json<{
    holder_id?: number;
    holder_name?: string;
    phone?: string;
    holder_type?: string;
    direction: 'in' | 'out';
    amount: number;
    account_id?: number;
    date?: string;
    note?: string;
  }>();

  let holderId = Number(body.holder_id || 0);
  const holderName = (body.holder_name || '').trim();
  const direction = body.direction === 'out' ? 'out' : 'in';
  const amount = Number(body.amount || 0);
  const accountId = Number(body.account_id || 1);
  const date = (body.date || new Date().toISOString().slice(0, 10)).slice(0, 10);
  const note = (body.note || '').trim();

  if (!holderId && !holderName) return c.json({ error: 'Person name is required' }, 400);
  if (!Number.isFinite(amount) || amount <= 0) return c.json({ error: 'Amount must be greater than 0' }, 400);
  if (!isAccountAllowed(user, accountId)) {
    return c.json({ error: 'Forbidden: you do not have access to the selected payment account' }, 403);
  }

  if (!holderId && holderName) {
    const existingHolder = await c.env.DB.prepare(
      'SELECT id, name FROM fund_holders WHERE LOWER(TRIM(name)) = LOWER(TRIM(?)) LIMIT 1'
    )
      .bind(holderName)
      .first<{ id: number; name: string }>();

    if (existingHolder) {
      holderId = Number(existingHolder.id);
    } else {
      if (direction === 'out') {
        return c.json({ error: `No held deposit found for "${holderName}"` }, 404);
      }
      const holderType: HolderType =
        body.holder_type === 'loan' || body.holder_type === 'temporary_fund' ? body.holder_type : 'member_deposit';
      const ins = await c.env.DB.prepare(
        'INSERT INTO fund_holders (name, phone, holder_type, note) VALUES (?, ?, ?, ?)'
      )
        .bind(holderName, (body.phone || '').trim(), holderType, note)
        .run();
      holderId = Number(ins.meta.last_row_id);
    }
  } else {
    const holder = await c.env.DB.prepare('SELECT id, name FROM fund_holders WHERE id = ?')
      .bind(holderId)
      .first<{ id: number; name: string }>();
    if (!holder) return c.json({ error: 'Member / lender not found' }, 404);
  }

  try {
    await assertPeriodOpen(c.env.DB, date);
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Accounting period is locked' }, 400);
  }

  if (direction === 'out') {
    const balRow = await c.env.DB.prepare(
      `SELECT COALESCE(SUM(CASE WHEN direction = 'in' THEN amount ELSE -amount END), 0) as rem
       FROM fund_transactions WHERE holder_id = ?`
    )
      .bind(holderId)
      .first<{ rem: number }>();
    try {
      validateFundReturn(Number(balRow?.rem || 0), amount);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : 'Invalid return amount' }, 400);
    }
  }

  const res = await c.env.DB.prepare(
    'INSERT INTO fund_transactions (holder_id, date, direction, amount, account_id, note, user_id) VALUES (?, ?, ?, ?, ?, ?, ?)'
  )
    .bind(holderId, date, direction, amount, accountId, note, user.id)
    .run();

  await syncAccountBalances(c.env.DB);
  triggerPortalShareAutoSync(c.env.DB, c.env, 'fund_holder', holderId, c.executionCtx);
  return c.json({ id: Number(res.meta.last_row_id), ok: true }, 201);
});

expenses.delete('/funds/tx/:id', requirePerm('tab_capital_funds'), requirePerm('edit_delete_records'), async (c) => {
  await ensureLiabilityFundTables(c.env.DB);
  const id = Number(c.req.param('id'));
  const existing = await c.env.DB.prepare(
    'SELECT id, holder_id, date, direction, amount FROM fund_transactions WHERE id = ?'
  )
    .bind(id)
    .first<{ id: number; holder_id: number; date: string; direction: string; amount: number }>();
  if (!existing) return c.json({ error: 'Fund transaction not found' }, 404);

  try {
    await assertPeriodOpen(c.env.DB, existing.date);
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Accounting period is locked' }, 400);
  }

  if (existing.direction === 'in') {
    const balRow = await c.env.DB.prepare(
      `SELECT COALESCE(SUM(CASE WHEN direction = 'in' THEN amount ELSE -amount END), 0) as rem
       FROM fund_transactions WHERE holder_id = ?`
    )
      .bind(existing.holder_id)
      .first<{ rem: number }>();
    const afterDelete = Number(balRow?.rem || 0) - Number(existing.amount || 0);
    if (afterDelete < -0.01) {
      return c.json(
        { error: 'Cannot delete this deposit because part or all of it has already been returned. Delete the return entry first.' },
        400
      );
    }
  }

  await c.env.DB.prepare('DELETE FROM fund_transactions WHERE id = ?').bind(id).run();
  await syncAccountBalances(c.env.DB);
  triggerPortalShareAutoSync(c.env.DB, c.env, 'fund_holder', existing.holder_id, c.executionCtx);
  return c.json({ ok: true });
});

// --- Complete Balance Sheet ---
expenses.get('/balance-sheet', requireAnyPerm('tab_capital_balance', 'tab_capital_sources'), async (c) => {
  const user = c.get('user');
  const hideProfit = !hasPerm(user, 'view_profit');
  await ensureSupplierCommissionsTable(c.env.DB);
  const cashLedger = await syncAccountBalances(c.env.DB);
  const [stockRow, cardStockRow, mfsDueRow, cardDueRow] = await Promise.all([
    c.env.DB.prepare(`SELECT ${ALL_STOCK_VALUE_SQL} as total`).first<{ total: number }>(),
    c.env.DB.prepare('SELECT COALESCE(SUM(MAX(0, stock_qty) * COALESCE(avg_cost, 0)), 0) as total FROM recharge_cards').first<{ total: number }>().catch(() => ({ total: 0 })),
    c.env.DB.prepare("SELECT COALESCE(SUM(due_amount), 0) as total FROM mobile_transactions WHERE status = 'completed' AND due_amount > 0").first<{ total: number }>().catch(() => ({ total: 0 })),
    c.env.DB.prepare("SELECT COALESCE(SUM(due_amount), 0) as total FROM card_transactions WHERE tx_type = 'sell' AND due_amount > 0").first<{ total: number }>().catch(() => ({ total: 0 })),
  ]);
  const custDueRow = await c.env.DB.prepare(
    `SELECT COALESCE(SUM(
       COALESCE(c.opening_due, 0)
       + COALESCE((SELECT SUM(net_total - paid_amount) FROM sales WHERE customer_id = c.id), 0)
       - COALESCE((SELECT SUM(amount) FROM party_payments WHERE party_type = 'customer' AND party_id = c.id AND payment_type != 'cash_paid'), 0)
     ), 0) as total FROM customers c`
  ).first<{ total: number }>();
  const supDueRow = await c.env.DB.prepare(
    `SELECT COALESCE(SUM(
       COALESCE(s.opening_due, 0)
       + COALESCE((SELECT SUM(final_payable - paid_amount) FROM purchases WHERE supplier_id = s.id), 0)
       - COALESCE((SELECT SUM(amount) FROM party_payments WHERE party_type = 'supplier' AND party_id = s.id AND payment_type != 'cash_paid'), 0)
     ), 0) as total FROM suppliers s`
  ).first<{ total: number }>();

  const purAggRow = await c.env.DB.prepare(
    'SELECT COALESCE(SUM(final_payable), 0) as total_purchased, COALESCE(SUM(paid_amount), 0) as memo_paid FROM purchases'
  ).first<{ total_purchased: number; memo_paid: number }>();
  const supDuePaidRow = await c.env.DB.prepare(
    "SELECT COALESCE(SUM(amount), 0) as total FROM party_payments WHERE party_type = 'supplier' AND payment_type != 'cash_paid'"
  ).first<{ total: number }>();
  const supOpeningRow = await c.env.DB.prepare(
    'SELECT COALESCE(SUM(opening_due), 0) as total FROM suppliers'
  ).first<{ total: number }>();
  const { results: supplierRows } = await c.env.DB.prepare(
    `SELECT
       s.id,
       s.name,
       COALESCE(s.shop, '') as shop,
       COALESCE(s.phone, '') as phone,
       ROUND(COALESCE(s.opening_due, 0), 2) as opening_due,
       COUNT(p.id) as memo_count,
       ROUND(COALESCE(SUM(p.final_payable), 0), 2) as total_purchased,
       ROUND(COALESCE(SUM(p.paid_amount), 0), 2) as memo_paid,
       ROUND(COALESCE((SELECT SUM(amount) FROM party_payments WHERE party_type = 'supplier' AND party_id = s.id AND payment_type != 'cash_paid'), 0), 2) as due_paid
     FROM suppliers s
     LEFT JOIN purchases p ON p.supplier_id = s.id
     GROUP BY s.id`
  ).all<{
    id: number;
    name: string;
    shop: string;
    phone: string;
    opening_due: number;
    memo_count: number;
    total_purchased: number;
    memo_paid: number;
    due_paid: number;
  }>();
  const unlinkedPur = await c.env.DB.prepare(
    'SELECT COUNT(*) as memo_count, ROUND(COALESCE(SUM(final_payable), 0), 2) as total_purchased, ROUND(COALESCE(SUM(paid_amount), 0), 2) as memo_paid FROM purchases WHERE supplier_id IS NULL'
  ).first<{ memo_count: number; total_purchased: number; memo_paid: number }>();

  const supplierList = supplierRows
    .map((r) => {
      const totalPaid = +(Number(r.memo_paid || 0) + Number(r.due_paid || 0)).toFixed(2);
      const totalBilled = +(Number(r.opening_due || 0) + Number(r.total_purchased || 0)).toFixed(2);
      const remainingDue = +(totalBilled - totalPaid).toFixed(2);
      return {
        id: r.id,
        name: r.name,
        shop: r.shop,
        phone: r.phone,
        memo_count: Number(r.memo_count || 0),
        opening_due: Number(r.opening_due || 0),
        total_purchased: Number(r.total_purchased || 0),
        memo_paid: Number(r.memo_paid || 0),
        due_paid: Number(r.due_paid || 0),
        total_paid: totalPaid,
        remaining_due: remainingDue,
      };
    })
    .filter((r) => r.memo_count > 0 || r.opening_due !== 0 || r.total_paid !== 0 || r.remaining_due !== 0)
    .sort((a, b) => b.remaining_due - a.remaining_due || b.total_purchased - a.total_purchased);

  if (unlinkedPur && Number(unlinkedPur.memo_count || 0) > 0) {
    const tp = Number(unlinkedPur.total_purchased || 0);
    const mp = Number(unlinkedPur.memo_paid || 0);
    supplierList.push({
      id: 0,
      name: 'Walk-in / Unassigned Supplier',
      shop: '',
      phone: '',
      memo_count: Number(unlinkedPur.memo_count || 0),
      opening_due: 0,
      total_purchased: tp,
      memo_paid: mp,
      due_paid: 0,
      total_paid: mp,
      remaining_due: +(tp - mp).toFixed(2),
    });
  }

  const totalPurchasesBilled = +Number(purAggRow?.total_purchased || 0).toFixed(2);
  const totalSupplierOpening = +Number(supOpeningRow?.total || 0).toFixed(2);
  const totalPurchasesPaid = +(Number(purAggRow?.memo_paid || 0) + Number(supDuePaidRow?.total || 0)).toFixed(2);
  const totalPayablePool = +(totalPurchasesBilled + totalSupplierOpening).toFixed(2);
  const supplierPaidPct = totalPayablePool > 0 ? Math.min(100, +((totalPurchasesPaid / totalPayablePool) * 100).toFixed(1)) : 0;

  const [capRow, fundLiabRow, salesProfitRow, saleRetProfitRow, mfsProfitRow, cardProfitRow, supCommProfitRow, expRes] = await Promise.all([
    c.env.DB.prepare('SELECT COALESCE(SUM(amount), 0) as total FROM capital_entries').first<{ total: number }>(),
    c.env.DB.prepare(
      `SELECT COALESCE(SUM(CASE WHEN direction = 'in' THEN amount ELSE -amount END), 0) as total FROM fund_transactions`
    )
      .first<{ total: number }>()
      .catch(() => ({ total: 0 })),
    c.env.DB.prepare('SELECT COALESCE(SUM(total_profit), 0) as total FROM sales').first<{ total: number }>(),
    c.env.DB.prepare(
      `SELECT COALESCE(SUM(r.total_amount - r.qty * COALESCE(NULLIF(v.cost_wac, 0), v.last_purchase_cost, r.unit_price, 0)), 0) as total
       FROM returns r
       LEFT JOIN variants v ON v.id = r.variant_id
       WHERE r.return_type = 'sale_return'`
    )
      .first<{ total: number }>()
      .catch(() => ({ total: 0 })),
    c.env.DB.prepare(
      "SELECT COALESCE(SUM(profit_amount), 0) as total FROM mobile_transactions WHERE status = 'completed' AND COALESCE(sub_type, '') != 'reversal'"
    )
      .first<{ total: number }>()
      .catch(() => ({ total: 0 })),
    c.env.DB.prepare(
      "SELECT COALESCE(SUM(profit_amount), 0) as total FROM card_transactions WHERE tx_type = 'sell'"
    )
      .first<{ total: number }>()
      .catch(() => ({ total: 0 })),
    c.env.DB.prepare('SELECT COALESCE(SUM(amount), 0) as total FROM supplier_commissions')
      .first<{ total: number }>()
      .catch(() => ({ total: 0 })),
    c.env.DB.prepare(
      "SELECT COALESCE(accounting_type, 'operating_expense') as accounting_type, COALESCE(SUM(amount), 0) as total FROM expenses GROUP BY COALESCE(accounting_type, 'operating_expense')"
    ).all<{ accounting_type: string; total: number }>(),
  ]);

  const expMap: Record<string, number> = {};
  for (const r of expRes.results) expMap[r.accounting_type] = Number(r.total || 0);

  // Forward-computed liquid cash & MFS balances (from Capital & Fund Sources + all dated cash transactions)
  const cashAndMfs = cashLedger.all_liquid_total;
  const stockValue = Number(stockRow?.total || 0) + Number(cardStockRow?.total || 0);
  const customerDue = Number(custDueRow?.total || 0) + Number(mfsDueRow?.total || 0) + Number(cardDueRow?.total || 0);
  const fixedAssets = expMap['fixed_asset'] || 0;
  const securityDeposits = expMap['security_deposit'] || 0;
  const totalAssets = cashAndMfs + stockValue + customerDue + fixedAssets + securityDeposits;

  const supplierDue = Number(supDueRow?.total || 0);
  const memberDepositsPayable = Number(fundLiabRow?.total || 0);
  const totalCapital = Number(capRow?.total || 0) + (expMap['owner_capital'] || 0);
  const operatingExpenses = expMap['operating_expense'] || 0;
  const netProfit =
    Number(salesProfitRow?.total || 0) -
    Number(saleRetProfitRow?.total || 0) +
    Number(mfsProfitRow?.total || 0) +
    Number(cardProfitRow?.total || 0) +
    Number(supCommProfitRow?.total || 0) -
    operatingExpenses;
  const ownerDrawings = expMap['owner_drawing'] || 0;
  const visibleNetProfit = hideProfit ? 0 : netProfit;

  return c.json({
    assets: {
      cash_and_mfs: +cashAndMfs.toFixed(2),
      cash_and_bank: cashLedger.cash_and_bank_total,
      mfs_wallets: cashLedger.mfs_total,
      stock_value: +stockValue.toFixed(2),
      customer_due: +customerDue.toFixed(2),
      fixed_assets: +fixedAssets.toFixed(2),
      security_deposits: +securityDeposits.toFixed(2),
      total_assets: +totalAssets.toFixed(2),
    },
    liabilities_equity: {
      supplier_due: +supplierDue.toFixed(2),
      member_deposits_payable: +memberDepositsPayable.toFixed(2),
      total_capital: +totalCapital.toFixed(2),
      net_profit: +visibleNetProfit.toFixed(2),
      owner_drawings: +ownerDrawings.toFixed(2),
      total_liabilities_equity: +(supplierDue + memberDepositsPayable + totalCapital + visibleNetProfit - ownerDrawings).toFixed(2),
    },
    fund_utilization: {
      purchases_paid: totalPurchasesPaid,
      fixed_assets: +fixedAssets.toFixed(2),
      security_deposits: +securityDeposits.toFixed(2),
      operating_expenses: +operatingExpenses.toFixed(2),
    },
    supplier_summary: {
      opening_due: totalSupplierOpening,
      total_purchased: totalPurchasesBilled,
      total_paid: totalPurchasesPaid,
      remaining_due: +supplierDue.toFixed(2),
      paid_pct: supplierPaidPct,
      suppliers: supplierList,
    },
  });
});

export default expenses;
