import { Hono } from 'hono';
import type { AppVariables, Env } from '../types';
import { authMiddleware, requirePerm } from '../middleware/auth';
import { hasPerm, isAccountAllowed } from '../lib/permissions';
import { assertPeriodOpen } from '../lib/journal';
import { syncAccountBalances } from '../lib/cashflow';

const mobile = new Hono<{ Bindings: Env; Variables: AppVariables }>();
mobile.use('*', authMiddleware, requirePerm('page_mobile'));

const round2 = (n: number) => +Number(n || 0).toFixed(2);
const round6 = (n: number) => +Number(n || 0).toFixed(6);

let walletColsChecked = false;
async function ensureAccountWalletColumns(db: D1Database) {
  if (walletColsChecked) return;
  try {
    const info = await db.prepare('PRAGMA table_info(accounts)').all<{ name: string }>();
    const cols = new Set(info.results.map((r) => r.name));
    if (!cols.has('image_data')) {
      await db.prepare("ALTER TABLE accounts ADD COLUMN image_data TEXT NOT NULL DEFAULT ''").run();
    }
    if (!cols.has('wallet_group')) {
      await db.prepare("ALTER TABLE accounts ADD COLUMN wallet_group TEXT NOT NULL DEFAULT ''").run();
    }
    walletColsChecked = true;
  } catch {
    // ignore if concurrent alter already ran
    walletColsChecked = true;
  }
}

mobile.get('/', async (c) => {
  await ensureAccountWalletColumns(c.env.DB);
  const user = c.get('user');
  const hideProfit = !hasPerm(user, 'view_profit');
  const hideCash = !hasPerm(user, 'view_cash_balance');
  const { date, from, to, account_id, sub_type, status } = c.req.query();
  const today = date || new Date().toISOString().slice(0, 10);

  await syncAccountBalances(c.env.DB);
  const { results: rawAccounts } = await c.env.DB.prepare('SELECT * FROM accounts ORDER BY id ASC').all<{
    id: number;
    opening_balance: number;
    [k: string]: unknown;
  }>();
  const accounts = rawAccounts
    .filter((a) => isAccountAllowed(user, a.id))
    .map((a) => (hideCash ? { ...a, opening_balance: 0 } : a));

  const where: string[] = [];
  const params: unknown[] = [];
  if (from) { where.push('date >= ?'); params.push(from); }
  if (to) { where.push('date <= ?'); params.push(to); }
  if (account_id) { where.push('(account_id = ? OR source_account_id = ?)'); params.push(Number(account_id), Number(account_id)); }
  if (sub_type) { where.push('sub_type = ?'); params.push(sub_type); }
  if (status) { where.push('status = ?'); params.push(status); }

  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const { results: txs } = await c.env.DB.prepare(
    `SELECT * FROM mobile_transactions ${whereSql} ORDER BY date DESC, id DESC LIMIT 200`
  )
    .bind(...params)
    .all();

  const { results: todayRows } = await c.env.DB.prepare(
    `SELECT sub_type, amount, fee_amount, profit_amount, due_amount, status
     FROM mobile_transactions
     WHERE date = ? AND status = 'completed' AND COALESCE(sub_type, '') != 'reversal'`
  )
    .bind(today)
    .all<{ sub_type: string; amount: number; fee_amount: number; profit_amount: number; due_amount: number; status: string }>();

  const summary = {
    date: today,
    recharge: 0,
    bill_pay: 0,
    cash_in: 0,
    cash_out: 0,
    commission_fees: 0,
    profit: 0,
    load_charges: 0,
  };
  for (const r of todayRows) {
    if (r.sub_type === 'recharge') summary.recharge = round2(summary.recharge + r.amount);
    if (r.sub_type === 'bill_pay') summary.bill_pay = round2(summary.bill_pay + r.amount);
    if (r.sub_type === 'cash_in') summary.cash_in = round2(summary.cash_in + r.amount);
    if (r.sub_type === 'cash_out') summary.cash_out = round2(summary.cash_out + r.amount);
    if (r.sub_type === 'mfs_load') summary.load_charges = round2(summary.load_charges + r.fee_amount);
    else summary.commission_fees = round2(summary.commission_fees + r.fee_amount);
    summary.profit = round2(summary.profit + r.profit_amount);
  }

  const dueRow = await c.env.DB.prepare(
    `SELECT COALESCE(SUM(due_amount), 0) as total_due FROM mobile_transactions WHERE status = 'completed' AND due_amount > 0`
  ).first<{ total_due: number }>();

  const { results: reconciliations } = await c.env.DB.prepare(
    `SELECT r.*, a.name as account_name
     FROM account_reconciliations r
     LEFT JOIN accounts a ON a.id = r.account_id
     ORDER BY r.id DESC LIMIT 30`
  ).all();

  return c.json({
    accounts,
    transactions: hideProfit
      ? (txs as Record<string, unknown>[]).map((t) => ({ ...t, profit_amount: undefined }))
      : txs,
    summary: {
      ...summary,
      profit: hideProfit ? 0 : summary.profit,
      total_due: round2(dueRow?.total_due || 0),
    },
    reconciliations,
  });
});

