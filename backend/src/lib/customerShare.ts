import type { Env } from '../types';
import { getGojPerCoil, toDisplaySaleItem } from './units';
import {
  computeMemoAllocationSummary,
  getAllocationsByPaymentForParty,
  getLaterPaidTotalsByMemo,
} from './paymentAllocations';

export interface CustomerPublicSnapshot {
  version: 1;
  synced_at: string;
  shop: {
    name: string;
    tagline: string;
    phone: string;
    address: string;
  };
  customer: {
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
    less_commission: number;
    delivery_cost: number;
    net_total: number;
    paid_at_memo: number;
    later_paid: number;
    total_paid: number;
    bill_due: number;
    payment_status: 'paid' | 'partial' | 'unpaid';
    items: Array<{
      product_name: string;
      qty: number;
      unit: string;
      unit_price: number;
      discount_pct: number;
      line_total: number;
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

export interface ShareLinkRow {
  customer_id: number;
  token: string;
  is_active: number;
  last_synced_at: string | null;
  last_sync_status: string;
  last_sync_error: string;
  created_at: string;
  updated_at: string;
}

let shareTableEnsured = false;
export async function ensureCustomerShareTable(db: D1Database): Promise<void> {
  if (shareTableEnsured) return;
  try {
    await db
      .prepare(
        `CREATE TABLE IF NOT EXISTS customer_share_links (
          customer_id INTEGER PRIMARY KEY REFERENCES customers(id) ON DELETE CASCADE,
          token TEXT NOT NULL UNIQUE,
          is_active INTEGER NOT NULL DEFAULT 1,
          last_synced_at TEXT,
          last_sync_status TEXT NOT NULL DEFAULT 'pending',
          last_sync_error TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        )`
      )
      .run();
    shareTableEnsured = true;
  } catch {
    shareTableEnsured = true;
  }
}

export function generateShareToken(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function resolvePortalConfig(env: Env): { portalUrl: string; syncSecret: string } {
  const portalUrl = (env.CUSTOMER_PORTAL_URL || '').trim().replace(/\/+$/, '');
  const syncSecret = (env.PORTAL_SYNC_SECRET || '').trim();
  return { portalUrl, syncSecret };
}

export function buildPublicShareUrl(portalUrl: string, token: string): string {
  if (!portalUrl || !token) return '';
  return `${portalUrl}/c/${token}`;
}

/**
 * STRICT ALLOW-LIST PUBLIC SNAPSHOT BUILDER
 * Only includes safe customer-facing statement data:
 * - Shop header, Customer display details, Summary, Itemized Sales Memos, and Payment/Return ledger.
 * - NEVER includes profit, cost_wac, cost_snapshot, suppliers, referrers, users, or other customers.
 */
export async function buildCustomerPublicSnapshot(
  db: D1Database,
  customerId: number
): Promise<CustomerPublicSnapshot | null> {
  const [settingsRes, customer, salesRes, payRes, retRow, gojPerCoil, allocByPay, laterByMemo] = await Promise.all([
    db
      .prepare("SELECT key, value FROM settings WHERE key IN ('shop_name', 'shop_tagline', 'shop_phone', 'shop_address')")
      .all<{ key: string; value: string }>(),
    db
      .prepare('SELECT id, name, shop, phone, address, opening_due FROM customers WHERE id = ?')
      .bind(customerId)
      .first<{ id: number; name: string; shop: string; phone: string; address: string; opening_due: number }>(),
    db
      .prepare(
        `SELECT id, memo_no, date, subtotal, less_commission, delivery_cost, net_total, paid_amount
         FROM sales
         WHERE customer_id = ?
         ORDER BY date DESC, id DESC`
      )
      .bind(customerId)
      .all<{
        id: number;
        memo_no: string;
        date: string;
        subtotal: number;
        less_commission: number;
        delivery_cost: number;
        net_total: number;
        paid_amount: number;
      }>(),
    db
      .prepare(
        `SELECT pp.id, pp.paid_at, pp.payment_type, pp.memo_type, pp.memo_no, pp.amount, pp.note, a.name as account_name
         FROM party_payments pp
         LEFT JOIN accounts a ON a.id = pp.account_id
         WHERE pp.party_type = 'customer' AND pp.party_id = ?
         ORDER BY pp.paid_at DESC, pp.id DESC`
      )
      .bind(customerId)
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
         WHERE return_type = 'sale_return' AND party_id = ?`
      )
      .bind(customerId)
      .first<{ ret_total: number }>()
      .catch(() => ({ ret_total: 0 })),
    getGojPerCoil(db),
    getAllocationsByPaymentForParty(db, 'customer', customerId),
    getLaterPaidTotalsByMemo(db, 'sale'),
  ]);

  if (!customer) return null;

  const settingsMap: Record<string, string> = {};
  for (const r of settingsRes.results) settingsMap[r.key] = r.value;

  // Fetch all itemized products for this customer's sales in a single query (strictly NO cost or profit columns!)
  const saleIds = salesRes.results.map((s) => Number(s.id)).filter((n) => n > 0);
  const itemsBySaleId = new Map<
    number,
    Array<{
      product_name: string;
      qty: number;
      unit: string;
      unit_price: number;
      discount_pct: number;
      line_total: number;
    }>
  >();

  if (saleIds.length > 0) {
    const placeholders = saleIds.map(() => '?').join(', ');
    const { results: rawItems } = await db
      .prepare(
        `SELECT si.sale_id, si.qty, si.unit_price, si.discount_pct, si.line_total, si.sell_unit,
                v.name_en as variant_en, v.unit as base_unit, p.name_en as product_en
         FROM sale_items si
         JOIN variants v ON v.id = si.variant_id
         JOIN products p ON p.id = v.product_id
         WHERE si.sale_id IN (${placeholders})
         ORDER BY si.id ASC`
      )
      .bind(...saleIds)
      .all<{
        sale_id: number;
        qty: number;
        unit_price: number;
        discount_pct: number;
        line_total: number;
        sell_unit: string | null;
        variant_en: string;
        base_unit: string;
        product_en: string;
      }>();

    for (const it of rawItems) {
      const disp = toDisplaySaleItem(
        Number(it.qty || 0),
        Number(it.unit_price || 0),
        String(it.sell_unit || ''),
        String(it.base_unit || 'Pcs'),
        gojPerCoil
      );
      const label =
        it.variant_en && it.variant_en !== 'Standard'
          ? `${it.product_en} — ${it.variant_en}`
          : it.product_en;
      const list = itemsBySaleId.get(it.sale_id) || [];
      list.push({
        product_name: label,
        qty: Math.round(Number(disp.display_qty || 0) * 1000) / 1000,
        unit: disp.display_unit || 'Pcs',
        unit_price: Math.round(Number(disp.display_price || 0) * 100) / 100,
        discount_pct: Math.round(Number(it.discount_pct || 0) * 100) / 100,
        line_total: Math.round(Number(it.line_total || 0) * 100) / 100,
      });
      itemsBySaleId.set(it.sale_id, list);
    }
  }

  const memos = salesRes.results.map((s) => {
    const bill = Math.round(Number(s.net_total || 0) * 100) / 100;
    const day1 = Math.round(Number(s.paid_amount || 0) * 100) / 100;
    const later = Math.round(Number(laterByMemo.get(s.id) || 0) * 100) / 100;
    const alloc = computeMemoAllocationSummary(bill, day1, later);
    return {
      memo_no: String(s.memo_no || `#${s.id}`),
      date: String(s.date || ''),
      subtotal: Math.round(Number(s.subtotal || 0) * 100) / 100,
      less_commission: Math.round(Number(s.less_commission || 0) * 100) / 100,
      delivery_cost: Math.round(Number(s.delivery_cost || 0) * 100) / 100,
      net_total: bill,
      paid_at_memo: alloc.paid_at_memo,
      later_paid: alloc.later_paid,
      total_paid: alloc.total_paid,
      bill_due: alloc.bill_due,
      payment_status: alloc.payment_status,
      items: itemsBySaleId.get(s.id) || [],
    };
  });

  // Authoritative summary math (identical to parties.ts)
  const openingDue = Math.round(Number(customer.opening_due || 0) * 100) / 100;
  const totalPurchased = Math.round(salesRes.results.reduce((sum, s) => sum + Number(s.net_total || 0), 0) * 100) / 100;
  const memoDay1Paid = Math.round(salesRes.results.reduce((sum, s) => sum + Number(s.paid_amount || 0), 0) * 100) / 100;
  const standalonePaid =
    Math.round(
      payRes.results
        .filter((p) => p.payment_type !== 'cash_paid')
        .reduce((sum, p) => sum + Number(p.amount || 0), 0) * 100
    ) / 100;
  const totalPaid = Math.round((memoDay1Paid + standalonePaid) * 100) / 100;
  const currentDue = Math.round((openingDue + totalPurchased - totalPaid) * 100) / 100;
  const advanceAmount = currentDue < -0.005 ? Math.round(Math.abs(currentDue) * 100) / 100 : 0;
  const returnsTotal = Math.round(Number(retRow?.ret_total || 0) * 100) / 100;
  const unpaidMemoCount = memos.filter((m) => m.bill_due > 0.005).length;

  // Build chronological unified statement with running balance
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
      detail: openingDue > 0 ? 'Previous due brought forward' : 'Previous advance brought forward',
      billed: openingDue > 0 ? openingDue : 0,
      paid: openingDue < 0 ? Math.abs(openingDue) : 0,
    });
  }
  for (const s of salesRes.results) {
    const bill = Math.round(Number(s.net_total || 0) * 100) / 100;
    const day1 = Math.round(Number(s.paid_amount || 0) * 100) / 100;
    rawTx.push({
      date: String(s.date || ''),
      sortTs: `${s.date || ''} 00:00:${String(s.id).padStart(6, '0')}`,
      kind: 'memo',
      ref: `#${s.memo_no || s.id}`,
      detail: day1 > 0 ? `Paid ৳${day1.toFixed(2)} on memo` : 'Purchase memo',
      billed: bill,
      paid: day1,
    });
  }
  for (const p of payRes.results) {
    if (p.payment_type === 'cash_paid') continue;
    const isRet = p.memo_type === 'return';
    const dStr = String(p.paid_at || '').slice(0, 10);
    const allocs = allocByPay.get(p.id) || [];
    const linkedStr =
      allocs.length > 0
        ? allocs.map((a) => `#${a.memo_no} (৳${Number(a.amount).toFixed(0)})`).join(', ')
        : p.memo_no && !isRet
        ? `For #${p.memo_no}`
        : '';
    rawTx.push({
      date: dStr,
      sortTs: `${p.paid_at || dStr} 99:${String(p.id).padStart(6, '0')}`,
      kind: isRet ? 'return' : 'payment',
      ref: isRet ? `Return ${p.memo_no ? '#' + p.memo_no : ''}`.trim() : p.account_name || 'Cash',
      detail:
        [linkedStr, (p.note || '').trim()].filter(Boolean).join(' · ') ||
        (isRet ? 'Return adjustment' : p.payment_type === 'advance' ? 'Advance payment' : 'Due payment'),
      billed: 0,
      paid: Math.round(Number(p.amount || 0) * 100) / 100,
    });
  }

