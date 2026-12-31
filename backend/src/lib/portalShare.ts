import type { Env } from '../types';
import { getGojPerCoil, toDisplaySaleItem } from './units';
import {
  computeMemoAllocationSummary,
  getAllocationsByPaymentForParty,
  getLaterPaidTotalsByMemo,
  getLinkedPaymentsForMemo,
} from './paymentAllocations';
import {
  buildCustomerPublicSnapshot,
  enableOrSyncCustomerShare,
  generateShareToken,
  getCustomerShareStatus,
  regenerateCustomerShare,
  resolvePortalConfig,
  revokeCustomerShare,
} from './customerShare';
import { ensureLiabilityFundTables } from './liabilityFunds';

export type PortalEntityType =
  | 'customer'
  | 'supplier'
  | 'sale_memo'
  | 'purchase_memo'
  | 'capital_source'
  | 'fund_holder';

export type UniversalDocType = Exclude<PortalEntityType, 'customer'>;

export interface PortalShopInfo {
  name: string;
  tagline: string;
  phone: string;
  address: string;
}

export interface SupplierKhataSnapshot {
  version: 1;
  doc_type: 'supplier';
  synced_at: string;
  shop: PortalShopInfo;
  supplier: {
    name: string;
    shop: string;
    phone: string;
    address: string;
  };
  summary: {
    opening_due: number;
    total_purchased: number;
    total_paid: number;
    returns_total: number;
    current_due: number;
    advance_amount: number;
    memo_count: number;
    unpaid_memo_count: number;
    payment_count: number;
  };
  memos: Array<{
    memo_no: string;
    date: string;
    subtotal: number;
    group_discount_total: number;
    extra_deduction_1_label: string;
    extra_deduction_1_amount: number;
    extra_deduction_2_label: string;
    extra_deduction_2_amount: number;
    transport_cost: number;
    final_payable: number;
    paid_at_memo: number;
    later_paid: number;
    total_paid: number;
    bill_due: number;
    payment_status: 'paid' | 'partial' | 'unpaid';
    notes: string;
    items: Array<{
      product_name: string;
      qty: number;
      unit: string;
      unit_price: number;
      discount_pct: number;
      net_value: number;
      line_final_cost: number;
    }>;
  }>;
  transactions: Array<{
    date: string;
    kind: 'opening' | 'memo' | 'payment' | 'return';
    ref: string;
    detail: string;
    billed: number;
    paid: number;
    running_balance: number;
  }>;
}

export interface SaleMemoSnapshot {
  version: 1;
  doc_type: 'sale_memo';
  synced_at: string;
  shop: PortalShopInfo;
  customer: {
    name: string;
    shop: string;
    phone: string;
    address: string;
  };
  memo: {
    memo_no: string;
    date: string;
    subtotal: number;
    less_commission: number;
    delivery_cost: number;
    net_total: number;
    paid_at_memo: number;
    later_paid: number;
    total_paid: number;
    bill_due: number;
    payment_status: 'paid' | 'partial' | 'unpaid';
    notes: string;
    items: Array<{
      product_name: string;
      qty: number;
      unit: string;
      unit_price: number;
      discount_pct: number;
      line_total: number;
    }>;
    linked_payments: Array<{
      paid_at: string;
      amount: number;
      account_name: string;
      note: string;
    }>;
  };
}

export interface PurchaseMemoSnapshot {
  version: 1;
  doc_type: 'purchase_memo';
  synced_at: string;
  shop: PortalShopInfo;
  supplier: {
    name: string;
    shop: string;
    phone: string;
    address: string;
  };
  memo: {
    memo_no: string;
    date: string;
    subtotal: number;
    group_discount_total: number;
    extra_deduction_1_label: string;
    extra_deduction_1_amount: number;
    extra_deduction_2_label: string;
    extra_deduction_2_amount: number;
    transport_cost: number;
    final_payable: number;
    paid_at_memo: number;
    later_paid: number;
    total_paid: number;
    bill_due: number;
    payment_status: 'paid' | 'partial' | 'unpaid';
    notes: string;
    items: Array<{
      product_name: string;
      qty: number;
      unit: string;
      unit_price: number;
      discount_pct: number;
      net_value: number;
      line_final_cost: number;
    }>;
    linked_payments: Array<{
      paid_at: string;
      amount: number;
      account_name: string;
      note: string;
    }>;
  };
}

export interface CapitalSourceSnapshot {
  version: 1;
  doc_type: 'capital_source';
  synced_at: string;
  shop: PortalShopInfo;
  source: {
    name: string;
    target_amount: number | null;
  };
  summary: {
    total_injected: number;
    entry_count: number;
    first_date: string;
    last_date: string;
  };
  entries: Array<{
    date: string;
    account_name: string;
    note: string;
    amount: number;
    running_total: number;
  }>;
}

export interface FundHolderSnapshot {
  version: 1;
  doc_type: 'fund_holder';
  synced_at: string;
  shop: PortalShopInfo;
  holder: {
    name: string;
    phone: string;
    holder_type: string;
    note: string;
  };
  summary: {
    total_in: number;
    total_out: number;
    remaining_liability: number;
    tx_count: number;
    status: 'active' | 'settled';
  };
  transactions: Array<{
    date: string;
    direction: 'in' | 'out';
    account_name: string;
    note: string;
    amount_in: number;
    amount_out: number;
    running_balance: number;
  }>;
}

export type UniversalPublicSnapshot =
  | SupplierKhataSnapshot
  | SaleMemoSnapshot
  | PurchaseMemoSnapshot
  | CapitalSourceSnapshot
  | FundHolderSnapshot;

export interface ShareMetaInfo {
  title: string;
  subtitle: string;
  recipient_phone: string;
  summary_lines: string[];
}

interface PortalShareLinkRow {
  id: number;
  entity_type: UniversalDocType;
  entity_key: string;
  token: string;
  is_active: number;
  last_synced_at: string | null;
  last_sync_status: string;
  last_sync_error: string;
  created_at: string;
  updated_at: string;
}