// Load Balance into Flexiload SIM (with weighted avg cost) OR MFS Wallet (with optional load charge)
mobile.post('/load', async (c) => {
  const user = c.get('user');
  const body = await c.req.json<{
    load_type: 'sim_load' | 'mfs_load';
    account_id: number;
    source_account_id?: number;
    cash_paid: number;
    received_amount: number;
    fee_amount?: number;
    date?: string;
    note?: string;
  }>();

  const accountId = Number(body.account_id);
  const sourceId = Number(body.source_account_id || 1);
  if (!isAccountAllowed(user, accountId) || !isAccountAllowed(user, sourceId)) {
    return c.json({ error: 'Forbidden: you do not have access to one of the selected accounts' }, 403);
  }
  const cashPaid = round2(body.cash_paid);
  const feeAmount = round2(body.fee_amount || 0);
  const receivedAmount = round2(body.received_amount);
  const date = (body.date || new Date().toISOString().slice(0, 10)).slice(0, 10);
  try {
    await assertPeriodOpen(c.env.DB, date);
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Accounting period is locked' }, 400);
  }

  if (!accountId || cashPaid <= 0 || receivedAmount <= 0) {
    return c.json({ error: 'Wallet, cash paid, and received amount > 0 are required' }, 400);
  }
  if (accountId === sourceId) {
    return c.json({ error: 'Source and destination accounts must be different' }, 400);
  }

  const liveLedger = await syncAccountBalances(c.env.DB);
  const wallet = await c.env.DB.prepare('SELECT id, name, opening_balance, cost_ratio FROM accounts WHERE id = ?')
    .bind(accountId)
    .first<{ id: number; name: string; opening_balance: number; cost_ratio: number }>();
  if (!wallet) return c.json({ error: 'Wallet not found' }, 404);

  const subType = body.load_type === 'mfs_load' ? 'mfs_load' : 'sim_load';

  // Weighted average cost ratio for SIMs: (old_bal * old_ratio + cash_paid) / (old_bal + received)
  let newCostRatio = Number(wallet.cost_ratio || 1);
  if (subType === 'sim_load') {
    const oldBal = Math.max(0, Number(liveLedger.balances[accountId] ?? wallet.opening_balance ?? 0));
    const oldRatio = Number(wallet.cost_ratio || 1);
    newCostRatio = round6((oldBal * oldRatio + cashPaid) / (oldBal + receivedAmount));
    await c.env.DB.prepare('UPDATE accounts SET cost_ratio = ? WHERE id = ?')
      .bind(newCostRatio, accountId)
      .run();
  }

  // Record MFS load charge as Expense (for P&L / Daybook)
  if (subType === 'mfs_load' && feeAmount > 0) {
    await c.env.DB.prepare(
      `INSERT INTO expenses (date, category, accounting_type, amount, account_id, note, user_id)
       VALUES (?, 'MFS Load Charge', 'operating_expense', ?, ?, ?, ?)`
    )
      .bind(date, feeAmount, sourceId, `Load charge for ${wallet.name}${body.note ? ` - ${body.note}` : ''}`, user.id)
      .run();
  }

  const res = await c.env.DB.prepare(
    `INSERT INTO mobile_transactions
     (date, tx_type, sub_type, account_id, account_name, source_account_id, amount, commission, fee_amount, cash_amount, cost_ratio_snapshot, profit_amount, paid_amount, due_amount, status, note, user_id)
     VALUES (?, 'load', ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, 0, 'completed', ?, ?)`
  )
    .bind(
      date,
      subType,
      accountId,
      wallet.name,
      sourceId,
      receivedAmount,
      round2(receivedAmount - cashPaid),
      feeAmount,
      cashPaid,
      newCostRatio,
      cashPaid,
      (body.note || '').trim(),
      user.id
    )
    .run();

  await syncAccountBalances(c.env.DB);
  return c.json({ id: res.meta.last_row_id, cost_ratio: newCostRatio }, 201);
});

// Customer Transaction: Mobile Recharge, Bill Pay, MFS Cash-In, MFS Cash-Out
mobile.post('/tx', async (c) => {
  const user = c.get('user');
  const body = await c.req.json<{
    sub_type: 'recharge' | 'bill_pay' | 'cash_in' | 'cash_out';
    account_id: number;
    source_account_id?: number;
    amount: number;
    fee_amount?: number;
    sim_commission?: number;
    paid_amount?: number;
    date?: string;
    customer_phone?: string;
    customer_name?: string;
    reference_no?: string;
    note?: string;
  }>();

  const subType = body.sub_type || 'recharge';
  const accountId = Number(body.account_id);
  const cashAccountId = Number(body.source_account_id || 1);
  if (!isAccountAllowed(user, accountId) || !isAccountAllowed(user, cashAccountId)) {
    return c.json({ error: 'Forbidden: you do not have access to one of the selected accounts' }, 403);
  }
  const amount = round2(body.amount);
  const feeAmount = round2(body.fee_amount || 0);
  const simComm = round2(body.sim_commission || 0);
  const date = (body.date || new Date().toISOString().slice(0, 10)).slice(0, 10);
  try {
    await assertPeriodOpen(c.env.DB, date);
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Accounting period is locked' }, 400);
  }

  if (!accountId || amount <= 0) {
    return c.json({ error: 'Wallet and amount > 0 are required' }, 400);
  }

  const liveLedger = await syncAccountBalances(c.env.DB);
  const wallet = await c.env.DB.prepare('SELECT id, name, type, opening_balance, cost_ratio FROM accounts WHERE id = ?')
    .bind(accountId)
    .first<{ id: number; name: string; type: string; opening_balance: number; cost_ratio: number }>();
  if (!wallet) return c.json({ error: 'Wallet not found' }, 404);

  const liveWalletBal = round2(liveLedger.balances[accountId] ?? wallet.opening_balance ?? 0);
  // Validate sufficient wallet balance for outgoing wallet transactions
  const netWalletNeeded = subType === 'recharge' ? round2(Math.max(0, amount - simComm)) : amount;
  if (subType !== 'cash_out' && liveWalletBal < netWalletNeeded) {
    return c.json({ error: `Insufficient balance in ${wallet.name} (Available: ৳${liveWalletBal.toFixed(2)})` }, 400);
  }

  const costRatio = Number(wallet.cost_ratio || 1);
  let expectedCash = 0;
  let profitAmount = 0;

  if (subType === 'recharge') {
    expectedCash = round2(amount + feeAmount);
    profitAmount = round2(amount - amount * costRatio + simComm + feeAmount);
  } else if (subType === 'bill_pay' || subType === 'cash_in') {
    expectedCash = round2(amount + feeAmount);
    profitAmount = feeAmount;
  } else if (subType === 'cash_out') {
    // Customer sends `amount` to our MFS; we give customer `amount - feeAmount` cash (unless full principal cash is handed out and fee arrived in wallet)
    expectedCash = round2(Math.max(0, amount - feeAmount));
    profitAmount = feeAmount;
  }

  const paidAmount = body.paid_amount !== undefined ? round2(body.paid_amount) : expectedCash;
  const dueAmount = subType === 'cash_out' ? 0 : round2(Math.max(0, expectedCash - paidAmount));

  // For cash_out: only add carrier/customer fee to wallet (`commission`) if extra cash above `amount - feeAmount` was handed out (preventing double-counting fee in both cash & wallet)
  const storedCommission =
    subType === 'cash_out'
      ? round2(Math.max(0, paidAmount - expectedCash))
      : subType === 'recharge'
      ? round2(feeAmount + simComm)
      : feeAmount;

  const res = await c.env.DB.prepare(
    `INSERT INTO mobile_transactions
     (date, tx_type, sub_type, account_id, account_name, source_account_id, amount, commission, fee_amount, cash_amount, cost_ratio_snapshot, profit_amount, paid_amount, due_amount, status, customer_phone, customer_name, reference_no, note, user_id)
     VALUES (?, 'sale', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'completed', ?, ?, ?, ?, ?)`
  )
    .bind(
      date,
      subType,
      accountId,
      wallet.name,
      cashAccountId,
      amount,
      storedCommission,
      feeAmount,
      paidAmount,
      costRatio,
      profitAmount,
      paidAmount,
      dueAmount,
      (body.customer_phone || '').trim(),
      (body.customer_name || '').trim(),
      (body.reference_no || '').trim(),
      (body.note || '').trim(),
      user.id
    )
    .run();

  await syncAccountBalances(c.env.DB);
  return c.json(
    {
      id: res.meta.last_row_id,
      profit_amount: hasPerm(user, 'view_profit') ? profitAmount : 0,
      due_amount: dueAmount,
    },
    201
  );
});

