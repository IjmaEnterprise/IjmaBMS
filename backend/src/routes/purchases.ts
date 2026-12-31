import { Hono } from 'hono';
import { authMiddleware, requirePerm } from '../middleware/auth';
import { hasPerm, isAccountAllowed } from '../lib/permissions';
import { ensureFreeGiftColumns, recalculateVariants } from '../lib/inventory';
import { assertPeriodOpen } from '../lib/journal';
import { assertPurchaseReductionSafe, StockShortageError } from '../lib/stockGuard';
import { logAudit } from '../lib/audit';
import { syncAccountBalances } from '../lib/cashflow';
import { triggerPortalShareAutoSync } from '../lib/portalShare';
import { computeAllPartyMemosLedger, getMemoLedgerSnapshot, recalculatePartyLedger } from '../lib/partyLedger';
import {
  capAllocationsForMemo,
  computeMemoAllocationSummary,
  getLaterPaidTotalsByMemo,
  getLinkedPaymentsForMemo,
} from '../lib/paymentAllocations';
import type { AppVariables, Env } from '../types';

const purchases = new Hono<{ Bindings: Env; Variables: AppVariables }>();
purchases.use('*', authMiddleware);

let purColsEnsured = false;
async function ensurePurchaseItemSplitCols(db: D1Database) {
  await ensureFreeGiftColumns(db);
  if (purColsEnsured) return;
  try {
    const [piInfo, pInfo] = await Promise.all([
      db.prepare('PRAGMA table_info(purchase_items)').all<{ name: string }>(),
      db.prepare('PRAGMA table_info(purchases)').all<{ name: string }>(),
    ]);
    const piCols = new Set(piInfo.results.map((r) => r.name));
    if (!piCols.has('basic_pct')) await db.prepare('ALTER TABLE purchase_items ADD COLUMN basic_pct REAL').run();
    if (!piCols.has('spec1_pct')) await db.prepare('ALTER TABLE purchase_items ADD COLUMN spec1_pct REAL').run();
    if (!piCols.has('spec2_pct')) await db.prepare('ALTER TABLE purchase_items ADD COLUMN spec2_pct REAL').run();

    const pCols = new Set(pInfo.results.map((r) => r.name));
    if (!pCols.has('client_request_id')) {
      await db.prepare("ALTER TABLE purchases ADD COLUMN client_request_id TEXT NOT NULL DEFAULT ''").run();
    }
    await db
      .prepare("CREATE UNIQUE INDEX IF NOT EXISTS idx_purchases_client_request_id ON purchases(client_request_id) WHERE client_request_id != ''")
      .run();
    purColsEnsured = true;
  } catch {
    purColsEnsured = true;
  }
}

