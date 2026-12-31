const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function formatTargetMonthLabel(ym: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(String(ym || '').trim());
  if (!m) return String(ym || '').trim();
  const year = m[1];
  const monthIdx = Math.max(0, Math.min(11, Number(m[2]) - 1));
  return `${SHORT_MONTHS[monthIdx]} ${year}`;
}

/**
 * Returns the last calendar day (YYYY-MM-DD) of a target month (YYYY-MM)
 * so earned-month profit queries (`earned_date >= from AND earned_date <= to`)
 * attribute the commission cleanly to the month it was earned for.
 */
export function getEarnedDateForMonth(ym: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(String(ym || '').trim());
  if (!m) return new Date().toISOString().slice(0, 10);
  const year = Number(m[1]);
  const month = Number(m[2]);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${m[1]}-${m[2]}-${String(lastDay).padStart(2, '0')}`;
}

/**
 * Builds the canonical display title used in Monthly Reports, P&L, Cash Book & Supplier Khata.
 * Example: "Supplier Commission — BRB Cable (Dec 2026 · PUR-104, PUR-109)"
 */
export function buildSupplierCommissionTitle(
  supplierName: string,
  targetMonth: string,
  memoSummary?: string
): string {
  const name = (supplierName || 'Supplier').trim();
  const monthLabel = formatTargetMonthLabel(targetMonth);
  const mem = (memoSummary || '').trim();
  const suffix = mem ? `${monthLabel} · ${mem}` : monthLabel;
  return `Supplier Commission — ${name} (${suffix})`;
}

/**
 * SQL expression for accurate FIFO-aware stock value:
 * Uses actual remaining FIFO batch value (`stock_batches.qty_remaining * unit_cost`) when batches exist
 * so ৳0 Free Gift batches contribute exactly ৳0.00 to inventory valuation while keeping the
 * product's displayed normal purchase rate (`variants.cost_wac`) completely untouched!
 */
export const STOCK_VALUE_SQL = `COALESCE((
  SELECT SUM(
    CASE
      WHEN EXISTS (SELECT 1 FROM stock_batches sb0 WHERE sb0.variant_id = v.id)
        THEN COALESCE((SELECT SUM(MAX(0, sb.qty_remaining) * COALESCE(sb.unit_cost, 0)) FROM stock_batches sb WHERE sb.variant_id = v.id AND sb.qty_remaining > 0), 0)
      ELSE MAX(0, v.stock_qty) * COALESCE(NULLIF(v.cost_wac, 0), v.last_purchase_cost, 0)
    END
  )
  FROM variants v
  WHERE v.is_active = 1
), 0)`;

export const ALL_STOCK_VALUE_SQL = `COALESCE((
  SELECT SUM(
    CASE
      WHEN EXISTS (SELECT 1 FROM stock_batches sb0 WHERE sb0.variant_id = v.id)
        THEN COALESCE((SELECT SUM(MAX(0, sb.qty_remaining) * COALESCE(sb.unit_cost, 0)) FROM stock_batches sb WHERE sb.variant_id = v.id AND sb.qty_remaining > 0), 0)
      ELSE MAX(0, v.stock_qty) * COALESCE(NULLIF(v.cost_wac, 0), v.last_purchase_cost, 0)
    END
  )
  FROM variants v
), 0)`;

let commTableEnsured = false;
export async function ensureSupplierCommissionsTable(db: D1Database): Promise<void> {
  if (commTableEnsured) return;
  try {
    await db
      .prepare(
        `CREATE TABLE IF NOT EXISTS supplier_commissions (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          supplier_id INTEGER NOT NULL REFERENCES suppliers(id),
          date TEXT NOT NULL,
          target_month TEXT NOT NULL,
          earned_date TEXT NOT NULL,
          title TEXT NOT NULL DEFAULT '',
          memo_ids_json TEXT NOT NULL DEFAULT '[]',
          memo_nos_summary TEXT NOT NULL DEFAULT '',
          amount REAL NOT NULL,
          settlement_mode TEXT NOT NULL CHECK(settlement_mode IN ('due_adjust', 'cash_received')),
          account_id INTEGER,
          party_payment_id INTEGER,
          note TEXT NOT NULL DEFAULT '',
          user_id INTEGER,
          client_request_id TEXT,
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        )`
      )
      .run();
    await db
      .prepare(
        "CREATE UNIQUE INDEX IF NOT EXISTS idx_sup_comm_client_req ON supplier_commissions(client_request_id) WHERE client_request_id IS NOT NULL AND client_request_id != ''"
      )
      .run();
    commTableEnsured = true;
  } catch {
    commTableEnsured = true;
  }
}