// Edit/Update a completed transaction (reverts old balance impact, applies new)
mobile.put('/tx/:id', requirePerm('edit_delete_records'), async (c) => {
  const id = Number(c.req.param('id'));
  const old = await c.env.DB.prepare('SELECT * FROM mobile_transactions WHERE id = ?')
    .bind(id)
    .first<Record<string, unknown>>();
  if (!old) return c.json({ error: 'Transaction not found' }, 404);
  if (old.status === 'reversed') return c.json({ error: 'Cannot edit a reversed transaction' }, 400);
  if (old.sub_type === 'transfer' || old.sub_type === 'reversal') {
    return c.json({ error: 'Transfers and reversals cannot be edited directly; reverse and recreate instead' }, 400);
  }

  const b = await c.req.json<{
    date?: string;
    account_id?: number;
    source_account_id?: number;
    amount?: number;
    fee_amount?: number;
    paid_amount?: number;
    customer_name?: string | null;
    customer_phone?: string | null;
    note?: string | null;
  }>();

  const subType = String(old.sub_type || 'recharge');
  const oldAccountId = Number(old.account_id);
  const oldSourceId = Number(old.source_account_id || 1);
  const newAccountId = b.account_id ? Number(b.account_id) : oldAccountId;
  const newSourceId = b.source_account_id ? Number(b.source_account_id) : oldSourceId;

  let newAccountName = String(old.account_name || '');
  if (newAccountId !== oldAccountId) {
    const accRow = await c.env.DB.prepare('SELECT id, name FROM accounts WHERE id = ?')
      .bind(newAccountId)
      .first<{ id: number; name: string }>();
    if (!accRow) return c.json({ error: 'Selected wallet account not found' }, 404);
    newAccountName = accRow.name;
  }

  const oldAmt = Number(old.amount || 0);
  const oldCash = Number(old.cash_amount || 0);
  const newAmt = b.amount !== undefined && b.amount !== null ? round2(b.amount) : oldAmt;
  if (!Number.isFinite(newAmt) || newAmt <= 0) {
    return c.json({ error: 'Amount must be greater than 0' }, 400);
  }
  const newFee = b.fee_amount !== undefined && b.fee_amount !== null ? round2(b.fee_amount) : Number(old.fee_amount || 0);
  const costRatio = Number(old.cost_ratio_snapshot || 1);
  let newCash = oldCash;
  let newProfit = Number(old.profit_amount || 0);
  let newDue = Number(old.due_amount || 0);
  let newCommission = newFee;

  if (subType === 'sim_load' || subType === 'mfs_load') {
    newCash = b.paid_amount !== undefined && b.paid_amount !== null ? round2(b.paid_amount) : oldCash;
    if (newCash <= 0) return c.json({ error: 'Cash paid must be greater than 0' }, 400);
    newCommission = subType === 'sim_load' ? round2(newAmt - newCash) : newFee;
    newProfit = 0;
    newDue = 0;
  } else if (subType === 'cash_out') {
    const expected = round2(Math.max(0, newAmt - newFee));
    newCash = b.paid_amount !== undefined && b.paid_amount !== null ? round2(b.paid_amount) : expected;
    newProfit = newFee;
    newCommission = round2(Math.max(0, newCash - expected));
    newDue = 0;
  } else {
    const expected = round2(newAmt + newFee);
    newCash = b.paid_amount !== undefined && b.paid_amount !== null ? round2(b.paid_amount) : expected;
    newDue = round2(Math.max(0, expected - newCash));
    newProfit = subType === 'recharge' ? round2(newAmt - newAmt * costRatio + newFee) : newFee;
    newCommission = newFee;
  }

  const safeDate = (b.date && String(b.date).trim()) || String(old.date || '');
  const safeCustName = b.customer_name !== undefined ? String(b.customer_name ?? '').trim() : String(old.customer_name ?? '');
  const safeCustPhone = b.customer_phone !== undefined ? String(b.customer_phone ?? '').trim() : String(old.customer_phone ?? '');
  const safeNote = b.note !== undefined ? String(b.note ?? '').trim() : String(old.note ?? '');

  await c.env.DB.prepare(
    `UPDATE mobile_transactions
     SET date = ?, account_id = ?, account_name = ?, source_account_id = ?, amount = ?, fee_amount = ?, commission = ?, cash_amount = ?, profit_amount = ?, paid_amount = ?, due_amount = ?, customer_name = ?, customer_phone = ?, note = ?
     WHERE id = ?`
  )
    .bind(
      safeDate,
      newAccountId,
      newAccountName,
      newSourceId,
      newAmt,
      newFee,
      newCommission,
      newCash,
      newProfit,
      newCash,
      newDue,
      safeCustName,
      safeCustPhone,
      safeNote,
      id
    )
    .run();

  await syncAccountBalances(c.env.DB);
  return c.json({ ok: true });
});