purchases.get('/', requirePerm('page_purchases'), async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT p.*, s.name as supplier_display_name
     FROM purchases p
     LEFT JOIN suppliers s ON s.id = p.supplier_id
     ORDER BY p.id DESC LIMIT 500`
  ).all<Record<string, unknown>>();
  const [ledgerByMemoId, laterPaidByMemo] = await Promise.all([
    computeAllPartyMemosLedger(c.env.DB, 'supplier'),
    getLaterPaidTotalsByMemo(c.env.DB, 'purchase'),
  ]);
  const items = results.map((r) => {
    const id = Number(r.id);
    const snap = r.supplier_id ? ledgerByMemoId.get(id) : undefined;
    const bill = Number(r.final_payable || 0);
    const paid = Number(r.paid_amount || 0);
    const laterPaid = laterPaidByMemo.get(id) || 0;
    const alloc = computeMemoAllocationSummary(bill, paid, laterPaid);
    if (snap) {
      return {
        ...r,
        previous_balance: snap.previous_balance,
        total_payable: snap.total_balance,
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
      total_payable: +bill.toFixed(2),
      closing_balance: +(bill - paid).toFixed(2),
      paid_at_memo: alloc.paid_at_memo,
      later_paid: alloc.later_paid,
      total_paid: alloc.total_paid,
      bill_due: alloc.bill_due,
      payment_status: alloc.payment_status,
    };
  });
  return c.json({ items });
});

purchases.get('/:id', requirePerm('page_purchases'), async (c) => {
  const id = Number(c.req.param('id'));
  const purchase = await c.env.DB.prepare(
    `SELECT p.*, s.name as supplier_display_name
     FROM purchases p
     LEFT JOIN suppliers s ON s.id = p.supplier_id
     WHERE p.id = ?`
  )
    .bind(id)
    .first<Record<string, unknown>>();

  if (!purchase) return c.json({ error: 'Not found' }, 404);

  if (purchase.supplier_id) {
    const snap = await getMemoLedgerSnapshot(c.env.DB, 'supplier', Number(purchase.supplier_id), id);
    if (snap) {
      purchase.previous_balance = snap.previous_balance;
      purchase.total_payable = snap.total_balance;
      purchase.closing_balance = snap.closing_balance;
    }
  } else {
    const bill = Number(purchase.final_payable || 0);
    const paid = Number(purchase.paid_amount || 0);
    purchase.previous_balance = 0;
    purchase.total_payable = +bill.toFixed(2);
    purchase.closing_balance = +(bill - paid).toFixed(2);
  }

  const { results: items } = await c.env.DB.prepare(
    `SELECT pi.*, v.name_en as variant_en, pr.name_en as product_en, v.unit
     FROM purchase_items pi
     JOIN variants v ON v.id = pi.variant_id
     JOIN products pr ON pr.id = v.product_id
     WHERE pi.purchase_id = ?`
  )
    .bind(id)
    .all();

  const linkedPayments = await getLinkedPaymentsForMemo(c.env.DB, 'purchase', id);
  const laterPaid = Math.round(linkedPayments.reduce((s, p) => s + Number(p.amount || 0), 0) * 100) / 100;
  const alloc = computeMemoAllocationSummary(Number(purchase.final_payable || 0), Number(purchase.paid_amount || 0), laterPaid);
  purchase.paid_at_memo = alloc.paid_at_memo;
  purchase.later_paid = alloc.later_paid;
  purchase.total_paid = alloc.total_paid;
  purchase.bill_due = alloc.bill_due;
  purchase.payment_status = alloc.payment_status;

  return c.json({ purchase, items, linked_payments: linkedPayments });
});

purchases.post('/', requirePerm('page_purchases'), async (c) => {
  await ensurePurchaseItemSplitCols(c.env.DB);
  const user = c.get('user');
  const body = await c.req.json<{
    client_request_id?: string;
    memo_no?: string;
    memo_no_manual?: boolean;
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
      basic_pct?: number;
      spec1_pct?: number;
      spec2_pct?: number;
      selling_price?: number;
      is_free_gift?: boolean;
    }>;
  }>();

  // 0. Idempotency check: prevent duplicate purchase memos on network-drop retries
  const clientReqId = (body.client_request_id || '').trim().slice(0, 80);
  if (clientReqId) {
    const dup = await c.env.DB.prepare(
      'SELECT id, memo_no, final_payable, allocation_factor FROM purchases WHERE client_request_id = ?'
    )
      .bind(clientReqId)
      .first<{ id: number; memo_no: string; final_payable: number; allocation_factor: number }>();
    if (dup) {
      return c.json({ ...dup, deduplicated: true }, 200);
    }
  }

  if (!body.items?.length) {
    return c.json({ error: 'At least one item is required' }, 400);
  }

  // Strict server-side input validation against negative / NaN / >100% mistakes
  for (const item of body.items) {
    const q = Number(item.qty);
    const up = Number(item.unit_price);
    const dp = Number(item.discount_pct ?? 0);
    if (!Number(item.variant_id) || !Number.isFinite(q) || q <= 0) {
      return c.json({ error: 'Every item must have a valid product and quantity > 0' }, 400);
    }
    if (!Number.isFinite(up) || up < 0) {
      return c.json({ error: 'Item unit price cannot be negative' }, 400);
    }
    if (!Number.isFinite(dp) || dp < 0 || dp > 100) {
      return c.json({ error: 'Discount percentage must be between 0% and 100%' }, 400);
    }
  }

  let subtotal = 0;
  let groupDiscountTotal = 0;
  let netAmount = 0;

  const computedLines = body.items.map((item) => {
    const qty = Number(item.qty);
    const isFreeGift = Boolean(item.is_free_gift);
    const unitPrice = isFreeGift ? 0 : Number(item.unit_price);
    const discPct = isFreeGift ? 0 : Math.min(100, Math.max(0, Number(item.discount_pct ?? 0)));
    const basicPct = isFreeGift ? 0 : Math.min(100, Math.max(0, item.basic_pct !== undefined ? Number(item.basic_pct) : discPct));
    const spec1Pct = isFreeGift ? 0 : Math.min(100, Math.max(0, item.spec1_pct !== undefined ? Number(item.spec1_pct) : 0));
    const spec2Pct = isFreeGift ? 0 : Math.min(100, Math.max(0, item.spec2_pct !== undefined ? Number(item.spec2_pct) : 0));
    const orderVal = isFreeGift ? 0 : qty * unitPrice;
    const discAmt = isFreeGift ? 0 : Number(((orderVal * discPct) / 100).toFixed(2));
    const netVal = isFreeGift ? 0 : Number((orderVal - discAmt).toFixed(2));

    subtotal += orderVal;
    groupDiscountTotal += discAmt;
    netAmount += netVal;

    return {
      variant_id: Number(item.variant_id),
      qty,
      unit_price: unitPrice,
      discount_pct: discPct,
      basic_pct: basicPct,
      spec1_pct: spec1Pct,
      spec2_pct: spec2Pct,
      discount_amount: discAmt,
      net_value: netVal,
      is_free_gift: isFreeGift,
      selling_price: Number(item.selling_price ?? 0),
      update_sale_price: Boolean((item as { update_sale_price?: boolean }).update_sale_price),
    };
  });

  const ded1 = Math.max(0, Number(body.extra_deduction_1_amount ?? 0));
  const ded2 = Math.max(0, Number(body.extra_deduction_2_amount ?? 0));
  const transportCost = Math.max(0, Number(body.transport_cost ?? 0));
  const finalPayable = Number(Math.max(0, netAmount - ded1 - ded2 + transportCost).toFixed(2));
  const allocationFactor = netAmount > 0 ? Number((finalPayable / netAmount).toFixed(6)) : 1;

  const paidAmount = Number(body.paid_amount ?? 0);
  if (!Number.isFinite(paidAmount) || paidAmount < 0) {
    return c.json({ error: 'Paid amount cannot be negative' }, 400);
  }
  const dueAmount = Number((finalPayable - paidAmount).toFixed(2));
  if (!body.supplier_id && dueAmount > 0.01) {
    return c.json(
      { error: 'Please select a Supplier when leaving an unpaid Due balance (or pay the full bill for Cash Purchase).' },
      400
    );
  }
  let memoNo = (body.memo_no || `PUR-${Date.now().toString().slice(-6)}`).trim();
  const memoConflict = await c.env.DB.prepare('SELECT id FROM purchases WHERE memo_no = ?').bind(memoNo).first<{ id: number }>();
  if (memoConflict) {
    if (body.memo_no_manual) {
      return c.json({ error: `Purchase Memo #${memoNo} already exists. Please use a different Memo No.` }, 409);
    }
    memoNo = `PUR-${Date.now().toString().slice(-6)}`;
  }
  const date = body.date || new Date().toISOString().slice(0, 10);
  const payAccountId = paidAmount > 0 ? Number(body.account_id || 1) : (body.account_id ? Number(body.account_id) : null);
  if (payAccountId && !isAccountAllowed(user, payAccountId)) {
    return c.json({ error: 'Forbidden: you do not have access to the selected payment account' }, 403);
  }

  let resolvedSupplierName = (body.supplier_name ?? '').trim();
  if (body.supplier_id && !resolvedSupplierName) {
    const supRow = await c.env.DB.prepare('SELECT name FROM suppliers WHERE id = ?')
      .bind(Number(body.supplier_id))
      .first<{ name: string }>();
    if (supRow?.name) resolvedSupplierName = supRow.name;
  }

  try {
    await assertPeriodOpen(c.env.DB, date);
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Accounting period is locked' }, 400);
  }

  const purRes = await c.env.DB.prepare(
    `INSERT INTO purchases (
       memo_no, client_request_id, supplier_id, supplier_name, date, subtotal, group_discount_total,
       net_amount, extra_deduction_1_label, extra_deduction_1_amount,
       extra_deduction_2_label, extra_deduction_2_amount, transport_cost, final_payable,
       allocation_factor, paid_amount, due_amount, account_id, notes, user_id
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      memoNo,
      clientReqId,
      body.supplier_id || null,
      resolvedSupplierName,
      date,
      subtotal,
      groupDiscountTotal,
      netAmount,
      (body.extra_deduction_1_label ?? '').trim(),
      ded1,
      (body.extra_deduction_2_label ?? '').trim(),
      ded2,
      transportCost,
      finalPayable,
      allocationFactor,
      paidAmount,
      dueAmount,
      payAccountId,
      (body.notes ?? '').trim(),
      user.id
    )
    .run();

  const purchaseId = Number(purRes.meta.last_row_id);

  for (const line of computedLines) {
    const lineFinalCost = line.is_free_gift ? 0 : Number((line.net_value * allocationFactor).toFixed(2));
    const exactUnitCost = line.is_free_gift ? 0 : line.qty > 0 ? Number((lineFinalCost / line.qty).toFixed(2)) : 0;
    const giftInt = line.is_free_gift ? 1 : 0;

    await c.env.DB.prepare(
      `INSERT INTO purchase_items (
         purchase_id, variant_id, qty, unit_price, discount_pct,
         basic_pct, spec1_pct, spec2_pct,
         discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price, is_free_gift
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(
        purchaseId,
        line.variant_id,
        line.qty,
        line.unit_price,
        line.discount_pct,
        line.basic_pct,
        line.spec1_pct,
        line.spec2_pct,
        line.discount_amount,
        line.net_value,
        exactUnitCost,
        lineFinalCost,
        line.selling_price,
        giftInt
      )
      .run();

    if (line.selling_price > 0 && hasPerm(user, 'edit_price_margin')) {
      // Only update master selling price if user has edit_price_margin AND explicitly edited OR product currently has no selling price (<= 0)
      if (line.update_sale_price) {
        await c.env.DB.prepare('UPDATE variants SET sale_price = ? WHERE id = ?')
          .bind(line.selling_price, line.variant_id)
          .run();
      } else {
        await c.env.DB.prepare('UPDATE variants SET sale_price = ? WHERE id = ? AND COALESCE(sale_price, 0) <= 0')
          .bind(line.selling_price, line.variant_id)
          .run();
      }
    }

    await c.env.DB.prepare(
      "INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note, is_free_gift) VALUES (?, ?, 'purchase', ?, ?, 'purchase', ?, ?, ?)"
    )
      .bind(line.variant_id, date, line.qty, exactUnitCost, purchaseId, line.is_free_gift ? `Purchase ${memoNo} (Free Gift)` : `Purchase ${memoNo}`, giftInt)
      .run();
  }

  const recalc = await recalculateVariants(
    c.env.DB,
    computedLines.map((l) => l.variant_id)
  );

  const partyRecalc = body.supplier_id
    ? await recalculatePartyLedger(c.env.DB, 'supplier', [body.supplier_id], purchaseId)
    : { affected_later_memos_count: 0 };

  if (paidAmount > 0 && payAccountId) {
    await c.env.DB.prepare(
      "INSERT INTO account_transactions (account_id, date, direction, category, amount, party_type, party_id, ref_type, ref_id, note, user_id) VALUES (?, ?, 'out', 'supplier_payment', ?, 'supplier', ?, 'purchase', ?, ?, ?)"
    )
      .bind(
        payAccountId,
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
          payAccountId,
          `${date} 12:00`,
          `Cash paid on Purchase ${memoNo}`
        )
        .run();
    }
  }

  await syncAccountBalances(c.env.DB);
  await logAudit(
    c.env.DB,
    user.id,
    'create',
    'purchases',
    purchaseId,
    JSON.stringify({ memo_no: memoNo, date, supplier_id: body.supplier_id || null, final_payable: finalPayable, paid_amount: paidAmount })
  );
  if (body.supplier_id) {
    triggerPortalShareAutoSync(c.env.DB, c.env, 'supplier', body.supplier_id, c.executionCtx);
  }

  return c.json(
    {
      id: purchaseId,
      memo_no: memoNo,
      final_payable: finalPayable,
      allocation_factor: allocationFactor,
      recalc: {
        affected_sales_count: recalc.affected_sales_count,
        profit_delta: recalc.profit_delta,
      },
      party_recalc: partyRecalc,
    },
    201
  );
});

