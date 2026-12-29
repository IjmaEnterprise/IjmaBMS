import assert from 'node:assert/strict';
import {
  evaluateStockDeductions,
  evaluatePurchaseReduction,
  type VariantStockInfo,
} from './src/lib/stockGuardPure.ts';

function makeStockMap(entries: Array<[number, VariantStockInfo]>): Map<number, VariantStockInfo> {
  return new Map(entries);
}

// 1. Out-of-stock (0 stock) and already-negative stock are blocked
{
  const stockByVariant = makeStockMap([
    [1, { name: 'LED Bulb 7W', unit: 'Pcs', stock_qty: 0 }],
    [2, { name: '14/76 TT Wire', unit: 'Coil', stock_qty: -1.1075 }],
  ]);

  const r1 = evaluateStockDeductions({
    requested: [{ variant_id: 1, qty: 1 }],
    stockByVariant,
  });
  assert.equal(r1.ok, false, '0-stock item must be blocked');
  assert.equal(r1.shortfalls.length, 1);
  assert.equal(r1.shortfalls[0].available, 0);

  const r2 = evaluateStockDeductions({
    requested: [{ variant_id: 2, qty: 0.1 }],
    stockByVariant,
  });
  assert.equal(r2.ok, false, 'negative-stock item must be blocked');
  assert.equal(r2.shortfalls[0].available, 0);
}

// 2. Duplicate rows of the same product are summed and blocked if combined qty > stock
{
  const stockByVariant = makeStockMap([
    [10, { name: 'Switch 1 Gang', unit: 'Pcs', stock_qty: 6 }],
  ]);

  const rFail = evaluateStockDeductions({
    requested: [
      { variant_id: 10, qty: 4 },
      { variant_id: 10, qty: 4 },
    ],
    stockByVariant,
  });
  assert.equal(rFail.ok, false, 'duplicate lines 4 + 4 > 6 must be blocked');
  assert.equal(rFail.shortfalls[0].requested, 8);
  assert.equal(rFail.shortfalls[0].shortfall, 2);

  const rPass = evaluateStockDeductions({
    requested: [
      { variant_id: 10, qty: 2 },
      { variant_id: 10, qty: 4 },
    ],
    stockByVariant,
  });
  assert.equal(rPass.ok, true, 'duplicate lines 2 + 4 == 6 must pass');
}

// 3. Wire Coil / Goj floating-point tolerance: 108 Goj of 1.0000 Coil passes; 109 Goj blocked
{
  const gojPerCoil = 108;
  const stockByVariant = makeStockMap([
    [20, { name: 'BRB 1.5 rm', unit: 'Coil', stock_qty: 1.0 }],
  ]);

  const rExact = evaluateStockDeductions({
    requested: [{ variant_id: 20, qty: 108 / gojPerCoil }],
    stockByVariant,
  });
  assert.equal(rExact.ok, true, '108 Goj of 1 Coil must pass');

  // Split 54 Goj + 54 Goj with floating representation
  const rSplit = evaluateStockDeductions({
    requested: [
      { variant_id: 20, qty: 54 / gojPerCoil },
      { variant_id: 20, qty: 54 / gojPerCoil },
    ],
    stockByVariant,
  });
  assert.equal(rSplit.ok, true, '54 + 54 Goj of 1 Coil must pass');

  const rOver = evaluateStockDeductions({
    requested: [{ variant_id: 20, qty: 109 / gojPerCoil }],
    stockByVariant,
  });
  assert.equal(rOver.ok, false, '109 Goj of 1 Coil must be blocked');
}

// 4. Edit Sale Memo credits back original qty already on the edited memo
{
  const stockByVariant = makeStockMap([
    [30, { name: 'Holder Pin', unit: 'Pcs', stock_qty: 2 }],
  ]);
  const creditBackByVariant = new Map<number, number>([[30, 5]]); // memo originally sold 5, effective avail = 2 + 5 = 7

  const rPass = evaluateStockDeductions({
    requested: [{ variant_id: 30, qty: 6 }],
    stockByVariant,
    creditBackByVariant,
  });
  assert.equal(rPass.ok, true, 'editing memo from 5 -> 6 with 2 left in stock (avail 7) must pass');

  const rFail = evaluateStockDeductions({
    requested: [{ variant_id: 30, qty: 8 }],
    stockByVariant,
    creditBackByVariant,
  });
  assert.equal(rFail.ok, false, 'editing memo from 5 -> 8 with 2 left in stock (avail 7) must be blocked');
  assert.equal(rFail.shortfalls[0].available, 7);
}

// 5. Open Cash Counter reservations reduce available stock
{
  const stockByVariant = makeStockMap([
    [40, { name: 'Tape Roll', unit: 'Pcs', stock_qty: 5 }],
  ]);
  const reservedByVariant = new Map<number, number>([[40, 3]]); // 3 already on open counter -> 2 left

  const rPass = evaluateStockDeductions({
    requested: [{ variant_id: 40, qty: 2 }],
    stockByVariant,
    reservedByVariant,
  });
  assert.equal(rPass.ok, true, 'requesting 2 with 5 stock - 3 reserved must pass');

  const rFail = evaluateStockDeductions({
    requested: [{ variant_id: 40, qty: 3 }],
    stockByVariant,
    reservedByVariant,
  });
  assert.equal(rFail.ok, false, 'requesting 3 with 5 stock - 3 reserved must be blocked');
  assert.equal(rFail.shortfalls[0].available, 2);
}

// 6. Purchase Edit reduction blocked when purchased units were already sold
{
  const stockByVariant = makeStockMap([
    [50, { name: 'MCB 32A', unit: 'Pcs', stock_qty: 3 }], // bought 10, sold 7, 3 left in stock
  ]);

  const rFail = evaluatePurchaseReduction({
    oldItems: [{ variant_id: 50, qty: 10 }],
    newItems: [{ variant_id: 50, qty: 5 }], // reducing by 5, only 3 left -> would cause -2 stock!
    stockByVariant,
  });
  assert.equal(rFail.ok, false, 'reducing purchase by 5 when only 3 left must be blocked');
  assert.equal(rFail.shortfalls[0].requested, 5);
  assert.equal(rFail.shortfalls[0].available, 3);

  const rPass = evaluatePurchaseReduction({
    oldItems: [{ variant_id: 50, qty: 10 }],
    newItems: [{ variant_id: 50, qty: 8 }], // reducing by 2, 3 left -> leaves 1 in stock
    stockByVariant,
  });
  assert.equal(rPass.ok, true, 'reducing purchase by 2 when 3 left must pass');
}

console.log('ALL 6 STOCK GUARD UNIT TEST SUITES PASSED!');
