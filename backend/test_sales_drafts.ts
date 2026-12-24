import assert from 'node:assert/strict';
import {
  computeDraftTotals,
  consolidateCashCounterItems,
  summarizeUnclosedDates,
} from './src/lib/salesDrafts.ts';

// 1. Draft totals calculation with item discount, delivery, and less commission
{
  const res = computeDraftTotals(
    [
      { variant_id: 1, qty: 2, unit_price: 500, discount_pct: 10 }, // gross 1000 - 100 = 900
      { variant_id: 2, qty: 3.5, unit_price: 16, discount_pct: 0, sell_unit: 'Goj' }, // 56.00
    ],
    50, // delivery
    6 // less
  );
  assert.equal(res.subtotal, 956);
  assert.equal(res.item_discount, 100);
  assert.equal(res.net_total, 1000);
}

// 2. Daily Cash Counter consolidation: merges identical (variant, unit, price, disc), keeps different prices/units separate
{
  const res = consolidateCashCounterItems([
    { variant_id: 10, product_label: 'LED Bulb 12W', sell_unit: 'Pcs', sell_qty: 2, sell_price: 140, discount_pct: 0 },
    { variant_id: 20, product_label: 'SQ Cable 1.5mm', sell_unit: 'Goj', sell_qty: 5, sell_price: 18, discount_pct: 0 },
    { variant_id: 10, product_label: 'LED Bulb 12W', sell_unit: 'Pcs', sell_qty: 3, sell_price: 140, discount_pct: 0 }, // merges with #1 -> 5 Pcs
    { variant_id: 10, product_label: 'LED Bulb 12W', sell_unit: 'Pcs', sell_qty: 1, sell_price: 135, discount_pct: 0 }, // different price -> separate line!
    { variant_id: 20, product_label: 'SQ Cable 1.5mm', sell_unit: 'Goj', sell_qty: 3.5, sell_price: 18, discount_pct: 0 }, // merges with #2 -> 8.5 Goj
  ]);

  assert.equal(res.original_count, 5);
  assert.equal(res.lines.length, 3);
  assert.equal(res.lines[0].sell_qty, 5);
  assert.equal(res.lines[0].line_total, 700);
  assert.equal(res.lines[0].merged_count, 2);
  assert.equal(res.lines[1].sell_qty, 8.5);
  assert.equal(res.lines[1].line_total, 153);
  assert.equal(res.lines[2].sell_qty, 1);
  assert.equal(res.lines[2].sell_price, 135);
  assert.equal(res.total_amount, 988);
}

// 3. Unclosed previous-day detection
{
  const unclosed = summarizeUnclosedDates(
    [
      { date: '2026-12-23', line_total: 140 },
      { date: '2026-12-24', line_total: 200 },
      { date: '2026-12-23', line_total: 170 },
      { date: '2026-12-22', line_total: 90 },
    ],
    '2026-12-24'
  );
  assert.equal(unclosed.length, 2);
  assert.deepEqual(unclosed[0], { date: '2026-12-22', count: 1, total: 90 });
  assert.deepEqual(unclosed[1], { date: '2026-12-23', count: 2, total: 310 });
}

console.log('ALL DRAFT MEMO & DAILY CASH COUNTER UNIT TESTS PASSED');