  rawTx.sort((a, b) => a.sortTs.localeCompare(b.sortTs));
  let running = 0;
  const transactions = rawTx
    .map((r) => {
      running = Math.round((running + r.billed - r.paid) * 100) / 100;
      return {
        date: r.date,
        kind: r.kind,
        ref: r.ref,
        detail: r.detail,
        billed: r.billed,
        paid: r.paid,
        running_balance: running,
      };
    })
    .reverse();

  return {
    version: 1,
    synced_at: new Date().toISOString(),
    shop: {
      name: (settingsMap.shop_name || 'Ijma Enterprise').trim(),
      tagline: (settingsMap.shop_tagline || '').trim(),
      phone: (settingsMap.shop_phone || '').trim(),
      address: (settingsMap.shop_address || '').trim(),
    },
    customer: {
      name: (customer.name || '').trim(),
      shop: (customer.shop || '').trim(),
      phone: (customer.phone || '').trim(),
      address: (customer.address || '').trim(),
    },
    summary: {
      opening_due: openingDue,
      total_purchased: totalPurchased,
      total_paid: totalPaid,
      returns_total: returnsTotal,
      current_due: currentDue,
      advance_amount: advanceAmount,
      memo_count: memos.length,
      unpaid_memo_count: unpaidMemoCount,
      payment_count: payRes.results.length,
    },
    memos,
    transactions,
  };
}