// Atomic Edit / Replace Purchase Memo (Chronological FIFO Cost Replay + Period Lock)
purchases.put('/:id', requirePerm('page_purchases'), requirePerm('edit_delete_records'), async (c) => {
  try {
  const id = Number(c.req.param('id'));
  const user = c.get('user');
  const old = await c.env.DB.prepare('SELECT * FROM purchases WHERE id = ?').bind(id).first<{
    supplier_id: number | null;
    due_amount: number;
    paid_amount: number;
    account_id: number | null;
    memo_no: string;
    date: string;
  }>();
  if (!old) return c.json({ error: 'Purchase not found' }, 404);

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
      basic_pct?: number;
      spec1_pct?: number;
      spec2_pct?: number;
      selling_price?: number;
      is_free_gift?: boolean;
    }>;
  }>();

  if (!body.items?.length) return c.json({ error: 'At least one item is required' }, 400);
  await ensurePurchaseItemSplitCols(c.env.DB);

  // Strict server-side input validation BEFORE modifying existing items!
  for (const item of body.items) {
    const q = Number(item.qty);
    const up = Number(item.unit_price);
    const dp = Number(item.discount_pct ?? 0);
    if (!Number(item.variant_id) || !Number.isFinite(q) || q <= 0) {
      return c.json({ error: 'Every item must have a valid product and quantity > 0' }, 400);
    }
    if (!Number.isFinite(up) || up < 0) {
      return c.json({ error: 'Item unit price cannot be negative' }, 400);
    }
    if (!Number.isFinite(dp) || dp < 0 || dp > 100) {
      return c.json({ error: 'Discount percentage must be between 0% and 100%' }, 400);
    }
  }
  const paidCheck = Number(body.paid_amount ?? 0);
  if (!Number.isFinite(paidCheck) || paidCheck < 0) {
    return c.json({ error: 'Paid amount cannot be negative' }, 400);
  }
  const preCheckAccId = paidCheck > 0 ? Number(body.account_id || 1) : (body.account_id ? Number(body.account_id) : null);
  if (preCheckAccId && !isAccountAllowed(user, preCheckAccId)) {
    return c.json({ error: 'Forbidden: you do not have access to the selected payment account' }, 403);
  }
  const previewNet = body.items.reduce((s, it) => {
    const ov = Number(it.qty) * Number(it.unit_price);
    const dp = Math.min(100, Math.max(0, Number(it.discount_pct ?? 0)));
    return s + (ov - Number(((ov * dp) / 100).toFixed(2)));
  }, 0);
  const previewPayable = Math.max(
    0,
    previewNet -
      Math.max(0, Number(body.extra_deduction_1_amount ?? 0)) -
      Math.max(0, Number(body.extra_deduction_2_amount ?? 0)) +
      Math.max(0, Number(body.transport_cost ?? 0))
  );
  if (!body.supplier_id && previewPayable - paidCheck > 0.01) {
    return c.json(
      { error: 'Please select a Supplier when leaving an unpaid Due balance (or pay the full bill for Cash Purchase).' },
      400
    );
  }

  const date = body.date || new Date().toISOString().slice(0, 10);
  try {
    await assertPeriodOpen(c.env.DB, old.date);
    if (date.slice(0, 7) !== String(old.date || '').slice(0, 7)) {
      await assertPeriodOpen(c.env.DB, date);
    }
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Accounting period is locked' }, 400);
  }

  const candidateMemoNo = (body.memo_no || old.memo_no).trim();
  if (candidateMemoNo !== old.memo_no) {
    const dupMemo = await c.env.DB.prepare('SELECT id FROM purchases WHERE memo_no = ? AND id != ?')
      .bind(candidateMemoNo, id)
      .first<{ id: number }>();
    if (dupMemo) {
      return c.json({ error: `Purchase Memo #${candidateMemoNo} is already used by another purchase.` }, 409);
    }
  }

  // 1. Capture old variants and guard against reducing/removing already-sold stock BEFORE deleting!
  const { results: oldItems } = await c.env.DB.prepare(
    'SELECT variant_id, qty FROM purchase_items WHERE purchase_id = ?'
  )
    .bind(id)
    .all<{ variant_id: number; qty: number }>();

  try {
    await assertPurchaseReductionSafe(
      c.env.DB,
      oldItems,
      body.items.map((it) => ({ variant_id: Number(it.variant_id), qty: Number(it.qty) }))
    );
  } catch (err) {
    if (err instanceof StockShortageError) {
      return c.json({ error: err.message, shortfalls: err.shortfalls }, 400);
    }
    throw err;
  }

  await c.env.DB.prepare("DELETE FROM stock_moves WHERE ref_type = 'purchase' AND ref_id = ?").bind(id).run();
  await c.env.DB.prepare("DELETE FROM account_transactions WHERE ref_type = 'purchase' AND ref_id = ?").bind(id).run();
  await c.env.DB.prepare("DELETE FROM party_payments WHERE memo_type = 'purchase' AND memo_id = ? AND payment_type = 'cash_paid'").bind(id).run();
  await c.env.DB.prepare('DELETE FROM purchase_items WHERE purchase_id = ?').bind(id).run();

  // 2. Apply updated purchase
  let subtotal = 0;
  let groupDiscountTotal = 0;
  let netAmount = 0;

  const computedLines = body.items.map((item) => {
    const qty = Number(item.qty);
    const isFreeGift = Boolean(item.is_free_gift);
    const unitPrice = isFreeGift ? 0 : Number(item.unit_price);
    const discPct = isFreeGift ? 0 : Math.min(100, Math.max(0, Number(item.discount_pct ?? 0)));
    const basicPct = isFreeGift ? 0 : Math.min(100, Math.max(0, item.basic_pct !== undefined ? Number(item.basic_pct) : discPct));
    const spec1Pct = isFreeGift ? 0 : Math.min(100, Math.max(0, item.spec1_pct !== undefined ? Number(item.spec1_pct) : 0));
    const spec2Pct = isFreeGift ? 0 : Math.min(100, Math.max(0, item.spec2_pct !== undefined ? Number(item.spec2_pct) : 0));
    const orderVal = isFreeGift ? 0 : qty * unitPrice;
    const discAmt = isFreeGift ? 0 : Number(((orderVal * discPct) / 100).toFixed(2));
    const netVal = isFreeGift ? 0 : Number((orderVal - discAmt).toFixed(2));
    subtotal += orderVal;
    groupDiscountTotal += discAmt;
    netAmount += netVal;
    return {
      variant_id: Number(item.variant_id),
      qty,
      unit_price: unitPrice,
      discount_pct: discPct,
      basic_pct: basicPct,
      spec1_pct: spec1Pct,
      spec2_pct: spec2Pct,
      discount_amount: discAmt,
      net_value: netVal,
      is_free_gift: isFreeGift,
      selling_price: Number(item.selling_price ?? 0),
      update_sale_price: Boolean((item as { update_sale_price?: boolean }).update_sale_price),
    };
  });

  const ded1 = Math.max(0, Number(body.extra_deduction_1_amount ?? 0));
  const ded2 = Math.max(0, Number(body.extra_deduction_2_amount ?? 0));
  const transportCost = Math.max(0, Number(body.transport_cost ?? 0));
  const finalPayable = Number(Math.max(0, netAmount - ded1 - ded2 + transportCost).toFixed(2));
  const allocationFactor = netAmount > 0 ? Number((finalPayable / netAmount).toFixed(6)) : 1;
  const paidAmount = Math.max(0, Number(body.paid_amount ?? 0));
  const dueAmount = Number((finalPayable - paidAmount).toFixed(2));
  const memoNo = (body.memo_no || old.memo_no).trim();
  const payAccountId = paidAmount > 0 ? Number(body.account_id || 1) : (body.account_id ? Number(body.account_id) : null);

  let resolvedSupplierName = (body.supplier_name ?? '').trim();
  if (body.supplier_id && !resolvedSupplierName) {
    const supRow = await c.env.DB.prepare('SELECT name FROM suppliers WHERE id = ?')
      .bind(Number(body.supplier_id))
      .first<{ name: string }>();
    if (supRow?.name) resolvedSupplierName = supRow.name;
  }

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
      memoNo, body.supplier_id || null, resolvedSupplierName, date,
      subtotal, groupDiscountTotal, netAmount, (body.extra_deduction_1_label ?? '').trim(),
      ded1, (body.extra_deduction_2_label ?? '').trim(), ded2, transportCost,
      finalPayable, allocationFactor, paidAmount, dueAmount, payAccountId,
      (body.notes ?? '').trim(), id
    )
    .run();

  for (const line of computedLines) {
    const lineFinalCost = line.is_free_gift ? 0 : Number((line.net_value * allocationFactor).toFixed(2));
    const exactUnitCost = line.is_free_gift ? 0 : line.qty > 0 ? Number((lineFinalCost / line.qty).toFixed(2)) : 0;
    const giftInt = line.is_free_gift ? 1 : 0;

    await c.env.DB.prepare(
      `INSERT INTO purchase_items (
         purchase_id, variant_id, qty, unit_price, discount_pct,
         basic_pct, spec1_pct, spec2_pct,
         discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price, is_free_gift
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(
        id, line.variant_id, line.qty, line.unit_price, line.discount_pct,
        line.basic_pct, line.spec1_pct, line.spec2_pct,
        line.discount_amount, line.net_value, exactUnitCost, lineFinalCost, line.selling_price, giftInt
      )
      .run();

    // When editing a purchase memo, NEVER silently overwrite the product's current master sale_price unless explicitly edited & permitted!
    if (line.selling_price > 0 && line.update_sale_price && hasPerm(user, 'edit_price_margin')) {
      await c.env.DB.prepare('UPDATE variants SET sale_price = ? WHERE id = ?')
        .bind(line.selling_price, line.variant_id)
        .run();
    }

    await c.env.DB.prepare(
      "INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note, is_free_gift) VALUES (?, ?, 'purchase', ?, ?, 'purchase', ?, ?, ?)"
    )
      .bind(line.variant_id, date, line.qty, exactUnitCost, id, line.is_free_gift ? `Purchase ${memoNo} (Free Gift)` : `Purchase ${memoNo} (Edited)`, giftInt)
      .run();
  }

  // 3. Replay chronological FIFO batches & COGS ONLY for affected variants
  const affectedVariantIds = [
    ...oldItems.map((oi) => oi.variant_id),
    ...computedLines.map((l) => l.variant_id),
  ];
  const recalc = await recalculateVariants(c.env.DB, affectedVariantIds);

  await capAllocationsForMemo(c.env.DB, 'purchase', id, finalPayable, paidAmount);

  const partyRecalc = await recalculatePartyLedger(
    c.env.DB,
    'supplier',
    [old.supplier_id, body.supplier_id],
    id
  );

  if (paidAmount > 0 && payAccountId) {
    await c.env.DB.prepare(
      "INSERT INTO account_transactions (account_id, date, direction, category, amount, party_type, party_id, ref_type, ref_id, note, user_id) VALUES (?, ?, 'out', 'supplier_payment', ?, 'supplier', ?, 'purchase', ?, ?, ?)"
    )
      .bind(payAccountId, date, paidAmount, body.supplier_id || null, id, `Purchase ${memoNo} (Edited)`, user.id)
      .run();
    if (body.supplier_id) {
      await c.env.DB.prepare(
        "INSERT INTO party_payments (party_type, party_id, memo_type, memo_id, memo_no, payment_type, amount, account_id, paid_at, note) VALUES ('supplier', ?, 'purchase', ?, ?, 'cash_paid', ?, ?, ?, ?)"
      )
        .bind(
          body.supplier_id,
          id,
          memoNo,
          paidAmount,
          payAccountId,
          `${date} 12:00`,
          `Cash paid on Purchase ${memoNo}`
        )
        .run();
    }
  }

  await syncAccountBalances(c.env.DB);

  await logAudit(
    c.env.DB,
    user.id,
    'edit',
    'purchases',
    id,
    JSON.stringify({
      memo_no: memoNo,
      date,
      affected_sales_count: recalc.affected_sales_count,
      profit_delta: recalc.profit_delta,
    })
  );
  triggerPortalShareAutoSync(c.env.DB, c.env, 'purchase_memo', id, c.executionCtx);
  if (body.supplier_id) triggerPortalShareAutoSync(c.env.DB, c.env, 'supplier', body.supplier_id, c.executionCtx);
  if (old.supplier_id && old.supplier_id !== body.supplier_id) {
    triggerPortalShareAutoSync(c.env.DB, c.env, 'supplier', old.supplier_id, c.executionCtx);
  }

  return c.json({
    id,
    memo_no: memoNo,
    final_payable: finalPayable,
    recalc: {
      affected_sales_count: recalc.affected_sales_count,
      profit_delta: recalc.profit_delta,
    },
    party_recalc: partyRecalc,
  });
  } catch (err) {
    console.error('Purchase edit error:', err);
    return c.json({ error: 'Failed to update purchase memo' }, 500);
  }
});

// Safe Cancel / Delete Purchase Memo (blocks if items were already sold or linked Khata payments exist!)
purchases.delete('/:id', requirePerm('page_purchases'), requirePerm('edit_delete_records'), async (c) => {
  const id = Number(c.req.param('id'));
  const user = c.get('user');
  let reason = '';
  try {
    const body = await c.req.json<{ reason?: string }>();
    reason = (body?.reason || '').trim();
  } catch {
    // optional body
  }

  const old = await c.env.DB.prepare('SELECT * FROM purchases WHERE id = ?')
    .bind(id)
    .first<{
      id: number;
      memo_no: string;
      supplier_id: number | null;
      supplier_name: string;
      date: string;
      final_payable: number;
      paid_amount: number;
    }>();
  if (!old) return c.json({ error: 'Purchase memo not found' }, 404);

  try {
    await assertPeriodOpen(c.env.DB, old.date);
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Accounting period is locked' }, 400);
  }

  const linked = await getLinkedPaymentsForMemo(c.env.DB, 'purchase', id);
  if (linked.length > 0) {
    return c.json(
      {
        error: `Cannot delete Purchase #${old.memo_no} because ${linked.length} later Khata payment(s) are linked to it. Unlink them in Suppliers first.`,
      },
      400
    );
  }
  const linkedReturns = await c.env.DB.prepare(
    "SELECT COUNT(*) as c FROM returns WHERE return_type = 'purchase_return' AND memo_id = ?"
  )
    .bind(id)
    .first<{ c: number }>()
    .catch(() => ({ c: 0 }));
  if (Number(linkedReturns?.c || 0) > 0) {
    return c.json(
      {
        error: `Cannot delete Purchase #${old.memo_no} because ${linkedReturns!.c} Purchase Return(s) are linked to it. Cancel the linked return(s) in Returns first.`,
      },
      400
    );
  }

  const { results: oldItems } = await c.env.DB.prepare('SELECT variant_id, qty FROM purchase_items WHERE purchase_id = ?')
    .bind(id)
    .all<{ variant_id: number; qty: number }>();

  // Block deletion if purchased units have already been sold!
  try {
    await assertPurchaseReductionSafe(c.env.DB, oldItems, []);
  } catch (err) {
    if (err instanceof StockShortageError) {
      return c.json({ error: err.message, shortfalls: err.shortfalls }, 400);
    }
    throw err;
  }

  await c.env.DB.batch([
    c.env.DB.prepare("DELETE FROM stock_moves WHERE ref_type = 'purchase' AND ref_id = ?").bind(id),
    c.env.DB.prepare('DELETE FROM stock_batches WHERE purchase_id = ?').bind(id),
    c.env.DB.prepare("DELETE FROM account_transactions WHERE ref_type = 'purchase' AND ref_id = ?").bind(id),
    c.env.DB.prepare("DELETE FROM party_payments WHERE memo_type = 'purchase' AND memo_id = ? AND payment_type = 'cash_paid'").bind(id),
    c.env.DB.prepare('DELETE FROM purchase_items WHERE purchase_id = ?').bind(id),
    c.env.DB.prepare('DELETE FROM purchases WHERE id = ?').bind(id),
  ]);

  if (oldItems.length > 0) {
    await recalculateVariants(
      c.env.DB,
      oldItems.map((oi) => oi.variant_id)
    );
  }
  const partyRecalc = old.supplier_id
    ? await recalculatePartyLedger(c.env.DB, 'supplier', [old.supplier_id])
    : { affected_later_memos_count: 0 };

  await syncAccountBalances(c.env.DB);
  await logAudit(
    c.env.DB,
    user.id,
    'delete',
    'purchases',
    id,
    JSON.stringify({
      memo_no: old.memo_no,
      date: old.date,
      supplier_name: old.supplier_name,
      final_payable: old.final_payable,
      paid_amount: old.paid_amount,
      items_count: oldItems.length,
      reason,
    })
  );
  if (old.supplier_id) {
    triggerPortalShareAutoSync(c.env.DB, c.env, 'supplier', old.supplier_id, c.executionCtx);
  }

  return c.json({ ok: true, deleted_memo_no: old.memo_no, party_recalc: partyRecalc });
});

export default purchases;