const r2 = (n: unknown) => Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;
const fmtTk = (n: number) =>
  `৳${Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const URL_PREFIX: Record<UniversalDocType, string> = {
  supplier: 's',
  sale_memo: 'm',
  purchase_memo: 'p',
  capital_source: 'cap',
  fund_holder: 'f',
};

let portalShareTableEnsured = false;
export async function ensurePortalShareTable(db: D1Database): Promise<void> {
  if (portalShareTableEnsured) return;
  try {
    await db
      .prepare(
        `CREATE TABLE IF NOT EXISTS portal_share_links (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          entity_type TEXT NOT NULL,
          entity_key TEXT NOT NULL,
          token TEXT NOT NULL UNIQUE,
          is_active INTEGER NOT NULL DEFAULT 1,
          last_synced_at TEXT,
          last_sync_status TEXT NOT NULL DEFAULT 'pending',
          last_sync_error TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now')),
          UNIQUE(entity_type, entity_key)
        )`
      )
      .run();
    portalShareTableEnsured = true;
  } catch {
    portalShareTableEnsured = true;
  }
}

export function buildUniversalShareUrl(portalUrl: string, type: UniversalDocType, token: string): string {
  if (!portalUrl || !token) return '';
  return `${portalUrl}/${URL_PREFIX[type]}/${token}`;
}

async function fetchShopInfo(db: D1Database): Promise<PortalShopInfo> {
  const { results } = await db
    .prepare(
      "SELECT key, value FROM settings WHERE key IN ('shop_name', 'shop_name_en', 'shop_tagline', 'shop_phone', 'shop_address')"
    )
    .all<{ key: string; value: string }>();
  const map: Record<string, string> = {};
  for (const r of results) map[r.key] = r.value;
  return {
    name: map.shop_name || map.shop_name_en || 'Ijma Enterprise',
    tagline: map.shop_tagline || '',
    phone: map.shop_phone || '',
    address: map.shop_address || '',
  };
}

// ---------------------------------------------------------------------------
// 1. SUPPLIER KHATA SNAPSHOT (All purchase memos + product items + payments)
// ---------------------------------------------------------------------------
export async function buildSupplierKhataSnapshot(
  db: D1Database,
  supplierId: number
): Promise<{ snapshot: SupplierKhataSnapshot; meta: ShareMetaInfo } | null> {
  const [shop, supplier, purRes, payRes, retRow, allocByPay, laterByMemo] = await Promise.all([
    fetchShopInfo(db),
    db
      .prepare('SELECT id, name, shop, phone, address, opening_due FROM suppliers WHERE id = ?')
      .bind(supplierId)
      .first<{ id: number; name: string; shop: string; phone: string; address: string; opening_due: number }>(),
    db
      .prepare(
        `SELECT id, memo_no, date, subtotal, group_discount_total,
                extra_deduction_1_label, extra_deduction_1_amount,
                extra_deduction_2_label, extra_deduction_2_amount,
                transport_cost, final_payable, paid_amount, notes
         FROM purchases
         WHERE supplier_id = ?
         ORDER BY date DESC, id DESC`
      )
      .bind(supplierId)
      .all<{
        id: number;
        memo_no: string;
        date: string;
        subtotal: number;
        group_discount_total: number;
        extra_deduction_1_label: string;
        extra_deduction_1_amount: number;
        extra_deduction_2_label: string;
        extra_deduction_2_amount: number;
        transport_cost: number;
        final_payable: number;
        paid_amount: number;
        notes: string;
      }>(),
    db
      .prepare(
        `SELECT pp.id, pp.paid_at, pp.payment_type, pp.memo_type, pp.memo_no, pp.amount, pp.note, a.name as account_name
         FROM party_payments pp
         LEFT JOIN accounts a ON a.id = pp.account_id
         WHERE pp.party_type = 'supplier' AND pp.party_id = ?
         ORDER BY pp.paid_at DESC, pp.id DESC`
      )
      .bind(supplierId)
      .all<{
        id: number;
        paid_at: string;
        payment_type: string;
        memo_type: string | null;
        memo_no: string | null;
        amount: number;
        note: string;
        account_name: string | null;
      }>(),
    db
      .prepare(
        `SELECT COALESCE(SUM(total_amount), 0) as ret_total
         FROM returns
         WHERE return_type = 'purchase_return' AND party_id = ?`
      )
      .bind(supplierId)
      .first<{ ret_total: number }>()
      .catch(() => ({ ret_total: 0 })),
    getAllocationsByPaymentForParty(db, 'supplier', supplierId),
    getLaterPaidTotalsByMemo(db, 'purchase'),
  ]);

  if (!supplier) return null;

  const purIds = purRes.results.map((p) => Number(p.id)).filter((n) => n > 0);
  const itemsByPurId = new Map<number, SupplierKhataSnapshot['memos'][number]['items']>();

  if (purIds.length > 0) {
    const ph = purIds.map(() => '?').join(', ');
    const { results: rawItems } = await db
      .prepare(
        `SELECT pi.purchase_id, pi.qty, pi.unit_price, pi.discount_pct, pi.net_value, pi.line_final_cost,
                COALESCE(pi.is_free_gift, 0) as is_free_gift,
                v.name_en as variant_en, v.unit as base_unit, p.name_en as product_en
         FROM purchase_items pi
         JOIN variants v ON v.id = pi.variant_id
         JOIN products p ON p.id = v.product_id
         WHERE pi.purchase_id IN (${ph})
         ORDER BY pi.id ASC`
      )
      .bind(...purIds)
      .all<{
        purchase_id: number;
        qty: number;
        unit_price: number;
        discount_pct: number;
        net_value: number;
        line_final_cost: number;
        is_free_gift: number;
        variant_en: string;
        base_unit: string;
        product_en: string;
      }>();

    for (const it of rawItems) {
      const baseLabel =
        it.variant_en && it.variant_en !== 'Standard' ? `${it.product_en} — ${it.variant_en}` : it.product_en;
      const label = Number(it.is_free_gift || 0) === 1 ? `${baseLabel} (FREE GIFT)` : baseLabel;
      const list = itemsByPurId.get(it.purchase_id) || [];
      list.push({
        product_name: label,
        qty: Math.round(Number(it.qty || 0) * 1000) / 1000,
        unit: it.base_unit || 'Pcs',
        unit_price: r2(it.unit_price),
        discount_pct: r2(it.discount_pct),
        net_value: r2(it.net_value),
        line_final_cost: Number(it.is_free_gift || 0) === 1 ? 0 : r2(it.line_final_cost || it.net_value),
      });
      itemsByPurId.set(it.purchase_id, list);
    }
  }

  const memos = purRes.results.map((p) => {
    const bill = r2(p.final_payable);
    const day1 = r2(p.paid_amount);
    const later = r2(laterByMemo.get(p.id) || 0);
    const alloc = computeMemoAllocationSummary(bill, day1, later);
    return {
      memo_no: String(p.memo_no || `#${p.id}`),
      date: String(p.date || ''),
      subtotal: r2(p.subtotal),
      group_discount_total: r2(p.group_discount_total),
      extra_deduction_1_label: String(p.extra_deduction_1_label || ''),
      extra_deduction_1_amount: r2(p.extra_deduction_1_amount),
      extra_deduction_2_label: String(p.extra_deduction_2_label || ''),
      extra_deduction_2_amount: r2(p.extra_deduction_2_amount),
      transport_cost: r2(p.transport_cost),
      final_payable: bill,
      paid_at_memo: alloc.paid_at_memo,
      later_paid: alloc.later_paid,
      total_paid: alloc.total_paid,
      bill_due: alloc.bill_due,
      payment_status: alloc.payment_status,
      notes: String(p.notes || ''),
      items: itemsByPurId.get(p.id) || [],
    };
  });

  const openingDue = r2(supplier.opening_due);
  const totalPurchased = r2(purRes.results.reduce((s, p) => s + Number(p.final_payable || 0), 0));
  const memoDay1Paid = r2(purRes.results.reduce((s, p) => s + Number(p.paid_amount || 0), 0));
  const standalonePaid = r2(
    payRes.results.filter((p) => p.payment_type !== 'cash_paid').reduce((s, p) => s + Number(p.amount || 0), 0)
  );
  const totalPaid = r2(memoDay1Paid + standalonePaid);
  const currentDue = r2(openingDue + totalPurchased - totalPaid);
  const advanceAmount = currentDue < -0.005 ? r2(Math.abs(currentDue)) : 0;
  const returnsTotal = r2(retRow?.ret_total || 0);
  const unpaidMemoCount = memos.filter((m) => m.bill_due > 0.005).length;

  type RawTx = {
    date: string;
    sortTs: string;
    kind: 'opening' | 'memo' | 'payment' | 'return';
    ref: string;
    detail: string;
    billed: number;
    paid: number;
  };
  const rawTx: RawTx[] = [];
  if (Math.abs(openingDue) > 0.005) {
    rawTx.push({
      date: '—',
      sortTs: '0000-00-00 00:00:00',
      kind: 'opening',
      ref: 'Opening Balance',
      detail: openingDue > 0 ? 'Previous payable brought forward' : 'Previous advance brought forward',
      billed: openingDue > 0 ? openingDue : 0,
      paid: openingDue < 0 ? Math.abs(openingDue) : 0,
    });
  }
  for (const p of purRes.results) {
    const bill = r2(p.final_payable);
    const day1 = r2(p.paid_amount);
    rawTx.push({
      date: String(p.date || ''),
      sortTs: `${String(p.date || '')} 00:00:${String(p.id).padStart(6, '0')}`,
      kind: 'memo',
      ref: `Memo ${p.memo_no || '#' + p.id}`,
      detail: day1 > 0 ? `Purchase bill (Paid ${fmtTk(day1)} at memo)` : 'Credit purchase bill',
      billed: bill,
      paid: day1,
    });
  }
  for (const pay of payRes.results) {
    if (pay.payment_type === 'cash_paid') continue;
    const isReturn = pay.memo_type === 'return';
    const isCommission = pay.memo_type === 'commission';
    const allocs = allocByPay.get(pay.id) || [];
    const allocNote = allocs.length > 0 ? `Applied to ${allocs.map((a) => a.memo_no).join(', ')}` : '';
    const detailParts = [
      !isCommission && pay.account_name ? `Via ${pay.account_name}` : '',
      allocNote,
      pay.note || '',
    ].filter(Boolean);
    rawTx.push({
      date: String(pay.paid_at || '').slice(0, 10),
      sortTs: `${String(pay.paid_at || '')} ${String(pay.id).padStart(6, '0')}`,
      kind: isReturn ? 'return' : 'payment',
      ref: isReturn ? 'Purchase Return' : isCommission ? 'Commission Credit' : pay.account_name || 'Payment',
      detail:
        detailParts.join(' · ') ||
        (isReturn ? 'Returned goods adjustment' : isCommission ? 'Company commission adjustment' : 'Supplier payment'),
      billed: 0,
      paid: r2(pay.amount),
    });
  }
  rawTx.sort((a, b) => a.sortTs.localeCompare(b.sortTs));
  let running = 0;
  const transactions = rawTx.map((t) => {
    running = r2(running + t.billed - t.paid);
    return {
      date: t.date,
      kind: t.kind,
      ref: t.ref,
      detail: t.detail,
      billed: t.billed,
      paid: t.paid,
      running_balance: running,
    };
  });
  transactions.reverse();

  const snapshot: SupplierKhataSnapshot = {
    version: 1,
    doc_type: 'supplier',
    synced_at: new Date().toISOString(),
    shop,
    supplier: {
      name: String(supplier.name || ''),
      shop: String(supplier.shop || ''),
      phone: String(supplier.phone || ''),
      address: String(supplier.address || ''),
    },
    summary: {
      opening_due: openingDue,
      total_purchased: totalPurchased,
      total_paid: totalPaid,
      returns_total: returnsTotal,
      current_due: Math.max(0, currentDue),
      advance_amount: advanceAmount,
      memo_count: memos.length,
      unpaid_memo_count: unpaidMemoCount,
      payment_count: payRes.results.filter((p) => p.payment_type !== 'cash_paid').length,
    },
    memos,
    transactions,
  };

  const balLine =
    currentDue > 0.005
      ? `Remaining Payable: ${fmtTk(currentDue)}`
      : advanceAmount > 0.005
      ? `Advance Paid: ${fmtTk(advanceAmount)}`
      : 'Balance: Settled (৳0.00)';

  return {
    snapshot,
    meta: {
      title: `${supplier.name} — Supplier Statement`,
      subtitle: `${memos.length} purchase memos · Total Paid ${fmtTk(totalPaid)}`,
      recipient_phone: String(supplier.phone || ''),
      summary_lines: [
        `${shop.name} — Supplier Khata & Payment Statement`,
        `Supplier: ${supplier.name}${supplier.shop ? ` (${supplier.shop})` : ''}`,
        `Total Purchases: ${fmtTk(totalPurchased)} (${memos.length} memos)`,
        `Total Paid: ${fmtTk(totalPaid)}`,
        balLine,
      ],
    },
  };
}

