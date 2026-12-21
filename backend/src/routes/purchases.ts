import { Hono } from 'hono';
import { authMiddleware, requireRole } from '../middleware/auth';
import type { AppVariables, Env } from '../types';

const purchases = new Hono<{ Bindings: Env; Variables: AppVariables }>();
purchases.use('*', authMiddleware);

purchases.get('/', requireRole('admin', 'accounts'), async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT p.*, s.name as supplier_display_name
     FROM purchases p
     LEFT JOIN suppliers s ON s.id = p.supplier_id
     ORDER BY p.id DESC LIMIT 100`
  ).all();
  return c.json({ items: results });
});

purchases.get('/:id', requireRole('admin', 'accounts'), async (c) => {
  const id = Number(c.req.param('id'));
  const purchase = await c.env.DB.prepare(
    `SELECT p.*, s.name as supplier_display_name
     FROM purchases p
     LEFT JOIN suppliers s ON s.id = p.supplier_id
     WHERE p.id = ?`
  )
    .bind(id)
    .first();

  if (!purchase) return c.json({ error: 'Not found' }, 404);

  const { results: items } = await c.env.DB.prepare(
    `SELECT pi.*, v.name_en as variant_en, pr.name_en as product_en, v.unit
     FROM purchase_items pi
     JOIN variants v ON v.id = pi.variant_id
     JOIN products pr ON pr.id = v.product_id
     WHERE pi.purchase_id = ?`
  )
    .bind(id)
    .all();

  return c.json({ purchase, items });
});

purchases.post('/', requireRole('admin', 'accounts'), async (c) => {
  const user = c.get('user');
  const body = await c.req.json<{
    memo_no?: string;
    supplier_id?: number | null;
    supplier_name?: string;
    date?: string;
    extra_deduction_1_label?: string;
    extra_deduction_1_amount?: number;
    extra_deduction_2_label?: string;
    extra_deduction_2_amount?: number;
    transport_cost?: number;
    paid_amount?: number;
    account_id?: number | null;
    notes?: string;
    items: Array<{
      variant_id: number;
      qty: number;
      unit_price: number;
      discount_pct?: number;
      selling_price?: number;
    }>;
  }>();

  if (!body.items?.length) {
    return c.json({ error: 'At least one item is required' }, 400);
  }

  let subtotal = 0;
  let groupDiscountTotal = 0;
  let netAmount = 0;

  const computedLines = body.items.map((item) => {
    const qty = Number(item.qty);
    const unitPrice = Number(item.unit_price);
    const discPct = Number(item.discount_pct ?? 0);
    const orderVal = qty * unitPrice;
    const discAmt = Number(((orderVal * discPct) / 100).toFixed(2));
    const netVal = Number((orderVal - discAmt).toFixed(2));

    subtotal += orderVal;
    groupDiscountTotal += discAmt;
    netAmount += netVal;

    return {
      variant_id: item.variant_id,
      qty,
      unit_price: unitPrice,
      discount_pct: discPct,
      discount_amount: discAmt,
      net_value: netVal,
      selling_price: Number(item.selling_price ?? 0),
    };
  });

  const ded1 = Number(body.extra_deduction_1_amount ?? 0);
  const ded2 = Number(body.extra_deduction_2_amount ?? 0);
  const transportCost = Number(body.transport_cost ?? 0);
  const finalPayable = Number(Math.max(0, netAmount - ded1 - ded2 + transportCost).toFixed(2));
  const allocationFactor = netAmount > 0 ? Number((finalPayable / netAmount).toFixed(6)) : 1;

  const paidAmount = Number(body.paid_amount ?? 0);
  const dueAmount = Number((finalPayable - paidAmount).toFixed(2));
  const memoNo = (body.memo_no || `PUR-${Date.now().toString().slice(-6)}`).trim();
  const date = body.date || new Date().toISOString().slice(0, 10);

  const purRes = await c.env.DB.prepare(
    `INSERT INTO purchases (
       memo_no, supplier_id, supplier_name, date, subtotal, group_discount_total,
       net_amount, extra_deduction_1_label, extra_deduction_1_amount,
       extra_deduction_2_label, extra_deduction_2_amount, final_payable,
       allocation_factor, paid_amount, due_amount, account_id, notes, user_id
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      memoNo,
      body.supplier_id || null,
      (body.supplier_name ?? '').trim(),
      date,
      subtotal,
      groupDiscountTotal,
      netAmount,
      (body.extra_deduction_1_label ?? '').trim(),
      ded1,
      (body.extra_deduction_2_label ?? '').trim(),
      ded2,
      finalPayable,
      allocationFactor,
      paidAmount,
      dueAmount,
      body.account_id || null,
      (body.notes ?? '').trim(),
      user.id
    )
    .run();

  const purchaseId = Number(purRes.meta.last_row_id);

  for (const line of computedLines) {
    const lineFinalCost = Number((line.net_value * allocationFactor).toFixed(2));
    const exactUnitCost = line.qty > 0 ? Number((lineFinalCost / line.qty).toFixed(2)) : 0;

    await c.env.DB.prepare(
      `INSERT INTO purchase_items (
         purchase_id, variant_id, qty, unit_price, discount_pct,
         discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(
        purchaseId,
        line.variant_id,
        line.qty,
        line.unit_price,
        line.discount_pct,
        line.discount_amount,
        line.net_value,
        exactUnitCost,
        lineFinalCost,
        line.selling_price
      )
      .run();

    // Update variant stock, WAC, and last_purchase_cost
    const variant = await c.env.DB.prepare(
      'SELECT stock_qty, cost_wac FROM variants WHERE id = ?'
    )
      .bind(line.variant_id)
      .first<{ stock_qty: number; cost_wac: number }>();

    if (variant) {
      const oldQty = Math.max(0, variant.stock_qty);
      const newQty = variant.stock_qty + line.qty;
      const denom = oldQty + line.qty;
      const newWac =
        denom > 0
          ? Number((((oldQty * variant.cost_wac) + lineFinalCost) / denom).toFixed(2))
          : exactUnitCost;

      await c.env.DB.prepare(
        'UPDATE variants SET stock_qty = ?, cost_wac = ?, last_purchase_cost = ?, sale_price = CASE WHEN ? > 0 THEN ? ELSE sale_price END WHERE id = ?'
      )
        .bind(newQty, newWac, exactUnitCost, line.selling_price, line.selling_price, line.variant_id)
        .run();

      await c.env.DB.prepare(
        "INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (?, ?, 'purchase', ?, ?, 'purchase', ?, ?)"
      )
        .bind(line.variant_id, date, line.qty, exactUnitCost, purchaseId, `Purchase ${memoNo}`)
        .run();

      await c.env.DB.prepare(
        'INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (?, ?, ?, ?, ?, ?)'
      )
        .bind(line.variant_id, purchaseId, exactUnitCost, line.qty, line.qty, date)
        .run();
    }
  }

  if (body.supplier_id && dueAmount !== 0) {
    await c.env.DB.prepare(
      'UPDATE suppliers SET current_due = current_due + ? WHERE id = ?'
    )
      .bind(dueAmount, body.supplier_id)
      .run();
  }

  if (paidAmount > 0 && body.account_id) {
    await c.env.DB.prepare('UPDATE accounts SET opening_balance = opening_balance - ? WHERE id = ?')
      .bind(paidAmount, body.account_id)
      .run();
    await c.env.DB.prepare(
      "INSERT INTO account_transactions (account_id, date, direction, category, amount, party_type, party_id, ref_type, ref_id, note, user_id) VALUES (?, ?, 'out', 'supplier_payment', ?, 'supplier', ?, 'purchase', ?, ?, ?)"
    )
      .bind(
        body.account_id,
        date,
        paidAmount,
        body.supplier_id || null,
        purchaseId,
        `Purchase ${memoNo}`,
        user.id
      )
      .run();
    if (body.supplier_id) {
      await c.env.DB.prepare(
        "INSERT INTO party_payments (party_type, party_id, memo_type, memo_id, memo_no, payment_type, amount, account_id, paid_at, note) VALUES ('supplier', ?, 'purchase', ?, ?, 'cash_paid', ?, ?, ?, ?)"
      )
        .bind(
          body.supplier_id,
          purchaseId,
          memoNo,
          paidAmount,
          body.account_id,
          new Date().toISOString().slice(0, 16).replace('T', ' '),
          `Cash paid on Purchase ${memoNo}`
        )
        .run();
    }
  }

  return c.json({ id: purchaseId, memo_no: memoNo, final_payable: finalPayable, allocation_factor: allocationFactor }, 201);
});

// Atomic Edit / Replace Purchase Memo
purchases.put('/:id', requireRole('admin', 'accounts'), async (c) => {
  try {
  const id = Number(c.req.param('id'));
  const user = c.get('user');
  const old = await c.env.DB.prepare('SELECT * FROM purchases WHERE id = ?').bind(id).first<{
    supplier_id: number | null;
    due_amount: number;
    memo_no: string;
  }>();
  if (!old) return c.json({ error: 'Purchase not found' }, 404);

  // 1. Reverse old stock & batches
  const { results: oldItems } = await c.env.DB.prepare(
    'SELECT variant_id, qty FROM purchase_items WHERE purchase_id = ?'
  )
    .bind(id)
    .all<{ variant_id: number; qty: number }>();

  for (const oi of oldItems) {
    await c.env.DB.prepare('UPDATE variants SET stock_qty = stock_qty - ? WHERE id = ?')
      .bind(oi.qty, oi.variant_id)
      .run();
  }
  await c.env.DB.prepare('DELETE FROM stock_batches WHERE purchase_id = ?').bind(id).run();
  await c.env.DB.prepare("DELETE FROM stock_moves WHERE ref_type = 'purchase' AND ref_id = ?").bind(id).run();
  await c.env.DB.prepare("DELETE FROM account_transactions WHERE ref_type = 'purchase' AND ref_id = ?").bind(id).run();
  await c.env.DB.prepare("DELETE FROM party_payments WHERE memo_type = 'purchase' AND memo_id = ? AND payment_type = 'cash_paid'").bind(id).run();
  await c.env.DB.prepare('DELETE FROM purchase_items WHERE purchase_id = ?').bind(id).run();

  if (old.supplier_id && old.due_amount !== 0) {
    await c.env.DB.prepare('UPDATE suppliers SET current_due = current_due - ? WHERE id = ?')
      .bind(old.due_amount, old.supplier_id)
      .run();
  }

  // 2. Apply updated purchase
  const body = await c.req.json<{
    memo_no?: string;
    supplier_id?: number | null;
    supplier_name?: string;
    date?: string;
    extra_deduction_1_label?: string;
    extra_deduction_1_amount?: number;
    extra_deduction_2_label?: string;
    extra_deduction_2_amount?: number;
    transport_cost?: number;
    paid_amount?: number;
    account_id?: number | null;
    notes?: string;
    items: Array<{
      variant_id: number;
      qty: number;
      unit_price: number;
      discount_pct?: number;
      selling_price?: number;
    }>;
  }>();

  if (!body.items?.length) return c.json({ error: 'At least one item is required' }, 400);

  let subtotal = 0;
  let groupDiscountTotal = 0;
  let netAmount = 0;

  const computedLines = body.items.map((item) => {
    const qty = Number(item.qty);
    const unitPrice = Number(item.unit_price);
    const discPct = Number(item.discount_pct ?? 0);
    const orderVal = qty * unitPrice;
    const discAmt = Number(((orderVal * discPct) / 100).toFixed(2));
    const netVal = Number((orderVal - discAmt).toFixed(2));
    subtotal += orderVal;
    groupDiscountTotal += discAmt;
    netAmount += netVal;
    return {
      variant_id: item.variant_id,
      qty,
      unit_price: unitPrice,
      discount_pct: discPct,
      discount_amount: discAmt,
      net_value: netVal,
      selling_price: Number(item.selling_price ?? 0),
    };
  });

  const ded1 = Number(body.extra_deduction_1_amount ?? 0);
  const ded2 = Number(body.extra_deduction_2_amount ?? 0);
  const transportCost = Number(body.transport_cost ?? 0);
  const finalPayable = Number(Math.max(0, netAmount - ded1 - ded2 + transportCost).toFixed(2));
  const allocationFactor = netAmount > 0 ? Number((finalPayable / netAmount).toFixed(6)) : 1;
  const paidAmount = Number(body.paid_amount ?? 0);
  const dueAmount = Number((finalPayable - paidAmount).toFixed(2));
  const memoNo = (body.memo_no || old.memo_no).trim();
  const date = body.date || new Date().toISOString().slice(0, 10);

  await c.env.DB.prepare(
    `UPDATE purchases SET
       memo_no = ?, supplier_id = ?, supplier_name = ?, date = ?, subtotal = ?,
       group_discount_total = ?, net_amount = ?, extra_deduction_1_label = ?,
       extra_deduction_1_amount = ?, extra_deduction_2_label = ?, extra_deduction_2_amount = ?,
       transport_cost = ?, final_payable = ?, allocation_factor = ?, paid_amount = ?,
       due_amount = ?, account_id = ?, notes = ?
     WHERE id = ?`
  )
    .bind(
      memoNo, body.supplier_id || null, (body.supplier_name ?? '').trim(), date,
      subtotal, groupDiscountTotal, netAmount, (body.extra_deduction_1_label ?? '').trim(),
      ded1, (body.extra_deduction_2_label ?? '').trim(), ded2, transportCost,
      finalPayable, allocationFactor, paidAmount, dueAmount, body.account_id || null,
      (body.notes ?? '').trim(), id
    )
    .run();

  for (const line of computedLines) {
    const lineFinalCost = Number((line.net_value * allocationFactor).toFixed(2));
    const exactUnitCost = line.qty > 0 ? Number((lineFinalCost / line.qty).toFixed(2)) : 0;

    await c.env.DB.prepare(
      `INSERT INTO purchase_items (
         purchase_id, variant_id, qty, unit_price, discount_pct,
         discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(
        id, line.variant_id, line.qty, line.unit_price, line.discount_pct,
        line.discount_amount, line.net_value, exactUnitCost, lineFinalCost, line.selling_price
      )
      .run();

    const variant = await c.env.DB.prepare('SELECT stock_qty, cost_wac FROM variants WHERE id = ?')
      .bind(line.variant_id)
      .first<{ stock_qty: number; cost_wac: number }>();
    const oldQty = Math.max(0, variant?.stock_qty ?? 0);
    const oldWac = Number(variant?.cost_wac ?? 0);
    const denom = oldQty + line.qty;
    const newWac = denom > 0 ? Number((((oldQty * oldWac) + lineFinalCost) / denom).toFixed(2)) : exactUnitCost;

    await c.env.DB.prepare(
      'UPDATE variants SET stock_qty = stock_qty + ?, cost_wac = ?, last_purchase_cost = ?, sale_price = CASE WHEN ? > 0 THEN ? ELSE sale_price END WHERE id = ?'
    )
      .bind(line.qty, newWac, exactUnitCost, line.selling_price, line.selling_price, line.variant_id)
      .run();

    // Recalculate profit on already-saved Sales Memos for this variant
    await c.env.DB.prepare(
      'UPDATE sale_items SET cost_snapshot = ?, line_profit = line_total - (qty * ?) WHERE variant_id = ?'
    )
      .bind(exactUnitCost, exactUnitCost, line.variant_id)
      .run();

    await c.env.DB.prepare(
      `UPDATE sales
       SET total_profit = COALESCE((SELECT SUM(line_profit) FROM sale_items WHERE sale_id = sales.id), 0) - less_commission
       WHERE id IN (SELECT DISTINCT sale_id FROM sale_items WHERE variant_id = ?)`
    )
      .bind(line.variant_id)
      .run();

    await c.env.DB.prepare(
      'INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (?, ?, ?, ?, ?, ?)'
    )
      .bind(line.variant_id, id, exactUnitCost, line.qty, line.qty, date)
      .run();

    await c.env.DB.prepare(
      "INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (?, ?, 'purchase', ?, ?, 'purchase', ?, ?)"
    )
      .bind(line.variant_id, date, line.qty, exactUnitCost, id, `Purchase ${memoNo} (Edited)`)
      .run();
  }

  if (body.supplier_id && dueAmount !== 0) {
    await c.env.DB.prepare('UPDATE suppliers SET current_due = current_due + ? WHERE id = ?')
      .bind(dueAmount, body.supplier_id)
      .run();
  }

  if (paidAmount > 0 && body.account_id) {
    await c.env.DB.prepare('UPDATE accounts SET opening_balance = opening_balance - ? WHERE id = ?')
      .bind(paidAmount, body.account_id)
      .run();
    await c.env.DB.prepare(
      "INSERT INTO account_transactions (account_id, date, direction, category, amount, party_type, party_id, ref_type, ref_id, note, user_id) VALUES (?, ?, 'out', 'supplier_payment', ?, 'supplier', ?, 'purchase', ?, ?, ?)"
    )
      .bind(body.account_id, date, paidAmount, body.supplier_id || null, id, `Purchase ${memoNo} (Edited)`, user.id)
      .run();
  }

  return c.json({ id, memo_no: memoNo, final_payable: finalPayable });
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : String(err) }, 500);
  }
});

export default purchases;
