import { getGojPerCoil, isCoilUnit, getUnitFactor } from './units';
import {
  StockShortageError,
  evaluateStockDeductions,
  evaluatePurchaseReduction,
  type StockShortfall,
  type VariantStockInfo,
} from './stockGuardPure';

export {
  StockShortageError,
  evaluateStockDeductions,
  evaluatePurchaseReduction,
  type StockShortfall,
  type VariantStockInfo,
};

export async function isPreventNegativeStockEnabled(db: D1Database): Promise<boolean> {
  try {
    const row = await db
      .prepare("SELECT value FROM settings WHERE key = 'prevent_negative_stock'")
      .first<{ value: string }>();
    if (!row) return true; // Strict protection ON by default
    return row.value !== '0' && row.value !== 'false';
  } catch {
    return true;
  }
}

async function loadStockInfoMap(db: D1Database, variantIds: number[]): Promise<Map<number, VariantStockInfo>> {
  const uniq = Array.from(new Set(variantIds.filter((n) => n > 0)));
  const map = new Map<number, VariantStockInfo>();
  if (uniq.length === 0) return map;
  const placeholders = uniq.map(() => '?').join(', ');
  const { results } = await db
    .prepare(
      `SELECT v.id, p.name_en as product_en, v.name_en as variant_en,
              COALESCE(v.unit, 'Pcs') as unit, COALESCE(v.stock_qty, 0) as stock_qty
       FROM variants v
       JOIN products p ON p.id = v.product_id
       WHERE v.id IN (${placeholders})`
    )
    .bind(...uniq)
    .all<{ id: number; product_en: string; variant_en: string; unit: string; stock_qty: number }>();

  for (const r of results) {
    const label = `${r.product_en}${r.variant_en && r.variant_en !== 'Standard' ? ` — ${r.variant_en}` : ''}`;
    map.set(r.id, { name: label, unit: r.unit, stock_qty: Number(r.stock_qty || 0) });
  }
  return map;
}

export async function assertStockAvailable(
  db: D1Database,
  requested: Array<{ variant_id: number; qty: number }>,
  opts?: { excludeSaleId?: number; includeOpenCounter?: boolean }
): Promise<void> {
  const strict = await isPreventNegativeStockEnabled(db);
  if (!strict) return;

  const variantIds = Array.from(new Set(requested.map((r) => Number(r.variant_id || 0)).filter((n) => n > 0)));
  if (variantIds.length === 0) return;

  const stockByVariant = await loadStockInfoMap(db, variantIds);
  const creditBackByVariant = new Map<number, number>();
  const reservedByVariant = new Map<number, number>();

  if (opts?.excludeSaleId) {
    const { results: oldSaleItems } = await db
      .prepare('SELECT variant_id, SUM(qty) as qty FROM sale_items WHERE sale_id = ? GROUP BY variant_id')
      .bind(opts.excludeSaleId)
      .all<{ variant_id: number; qty: number }>();
    for (const r of oldSaleItems) {
      creditBackByVariant.set(Number(r.variant_id), Number(r.qty || 0));
    }
  }

  if (opts?.includeOpenCounter) {
    try {
      const gojPerCoil = await getGojPerCoil(db);
      const placeholders = variantIds.map(() => '?').join(', ');
      const { results: openRows } = await db
        .prepare(
          `SELECT variant_id, sell_unit, sell_qty FROM daily_cash_counter WHERE status = 'open' AND variant_id IN (${placeholders})`
        )
        .bind(...variantIds)
        .all<{ variant_id: number; sell_unit: string; sell_qty: number }>();
      for (const row of openRows) {
        const info = stockByVariant.get(Number(row.variant_id));
        const factor = info && isCoilUnit(info.unit) ? getUnitFactor(row.sell_unit, info.unit, gojPerCoil) : 1;
        const baseQty = factor > 0 ? Number(row.sell_qty || 0) / factor : Number(row.sell_qty || 0);
        reservedByVariant.set(
          Number(row.variant_id),
          (reservedByVariant.get(Number(row.variant_id)) || 0) + baseQty
        );
      }
    } catch {
      // ignore if daily_cash_counter table not initialized yet
    }
  }

  const check = evaluateStockDeductions({
    requested,
    stockByVariant,
    creditBackByVariant,
    reservedByVariant,
  });

  if (!check.ok) {
    throw new StockShortageError(check.message, check.shortfalls);
  }
}

export async function assertPurchaseReductionSafe(
  db: D1Database,
  oldItems: Array<{ variant_id: number; qty: number }>,
  newItems: Array<{ variant_id: number; qty: number }>
): Promise<void> {
  const strict = await isPreventNegativeStockEnabled(db);
  if (!strict) return;
  const variantIds = Array.from(new Set(oldItems.map((i) => Number(i.variant_id || 0)).filter((n) => n > 0)));
  if (variantIds.length === 0) return;
  const stockByVariant = await loadStockInfoMap(db, variantIds);
  const check = evaluatePurchaseReduction({ oldItems, newItems, stockByVariant });
  if (!check.ok) {
    throw new StockShortageError(check.message, check.shortfalls);
  }
}