// ---------------------------------------------------------------------------
// 2. SINGLE SALES MEMO SNAPSHOT (ZERO cost / profit / internal fields!)
// ---------------------------------------------------------------------------
export async function buildSaleMemoSnapshot(
  db: D1Database,
  saleId: number
): Promise<{ snapshot: SaleMemoSnapshot; meta: ShareMetaInfo } | null> {
  const [shop, sale, gojPerCoil, linkedPayments] = await Promise.all([
    fetchShopInfo(db),
    db
      .prepare(
        `SELECT s.id, s.memo_no, s.date, s.customer_id, s.customer_name,
                s.subtotal, s.less_commission, s.delivery_cost, s.net_total, s.paid_amount, s.notes,
                c.name as cust_name, c.shop as cust_shop, c.phone as cust_phone, c.address as cust_address
         FROM sales s
         LEFT JOIN customers c ON c.id = s.customer_id
         WHERE s.id = ?`
      )
      .bind(saleId)
      .first<{
        id: number;
        memo_no: string;
        date: string;
        customer_id: number | null;
        customer_name: string;
        subtotal: number;
        less_commission: number;
        delivery_cost: number;
        net_total: number;
        paid_amount: number;
        notes: string;
        cust_name: string | null;
        cust_shop: string | null;
        cust_phone: string | null;
        cust_address: string | null;
      }>(),
    getGojPerCoil(db),
    getLinkedPaymentsForMemo(db, 'sale', saleId),
  ]);

  if (!sale) return null;

  const { results: rawItems } = await db
    .prepare(
      `SELECT si.qty, si.unit_price, si.discount_pct, si.line_total, si.sell_unit,
              v.name_en as variant_en, v.unit as base_unit, p.name_en as product_en
       FROM sale_items si
       JOIN variants v ON v.id = si.variant_id
       JOIN products p ON p.id = v.product_id
       WHERE si.sale_id = ?
       ORDER BY si.id ASC`
    )
    .bind(saleId)
    .all<{
      qty: number;
      unit_price: number;
      discount_pct: number;
      line_total: number;
      sell_unit: string | null;
      variant_en: string;
      base_unit: string;
      product_en: string;
    }>();

  const items = rawItems.map((it) => {
    const disp = toDisplaySaleItem(
      Number(it.qty || 0),
      Number(it.unit_price || 0),
      String(it.sell_unit || ''),
      String(it.base_unit || 'Pcs'),
      gojPerCoil
    );
    const label =
      it.variant_en && it.variant_en !== 'Standard' ? `${it.product_en} — ${it.variant_en}` : it.product_en;
    return {
      product_name: label,
      qty: Math.round(Number(disp.display_qty || 0) * 1000) / 1000,
      unit: disp.display_unit || 'Pcs',
      unit_price: r2(disp.display_price),
      discount_pct: r2(it.discount_pct),
      line_total: r2(it.line_total),
    };
  });

  const bill = r2(sale.net_total);
  const day1 = r2(sale.paid_amount);
  const laterPaid = r2(linkedPayments.reduce((s, p) => s + Number(p.amount || 0), 0));
  const alloc = computeMemoAllocationSummary(bill, day1, laterPaid);
  const customerName = String(sale.cust_name || sale.customer_name || 'Walk-in Customer').trim();
  const memoNo = String(sale.memo_no || `#${sale.id}`);

  const snapshot: SaleMemoSnapshot = {
    version: 1,
    doc_type: 'sale_memo',
    synced_at: new Date().toISOString(),
    shop,
    customer: {
      name: customerName,
      shop: String(sale.cust_shop || ''),
      phone: String(sale.cust_phone || ''),
      address: String(sale.cust_address || ''),
    },
    memo: {
      memo_no: memoNo,
      date: String(sale.date || ''),
      subtotal: r2(sale.subtotal),
      less_commission: r2(sale.less_commission),
      delivery_cost: r2(sale.delivery_cost),
      net_total: bill,
      paid_at_memo: alloc.paid_at_memo,
      later_paid: alloc.later_paid,
      total_paid: alloc.total_paid,
      bill_due: alloc.bill_due,
      payment_status: alloc.payment_status,
      notes: String(sale.notes || ''),
      items,
      linked_payments: linkedPayments.map((lp) => ({
        paid_at: String(lp.paid_at || '').slice(0, 10),
        amount: r2(lp.amount),
        account_name: String(lp.account_name || 'Cash'),
        note: String(lp.note || ''),
      })),
    },
  };

  return {
    snapshot,
    meta: {
      title: `Sales Memo #${memoNo} — ${customerName}`,
      subtitle: `${sale.date} · Bill ${fmtTk(bill)} · Paid ${fmtTk(alloc.total_paid)}`,
      recipient_phone: String(sale.cust_phone || ''),
      summary_lines: [
        `${shop.name} — Sales Memo #${memoNo}`,
        `Date: ${sale.date} | Customer: ${customerName}`,
        `Net Bill: ${fmtTk(bill)}`,
        `Total Paid: ${fmtTk(alloc.total_paid)}`,
        alloc.bill_due > 0.005 ? `Due: ${fmtTk(alloc.bill_due)}` : 'Status: Paid',
      ],
    },
  };
}

