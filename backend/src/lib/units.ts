const round2 = (n: number) => Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;
const round6 = (n: number) => Math.round((Number(n || 0) + Number.EPSILON) * 1e6) / 1e6;
const round8 = (n: number) => Math.round((Number(n || 0) + Number.EPSILON) * 1e8) / 1e8;

export function isCoilUnit(unit?: string | null): boolean {
  return String(unit || '').trim().toLowerCase() === 'coil';
}

export function parseReturnUnitTag(productName?: string | null): 'Goj' | 'Meter' | 'Coil' | null {
  const m = String(productName || '').match(/\[[^\]]+\b(Goj|Meter|Coil)\b/i);
  if (!m) return null;
  const low = m[1].toLowerCase();
  if (low === 'goj') return 'Goj';
  if (low === 'meter') return 'Meter';
  return 'Coil';
}

export function normalizeSellUnit(sellUnit?: string | null, baseUnit?: string | null): string {
  const su = String(sellUnit || '').trim();
  if (isCoilUnit(baseUnit)) {
    const low = su.toLowerCase();
    if (low === 'goj') return 'Goj';
    if (low === 'meter' || low === 'm') return 'Meter';
    return 'Coil';
  }
  return su || String(baseUnit || '').trim() || 'Pcs';
}

export async function getGojPerCoil(db: D1Database): Promise<number> {
  try {
    const row = await db
      .prepare("SELECT value FROM settings WHERE key = 'cable_goj_per_coil'")
      .first<{ value: string }>();
    const parsed = Number(row?.value);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  } catch {
    // Fallback to default
  }
  return 108;
}

export function getUnitFactor(
  sellUnit?: string | null,
  baseUnit?: string | null,
  gojPerCoil = 108
): number {
  if (!isCoilUnit(baseUnit)) return 1;
  const low = String(sellUnit || '').trim().toLowerCase();
  if (low === 'goj') return gojPerCoil > 0 ? gojPerCoil : 108;
  if (low === 'meter' || low === 'm') return 100;
  return 1;
}

export interface NormalizedLinePricing {
  base_qty: number;
  base_unit_price: number;
  sell_unit: string;
  display_qty: number;
  display_price: number;
  gross: number;
  discount_amount: number;
  line_total: number;
}

/**
 * Converts an incoming sale or return line (supporting both direct sell_qty/sell_price
 * in Goj/Meter/Coil and legacy pre-converted qty/unit_price) with zero rounding loss.
 */
export function resolveLinePricing(
  input: {
    qty?: number;
    unit_price?: number;
    sell_qty?: number;
    sell_price?: number;
    discount_pct?: number;
    sell_unit?: string | null;
  },
  baseUnit: string | null | undefined,
  gojPerCoil: number
): NormalizedLinePricing {
  const sellUnit = normalizeSellUnit(input.sell_unit, baseUnit);
  const factor = getUnitFactor(sellUnit, baseUnit, gojPerCoil);
  const discPct = Number(input.discount_pct ?? 0);

  let baseQty: number;
  let baseUnitPrice: number;
  let displayQty: number;
  let displayPrice: number;
  let gross: number;

  if (
    input.sell_qty !== undefined &&
    input.sell_price !== undefined &&
    Number.isFinite(Number(input.sell_qty)) &&
    Number.isFinite(Number(input.sell_price))
  ) {
    displayQty = Number(input.sell_qty);
    displayPrice = Number(input.sell_price);
    baseQty = factor > 1 ? round8(displayQty / factor) : round8(displayQty);
    baseUnitPrice = factor > 1 ? round6(displayPrice * factor) : round6(displayPrice);
    gross = displayQty * displayPrice;
  } else {
    baseQty = Number(input.qty || 0);
    baseUnitPrice = Number(input.unit_price || 0);
    displayQty = factor > 1 ? round2(baseQty * factor) : round6(baseQty);
    displayPrice = factor > 1 ? round2(baseUnitPrice / factor) : round2(baseUnitPrice);
    gross = baseQty * baseUnitPrice;
  }

  const discountAmount = round2((gross * discPct) / 100);
  const lineTotal = round2(gross - discountAmount);

  return {
    base_qty: baseQty,
    base_unit_price: baseUnitPrice,
    sell_unit: sellUnit,
    display_qty: displayQty,
    display_price: displayPrice,
    gross: round2(gross),
    discount_amount: discountAmount,
    line_total: lineTotal,
  };
}

/**
 * Converts a stored base-unit sale item row into its human-readable sold unit, qty, and rate.
 */
export function toDisplaySaleItem(
  baseQty: number,
  baseUnitPrice: number,
  sellUnit: string | null | undefined,
  baseUnit: string | null | undefined,
  gojPerCoil: number
): {
  display_qty: number;
  display_unit: string;
  display_price: number;
  unit_factor: number;
} {
  const normalizedUnit = normalizeSellUnit(sellUnit, baseUnit);
  const factor = getUnitFactor(normalizedUnit, baseUnit, gojPerCoil);

  let displayQty = Number(baseQty || 0) * factor;
  // Snap tiny floating-point artifacts like 7.9999999 -> 8 or 11.5000001 -> 11.5
  const rounded2 = round2(displayQty);
  if (Math.abs(displayQty - Math.round(displayQty)) < 0.005) {
    displayQty = Math.round(displayQty);
  } else {
    displayQty = rounded2;
  }

  const displayPrice = factor > 1 ? round2(Number(baseUnitPrice || 0) / factor) : round2(Number(baseUnitPrice || 0));

  return {
    display_qty: displayQty,
    display_unit: normalizedUnit,
    display_price: displayPrice,
    unit_factor: factor,
  };
}
