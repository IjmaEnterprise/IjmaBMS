import assert from 'node:assert/strict';
import { getUnitFactor, isCoilUnit, parseReturnUnitTag, resolveLinePricing, toDisplaySaleItem } from './src/lib/units.ts';

// 1. Unit detection (case-insensitive)
assert.equal(isCoilUnit('Coil'), true);
assert.equal(isCoilUnit('coil'), true);
assert.equal(isCoilUnit(' Coil '), true);
assert.equal(isCoilUnit('Pcs'), false);

// 2. Unit factors
assert.equal(getUnitFactor('Goj', 'Coil', 107), 107);
assert.equal(getUnitFactor('Goj', 'Coil', 109.3613), 109.3613);
assert.equal(getUnitFactor('Meter', 'Coil', 107), 100);
assert.equal(getUnitFactor('Coil', 'Coil', 107), 1);
assert.equal(getUnitFactor('Goj', 'Pcs', 107), 1);

// 3. Exact Goj pricing (zero rounding loss even with fractional gojPerCoil & decimal price!)
{
  const p = resolveLinePricing(
    { sell_qty: 50, sell_price: 17.5, sell_unit: 'Goj', discount_pct: 0 },
    'Coil',
    109.3613
  );
  assert.equal(p.line_total, 875, '50 Goj * 17.50 must equal EXACT 875.00');
  assert.equal(p.sell_unit, 'Goj');
  const disp = toDisplaySaleItem(p.base_qty, p.base_unit_price, p.sell_unit, 'Coil', 109.3613);
  assert.equal(disp.display_qty, 50);
  assert.equal(disp.display_unit, 'Goj');
  assert.equal(disp.display_price, 17.5);
}

// 4. Exact Goj pricing with 107 Goj/Coil + discount
{
  const p = resolveLinePricing(
    { sell_qty: 8, sell_price: 16, sell_unit: 'Goj', discount_pct: 10 },
    'Coil',
    107
  );
  assert.equal(p.gross, 128);
  assert.equal(p.discount_amount, 12.8);
  assert.equal(p.line_total, 115.2);
  assert.equal(p.base_qty, 0.07476636);
  const disp = toDisplaySaleItem(p.base_qty, p.base_unit_price, p.sell_unit, 'Coil', 107);
  assert.equal(disp.display_qty, 8);
  assert.equal(disp.display_unit, 'Goj');
  assert.equal(disp.display_price, 16);
}

// 5. Meter pricing round-trip
{
  const p = resolveLinePricing(
    { sell_qty: 25, sell_price: 34.5, sell_unit: 'Meter', discount_pct: 0 },
    'Coil',
    107
  );
  assert.equal(p.line_total, 862.5);
  assert.equal(p.base_qty, 0.25);
  const disp = toDisplaySaleItem(p.base_qty, p.base_unit_price, p.sell_unit, 'Coil', 107);
  assert.equal(disp.display_qty, 25);
  assert.equal(disp.display_unit, 'Meter');
  assert.equal(disp.display_price, 34.5);
}

// 6. Legacy DB row (existing sale_item #134: qty=0.07476636, unit_price=1712, sell_unit='Goj', goj=107)
{
  const disp = toDisplaySaleItem(0.07476636, 1712, 'Goj', 'Coil', 107);
  assert.equal(disp.display_qty, 8);
  assert.equal(disp.display_unit, 'Goj');
  assert.equal(disp.display_price, 16);
}

// 7. Half-Goj (e.g., 11.5 Goj) stays 11.5 (not rounded to 12)
{
  const p = resolveLinePricing({ sell_qty: 11.5, sell_price: 22, sell_unit: 'Goj' }, 'Coil', 107);
  assert.equal(p.line_total, 253);
  const disp = toDisplaySaleItem(p.base_qty, p.base_unit_price, p.sell_unit, 'Coil', 107);
  assert.equal(disp.display_qty, 11.5);
  assert.equal(disp.display_unit, 'Goj');
  assert.equal(disp.display_price, 22);
}

// 8. parseReturnUnitTag extracts Goj / Meter / Coil cleanly from return product_name
{
  assert.equal(parseReturnUnitTag('1.0 RM (cable) [5 Goj @ ৳35]'), 'Goj');
  assert.equal(parseReturnUnitTag('1.0 RM (cable) [10 Meter @ ৳40]'), 'Meter');
  assert.equal(parseReturnUnitTag('1.0 RM (cable)'), null);
}

console.log('ALL WIRE/CABLE UNIT TESTS PASSED');