// ---------------------------------------------------------------------------
// 3. SINGLE PURCHASE MEMO SNAPSHOT
// ---------------------------------------------------------------------------
export async function buildPurchaseMemoSnapshot(
  db: D1Database,
  purchaseId: number
): Promise<{ snapshot: PurchaseMemoSnapshot; meta: ShareMetaInfo } | null> {
  const [shop, pur, linkedPayments] = await Promise.all([
    fetchShopInfo(db),
    db
      .prepare(
        `SELECT p.id, p.memo_no, p.date, p.supplier_id, p.supplier_name,
                p.subtotal, p.group_discount_total,
                p.extra_deduction_1_label, p.extra_deduction_1_amount,
                p.extra_deduction_2_label, p.extra_deduction_2_amount,
                p.transport_cost, p.final_payable, p.paid_amount, p.notes,
                s.name as sup_name, s.shop as sup_shop, s.phone as sup_phone, s.address as sup_address
         FROM purchases p
         LEFT JOIN suppliers s ON s.id = p.supplier_id
         WHERE p.id = ?`
      )
      .bind(purchaseId)
      .first<{
        id: number;
        memo_no: string;
        date: string;
        supplier_id: number | null;
        supplier_name: string;
        subtotal: number;
        group_discount_total: number;
        extra_deduction_1_label: string;
        extra_deduction_1_amount: number;
        extra_deduction_2_label: string;
        extra_deduction_2_amount: number;
        transport_cost: number;
        final_payable: number;
        paid_amount: number;
        notes: string;
        sup_name: string | null;
        sup_shop: string | null;
        sup_phone: string | null;
        sup_address: string | null;
      }>(),
    getLinkedPaymentsForMemo(db, 'purchase', purchaseId),
  ]);

  if (!pur) return null;

  const { results: rawItems } = await db
    .prepare(
      `SELECT pi.qty, pi.unit_price, pi.discount_pct, pi.net_value, pi.line_final_cost,
              COALESCE(pi.is_free_gift, 0) as is_free_gift,
              v.name_en as variant_en, v.unit as base_unit, pr.name_en as product_en
       FROM purchase_items pi
       JOIN variants v ON v.id = pi.variant_id
       JOIN products pr ON pr.id = v.product_id
       WHERE pi.purchase_id = ?
       ORDER BY pi.id ASC`
    )
    .bind(purchaseId)
    .all<{
      qty: number;
      unit_price: number;
      discount_pct: number;
      net_value: number;
      line_final_cost: number;
      is_free_gift: number;
      variant_en: string;
      base_unit: string;
      product_en: string;
    }>();

  const items = rawItems.map((it) => {
    const baseLabel =
      it.variant_en && it.variant_en !== 'Standard' ? `${it.product_en} — ${it.variant_en}` : it.product_en;
    const label = Number(it.is_free_gift || 0) === 1 ? `${baseLabel} (FREE GIFT)` : baseLabel;
    return {
      product_name: label,
      qty: Math.round(Number(it.qty || 0) * 1000) / 1000,
      unit: it.base_unit || 'Pcs',
      unit_price: r2(it.unit_price),
      discount_pct: r2(it.discount_pct),
      net_value: r2(it.net_value),
      line_final_cost: Number(it.is_free_gift || 0) === 1 ? 0 : r2(it.line_final_cost || it.net_value),
    };
  });

  const bill = r2(pur.final_payable);
  const day1 = r2(pur.paid_amount);
  const laterPaid = r2(linkedPayments.reduce((s, p) => s + Number(p.amount || 0), 0));
  const alloc = computeMemoAllocationSummary(bill, day1, laterPaid);
  const supplierName = String(pur.sup_name || pur.supplier_name || 'Supplier').trim();
  const memoNo = String(pur.memo_no || `#${pur.id}`);

  const snapshot: PurchaseMemoSnapshot = {
    version: 1,
    doc_type: 'purchase_memo',
    synced_at: new Date().toISOString(),
    shop,
    supplier: {
      name: supplierName,
      shop: String(pur.sup_shop || ''),
      phone: String(pur.sup_phone || ''),
      address: String(pur.sup_address || ''),
    },
    memo: {
      memo_no: memoNo,
      date: String(pur.date || ''),
      subtotal: r2(pur.subtotal),
      group_discount_total: r2(pur.group_discount_total),
      extra_deduction_1_label: String(pur.extra_deduction_1_label || ''),
      extra_deduction_1_amount: r2(pur.extra_deduction_1_amount),
      extra_deduction_2_label: String(pur.extra_deduction_2_label || ''),
      extra_deduction_2_amount: r2(pur.extra_deduction_2_amount),
      transport_cost: r2(pur.transport_cost),
      final_payable: bill,
      paid_at_memo: alloc.paid_at_memo,
      later_paid: alloc.later_paid,
      total_paid: alloc.total_paid,
      bill_due: alloc.bill_due,
      payment_status: alloc.payment_status,
      notes: String(pur.notes || ''),
      items,
      linked_payments: linkedPayments.map((lp) => ({
        paid_at: String(lp.paid_at || '').slice(0, 10),
        amount: r2(lp.amount),
        account_name: String(lp.account_name || 'Cash'),
        note: String(lp.note || ''),
      })),
    },
  };

  return {
    snapshot,
    meta: {
      title: `Purchase Memo #${memoNo} — ${supplierName}`,
      subtitle: `${pur.date} · Payable ${fmtTk(bill)} · Paid ${fmtTk(alloc.total_paid)}`,
      recipient_phone: String(pur.sup_phone || ''),
      summary_lines: [
        `${shop.name} — Purchase Memo #${memoNo}`,
        `Date: ${pur.date} | Supplier: ${supplierName}`,
        `Final Payable: ${fmtTk(bill)}`,
        `Total Paid: ${fmtTk(alloc.total_paid)}`,
        alloc.bill_due > 0.005 ? `Remaining Due: ${fmtTk(alloc.bill_due)}` : 'Status: Paid',
      ],
    },
  };
}

