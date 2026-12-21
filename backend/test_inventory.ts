import assert from 'node:assert/strict';
import { replayVariantFifo, type InventoryEvent } from './src/lib/inventory.ts';

// Scenario 1: Editing a LATER purchase (Jun @ 1250) MUST NOT change an EARLIER sale (Jan @ 950)
{
  const events: InventoryEvent[] = [
    { type: 'purchase', date: '2026-01-05', id: 1, purchase_id: 1, qty: 10, unit_cost: 950 },
    { type: 'sale', date: '2026-01-10', id: 1, sale_id: 1, sale_item_id: 1, qty: 10, line_total: 10500, old_cost_snapshot: 950, old_line_profit: 1000 },
    // Jun purchase edited from 1200 -> 1250
    { type: 'purchase', date: '2026-06-01', id: 2, purchase_id: 2, qty: 10, unit_cost: 1250 },
    { type: 'sale', date: '2026-06-05', id: 2, sale_id: 2, sale_item_id: 2, qty: 5, line_total: 6500, old_cost_snapshot: 1200, old_line_profit: 500 },
  ];

  const res = replayVariantFifo(events);
  const janSale = res.sale_items.find((s) => s.sale_id === 1)!;
  const junSale = res.sale_items.find((s) => s.sale_id === 2)!;

  assert.equal(janSale.cost_snapshot, 950, 'Jan sale cost must stay 950');
  assert.equal(janSale.line_profit, 1000, 'Jan sale profit must stay 1000');
  assert.equal(janSale.changed, false, 'Jan sale must not be marked changed');

  assert.equal(junSale.cost_snapshot, 1250, 'Jun sale cost must update to 1250');
  assert.equal(junSale.line_profit, 250, 'Jun sale profit must update to 250');
  assert.equal(junSale.changed, true);

  assert.deepEqual(res.affected_sale_ids, [2]);
  assert.equal(res.profit_delta, -250);
  assert.equal(res.stock_qty, 5);
  assert.equal(res.cost_wac, 1250);
}

// Scenario 2: Editing an EARLIER purchase (Jan 950 -> 970) updates ONLY Jan sale, leaving Jun sale at 1200
{
  const events: InventoryEvent[] = [
    { type: 'purchase', date: '2026-01-05', id: 1, purchase_id: 1, qty: 10, unit_cost: 970 },
    { type: 'sale', date: '2026-01-10', id: 1, sale_id: 1, sale_item_id: 1, qty: 10, line_total: 10500, old_cost_snapshot: 950, old_line_profit: 1000 },
    { type: 'purchase', date: '2026-06-01', id: 2, purchase_id: 2, qty: 10, unit_cost: 1200 },
    { type: 'sale', date: '2026-06-05', id: 2, sale_id: 2, sale_item_id: 2, qty: 5, line_total: 6500, old_cost_snapshot: 1200, old_line_profit: 500 },
  ];

  const res = replayVariantFifo(events);
  const janSale = res.sale_items.find((s) => s.sale_id === 1)!;
  const junSale = res.sale_items.find((s) => s.sale_id === 2)!;

  assert.equal(janSale.cost_snapshot, 970);
  assert.equal(janSale.line_profit, 800);
  assert.equal(junSale.cost_snapshot, 1200);
  assert.equal(junSale.line_profit, 500);
  assert.deepEqual(res.affected_sale_ids, [1]);
  assert.equal(res.profit_delta, -200);
}

// Scenario 3: Editing an OLD Jan sale in June (changing qty from 4 -> 6) uses Jan batch (950), NOT June batch (1200),
// and a split-batch sale in June blends remaining Jan stock + June stock accurately!
{
  const events: InventoryEvent[] = [
    { type: 'purchase', date: '2026-01-05', id: 1, purchase_id: 1, qty: 10, unit_cost: 950 },
    { type: 'sale', date: '2026-01-10', id: 1, sale_id: 1, sale_item_id: 1, qty: 6, line_total: 6300, old_cost_snapshot: 1200, old_line_profit: -900 },
    { type: 'purchase', date: '2026-06-01', id: 2, purchase_id: 2, qty: 10, unit_cost: 1200 },
    // Jun sale buys 6 units: 4 from Jan batch @ 950 + 2 from Jun batch @ 1200 => total cost = 3800 + 2400 = 6200
    { type: 'sale', date: '2026-06-05', id: 2, sale_id: 2, sale_item_id: 2, qty: 6, line_total: 7800, old_cost_snapshot: 1200, old_line_profit: 600 },
  ];

  const res = replayVariantFifo(events);
  const janSale = res.sale_items.find((s) => s.sale_id === 1)!;
  const junSale = res.sale_items.find((s) => s.sale_id === 2)!;

  assert.equal(janSale.cost_snapshot, 950, 'Edited Jan sale must use Jan FIFO batch 950');
  assert.equal(janSale.line_profit, 600);
  assert.equal(junSale.cost_snapshot, 1033.33, 'Jun sale blends 4@950 + 2@1200');
  assert.equal(junSale.line_profit, 1600);
  assert.equal(res.stock_qty, 8);
  assert.equal(res.cost_wac, 1200);
}

// Scenario 4: Same-day sale entered before same-day purchase still gets same-day purchase cost
{
  const events: InventoryEvent[] = [
    { type: 'sale', date: '2026-12-21', id: 10, sale_id: 10, sale_item_id: 10, qty: 2, line_total: 2400, old_cost_snapshot: 0, old_line_profit: 2400 },
    { type: 'purchase', date: '2026-12-21', id: 20, purchase_id: 20, qty: 5, unit_cost: 1000 },
  ];

  const res = replayVariantFifo(events);
  const sale = res.sale_items[0];
  assert.equal(sale.cost_snapshot, 1000);
  assert.equal(sale.line_profit, 400);
  assert.equal(sale.cost_estimated, false);
  assert.equal(res.stock_qty, 3);
  assert.equal(res.cost_wac, 1000);
}

// Scenario 5: Fractional cable units (e.g., Goj -> Coil) stay precise
{
  const events: InventoryEvent[] = [
    { type: 'purchase', date: '2026-12-01', id: 1, purchase_id: 1, qty: 2, unit_cost: 2250 },
    { type: 'sale', date: '2026-12-02', id: 1, sale_id: 1, sale_item_id: 1, qty: 0.5, line_total: 1300, old_cost_snapshot: 2250, old_line_profit: 175 },
  ];

  const res = replayVariantFifo(events);
  assert.equal(res.stock_qty, 1.5);
  assert.equal(res.cost_wac, 2250);
  assert.equal(res.sale_items[0].line_profit, 175);
}

console.log('ALL FIFO INVENTORY ENGINE TESTS PASSED');