// Reverse a completed transaction (audit-safe, requires reason, never hard-deletes)
mobile.post('/tx/:id/reverse', requirePerm('edit_delete_records'), async (c) => {
  const user = c.get('user');
  const id = Number(c.req.param('id'));
  let reason = '';
  try {
    const body = await c.req.json<{ reason?: string }>();
    reason = (body?.reason || '').trim();
  } catch {
    // allow empty body for backward compatibility
  }

  const tx = await c.env.DB.prepare('SELECT * FROM mobile_transactions WHERE id = ?')
    .bind(id)
    .first<Record<string, unknown>>();
  if (!tx) return c.json({ error: 'Transaction not found' }, 404);
  if (tx.status === 'reversed') return c.json({ error: 'Transaction is already reversed' }, 400);

  const subType = String(tx.sub_type || 'recharge');
  const accountId = Number(tx.account_id);
  const sourceId = Number(tx.source_account_id || 1);
  const amount = Number(tx.amount || 0);
  const cashAmount = Number(tx.cash_amount || 0);
  const profitAmount = Number(tx.profit_amount || 0);

  await c.env.DB.prepare("UPDATE mobile_transactions SET status = 'reversed', due_amount = 0 WHERE id = ?").bind(id).run();

  const today = new Date().toISOString().slice(0, 10);
  const revNote = reason ? `Reversal of TX #${id} — ${reason}` : `Reversal of TX #${id}`;
  await c.env.DB.prepare(
    `INSERT INTO mobile_transactions
     (date, tx_type, sub_type, account_id, account_name, source_account_id, amount, commission, fee_amount, cash_amount, cost_ratio_snapshot, profit_amount, paid_amount, due_amount, status, parent_tx_id, note, user_id)
     VALUES (?, ?, 'reversal', ?, ?, ?, ?, 0, 0, ?, ?, ?, 0, 0, 'completed', ?, ?, ?)`
  )
    .bind(
      today,
      String(tx.tx_type || 'sale'),
      accountId,
      String(tx.account_name || ''),
      sourceId,
      -amount,
      -cashAmount,
      Number(tx.cost_ratio_snapshot || 1),
      -profitAmount,
      id,
      revNote,
      user.id
    )
    .run();

  await c.env.DB.prepare(
    'INSERT INTO audit_log (user_id, action, table_name, row_id, details) VALUES (?, ?, ?, ?, ?)'
  )
    .bind(user.id, 'reverse_tx', 'mobile_transactions', id, JSON.stringify({ sub_type: subType, amount, reason }))
    .run();

  await syncAccountBalances(c.env.DB);
  return c.json({ ok: true });
});

// Admin-only Restore (Undo Reversal) — restores original transaction, cleans up reversal audit row & re-syncs balances
mobile.post('/tx/:id/restore', requirePerm('edit_delete_records'), async (c) => {
  const user = c.get('user');
  const id = Number(c.req.param('id'));
  const tx = await c.env.DB.prepare('SELECT * FROM mobile_transactions WHERE id = ?')
    .bind(id)
    .first<Record<string, unknown>>();
  if (!tx) return c.json({ error: 'Transaction not found' }, 404);
  if (tx.status !== 'reversed') return c.json({ error: 'Only reversed transactions can be restored' }, 400);

  const subType = String(tx.sub_type || 'recharge');
  const amount = Number(tx.amount || 0);
  const feeAmount = Number(tx.fee_amount || 0);
  const paidAmount = Number(tx.paid_amount ?? tx.cash_amount ?? 0);

  const restoredDue =
    subType === 'sim_load' || subType === 'mfs_load' || subType === 'cash_out' || subType === 'transfer'
      ? 0
      : round2(Math.max(0, amount + feeAmount - paidAmount));

  await c.env.DB.prepare("UPDATE mobile_transactions SET status = 'completed', due_amount = ? WHERE id = ?")
    .bind(restoredDue, id)
    .run();

  await c.env.DB.prepare("DELETE FROM mobile_transactions WHERE parent_tx_id = ? AND sub_type = 'reversal'")
    .bind(id)
    .run();

  await c.env.DB.prepare(
    'INSERT INTO audit_log (user_id, action, table_name, row_id, details) VALUES (?, ?, ?, ?, ?)'
  )
    .bind(
      user.id,
      'restore_tx',
      'mobile_transactions',
      id,
      JSON.stringify({ date: tx.date, sub_type: subType, amount, account_name: tx.account_name })
    )
    .run();

  await syncAccountBalances(c.env.DB);
  return c.json({ ok: true });
});

// Collect partial or full due on a transaction
mobile.post('/tx/:id/collect-due', async (c) => {
  const user = c.get('user');
  const body = await c.req.json<{ amount: number; account_id?: number }>();
  const id = Number(c.req.param('id'));
  const collectAmt = round2(body.amount);
  const cashAccountId = Number(body.account_id || 1);
  if (!isAccountAllowed(user, cashAccountId)) {
    return c.json({ error: 'Forbidden: you do not have access to the selected payment account' }, 403);
  }

  const tx = await c.env.DB.prepare('SELECT id, date, due_amount, paid_amount FROM mobile_transactions WHERE id = ?')
    .bind(id)
    .first<{ id: number; date: string; due_amount: number; paid_amount: number }>();
  if (!tx) return c.json({ error: 'Transaction not found' }, 404);
  if (collectAmt <= 0 || collectAmt > Number(tx.due_amount || 0)) {
    return c.json({ error: 'Invalid collection amount' }, 400);
  }
  try {
    await assertPeriodOpen(c.env.DB, String(tx.date || new Date().toISOString()).slice(0, 10));
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Accounting period is locked' }, 400);
  }

  await c.env.DB.prepare(
    'UPDATE mobile_transactions SET due_amount = ROUND(due_amount - ?, 2), paid_amount = ROUND(paid_amount + ?, 2), cash_amount = ROUND(cash_amount + ?, 2), source_account_id = ? WHERE id = ?'
  )
    .bind(collectAmt, collectAmt, collectAmt, cashAccountId, id)
    .run();

  await syncAccountBalances(c.env.DB);
  return c.json({ ok: true });
});

// Internal Transfer between any two accounts (Cash, Bank, SIM, MFS)
mobile.post('/transfer', async (c) => {
  const user = c.get('user');
  const body = await c.req.json<{
    from_account_id: number;
    to_account_id: number;
    amount: number;
    fee_amount?: number;
    sim_commission?: number;
    date?: string;
    note?: string;
  }>();

  const fromId = Number(body.from_account_id);
  const toId = Number(body.to_account_id);
  if (!isAccountAllowed(user, fromId) || !isAccountAllowed(user, toId)) {
    return c.json({ error: 'Forbidden: you do not have access to one of the selected accounts' }, 403);
  }
  const amount = round2(body.amount);
  const feeAmount = round2(body.fee_amount || 0);
  const simComm = round2(body.sim_commission || 0);
  const date = (body.date || new Date().toISOString().slice(0, 10)).slice(0, 10);
  try {
    await assertPeriodOpen(c.env.DB, date);
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Accounting period is locked' }, 400);
  }

  if (!fromId || !toId || fromId === toId || amount <= 0) {
    return c.json({ error: 'Valid source, destination, and amount > 0 required' }, 400);
  }

  const liveLedger = await syncAccountBalances(c.env.DB);
  const fromAcc = await c.env.DB.prepare('SELECT id, name, opening_balance FROM accounts WHERE id = ?')
    .bind(fromId)
    .first<{ id: number; name: string; opening_balance: number }>();
  const toAcc = await c.env.DB.prepare('SELECT id, name FROM accounts WHERE id = ?')
    .bind(toId)
    .first<{ id: number; name: string }>();

  if (!fromAcc || !toAcc) return c.json({ error: 'Account not found' }, 404);
  const liveFromBal = round2(liveLedger.balances[fromId] ?? fromAcc.opening_balance ?? 0);
  if (liveFromBal < amount + feeAmount) {
    return c.json({ error: `Insufficient balance in ${fromAcc.name} (Available: ৳${liveFromBal.toFixed(2)})` }, 400);
  }

  if (feeAmount > 0) {
    await c.env.DB.prepare(
      `INSERT INTO expenses (date, category, accounting_type, amount, account_id, note, user_id)
       VALUES (?, 'Transfer Fee', 'operating_expense', ?, ?, ?, ?)`
    )
      .bind(date, feeAmount, fromId, `Transfer ${fromAcc.name} -> ${toAcc.name}`, user.id)
      .run();
  }

  const res = await c.env.DB.prepare(
    `INSERT INTO mobile_transactions
     (date, tx_type, sub_type, account_id, account_name, source_account_id, amount, commission, fee_amount, cash_amount, cost_ratio_snapshot, profit_amount, paid_amount, due_amount, status, note, user_id)
     VALUES (?, 'transfer', 'transfer', ?, ?, ?, ?, 0, ?, ?, 1.0, 0, ?, 0, 'completed', ?, ?)`
  )
    .bind(date, toId, `${fromAcc.name} → ${toAcc.name}`, fromId, amount, feeAmount, amount, amount, (body.note || '').trim(), user.id)
    .run();

  await syncAccountBalances(c.env.DB);
  return c.json({ id: res.meta.last_row_id }, 201);
});

