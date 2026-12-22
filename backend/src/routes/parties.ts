import { Hono } from 'hono';
import { authMiddleware, requireRole } from '../middleware/auth';
import { assertPeriodOpen } from '../lib/journal';
import { getPreviousDueForMemo, recalculatePartyLedger } from '../lib/partyLedger';
import type { AppVariables, Env } from '../types';

const parties = new Hono<{ Bindings: Env; Variables: AppVariables }>();
parties.use('*', authMiddleware);

// Dynamic chronological Previous Due lookup for Sales & Purchase forms (New & Edit)
parties.get('/previous-due', async (c) => {
  const type = c.req.query('type');
  const partyId = Number(c.req.query('party_id') || 0);
  const date = (c.req.query('date') || new Date().toISOString().slice(0, 10)).slice(0, 10);
  const excludeIdRaw = c.req.query('exclude_id');
  const excludeMemoId = excludeIdRaw ? Number(excludeIdRaw) : null;

  if (type !== 'customer' && type !== 'supplier') {
    return c.json({ error: 'type must be customer or supplier' }, 400);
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
parties.get('/customers', async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT c.*,
       ROUND(
         COALESCE(c.opening_due, 0)
         + COALESCE((SELECT SUM(net_total - paid_amount) FROM sales WHERE customer_id = c.id), 0)
         - COALESCE((SELECT SUM(amount) FROM party_payments WHERE party_type = 'customer' AND party_id = c.id AND payment_type != 'cash_paid'), 0),
         2
       ) as current_due
     FROM customers c
     ORDER BY c.id DESC`
  ).all();
  return c.json({ items: results });
});

parties.post('/customers', requireRole('admin', 'sales', 'accounts'), async (c) => {
  const body = await c.req.json<{
    name: string;
    shop?: string;
    phone?: string;
    address?: string;
    route?: string;
    point?: string;
    opening_due?: number;
  }>();
  if (!body.name) return c.json({ error: 'name is required' }, 400);

  const due = Number(body.opening_due ?? 0);
  const res = await c.env.DB.prepare(
    `INSERT INTO customers (name, shop, phone, address, route, point, opening_due, current_due)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      body.name.trim(),
      (body.shop ?? '').trim(),
      (body.phone ?? '').trim(),
      (body.address ?? '').trim(),
      (body.route ?? '').trim(),
      (body.point ?? '').trim(),
      due,
      due
    )
    .run();

  return c.json({ id: res.meta.last_row_id }, 201);
});

parties.patch('/customers/:id', requireRole('admin', 'accounts'), async (c) => {
  const id = Number(c.req.param('id'));
  const body = await c.req.json<{
    name?: string;
    shop?: string;
    phone?: string;
    address?: string;
    route?: string;
    point?: string;
  }>();

  await c.env.DB.prepare(
    `UPDATE customers
     SET name = COALESCE(?, name),
         shop = COALESCE(?, shop),
         phone = COALESCE(?, phone),
         address = COALESCE(?, address),
         route = COALESCE(?, route),
         point = COALESCE(?, point)
     WHERE id = ?`
  )
    .bind(
      body.name ?? null,
      body.shop ?? null,
      body.phone ?? null,
      body.address ?? null,
      body.route ?? null,
      body.point ?? null,
      id
    )
    .run();

  if (body.name?.trim()) {
    await c.env.DB.prepare('UPDATE sales SET customer_name = ? WHERE customer_id = ?')
      .bind(body.name.trim(), id)
      .run();
  }

  return c.json({ ok: true });
});

// --- Suppliers ---
parties.get('/suppliers', async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT s.*,
       ROUND(
         COALESCE(s.opening_due, 0)
         + COALESCE((SELECT SUM(final_payable - paid_amount) FROM purchases WHERE supplier_id = s.id), 0)
         - COALESCE((SELECT SUM(amount) FROM party_payments WHERE party_type = 'supplier' AND party_id = s.id AND payment_type != 'cash_paid'), 0),
         2
       ) as current_due
     FROM suppliers s
     ORDER BY s.id DESC`
  ).all();
  return c.json({ items: results });
});

parties.post('/suppliers', requireRole('admin', 'accounts'), async (c) => {
  const body = await c.req.json<{
    name: string;
    shop?: string;
    phone?: string;
    address?: string;
    opening_due?: number;
  }>();
  if (!body.name) return c.json({ error: 'name is required' }, 400);

  const due = Number(body.opening_due ?? 0);
  const res = await c.env.DB.prepare(
    `INSERT INTO suppliers (name, shop, phone, address, opening_due, current_due)
     VALUES (?, ?, ?, ?, ?, ?)`
  )
    .bind(
      body.name.trim(),
      (body.shop ?? '').trim(),
      (body.phone ?? '').trim(),
      (body.address ?? '').trim(),
      due,
      due
    )
    .run();

  return c.json({ id: res.meta.last_row_id }, 201);
});

parties.patch('/suppliers/:id', requireRole('admin', 'accounts'), async (c) => {
  const id = Number(c.req.param('id'));
  const body = await c.req.json<{
    name?: string;
    shop?: string;
    phone?: string;
    address?: string;
    opening_due?: number;
  }>();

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
      body.name?.trim() ?? null,
      body.shop?.trim() ?? null,
      body.phone?.trim() ?? null,
      body.address?.trim() ?? null,
      body.opening_due !== undefined ? Number(body.opening_due) : null,
      id
    )
    .run();

  if (body.name?.trim()) {
    await c.env.DB.prepare('UPDATE purchases SET supplier_name = ? WHERE supplier_id = ?')
      .bind(body.name.trim(), id)
      .run();
  }

  return c.json({ ok: true });
});

// --- Party Payments & Advance History ---
parties.get('/:type/:id/payments', async (c) => {
  const type = c.req.param('type');
  const id = Number(c.req.param('id'));
  if (type !== 'supplier' && type !== 'customer') {
    return c.json({ error: 'Invalid party type' }, 400);
  }
  const { results: payments } = await c.env.DB.prepare(
    `SELECT pp.*, a.name as account_name
     FROM party_payments pp
     LEFT JOIN accounts a ON a.id = pp.account_id
     WHERE pp.party_type = ? AND pp.party_id = ?
     ORDER BY pp.paid_at DESC, pp.id DESC`
  )
    .bind(type, id)
    .all();

  const { results: memos } =
    type === 'supplier'
      ? await c.env.DB.prepare(
          `SELECT id, memo_no, date, final_payable as total_amount, paid_amount, due_amount
           FROM purchases WHERE supplier_id = ? ORDER BY date DESC, id DESC`
        )
          .bind(id)
          .all()
      : await c.env.DB.prepare(
          `SELECT id, memo_no, date, net_total as total_amount, paid_amount, closing_balance as due_amount
           FROM sales WHERE customer_id = ? ORDER BY date DESC, id DESC`
        )
          .bind(id)
          .all();

  return c.json({ items: payments, memos });
});

parties.post('/:type/:id/payments', requireRole('admin', 'accounts', 'sales'), async (c) => {
  const user = c.get('user');
  const type = c.req.param('type');
  const id = Number(c.req.param('id'));
  if (type !== 'supplier' && type !== 'customer') {
    return c.json({ error: 'Invalid party type' }, 400);
  }
  if (type === 'supplier' && user.role === 'sales') {
    return c.json({ error: 'Forbidden' }, 403);
  }
  const body = await c.req.json<{
    amount: number;
    account_id?: number;
    paid_at?: string;
    payment_type?: string;
    memo_type?: string | null;
    memo_id?: number | null;
    memo_no?: string | null;
    note?: string;
  }>();
  const amount = Number(body.amount || 0);
  if (!Number.isFinite(amount) || amount <= 0) return c.json({ error: 'Amount must be > 0' }, 400);

  const accountId = Number(body.account_id || 1);
  const paidAt = body.paid_at || new Date().toISOString().slice(0, 16).replace('T', ' ');
  const paymentType = body.payment_type || 'due_payment';

  try {
    await assertPeriodOpen(c.env.DB, paidAt.slice(0, 10));
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Accounting period is locked' }, 400);
  }

  const res = await c.env.DB.prepare(
    `INSERT INTO party_payments (party_type, party_id, memo_type, memo_id, memo_no, payment_type, amount, account_id, paid_at, note)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      type,
      id,
      body.memo_type ?? null,
      body.memo_id ?? null,
      body.memo_no ?? null,
      paymentType,
      amount,
      accountId,
      paidAt,
      (body.note ?? '').trim()
    )
    .run();

  if (type === 'supplier') {
    await c.env.DB.prepare('UPDATE accounts SET opening_balance = ROUND(opening_balance - ?, 2) WHERE id = ?').bind(amount, accountId).run();
  } else {
    await c.env.DB.prepare('UPDATE accounts SET opening_balance = ROUND(opening_balance + ?, 2) WHERE id = ?').bind(amount, accountId).run();
  }

  // Chronologically replay this party's ledger so all subsequent memos and current_due stay 100% synced
  await recalculatePartyLedger(c.env.DB, type, [id]);

  return c.json({ id: res.meta.last_row_id }, 201);
});

export default parties;
