import { Hono } from 'hono';
import { authMiddleware, requireRole } from '../middleware/auth';
import { recalculateVariants } from '../lib/inventory';
import { assertPeriodOpen } from '../lib/journal';
import { logAudit } from '../lib/audit';
import { getGojPerCoil, resolveLinePricing, toDisplaySaleItem } from '../lib/units';
import type { AppVariables, Env } from '../types';

const sales = new Hono<{ Bindings: Env; Variables: AppVariables }>();
sales.use('*', authMiddleware);

async function getNextMemoNo(db: D1Database): Promise<{ memoNo: string; nextSeq: number }> {
  const rows = await db
    .prepare("SELECT key, value FROM settings WHERE key IN ('memo_series_prefix', 'memo_next_seq')")
    .all<{ key: string; value: string }>();

  const map: Record<string, string> = {};
  for (const r of rows.results) map[r.key] = r.value;

  const prefix = Number(map.memo_series_prefix || '1');
  const seq = Number(map.memo_next_seq || '1');
  const memoNo = String(prefix * 100 + seq);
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
     ORDER BY s.id DESC LIMIT 100`
  ).all<Record<string, unknown>>();

  const { results: balRows } = await c.env.DB.prepare(
    `SELECT id, customer_id, net_total, paid_amount
     FROM sales
     WHERE customer_id IS NOT NULL
     ORDER BY date ASC, id ASC`
  ).all<{ id: number; customer_id: number; net_total: number; paid_amount: number }>();

  const runningByCustomer = new Map<number, number>();
  const dynamicClosingById = new Map<number, number>();
  for (const b of balRows) {
    const prev = runningByCustomer.get(b.customer_id) ?? 0;
    const next = +(prev + Number(b.net_total || 0) - Number(b.paid_amount || 0)).toFixed(2);
    runningByCustomer.set(b.customer_id, next);
    dynamicClosingById.set(b.id, next);
  }

  const enriched = results.map((r) => {
    const id = Number(r.id);
    const closing_balance = r.customer_id
      ? (dynamicClosingById.get(id) ?? Number(r.closing_balance || 0))
      : +(Number(r.net_total || 0) - Number(r.paid_amount || 0)).toFixed(2);
    return { ...r, closing_balance };
  });

  const items =
    user.role === 'sales'
      ? enriched.map((r) => ({ ...r, total_profit: undefined }))
      : enriched;

  return c.json({ items });
});

sales.post('/', requireRole('admin', 'sales', 'accounts'), async (c) => {
  const user = c.get('user');
  const body = await c.req.json<{
    memo_no?: string;
    customer_id?: number | null;
    customer_name?: string;
    customer_phone?: string;
    customer_address?: string;
    reference?: string;
    date?: string;
    less_commission?: number;
    delivery_cost?: number;
    paid_amount?: number;
    account_id?: number | null;
    notes?: string;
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

  if (!body.items?.length) {
    return c.json({ error: 'At least one item is required' }, 400);
  }

  const date = body.date || new Date().toISOString().slice(0, 10);
  try {
    await assertPeriodOpen(c.env.DB, date);
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Accounting period is locked' }, 400);
  }

  const gojPerCoil = await getGojPerCoil(c.env.DB);
  const variantIds = Array.from(new Set(body.items.map((it) => Number(it.variant_id)).filter((n) => n > 0)));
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

  for (const item of body.items) {
    const baseUnit = unitByVariant.get(Number(item.variant_id)) || 'Pcs';
    const priced = resolveLinePricing(item, baseUnit, gojPerCoil);
    const discPct = Number(item.discount_pct ?? 0);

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

  const lessCommission = Number(body.less_commission ?? 0);
  const deliveryCost = Number(body.delivery_cost ?? 0);
  const netTotal = Number((subtotal - itemDiscount - lessCommission + deliveryCost).toFixed(2));

  let previousBalance = 0;
  if (body.customer_id) {
    const cust = await c.env.DB.prepare('SELECT current_due FROM customers WHERE id = ?')
      .bind(body.customer_id)
      .first<{ current_due: number }>();
    previousBalance = cust?.current_due ?? 0;
  }

  const totalReceivable = Number((netTotal + previousBalance).toFixed(2));
  const paidAmount = Number(body.paid_amount ?? 0);
  const closingBalance = Number((totalReceivable - paidAmount).toFixed(2));

  const { memoNo: autoMemoNo, nextSeq } = await getNextMemoNo(c.env.DB);
  const memoNo = (body.memo_no || autoMemoNo).trim();

  const saleRes = await c.env.DB.prepare(
    `INSERT INTO sales (
       memo_no, customer_id, customer_name, customer_phone, customer_address,
       reference, date, subtotal, item_discount, less_commission, delivery_cost,
       net_total, previous_balance, total_receivable, paid_amount, closing_balance,
       total_profit, account_id, notes, user_id
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      memoNo,
      body.customer_id || null,
      (body.customer_name ?? '').trim(),
      (body.customer_phone ?? '').trim(),
      (body.customer_address ?? '').trim(),
      (body.reference ?? '').trim(),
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
      body.account_id || null,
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

  if (body.customer_id) {
    await c.env.DB.prepare('UPDATE customers SET current_due = ? WHERE id = ?')
      .bind(closingBalance, body.customer_id)
      .run();
  }

  if (paidAmount > 0 && body.account_id) {
    await c.env.DB.prepare('UPDATE accounts SET opening_balance = ROUND(opening_balance + ?, 2) WHERE id = ?')
      .bind(paidAmount, body.account_id)
      .run();
    await c.env.DB.prepare(
      "INSERT INTO account_transactions (account_id, date, direction, category, amount, party_type, party_id, ref_type, ref_id, note, user_id) VALUES (?, ?, 'in', 'sale_payment', ?, 'customer', ?, 'sale', ?, ?, ?)"
    )
      .bind(
        body.account_id,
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
          body.account_id,
          new Date().toISOString().slice(0, 16).replace('T', ' '),
          `Cash received on Sale ${memoNo}`
        )
        .run();
    }
  }

  return c.json(
    {
      id: saleId,
      memo_no: memoNo,
      net_total: netTotal,
      closing_balance: closingBalance,
      recalc: {
        estimated_sales_count: recalc.estimated_sales_count,
      },
    },
    201
  );
});