// Account Reconciliation
mobile.post('/reconcile', requirePerm('page_mobile'), async (c) => {
  const user = c.get('user');
  const body = await c.req.json<{
    account_id: number;
    actual_balance: number;
    reason: string;
    date?: string;
  }>();

  const accountId = Number(body.account_id);
  const actualBalance = round2(body.actual_balance);
  const reason = (body.reason || '').trim();
  const date = body.date || new Date().toISOString().slice(0, 10);

  if (!accountId || !reason) {
    return c.json({ error: 'Account and reason are required' }, 400);
  }
  if (!isAccountAllowed(user, accountId)) {
    return c.json({ error: 'Forbidden: you do not have access to the selected account' }, 403);
  }
  try {
    await assertPeriodOpen(c.env.DB, date.slice(0, 10));
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Accounting period is locked' }, 400);
  }

  const liveLedger = await syncAccountBalances(c.env.DB);
  const acc = await c.env.DB.prepare('SELECT id, name, opening_balance FROM accounts WHERE id = ?')
    .bind(accountId)
    .first<{ id: number; name: string; opening_balance: number }>();
  if (!acc) return c.json({ error: 'Account not found' }, 404);

  const systemBalance = round2(liveLedger.balances[accountId] ?? acc.opening_balance ?? 0);
  const difference = round2(actualBalance - systemBalance);

  await c.env.DB.prepare(
    `INSERT INTO account_reconciliations (account_id, date, system_balance, actual_balance, difference, reason, user_id)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(accountId, date, systemBalance, actualBalance, difference, reason, user.id)
    .run();

  await syncAccountBalances(c.env.DB);
  return c.json({ ok: true, difference }, 201);
});

// ---------------- RECHARGE / MINUTE / INTERNET CARDS ----------------

async function recalculateCardStockAndAvg(db: D1Database, cardId: number): Promise<void> {
  const agg = await db
    .prepare(
      `SELECT
         COALESCE(SUM(CASE WHEN tx_type = 'buy' THEN qty ELSE 0 END), 0) as bought_qty,
         COALESCE(SUM(CASE WHEN tx_type = 'buy' THEN total_amount ELSE 0 END), 0) as bought_cost,
         COALESCE(SUM(CASE WHEN tx_type = 'sell' THEN qty ELSE 0 END), 0) as sold_qty,
         COALESCE(SUM(CASE WHEN tx_type = 'buy' THEN 1 ELSE 0 END), 0) as buy_cnt
       FROM card_transactions
       WHERE card_id = ?`
    )
    .bind(cardId)
    .first<{ bought_qty: number; bought_cost: number; sold_qty: number; buy_cnt: number }>();

  if (agg && Number(agg.buy_cnt || 0) > 0) {
    const boughtQty = Number(agg.bought_qty || 0);
    const boughtCost = round2(agg.bought_cost || 0);
    const soldQty = Number(agg.sold_qty || 0);
    const stockQty = Math.max(0, boughtQty - soldQty);
    const avgCost = boughtQty > 0 ? round2(boughtCost / boughtQty) : 0;

    await db
      .prepare('UPDATE recharge_cards SET stock_qty = ?, avg_cost = ? WHERE id = ?')
      .bind(stockQty, avgCost, cardId)
      .run();

    // Keep sell profits synced with updated weighted average cost
    await db
      .prepare(
        `UPDATE card_transactions
         SET profit_amount = ROUND((unit_price - ?) * qty, 2)
         WHERE card_id = ? AND tx_type = 'sell'`
      )
      .bind(avgCost, cardId)
      .run();
  }
  await syncAccountBalances(db);
}

mobile.get('/cards', async (c) => {
  const user = c.get('user');
  const hideProfit = !hasPerm(user, 'view_profit');
  const hideCost = !hasPerm(user, 'view_cost');
  const [{ results: rawCards }, { results: txs }] = await Promise.all([
    c.env.DB.prepare(
      `SELECT rc.*,
         COALESCE((SELECT COUNT(*) FROM card_transactions WHERE card_id = rc.id AND tx_type = 'buy'), 0) as buy_tx_count,
         COALESCE((SELECT SUM(qty) FROM card_transactions WHERE card_id = rc.id AND tx_type = 'buy'), 0) as total_bought_qty,
         COALESCE((SELECT SUM(total_amount) FROM card_transactions WHERE card_id = rc.id AND tx_type = 'buy'), 0) as total_bought_cost,
         COALESCE((SELECT SUM(qty) FROM card_transactions WHERE card_id = rc.id AND tx_type = 'sell'), 0) as sold_qty,
         (SELECT MIN(date) FROM card_transactions WHERE card_id = rc.id AND tx_type = 'buy') as first_buy_date,
         (SELECT account_id FROM card_transactions WHERE card_id = rc.id AND tx_type = 'buy' ORDER BY id ASC LIMIT 1) as first_buy_account_id
       FROM recharge_cards rc
       ORDER BY rc.operator ASC, rc.face_value ASC, rc.id ASC`
    ).all<Record<string, unknown>>(),
    c.env.DB.prepare(
      `SELECT ct.*, rc.operator, rc.card_type, rc.name as card_name, rc.face_value,
              COALESCE(a.name, 'Cash in Hand') as account_name
       FROM card_transactions ct
       LEFT JOIN recharge_cards rc ON rc.id = ct.card_id
       LEFT JOIN accounts a ON a.id = ct.account_id
       ORDER BY ct.date DESC, ct.id DESC LIMIT 150`
    ).all(),
  ]);

  const cards = rawCards.map((rc) => {
    const buyCnt = Number(rc.buy_tx_count || 0);
    const stockQty = Number(rc.stock_qty || 0);
    const soldQty = Number(rc.sold_qty || 0);
    return {
      ...rc,
      avg_cost: hideCost ? 0 : rc.avg_cost,
      total_bought_cost: hideCost ? 0 : rc.total_bought_cost,
      missing_buy_record: buyCnt === 0 && (stockQty > 0 || soldQty > 0),
    };
  });

  const safeTxs = hideProfit
    ? (txs as Record<string, unknown>[]).map((t) => ({ ...t, profit_amount: 0 }))
    : txs;

  return c.json({ cards, transactions: safeTxs });
});

mobile.post('/cards', async (c) => {
  const user = c.get('user');
  const b = await c.req.json<{
    operator: string;
    card_type: string;
    name: string;
    face_value: number;
    qty?: number;
    total_paid?: number;
    date?: string;
    account_id?: number;
  }>();
  if (!b.operator || !b.name || !b.face_value) return c.json({ error: 'Operator, name, and face value required' }, 400);
  const qty = Math.max(0, Math.floor(Number(b.qty || 0)));
  const totalPaid = round2(Math.max(0, Number(b.total_paid || 0)));
  const accountId = Number(b.account_id || 1);
  if (qty > 0 && !isAccountAllowed(user, accountId)) {
    return c.json({ error: 'Forbidden: you do not have access to the selected payment account' }, 403);
  }
  const avgCost = qty > 0 && totalPaid > 0 ? round2(totalPaid / qty) : 0;

  const res = await c.env.DB.prepare(
    'INSERT INTO recharge_cards (operator, card_type, name, face_value, stock_qty, avg_cost) VALUES (?, ?, ?, ?, ?, ?)'
  )
    .bind(b.operator.trim(), (b.card_type || 'Minute').trim(), b.name.trim(), round2(b.face_value), qty, avgCost)
    .run();

  const cardId = Number(res.meta.last_row_id);
  if (qty > 0) {
    const today = (b.date || new Date().toISOString().slice(0, 10)).slice(0, 10);
    await c.env.DB.prepare(
      `INSERT INTO card_transactions (card_id, date, tx_type, qty, unit_price, total_amount, profit_amount, account_id, paid_amount, due_amount, note, user_id)
       VALUES (?, ?, 'buy', ?, ?, ?, 0, ?, ?, 0, 'Initial stock', ?)`
    )
      .bind(cardId, today, qty, avgCost, totalPaid, accountId, totalPaid, user.id)
      .run();
    await recalculateCardStockAndAvg(c.env.DB, cardId);
  }
  return c.json({ id: cardId }, 201);
});

mobile.put('/cards/:id', async (c) => {
  const user = c.get('user');
  const id = Number(c.req.param('id'));
  const b = await c.req.json<{
    operator: string;
    card_type: string;
    name: string;
    face_value: number;
    qty?: number;
    initial_buy_qty?: number;
    total_paid?: number;
    date?: string;
    account_id?: number;
  }>();
  const old = await c.env.DB.prepare('SELECT stock_qty, avg_cost FROM recharge_cards WHERE id = ?')
    .bind(id)
    .first<{ stock_qty: number; avg_cost: number }>();
  if (!old) return c.json({ error: 'Card not found' }, 404);

  const accountId = Number(b.account_id || 1);
  if (!isAccountAllowed(user, accountId)) {
    return c.json({ error: 'Forbidden: you do not have access to the selected payment account' }, 403);
  }
  const buyDate = (b.date || new Date().toISOString().slice(0, 10)).slice(0, 10);
  try {
    await assertPeriodOpen(c.env.DB, buyDate);
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Accounting period is locked' }, 400);
  }

  // Always update card variant metadata
  await c.env.DB.prepare(
    'UPDATE recharge_cards SET operator = ?, card_type = ?, name = ?, face_value = ? WHERE id = ?'
  )
    .bind(b.operator.trim(), (b.card_type || 'Minute').trim(), b.name.trim(), round2(b.face_value), id)
    .run();

  const [{ results: buyRows }, soldRow] = await Promise.all([
    c.env.DB.prepare("SELECT id, qty, total_amount FROM card_transactions WHERE card_id = ? AND tx_type = 'buy' ORDER BY id ASC")
      .bind(id)
      .all<{ id: number; qty: number; total_amount: number }>(),
    c.env.DB.prepare("SELECT COALESCE(SUM(qty), 0) as sold_qty FROM card_transactions WHERE card_id = ? AND tx_type = 'sell'")
      .bind(id)
      .first<{ sold_qty: number }>(),
  ]);

  const soldQty = Number(soldRow?.sold_qty || 0);
  const targetBoughtQty =
    b.initial_buy_qty !== undefined
      ? Math.max(soldQty, Math.floor(Number(b.initial_buy_qty || 0)))
      : b.qty !== undefined
      ? Math.max(0, Math.floor(Number(b.qty || 0))) + soldQty
      : Math.max(0, Number(old.stock_qty || 0)) + soldQty;
  const targetTotalPaid =
    b.total_paid !== undefined
      ? round2(Math.max(0, Number(b.total_paid || 0)))
      : round2(targetBoughtQty * Number(old.avg_cost || 0));
  const targetUnitPrice = targetBoughtQty > 0 ? round2(targetTotalPaid / targetBoughtQty) : 0;

  let note = 'Card updated & Cash Book synced!';
  if (buyRows.length === 0) {
    // Backfill missing initial buy transaction so Buy History & Cash Book stay 100% accurate
    if (targetBoughtQty > 0) {
      await c.env.DB.prepare(
        `INSERT INTO card_transactions (card_id, date, tx_type, qty, unit_price, total_amount, profit_amount, account_id, paid_amount, due_amount, note, user_id)
         VALUES (?, ?, 'buy', ?, ?, ?, 0, ?, ?, 0, 'Initial stock', ?)`
      )
        .bind(id, buyDate, targetBoughtQty, targetUnitPrice, targetTotalPaid, accountId, targetTotalPaid, user.id)
        .run();
      await recalculateCardStockAndAvg(c.env.DB, id);
      note = `Recorded initial buy (${targetBoughtQty} pcs · ৳${targetTotalPaid.toFixed(2)} on ${buyDate}) into Buy History & Cash Book!`;
    }
  } else if (buyRows.length === 1) {
    // Update the single buy transaction cleanly in place (no duplicate/negative rows!)
    await c.env.DB.prepare(
      `UPDATE card_transactions
       SET date = ?, qty = ?, unit_price = ?, total_amount = ?, paid_amount = ?, account_id = ?
       WHERE id = ?`
    )
      .bind(buyDate, targetBoughtQty, targetUnitPrice, targetTotalPaid, targetTotalPaid, accountId, buyRows[0].id)
      .run();
    await recalculateCardStockAndAvg(c.env.DB, id);
  } else {
    note = 'Card details updated. This card has multiple buy batches — edit individual buy rows in the history table below.';
  }

  return c.json({ ok: true, message: note });
});

mobile.post('/cards/tx', async (c) => {
  const user = c.get('user');
  const b = await c.req.json<{
    card_id: number;
    tx_type: 'buy' | 'sell';
    qty: number;
    unit_price?: number;
    total_amount?: number;
    paid_amount?: number;
    account_id?: number;
    date?: string;
    customer_name?: string;
    note?: string;
  }>();

  const cardId = Number(b.card_id);
  const qty = Math.floor(Number(b.qty || 0));
  const accountId = Number(b.account_id || 1);
  const date = (b.date || new Date().toISOString().slice(0, 10)).slice(0, 10);
  if (!cardId || qty <= 0) return c.json({ error: 'Card and qty > 0 required' }, 400);
  if (!isAccountAllowed(user, accountId)) {
    return c.json({ error: 'Forbidden: you do not have access to the selected payment account' }, 403);
  }
  try {
    await assertPeriodOpen(c.env.DB, date);
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Accounting period is locked' }, 400);
  }

  const card = await c.env.DB.prepare('SELECT * FROM recharge_cards WHERE id = ?')
    .bind(cardId)
    .first<{ id: number; face_value: number; stock_qty: number; avg_cost: number }>();
  if (!card) return c.json({ error: 'Card not found' }, 404);

  if (b.tx_type === 'buy') {
    const totalPaid = round2(b.total_amount || 0);
    if (totalPaid <= 0) return c.json({ error: 'Total cash paid > 0 required' }, 400);
    const unitCost = round2(totalPaid / qty);

    const res = await c.env.DB.prepare(
      `INSERT INTO card_transactions (card_id, date, tx_type, qty, unit_price, total_amount, profit_amount, account_id, paid_amount, due_amount, note, user_id)
       VALUES (?, ?, 'buy', ?, ?, ?, 0, ?, ?, 0, ?, ?)`
    )
      .bind(cardId, date, qty, unitCost, totalPaid, accountId, totalPaid, (b.note || '').trim(), user.id)
      .run();
    await recalculateCardStockAndAvg(c.env.DB, cardId);
    return c.json({ id: res.meta.last_row_id }, 201);
  } else {
    if (Number(card.stock_qty || 0) < qty) {
      return c.json({ error: `Insufficient card stock (Available: ${card.stock_qty})` }, 400);
    }
    const unitPrice = round2(b.unit_price ?? card.face_value);
    const totalAmt = round2(unitPrice * qty);
    const paidAmt = b.paid_amount !== undefined ? round2(b.paid_amount) : totalAmt;
    const dueAmt = round2(Math.max(0, totalAmt - paidAmt));
    const profitAmt = round2((unitPrice - Number(card.avg_cost || 0)) * qty);

    const res = await c.env.DB.prepare(
      `INSERT INTO card_transactions (card_id, date, tx_type, qty, unit_price, total_amount, profit_amount, account_id, paid_amount, due_amount, customer_name, note, user_id)
       VALUES (?, ?, 'sell', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(cardId, date, qty, unitPrice, totalAmt, profitAmt, accountId, paidAmt, dueAmt, (b.customer_name || '').trim(), (b.note || '').trim(), user.id)
      .run();

    // Update stock_qty directly if card has legacy 0 buy_tx_count, else recalculate deterministically
    const buyCnt = await c.env.DB.prepare("SELECT COUNT(*) as c FROM card_transactions WHERE card_id = ? AND tx_type = 'buy'")
      .bind(cardId)
      .first<{ c: number }>();
    if (!buyCnt || Number(buyCnt.c) === 0) {
      await c.env.DB.prepare('UPDATE recharge_cards SET stock_qty = MAX(0, stock_qty - ?) WHERE id = ?').bind(qty, cardId).run();
      await syncAccountBalances(c.env.DB);
    } else {
      await recalculateCardStockAndAvg(c.env.DB, cardId);
    }
    return c.json({ id: res.meta.last_row_id, profit_amount: hasPerm(user, 'view_profit') ? profitAmt : 0 }, 201);
  }
});

mobile.put('/cards/tx/:id', requirePerm('edit_delete_records'), async (c) => {
  const id = Number(c.req.param('id'));
  const old = await c.env.DB.prepare('SELECT * FROM card_transactions WHERE id = ?')
    .bind(id)
    .first<{ card_id: number; tx_type: 'buy' | 'sell'; qty: number; paid_amount: number; account_id: number }>();
  if (!old) return c.json({ error: 'Card transaction not found' }, 404);

  const b = await c.req.json<{
    qty: number;
    unit_price: number;
    total_amount: number;
    paid_amount?: number;
    account_id?: number;
    date: string;
    customer_name?: string;
    note?: string;
  }>();
  const qty = Math.floor(Number(b.qty || 0));
  if (qty <= 0) return c.json({ error: 'Qty > 0 required' }, 400);

  const user = c.get('user');
  const accountId = Number(b.account_id || old.account_id || 1);
  if (!isAccountAllowed(user, accountId)) {
    return c.json({ error: 'Forbidden: you do not have access to the selected payment account' }, 403);
  }
  const editDate = (b.date || new Date().toISOString().slice(0, 10)).slice(0, 10);
  try {
    await assertPeriodOpen(c.env.DB, editDate);
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Accounting period is locked' }, 400);
  }
  const totalAmt = round2(Math.max(0, Number(b.total_amount || 0)));
  const unitPrice = round2(b.unit_price || (qty > 0 ? totalAmt / qty : 0));
  const paidAmt = b.paid_amount !== undefined ? round2(Math.max(0, b.paid_amount)) : totalAmt;
  const dueAmt = old.tx_type === 'buy' ? 0 : round2(Math.max(0, totalAmt - paidAmt));

  const card = await c.env.DB.prepare('SELECT avg_cost FROM recharge_cards WHERE id = ?').bind(old.card_id).first<{ avg_cost: number }>();
  const profitAmt = old.tx_type === 'buy' ? 0 : round2((unitPrice - Number(card?.avg_cost || 0)) * qty);

  await c.env.DB.prepare(
    `UPDATE card_transactions
     SET date = ?, qty = ?, unit_price = ?, total_amount = ?, profit_amount = ?, account_id = ?, paid_amount = ?, due_amount = ?, customer_name = ?, note = ?
     WHERE id = ?`
  )
    .bind((b.date || '').slice(0, 10), qty, unitPrice, totalAmt, profitAmt, accountId, paidAmt, dueAmt, (b.customer_name || '').trim(), (b.note || '').trim(), id)
    .run();

  const buyCnt = await c.env.DB.prepare("SELECT COUNT(*) as c FROM card_transactions WHERE card_id = ? AND tx_type = 'buy'")
    .bind(old.card_id)
    .first<{ c: number }>();
  if (!buyCnt || Number(buyCnt.c) === 0) {
    const qtyDelta = old.tx_type === 'buy' ? qty - old.qty : old.qty - qty;
    await c.env.DB.prepare('UPDATE recharge_cards SET stock_qty = MAX(0, stock_qty + ?) WHERE id = ?').bind(qtyDelta, old.card_id).run();
    await syncAccountBalances(c.env.DB);
  } else {
    await recalculateCardStockAndAvg(c.env.DB, old.card_id);
  }

  return c.json({ ok: true });
});

mobile.delete('/cards/tx/:id', requirePerm('edit_delete_records'), async (c) => {
  const id = Number(c.req.param('id'));
  const old = await c.env.DB.prepare('SELECT card_id, tx_type, qty FROM card_transactions WHERE id = ?')
    .bind(id)
    .first<{ card_id: number; tx_type: 'buy' | 'sell'; qty: number }>();
  if (!old) return c.json({ error: 'Card transaction not found' }, 404);

  await c.env.DB.prepare('DELETE FROM card_transactions WHERE id = ?').bind(id).run();

  const buyCnt = await c.env.DB.prepare("SELECT COUNT(*) as c FROM card_transactions WHERE card_id = ? AND tx_type = 'buy'")
    .bind(old.card_id)
    .first<{ c: number }>();
  if (!buyCnt || Number(buyCnt.c) === 0) {
    const revertDelta = old.tx_type === 'buy' ? -old.qty : old.qty;
    await c.env.DB.prepare('UPDATE recharge_cards SET stock_qty = MAX(0, stock_qty + ?) WHERE id = ?').bind(revertDelta, old.card_id).run();
    await syncAccountBalances(c.env.DB);
  } else {
    await recalculateCardStockAndAvg(c.env.DB, old.card_id);
  }

  return c.json({ ok: true });
});

// Admin: Add new MFS / Flexiload SIM Wallet (with optional logo image & group)
mobile.post('/wallets', requirePerm('tab_settings_accounts'), async (c) => {
  await ensureAccountWalletColumns(c.env.DB);
  const user = c.get('user');
  const body = await c.req.json<{
    name: string;
    wallet_group?: 'mfs' | 'sim';
    image_data?: string;
  }>();

  const name = (body.name || '').trim();
  if (!name) return c.json({ error: 'Wallet name is required' }, 400);
  const group = body.wallet_group === 'sim' ? 'sim' : 'mfs';
  const rawImg = typeof body.image_data === 'string' ? body.image_data.trim() : '';
  const imageData =
    rawImg.length <= 200_000 && /^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(rawImg) ? rawImg : '';

  const res = await c.env.DB.prepare(
    `INSERT INTO accounts (name, type, opening_balance, is_active, wallet_group, image_data)
     VALUES (?, 'mfs', 0, 1, ?, ?)`
  )
    .bind(name, group, imageData)
    .run();

  const newId = Number(res.meta.last_row_id);
  await c.env.DB.prepare(
    'INSERT INTO audit_log (user_id, action, table_name, row_id, details) VALUES (?, ?, ?, ?, ?)'
  )
    .bind(user.id, 'create_wallet', 'accounts', newId, JSON.stringify({ name, wallet_group: group }))
    .run();

  return c.json({ id: newId }, 201);
});

// Admin: Edit MFS / Flexiload Wallet (rename, change group, upload/remove logo, hide/show)
mobile.patch('/wallets/:id', requirePerm('tab_settings_accounts'), async (c) => {
  await ensureAccountWalletColumns(c.env.DB);
  const id = Number(c.req.param('id'));
  const user = c.get('user');
  const body = await c.req.json<{
    name?: string;
    wallet_group?: 'mfs' | 'sim' | '';
    image_data?: string;
    is_active?: number | boolean;
  }>();

  const existing = await c.env.DB.prepare('SELECT id, name, type, is_active, wallet_group, image_data FROM accounts WHERE id = ?')
    .bind(id)
    .first<{ id: number; name: string; type: string; is_active: number; wallet_group: string; image_data: string }>();
  if (!existing) return c.json({ error: 'Wallet not found' }, 404);
  if (existing.type === 'cash' || existing.type === 'bank') {
    return c.json({ error: 'Cash/Bank accounts can only be managed in Settings' }, 400);
  }

  const nextName = body.name !== undefined ? body.name.trim() : existing.name;
  if (!nextName) return c.json({ error: 'Wallet name cannot be empty' }, 400);
  const nextGroup = body.wallet_group !== undefined ? body.wallet_group : existing.wallet_group;
  const nextImage =
    body.image_data !== undefined
      ? typeof body.image_data === 'string' && body.image_data.length <= 200_000
        ? body.image_data
        : existing.image_data
      : existing.image_data;
  const nextActive = body.is_active !== undefined ? (body.is_active ? 1 : 0) : existing.is_active;

  await c.env.DB.prepare(
    'UPDATE accounts SET name = ?, wallet_group = ?, image_data = ?, is_active = ? WHERE id = ?'
  )
    .bind(nextName, nextGroup, nextImage, nextActive, id)
    .run();

  await c.env.DB.prepare(
    'INSERT INTO audit_log (user_id, action, table_name, row_id, details) VALUES (?, ?, ?, ?, ?)'
  )
    .bind(
      user.id,
      'update_wallet',
      'accounts',
      id,
      JSON.stringify({ name: nextName, wallet_group: nextGroup, is_active: nextActive, has_image: Boolean(nextImage) })
    )
    .run();

  return c.json({ ok: true });
});

export default mobile;