// ---------------------------------------------------------------------------
// 4. CAPITAL & FUND SOURCE SNAPSHOT (e.g. All "Nafisa Enterprise (Cement)" details)
// ---------------------------------------------------------------------------
export async function buildCapitalSourceSnapshot(
  db: D1Database,
  sourceName: string
): Promise<{ snapshot: CapitalSourceSnapshot; meta: ShareMetaInfo } | null> {
  const cleanSource = sourceName.trim();
  if (!cleanSource) return null;

  const [shop, entriesRes] = await Promise.all([
    fetchShopInfo(db),
    db
      .prepare(
        `SELECT ce.id, ce.date, ce.source, ce.amount, ce.note, a.name as account_name
         FROM capital_entries ce
         LEFT JOIN accounts a ON a.id = ce.account_id
         WHERE TRIM(ce.source) = ?
         ORDER BY ce.date ASC, ce.id ASC`
      )
      .bind(cleanSource)
      .all<{
        id: number;
        date: string;
        source: string;
        amount: number;
        note: string;
        account_name: string | null;
      }>(),
  ]);

  if (entriesRes.results.length === 0) return null;

  let running = 0;
  const entriesChron = entriesRes.results.map((e) => {
    const amt = r2(e.amount);
    running = r2(running + amt);
    return {
      date: String(e.date || ''),
      account_name: String(e.account_name || 'Cash'),
      note: String(e.note || ''),
      amount: amt,
      running_total: running,
    };
  });
  const firstDate = entriesChron[0]?.date || '';
  const lastDate = entriesChron[entriesChron.length - 1]?.date || '';
  const entriesNewest = [...entriesChron].reverse();
  const isNafisa = cleanSource.toLowerCase().includes('nafisa');

  const snapshot: CapitalSourceSnapshot = {
    version: 1,
    doc_type: 'capital_source',
    synced_at: new Date().toISOString(),
    shop,
    source: {
      name: cleanSource,
      target_amount: isNafisa ? 672000 : null,
    },
    summary: {
      total_injected: running,
      entry_count: entriesChron.length,
      first_date: firstDate,
      last_date: lastDate,
    },
    entries: entriesNewest,
  };

  return {
    snapshot,
    meta: {
      title: `${cleanSource} — Capital & Fund Statement`,
      subtitle: `${entriesChron.length} entries · Total ${fmtTk(running)}`,
      recipient_phone: '',
      summary_lines: [
        `${shop.name} — Capital & Fund Source Statement`,
        `Source: ${cleanSource}`,
        `Total Received: ${fmtTk(running)} (${entriesChron.length} entries)`,
        `Period: ${firstDate} to ${lastDate}`,
      ],
    },
  };
}