async function pushSnapshotToPortal(
  db: D1Database,
  env: Env,
  customerId: number,
  token: string
): Promise<{ ok: boolean; synced_at?: string; error?: string }> {
  const { portalUrl, syncSecret } = resolvePortalConfig(env);
  if (!portalUrl || !syncSecret) {
    const err = 'Customer portal is not configured (missing CUSTOMER_PORTAL_URL or PORTAL_SYNC_SECRET).';
    await db
      .prepare(
        "UPDATE customer_share_links SET last_sync_status = 'failed', last_sync_error = ?, updated_at = datetime('now') WHERE customer_id = ?"
      )
      .bind(err, customerId)
      .run();
    return { ok: false, error: err };
  }

  const snapshot = await buildCustomerPublicSnapshot(db, customerId);
  if (!snapshot) {
    return { ok: false, error: 'Customer not found' };
  }

  try {
    const portalFetch = env.CUSTOMER_PORTAL ? env.CUSTOMER_PORTAL.fetch.bind(env.CUSTOMER_PORTAL) : fetch;
    const resp = await portalFetch(`${portalUrl}/internal/sync/${encodeURIComponent(token)}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'X-Portal-Sync-Secret': syncSecret,
      },
      body: JSON.stringify(snapshot),
    });

    if (!resp.ok) {
      const errText = await resp.text().catch(() => '');
      const errMsg = `Portal sync failed (${resp.status})${errText ? ': ' + errText.slice(0, 120) : ''}`;
      await db
        .prepare(
          "UPDATE customer_share_links SET last_sync_status = 'failed', last_sync_error = ?, updated_at = datetime('now') WHERE customer_id = ?"
        )
        .bind(errMsg, customerId)
        .run();
      return { ok: false, error: errMsg };
    }

    await db
      .prepare(
        "UPDATE customer_share_links SET is_active = 1, last_synced_at = ?, last_sync_status = 'synced', last_sync_error = '', updated_at = datetime('now') WHERE customer_id = ?"
      )
      .bind(snapshot.synced_at, customerId)
      .run();
    return { ok: true, synced_at: snapshot.synced_at };
  } catch (e) {
    const errMsg = e instanceof Error ? `Portal unreachable: ${e.message}` : 'Portal unreachable';
    await db
      .prepare(
        "UPDATE customer_share_links SET last_sync_status = 'failed', last_sync_error = ?, updated_at = datetime('now') WHERE customer_id = ?"
      )
      .bind(errMsg, customerId)
      .run();
    return { ok: false, error: errMsg };
  }
}

async function deleteTokenFromPortal(env: Env, token: string): Promise<{ ok: boolean; error?: string }> {
  const { portalUrl, syncSecret } = resolvePortalConfig(env);
  if (!portalUrl || !syncSecret || !token) return { ok: true };
  try {
    const portalFetch = env.CUSTOMER_PORTAL ? env.CUSTOMER_PORTAL.fetch.bind(env.CUSTOMER_PORTAL) : fetch;
    const resp = await portalFetch(`${portalUrl}/internal/sync/${encodeURIComponent(token)}`, {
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

export async function getCustomerShareStatus(db: D1Database, env: Env, customerId: number) {
  await ensureCustomerShareTable(db);
  const { portalUrl } = resolvePortalConfig(env);
  const row = await db
    .prepare('SELECT * FROM customer_share_links WHERE customer_id = ?')
    .bind(customerId)
    .first<ShareLinkRow>();

  if (!row || !row.is_active) {
    return {
      is_active: false,
      portal_configured: Boolean(portalUrl),
      url: '',
      last_synced_at: row?.last_synced_at ?? null,
      last_sync_status: row ? 'revoked' : 'not_shared',
      last_sync_error: '',
    };
  }

  return {
    is_active: true,
    portal_configured: Boolean(portalUrl),
    url: buildPublicShareUrl(portalUrl, row.token),
    last_synced_at: row.last_synced_at,
    last_sync_status: row.last_sync_status,
    last_sync_error: row.last_sync_error || '',
  };
}

export async function enableOrSyncCustomerShare(db: D1Database, env: Env, customerId: number) {
  await ensureCustomerShareTable(db);
  const existing = await db
    .prepare('SELECT * FROM customer_share_links WHERE customer_id = ?')
    .bind(customerId)
    .first<ShareLinkRow>();

  let token = existing?.is_active ? existing.token : generateShareToken();
  if (!existing) {
    await db
      .prepare(
        "INSERT INTO customer_share_links (customer_id, token, is_active, last_sync_status) VALUES (?, ?, 1, 'pending')"
      )
      .bind(customerId, token)
      .run();
  } else if (!existing.is_active) {
    await db
      .prepare(
        "UPDATE customer_share_links SET token = ?, is_active = 1, last_sync_status = 'pending', last_sync_error = '', updated_at = datetime('now') WHERE customer_id = ?"
      )
      .bind(token, customerId)
      .run();
  }

  const push = await pushSnapshotToPortal(db, env, customerId, token);
  const status = await getCustomerShareStatus(db, env, customerId);
  return { ...status, sync_ok: push.ok, sync_error: push.error || '' };
}

export async function regenerateCustomerShare(db: D1Database, env: Env, customerId: number) {
  await ensureCustomerShareTable(db);
  const existing = await db
    .prepare('SELECT * FROM customer_share_links WHERE customer_id = ?')
    .bind(customerId)
    .first<ShareLinkRow>();

  if (existing?.token) {
    await deleteTokenFromPortal(env, existing.token);
  }

  const newToken = generateShareToken();
  if (!existing) {
    await db
      .prepare(
        "INSERT INTO customer_share_links (customer_id, token, is_active, last_sync_status) VALUES (?, ?, 1, 'pending')"
      )
      .bind(customerId, newToken)
      .run();
  } else {
    await db
      .prepare(
        "UPDATE customer_share_links SET token = ?, is_active = 1, last_sync_status = 'pending', last_sync_error = '', updated_at = datetime('now') WHERE customer_id = ?"
      )
      .bind(newToken, customerId)
      .run();
  }

  const push = await pushSnapshotToPortal(db, env, customerId, newToken);
  const status = await getCustomerShareStatus(db, env, customerId);
  return { ...status, sync_ok: push.ok, sync_error: push.error || '' };
}

export async function revokeCustomerShare(db: D1Database, env: Env, customerId: number) {
  await ensureCustomerShareTable(db);
  const existing = await db
    .prepare('SELECT * FROM customer_share_links WHERE customer_id = ?')
    .bind(customerId)
    .first<ShareLinkRow>();

  let remoteErr = '';
  if (existing?.token) {
    const del = await deleteTokenFromPortal(env, existing.token);
    if (!del.ok) remoteErr = del.error || '';
    await db
      .prepare(
        "UPDATE customer_share_links SET is_active = 0, last_sync_status = 'revoked', last_sync_error = ?, updated_at = datetime('now') WHERE customer_id = ?"
      )
      .bind(remoteErr, customerId)
      .run();
  }

  const status = await getCustomerShareStatus(db, env, customerId);
  return { ...status, revoke_warning: remoteErr };
}

/**
 * Non-blocking auto-sync trigger called after Sale, Payment, Return, or Customer Edit.
 * Only runs if the customer already has an active share link; NEVER throws or delays responses.
 */
export function triggerCustomerShareAutoSync(
  db: D1Database,
  env: Env,
  customerId: number | null | undefined,
  executionCtx?: { waitUntil(promise: Promise<unknown>): void }
): void {
  const cid = Number(customerId || 0);
  if (!cid || cid <= 0) return;

  const task = (async () => {
    try {
      await ensureCustomerShareTable(db);
      const row = await db
        .prepare('SELECT token, is_active FROM customer_share_links WHERE customer_id = ?')
        .bind(cid)
        .first<{ token: string; is_active: number }>();
      if (!row || !row.is_active || !row.token) return;
      await pushSnapshotToPortal(db, env, cid, row.token);
    } catch {
      // Never propagate background auto-sync errors into core accounting writes
    }
  })();

  if (executionCtx && typeof executionCtx.waitUntil === 'function') {
    executionCtx.waitUntil(task);
  }
}
