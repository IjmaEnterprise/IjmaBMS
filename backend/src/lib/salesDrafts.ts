const round2 = (n: number) => Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;
const round4 = (n: number) => Math.round((Number(n || 0) + Number.EPSILON) * 10000) / 10000;

export interface DraftLineItem {
  variant_id: number;
  qty: number;
  unit_price: number;
  discount_pct: number;
  sell_unit?: string;
}

export interface CashCounterItemRow {
  id: number;
  date: string;
  logged_time: string;
  variant_id: number;
  product_label: string;
  sell_unit: string;
  sell_qty: number;
  sell_price: number;
  discount_pct: number;
  line_total: number;
  account_id: number;
  note: string;
  status: 'open' | 'closed';
  closed_sale_id: number | null;
}

export interface ConsolidatedCounterLine {
  variant_id: number;
  product_label: string;
  sell_unit: string;
  sell_qty: number;
  sell_price: number;
  discount_pct: number;
  line_total: number;
  merged_count: number;
}

/**
 * Computes exact Draft subtotal & net_total without touching stock, cash, or party ledgers.
 */
export function computeDraftTotals(
  items: DraftLineItem[],
  deliveryCost = 0,
  lessCommission = 0
): { subtotal: number; item_discount: number; net_total: number } {
  let grossSum = 0;
  let discSum = 0;
  for (const it of items || []) {
    const qty = Number(it.qty || 0);
    const price = Number(it.unit_price || 0);
    const discPct = Number(it.discount_pct || 0);
    if (qty <= 0 || price < 0) continue;
    const gross = round2(qty * price);
    const disc = round2((gross * discPct) / 100);
    grossSum = round2(grossSum + gross);
    discSum = round2(discSum + disc);
  }
  const subtotal = round2(grossSum - discSum);
  const netTotal = round2(Math.max(0, subtotal + Number(deliveryCost || 0) - Number(lessCommission || 0)));
  return { subtotal, item_discount: discSum, net_total: netTotal };
}

/**
 * Merges identical walk-in cash counter entries with the same (variant_id, sell_unit, sell_price, discount_pct)
 * into a single clean invoice line when closing the day into 1 final নগদ বিক্রি Sale Memo.
 * Preserves first-seen order and computes exact line totals with zero floating-point drift.
 */
export function consolidateCashCounterItems(
  items: Array<{
    variant_id: number;
    product_label: string;
    sell_unit: string;
    sell_qty: number;
    sell_price: number;
    discount_pct?: number;
  }>
): { lines: ConsolidatedCounterLine[]; total_amount: number; original_count: number } {
  const map = new Map<string, ConsolidatedCounterLine>();
  let originalCount = 0;

  for (const it of items || []) {
    const vid = Number(it.variant_id || 0);
    const qty = Number(it.sell_qty || 0);
    const price = round2(Number(it.sell_price || 0));
    const disc = round2(Number(it.discount_pct || 0));
    const unit = (it.sell_unit || 'Pcs').trim() || 'Pcs';
    if (!vid || qty <= 0) continue;
    originalCount++;

    const key = `${vid}|${unit}|${price.toFixed(2)}|${disc.toFixed(2)}`;
    const existing = map.get(key);
    if (existing) {
      existing.sell_qty = round4(existing.sell_qty + qty);
      existing.line_total = round2(existing.sell_qty * existing.sell_price * (1 - existing.discount_pct / 100));
      existing.merged_count += 1;
    } else {
      const q = round4(qty);
      map.set(key, {
        variant_id: vid,
        product_label: it.product_label || `Variant #${vid}`,
        sell_unit: unit,
        sell_qty: q,
        sell_price: price,
        discount_pct: disc,
        line_total: round2(q * price * (1 - disc / 100)),
        merged_count: 1,
      });
    }
  }

  const lines = Array.from(map.values());
  const totalAmount = round2(lines.reduce((s, l) => s + l.line_total, 0));
  return { lines, total_amount: totalAmount, original_count: originalCount };
}

/**
 * Summarizes unclosed counter entries grouped by date (for warning banners if a previous day wasn't closed yet).
 */
export function summarizeUnclosedDates(
  rows: Array<{ date: string; line_total: number }>,
  excludeDate?: string
): Array<{ date: string; count: number; total: number }> {
  const byDate = new Map<string, { date: string; count: number; total: number }>();
  for (const r of rows || []) {
    if (excludeDate && r.date === excludeDate) continue;
    const cur = byDate.get(r.date) || { date: r.date, count: 0, total: 0 };
    cur.count += 1;
    cur.total = round2(cur.total + Number(r.line_total || 0));
    byDate.set(r.date, cur);
  }
  return Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * Idempotent table safeguard for environments before migration 0011 runs.
 */
export async function ensureDraftAndCounterTables(db: D1Database): Promise<void> {
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS sale_drafts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        draft_no TEXT NOT NULL,
        title TEXT DEFAULT '',
        date TEXT NOT NULL,
        customer_id INTEGER,
        customer_name TEXT DEFAULT '',
        customer_phone TEXT DEFAULT '',
        customer_address TEXT DEFAULT '',
        reference TEXT DEFAULT '',
        less_commission REAL DEFAULT 0,
        delivery_cost REAL DEFAULT 0,
        paid_amount REAL DEFAULT 0,
        account_id INTEGER DEFAULT 1,
        notes TEXT DEFAULT '',
        items_json TEXT NOT NULL,
        subtotal REAL DEFAULT 0,
        net_total REAL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft', 'converted')),
        converted_sale_id INTEGER,
        created_by INTEGER,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`
    )
    .run();

  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS daily_cash_counter (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        date TEXT NOT NULL,
        logged_time TEXT NOT NULL,
        variant_id INTEGER NOT NULL,
        product_label TEXT NOT NULL,
        sell_unit TEXT NOT NULL DEFAULT 'Pcs',
        sell_qty REAL NOT NULL,
        sell_price REAL NOT NULL,
        discount_pct REAL DEFAULT 0,
        line_total REAL NOT NULL,
        account_id INTEGER DEFAULT 1,
        note TEXT DEFAULT '',
        status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open', 'closed')),
        closed_sale_id INTEGER,
        created_by INTEGER,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`
    )
    .run();
}