// ---------------------------------------------------------------------------
// 5. MEMBER DEPOSIT / LOAN HOLDER SNAPSHOT (e.g. রুবেল মামা)
// ---------------------------------------------------------------------------
export async function buildFundHolderSnapshot(
  db: D1Database,
  holderId: number
): Promise<{ snapshot: FundHolderSnapshot; meta: ShareMetaInfo } | null> {
  await ensureLiabilityFundTables(db);
  const [shop, holder, txRes] = await Promise.all([
    fetchShopInfo(db),
    db
      .prepare('SELECT id, name, phone, holder_type, note FROM fund_holders WHERE id = ?')
      .bind(holderId)
      .first<{ id: number; name: string; phone: string; holder_type: string; note: string }>(),
    db
      .prepare(
        `SELECT ft.id, ft.date, ft.direction, ft.amount, ft.note, a.name as account_name
         FROM fund_transactions ft
         LEFT JOIN accounts a ON a.id = ft.account_id
         WHERE ft.holder_id = ?
         ORDER BY ft.date ASC, ft.id ASC`
      )
      .bind(holderId)
      .all<{
        id: number;
        date: string;
        direction: string;
        amount: number;
        note: string;
        account_name: string | null;
      }>(),
  ]);

  if (!holder) return null;

  let totalIn = 0;
  let totalOut = 0;
  let running = 0;
  const txChron = txRes.results.map((t) => {
    const amt = r2(t.amount);
    const isIn = t.direction === 'in';
    if (isIn) {
      totalIn = r2(totalIn + amt);
      running = r2(running + amt);
    } else {
      totalOut = r2(totalOut + amt);
      running = r2(running - amt);
    }
    return {
      date: String(t.date || ''),
      direction: (isIn ? 'in' : 'out') as 'in' | 'out',
      account_name: String(t.account_name || 'Cash'),
      note: String(t.note || ''),
      amount_in: isIn ? amt : 0,
      amount_out: isIn ? 0 : amt,
      running_balance: running,
    };
  });
  const remaining = r2(Math.max(0, totalIn - totalOut));
  const status: 'active' | 'settled' = remaining > 0.005 ? 'active' : 'settled';

  const snapshot: FundHolderSnapshot = {
    version: 1,
    doc_type: 'fund_holder',
    synced_at: new Date().toISOString(),
    shop,
    holder: {
      name: String(holder.name || ''),
      phone: String(holder.phone || ''),
      holder_type: String(holder.holder_type || 'member_deposit'),
      note: String(holder.note || ''),
    },
    summary: {
      total_in: totalIn,
      total_out: totalOut,
      remaining_liability: remaining,
      tx_count: txChron.length,
      status,
    },
    transactions: [...txChron].reverse(),
  };

  return {
    snapshot,
    meta: {
      title: `${holder.name} — Deposit / Loan Statement`,
      subtitle: `Deposited ${fmtTk(totalIn)} · Returned ${fmtTk(totalOut)} · Payable ${fmtTk(remaining)}`,
      recipient_phone: String(holder.phone || ''),
      summary_lines: [
        `${shop.name} — Member Deposit / Loan Statement`,
        `Holder: ${holder.name}`,
        `Total Deposited: ${fmtTk(totalIn)}`,
        `Total Returned: ${fmtTk(totalOut)}`,
        remaining > 0.005 ? `Remaining Balance: ${fmtTk(remaining)}` : 'Status: Settled (৳0.00)',
      ],
    },
  };
}

