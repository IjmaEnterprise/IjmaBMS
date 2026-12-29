export interface StockShortfall {
  variant_id: number;
  product_name: string;
  unit: string;
  requested: number;
  available: number;
  shortfall: number;
}

export class StockShortageError extends Error {
  shortfalls: StockShortfall[];
  constructor(message: string, shortfalls: StockShortfall[]) {
    super(message);
    this.name = 'StockShortageError';
    this.shortfalls = shortfalls;
  }
}

export interface VariantStockInfo {
  name: string;
  unit: string;
  stock_qty: number;
}

const TOL = 1e-4;

function round4(n: number): number {
  return Math.round((Number(n || 0) + Number.EPSILON) * 10000) / 10000;
}

/**
 * Pure deterministic validation for any stock-deducting operation (Sale, Edit Sale,
 * Daily Cash Counter, Purchase Return). Sums duplicate variant lines and applies
 * credit-back (edited memo) and open-counter reservations cleanly.
 */
export function evaluateStockDeductions(args: {
  requested: Array<{ variant_id: number; qty: number }>;
  stockByVariant: Map<number, VariantStockInfo>;
  creditBackByVariant?: Map<number, number>;
  reservedByVariant?: Map<number, number>;
  tolerance?: number;
}): { ok: boolean; shortfalls: StockShortfall[]; message: string } {
  const tol = args.tolerance ?? TOL;
  const sumReq = new Map<number, number>();
  for (const item of args.requested) {
    const vid = Number(item.variant_id || 0);
    const q = Number(item.qty || 0);
    if (vid <= 0 || q <= 0) continue;
    sumReq.set(vid, (sumReq.get(vid) || 0) + q);
  }

  const shortfalls: StockShortfall[] = [];
  for (const [vid, reqQty] of sumReq.entries()) {
    const info = args.stockByVariant.get(vid);
    if (!info) continue;
    const credit = args.creditBackByVariant?.get(vid) || 0;
    const reserved = args.reservedByVariant?.get(vid) || 0;
    const effectiveAvail = info.stock_qty + credit - reserved;
    if (reqQty > effectiveAvail + tol) {
      shortfalls.push({
        variant_id: vid,
        product_name: info.name,
        unit: info.unit,
        requested: round4(reqQty),
        available: round4(Math.max(0, effectiveAvail)),
        shortfall: round4(reqQty - Math.max(0, effectiveAvail)),
      });
    }
  }

  if (shortfalls.length === 0) {
    return { ok: true, shortfalls: [], message: '' };
  }

  const parts = shortfalls.map(
    (s) => `${s.product_name} (need ${s.requested} ${s.unit}, available ${s.available} ${s.unit})`
  );
  return {
    ok: false,
    shortfalls,
    message: `Insufficient stock: ${parts.join('; ')}. Add Purchase first or save as Draft Quote.`,
  };
}

/**
 * Pure deterministic validation when editing or deleting a Purchase Memo:
 * prevents reducing/removing purchased units that have already been sold.
 */
export function evaluatePurchaseReduction(args: {
  oldItems: Array<{ variant_id: number; qty: number }>;
  newItems: Array<{ variant_id: number; qty: number }>;
  stockByVariant: Map<number, VariantStockInfo>;
  tolerance?: number;
}): { ok: boolean; shortfalls: StockShortfall[]; message: string } {
  const tol = args.tolerance ?? TOL;
  const oldMap = new Map<number, number>();
  const newMap = new Map<number, number>();
  for (const it of args.oldItems) {
    const vid = Number(it.variant_id || 0);
    if (vid > 0) oldMap.set(vid, (oldMap.get(vid) || 0) + Number(it.qty || 0));
  }
  for (const it of args.newItems) {
    const vid = Number(it.variant_id || 0);
    if (vid > 0) newMap.set(vid, (newMap.get(vid) || 0) + Number(it.qty || 0));
  }

  const shortfalls: StockShortfall[] = [];
  for (const [vid, oldQty] of oldMap.entries()) {
    const nextQty = newMap.get(vid) || 0;
    const reduction = oldQty - nextQty;
    if (reduction <= tol) continue;
    const info = args.stockByVariant.get(vid);
    if (!info) continue;
    if (info.stock_qty - reduction < -tol) {
      const maxRemovable = Math.max(0, info.stock_qty);
      shortfalls.push({
        variant_id: vid,
        product_name: info.name,
        unit: info.unit,
        requested: round4(reduction),
        available: round4(maxRemovable),
        shortfall: round4(reduction - maxRemovable),
      });
    }
  }

  if (shortfalls.length === 0) {
    return { ok: true, shortfalls: [], message: '' };
  }

  const parts = shortfalls.map(
    (s) => `${s.product_name} (reducing by ${s.requested} ${s.unit}, only ${s.available} ${s.unit} left in stock)`
  );
  return {
    ok: false,
    shortfalls,
    message: `Cannot reduce/delete purchase because units were already sold: ${parts.join('; ')}.`,
  };
}