sales.get('/:id', async (c) => {
  const id = Number(c.req.param('id'));
  const sale = await c.env.DB.prepare('SELECT * FROM sales WHERE id = ?').bind(id).first();
  if (!sale) return c.json({ error: 'Not found' }, 404);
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
      sell_unit: disp.display_unit,
      display_qty: disp.display_qty,
      display_unit: disp.display_unit,
      display_price: disp.display_price,
      unit_factor: disp.unit_factor,
    };
  });
  return c.json({ sale, items, goj_per_coil: gojPerCoil });
});

sales.put('/:id', requireRole('admin', 'sales', 'accounts'), async (c) => {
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
    date?: string;
    less_commission?: number;
    delivery_cost?: number;
    paid_amount?: number;
    account_id?: number | null;
    notes?: string;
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

  const date = body.date || new Date().toISOString().slice(0, 10);
  try {
    await assertPeriodOpen(c.env.DB, old.date);
    if (date.slice(0, 7) !== String(old.date || '').slice(0, 7)) {
      await assertPeriodOpen(c.env.DB, date);
    }
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Accounting period is locked' }, 400);
  }

  // 1. Capture old variants and clear old lines/moves
  const { results: oldItems } = await c.env.DB.prepare(
    'SELECT variant_id, qty FROM sale_items WHERE sale_id = ?'
  )
    .bind(id)
    .all<{ variant_id: number; qty: number }>();

  await c.env.DB.prepare("DELETE FROM stock_moves WHERE ref_type = 'sale' AND ref_id = ?").bind(id).run();
  await c.env.DB.prepare("DELETE FROM account_transactions WHERE ref_type = 'sale' AND ref_id = ?").bind(id).run();
  await c.env.DB.prepare("DELETE FROM party_payments WHERE memo_type = 'sale' AND memo_id = ? AND payment_type = 'cash_paid'").bind(id).run();
  await c.env.DB.prepare('DELETE FROM sale_items WHERE sale_id = ?').bind(id).run();

  if (old.customer_id) {
    const netDelta = old.net_total - old.paid_amount;
    await c.env.DB.prepare('UPDATE customers SET current_due = ROUND(current_due - ?, 2) WHERE id = ?')
      .bind(netDelta, old.customer_id)
      .run();
  }

  // Reverse old receipt on old account so editing a paid sale never double-adds cash/bank
  if (Number(old.paid_amount || 0) > 0 && old.account_id) {
    await c.env.DB.prepare('UPDATE accounts SET opening_balance = ROUND(opening_balance - ?, 2) WHERE id = ?')
      .bind(Number(old.paid_amount), old.account_id)
      .run();
  }

  // 2. Apply updated sale (historical FIFO costs replayed chronologically; exact Goj/Meter/Coil pricing)
  const gojPerCoil = await getGojPerCoil(c.env.DB);
  const editVariantIds = Array.from(new Set(body.items.map((it) => Number(it.variant_id)).filter((n) => n > 0)));
  const unitByVariant = new Map<number, string>();
  if (editVariantIds.length > 0) {
    const placeholders = editVariantIds.map(() => '?').join(', ');
    const { results: vRows } = await c.env.DB.prepare(
      `SELECT id, unit FROM variants WHERE id IN (${placeholders})`
    )
      .bind(...editVariantIds)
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

  for (const item of body.items) {
    const baseUnit = unitByVariant.get(Number(item.variant_id)) || 'Pcs';
    const priced = resolveLinePricing(item, baseUnit, gojPerCoil);
    const discPct = Number(item.discount_pct ?? 0);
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

  const lessCommission = Number(body.less_commission ?? 0);
  const deliveryCost = Number(body.delivery_cost ?? 0);
  const netTotal = Number((subtotal - itemDiscount - lessCommission + deliveryCost).toFixed(2));

  let previousBalance = 0;
  if (body.customer_id) {
    const cust = await c.env.DB.prepare('SELECT current_due FROM customers WHERE id = ?')
      .bind(body.customer_id)
      .first<{ current_due: number }>();
    previousBalance = cust?.current_due ?? 0;
  }

  const totalReceivable = Number((netTotal + previousBalance).toFixed(2));
  const paidAmount = Number(body.paid_amount ?? 0);
  const closingBalance = Number((totalReceivable - paidAmount).toFixed(2));
  const memoNo = (body.memo_no || old.memo_no).trim();

  await c.env.DB.prepare(
    `UPDATE sales SET
       memo_no = ?, customer_id = ?, customer_name = ?, customer_phone = ?,
       customer_address = ?, reference = ?, date = ?, subtotal = ?, item_discount = ?,
       less_commission = ?, delivery_cost = ?, net_total = ?, previous_balance = ?,
       total_receivable = ?, paid_amount = ?, closing_balance = ?, total_profit = ?,
       account_id = ?, notes = ?
     WHERE id = ?`
  )
    .bind(
      memoNo, body.customer_id || null, (body.customer_name ?? '').trim(),
      (body.customer_phone ?? '').trim(), (body.customer_address ?? '').trim(),
      (body.reference ?? '').trim(), date, subtotal, itemDiscount, lessCommission,
      deliveryCost, netTotal, previousBalance, totalReceivable, paidAmount,
      closingBalance, 0, body.account_id || null, (body.notes ?? '').trim(), id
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

  if (body.customer_id) {
    await c.env.DB.prepare('UPDATE customers SET current_due = ? WHERE id = ?')
      .bind(closingBalance, body.customer_id)
      .run();
  }

  if (paidAmount > 0 && body.account_id) {
    await c.env.DB.prepare('UPDATE accounts SET opening_balance = ROUND(opening_balance + ?, 2) WHERE id = ?')
      .bind(paidAmount, body.account_id)
      .run();
    await c.env.DB.prepare(
      "INSERT INTO account_transactions (account_id, date, direction, category, amount, party_type, party_id, ref_type, ref_id, note, user_id) VALUES (?, ?, 'in', 'sale_payment', ?, 'customer', ?, 'sale', ?, ?, ?)"
    )
      .bind(body.account_id, date, paidAmount, body.customer_id || null, id, `Sale ${memoNo} (Edited)`, user.id)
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
          body.account_id,
          new Date().toISOString().slice(0, 16).replace('T', ' '),
          `Cash received on Sale ${memoNo}`
        )
        .run();
    }
  }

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

  return c.json({
    id,
    memo_no: memoNo,
    net_total: netTotal,
    closing_balance: closingBalance,
    recalc: {
      affected_sales_count: recalc.affected_sales_count,
      profit_delta: recalc.profit_delta,
    },
  });
});

export default sales;