// ---------------------------------------------------------------------------
// UNIFIED DISPATCHER + PORTAL SYNC
// ---------------------------------------------------------------------------
async function buildUniversalSnapshot(
  db: D1Database,
  type: UniversalDocType,
  key: string
): Promise<{ snapshot: UniversalPublicSnapshot; meta: ShareMetaInfo } | null> {
  if (type === 'supplier') return buildSupplierKhataSnapshot(db, Number(key));
  if (type === 'sale_memo') return buildSaleMemoSnapshot(db, Number(key));
  if (type === 'purchase_memo') return buildPurchaseMemoSnapshot(db, Number(key));
  if (type === 'capital_source') return buildCapitalSourceSnapshot(db, key);
  if (type === 'fund_holder') return buildFundHolderSnapshot(db, Number(key));
  return null;
}

async function buildCustomerMeta(db: D1Database, customerId: number): Promise<ShareMetaInfo | null> {
  const snap = await buildCustomerPublicSnapshot(db, customerId);
  if (!snap) return null;
  const balLine =
    snap.summary.current_due > 0.005
      ? `Current Due: ${fmtTk(snap.summary.current_due)}`
      : snap.summary.advance_amount > 0.005
      ? `Advance Credit: ${fmtTk(snap.summary.advance_amount)}`
      : 'Balance: Settled (৳0.00)';
  return {
    title: `${snap.customer.name} — Customer Khata`,
    subtitle: `${snap.summary.memo_count} memos · Total Paid ${fmtTk(snap.summary.total_paid)}`,
    recipient_phone: snap.customer.phone || '',
    summary_lines: [
      `${snap.shop.name} — Digital Customer Khata`,
      `Customer: ${snap.customer.name}${snap.customer.shop ? ` (${snap.customer.shop})` : ''}`,
      `Total Purchase: ${fmtTk(snap.summary.total_purchased)} (${snap.summary.memo_count} memos)`,
      `Total Paid: ${fmtTk(snap.summary.total_paid)}`,
      balLine,
    ],
  };
}

