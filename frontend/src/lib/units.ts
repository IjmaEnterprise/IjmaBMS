export function isCoilUnit(unit?: string | null): boolean {
  return String(unit || '').trim().toLowerCase() === 'coil';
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

/**
 * Formats a Coil stock quantity cleanly as "2C + 87G", "93G", "-11.5G", "2C", or "0C".
 */
export function formatCoilStock(coilQty: number, gojPerCoil = 108): string {
  const qty = Number(coilQty || 0);
  if (Math.abs(qty) < 1e-6) return '0C';

  const sign = qty < 0 ? '-' : '';
  const abs = Math.abs(qty);
  const gpc = gojPerCoil > 0 ? gojPerCoil : 108;

  let whole = Math.floor(abs + 1e-6);
  const rem = Math.max(0, abs - whole);
  let goj = Math.round(rem * gpc * 10) / 10;

  // Snap near-integer Goj values (e.g. 7.99 or 8.01 -> 8)
  if (Math.abs(goj - Math.round(goj)) < 0.08) {
    goj = Math.round(goj);
  }
  if (goj >= gpc) {
    whole += 1;
    goj = 0;
  }

  if (whole > 0 && goj > 0) return `${sign}${whole}C + ${goj}G`;
  if (whole > 0) return `${sign}${whole}C`;
  if (goj > 0) return `${sign}${goj}G`;
  return '0C';
}

/**
 * Formats any product stock or sold quantity cleanly, showing Coil+Goj for Coil products.
 */
export function formatStockQty(qty: number, unit?: string | null, gojPerCoil = 108): string {
  if (isCoilUnit(unit)) return formatCoilStock(qty, gojPerCoil);
  const n = Number(qty || 0);
  const clean = Math.abs(n - Math.round(n)) < 1e-4 ? Math.round(n) : +n.toFixed(2);
  return String(clean);
}