async function pushUniversalSnapshotToPortal(
  db: D1Database,
  env: Env,
  type: UniversalDocType,
  key: string,
  token: string
): Promise<{ ok: boolean; error?: string; meta?: ShareMetaInfo }> {
  const { portalUrl, syncSecret } = resolvePortalConfig(env);
  if (!portalUrl || !syncSecret) {
    const err = 'Portal not configured (missing CUSTOMER_PORTAL_URL or PORTAL_SYNC_SECRET)';
    await db
      .prepare(
        "UPDATE portal_share_links SET last_sync_status = 'failed', last_sync_error = ?, updated_at = datetime('now') WHERE entity_type = ? AND entity_key = ?"
      )
      .bind(err, type, key)
      .run();
    return { ok: false, error: err };
  }

  const built = await buildUniversalSnapshot(db, type, key);
  if (!built) {
    return { ok: false, error: 'Record not found' };
  }

  try {
    const portalFetch = env.CUSTOMER_PORTAL ? env.CUSTOMER_PORTAL.fetch.bind(env.CUSTOMER_PORTAL) : fetch;
    const resp = await portalFetch(`${portalUrl}/internal/sync-doc/${encodeURIComponent(type)}/${encodeURIComponent(token)}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'X-Portal-Sync-Secret': syncSecret,
      },
      body: JSON.stringify(built.snapshot),
    });

    if (!resp.ok) {
      const text = await resp.text().catch(() => '');
      const err = `Portal sync failed (${resp.status}): ${text.slice(0, 160)}`;
      await db
        .prepare(
          "UPDATE portal_share_links SET last_sync_status = 'failed', last_sync_error = ?, updated_at = datetime('now') WHERE entity_type = ? AND entity_key = ?"
        )
        .bind(err, type, key)
        .run();
      return { ok: false, error: err, meta: built.meta };
    }

    await db
      .prepare(
        "UPDATE portal_share_links SET last_synced_at = datetime('now'), last_sync_status = 'ok', last_sync_error = '', updated_at = datetime('now') WHERE entity_type = ? AND entity_key = ?"
      )
      .bind(type, key)
      .run();
    return { ok: true, meta: built.meta };
  } catch (e) {
    const err = e instanceof Error ? e.message : 'Portal unreachable';
    await db
      .prepare(
        "UPDATE portal_share_links SET last_sync_status = 'failed', last_sync_error = ?, updated_at = datetime('now') WHERE entity_type = ? AND entity_key = ?"
      )
      .bind(err.slice(0, 200), type, key)
      .run();
    return { ok: false, error: err, meta: built.meta };
  }
}

async function deleteUniversalTokenFromPortal(
  env: Env,
  type: UniversalDocType,
  token: string
): Promise<{ ok: boolean; error?: string }> {
  const { portalUrl, syncSecret } = resolvePortalConfig(env);
  if (!portalUrl || !syncSecret) return { ok: false, error: 'Portal not configured' };
  try {
    const portalFetch = env.CUSTOMER_PORTAL ? env.CUSTOMER_PORTAL.fetch.bind(env.CUSTOMER_PORTAL) : fetch;
    const resp = await portalFetch(`${portalUrl}/internal/sync-doc/${encodeURIComponent(type)}/${encodeURIComponent(token)}`, {
      method: 'DELETE',
      headers: { 'X-Portal-Sync-Secret': syncSecret },
    });
    if (!resp.ok && resp.status !== 404) {
      return { ok: false, error: `Portal revoke returned ${resp.status}` };
    }
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Portal unreachable' };
  }
}

export async function getPortalShareStatus(db: D1Database, env: Env, type: PortalEntityType, key: string) {
  if (type === 'customer') {
    const cid = Number(key);
    const [status, meta] = await Promise.all([getCustomerShareStatus(db, env, cid), buildCustomerMeta(db, cid)]);
    return { ...status, meta };
  }

  await ensurePortalShareTable(db);
  const { portalUrl } = resolvePortalConfig(env);
  const [row, built] = await Promise.all([
    db
      .prepare('SELECT * FROM portal_share_links WHERE entity_type = ? AND entity_key = ?')
      .bind(type, key)
      .first<PortalShareLinkRow>(),
    buildUniversalSnapshot(db, type, key),
  ]);

  if (!row || !row.is_active) {
    return {
      is_active: false,
      portal_configured: Boolean(portalUrl),
      url: '',
      last_synced_at: row?.last_synced_at ?? null,
      last_sync_status: row ? 'revoked' : 'not_shared',
      last_sync_error: '',
      meta: built?.meta ?? null,
    };
  }

  return {
    is_active: true,
    portal_configured: Boolean(portalUrl),
    url: buildUniversalShareUrl(portalUrl, type, row.token),
    last_synced_at: row.last_synced_at,
    last_sync_status: row.last_sync_status,
    last_sync_error: row.last_sync_error || '',
    meta: built?.meta ?? null,
  };
}

export async function enableOrSyncPortalShare(db: D1Database, env: Env, type: PortalEntityType, key: string) {
  if (type === 'customer') {
    const cid = Number(key);
    const [res, meta] = await Promise.all([enableOrSyncCustomerShare(db, env, cid), buildCustomerMeta(db, cid)]);
    return { ...res, meta };
  }

  await ensurePortalShareTable(db);
  const existing = await db
    .prepare('SELECT * FROM portal_share_links WHERE entity_type = ? AND entity_key = ?')
    .bind(type, key)
    .first<PortalShareLinkRow>();

  const token = existing?.is_active ? existing.token : generateShareToken();
  if (!existing) {
    await db
      .prepare(
        "INSERT INTO portal_share_links (entity_type, entity_key, token, is_active, last_sync_status) VALUES (?, ?, ?, 1, 'pending')"
      )
      .bind(type, key, token)
      .run();
  } else if (!existing.is_active) {
    await db
      .prepare(
        "UPDATE portal_share_links SET token = ?, is_active = 1, last_sync_status = 'pending', last_sync_error = '', updated_at = datetime('now') WHERE entity_type = ? AND entity_key = ?"
      )
      .bind(token, type, key)
      .run();
  }

  const push = await pushUniversalSnapshotToPortal(db, env, type, key, token);
  const status = await getPortalShareStatus(db, env, type, key);
  return { ...status, sync_ok: push.ok, sync_error: push.error || '' };
}

export async function regeneratePortalShare(db: D1Database, env: Env, type: PortalEntityType, key: string) {
  if (type === 'customer') {
    const cid = Number(key);
    const [res, meta] = await Promise.all([regenerateCustomerShare(db, env, cid), buildCustomerMeta(db, cid)]);
    return { ...res, meta };
  }

  await ensurePortalShareTable(db);
  const existing = await db
    .prepare('SELECT * FROM portal_share_links WHERE entity_type = ? AND entity_key = ?')
    .bind(type, key)
    .first<PortalShareLinkRow>();

  if (existing?.token) {
    await deleteUniversalTokenFromPortal(env, type, existing.token);
  }

  const newToken = generateShareToken();
  if (!existing) {
    await db
      .prepare(
        "INSERT INTO portal_share_links (entity_type, entity_key, token, is_active, last_sync_status) VALUES (?, ?, ?, 1, 'pending')"
      )
      .bind(type, key, newToken)
      .run();
  } else {
    await db
      .prepare(
        "UPDATE portal_share_links SET token = ?, is_active = 1, last_sync_status = 'pending', last_sync_error = '', updated_at = datetime('now') WHERE entity_type = ? AND entity_key = ?"
      )
      .bind(newToken, type, key)
      .run();
  }

  const push = await pushUniversalSnapshotToPortal(db, env, type, key, newToken);
  const status = await getPortalShareStatus(db, env, type, key);
  return { ...status, sync_ok: push.ok, sync_error: push.error || '' };
}

export async function revokePortalShare(db: D1Database, env: Env, type: PortalEntityType, key: string) {
  if (type === 'customer') {
    const cid = Number(key);
    const [res, meta] = await Promise.all([revokeCustomerShare(db, env, cid), buildCustomerMeta(db, cid)]);
    return { ...res, meta };
  }

  await ensurePortalShareTable(db);
  const existing = await db
    .prepare('SELECT * FROM portal_share_links WHERE entity_type = ? AND entity_key = ?')
    .bind(type, key)
    .first<PortalShareLinkRow>();

  let remoteErr = '';
  if (existing?.token) {
    const del = await deleteUniversalTokenFromPortal(env, type, existing.token);
    if (!del.ok) remoteErr = del.error || '';
    await db
      .prepare(
        "UPDATE portal_share_links SET is_active = 0, last_sync_status = 'revoked', last_sync_error = ?, updated_at = datetime('now') WHERE entity_type = ? AND entity_key = ?"
      )
      .bind(remoteErr, type, key)
      .run();
  }

  const status = await getPortalShareStatus(db, env, type, key);
  return { ...status, revoke_warning: remoteErr };
}

/**
 * Non-blocking auto-sync trigger for any active universal share link.
 * Never throws or delays core accounting writes.
 */
export function triggerPortalShareAutoSync(
  db: D1Database,
  env: Env,
  type: UniversalDocType,
  key: string | number | null | undefined,
  executionCtx?: { waitUntil(promise: Promise<unknown>): void }
): void {
  const cleanKey = String(key ?? '').trim();
  if (!cleanKey || cleanKey === '0') return;

  const task = (async () => {
    try {
      await ensurePortalShareTable(db);
      const row = await db
        .prepare('SELECT token, is_active FROM portal_share_links WHERE entity_type = ? AND entity_key = ?')
        .bind(type, cleanKey)
        .first<{ token: string; is_active: number }>();
      if (!row || !row.is_active || !row.token) return;
      await pushUniversalSnapshotToPortal(db, env, type, cleanKey, row.token);
    } catch {
      // Never propagate background auto-sync errors
    }
  })();

  if (executionCtx && typeof executionCtx.waitUntil === 'function') {
    executionCtx.waitUntil(task);
  }
}
