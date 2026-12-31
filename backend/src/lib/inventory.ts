export interface InventoryEvent {
  type: 'opening' | 'purchase' | 'sale_return' | 'adjust_in' | 'sale' | 'purchase_return' | 'adjust_out';
  date: string; // YYYY-MM-DD (or timestamp; normalized to first 10 chars)
  id: number;
  qty: number; // Always positive magnitude
  unit_cost: number;
  is_free_gift?: boolean;
  purchase_id?: number | null;
  sale_id?: number;
  sale_item_id?: number;
  line_total?: number;
  old_cost_snapshot?: number;
  old_line_profit?: number;
}

export interface ReplayedBatch {
  purchase_id: number | null;
  batch_date: string;
  unit_cost: number;
  qty_initial: number;
  qty_remaining: number;
  is_free_gift?: boolean;
}

export interface ReplayedSaleItem {
  sale_id: number;
  sale_item_id: number;
  cost_snapshot: number;
  line_profit: number;
  old_cost_snapshot: number;
  old_line_profit: number;
  changed: boolean;
  cost_estimated: boolean;
}

export interface FifoReplayResult {
  stock_qty: number;
  cost_wac: number;
  last_purchase_cost: number | null;
  batches: ReplayedBatch[];
  sale_items: ReplayedSaleItem[];
  changed_sale_items: ReplayedSaleItem[];
  affected_sale_ids: number[];
  profit_delta: number;
  estimated_sales_count: number;
}

export interface VariantRecalcResult {
  variant_id: number;
  old_stock_qty: number;
  new_stock_qty: number;
  old_cost_wac: number;
  new_cost_wac: number;
  affected_sales_count: number;
  affected_sale_ids: number[];
  profit_delta: number;
  estimated_sales_count: number;
}

const EVENT_PRIORITY: Record<InventoryEvent['type'], number> = {
  opening: 0,
  purchase: 1,
  sale_return: 2,
  adjust_in: 3,
  sale: 4,
  purchase_return: 5,
  adjust_out: 6,
};

const round2 = (n: number) => Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;
const round6 = (n: number) => Math.round((Number(n || 0) + Number.EPSILON) * 1e6) / 1e6;
const normDate = (d: string) => String(d || '').slice(0, 10) || '1970-01-01';

let giftColsEnsured = false;
export async function ensureFreeGiftColumns(db: D1Database): Promise<void> {
  if (giftColsEnsured) return;
  try {
    const [piInfo, smInfo, sbInfo] = await Promise.all([
      db.prepare('PRAGMA table_info(purchase_items)').all<{ name: string }>(),
      db.prepare('PRAGMA table_info(stock_moves)').all<{ name: string }>(),
      db.prepare('PRAGMA table_info(stock_batches)').all<{ name: string }>(),
    ]);
    if (!piInfo.results.some((c) => c.name === 'is_free_gift')) {
      await db.prepare('ALTER TABLE purchase_items ADD COLUMN is_free_gift INTEGER NOT NULL DEFAULT 0').run();
    }
    if (!smInfo.results.some((c) => c.name === 'is_free_gift')) {
      await db.prepare('ALTER TABLE stock_moves ADD COLUMN is_free_gift INTEGER NOT NULL DEFAULT 0').run();
    }
    if (!sbInfo.results.some((c) => c.name === 'is_free_gift')) {
      await db.prepare('ALTER TABLE stock_batches ADD COLUMN is_free_gift INTEGER NOT NULL DEFAULT 0').run();
    }
    giftColsEnsured = true;
  } catch {
    giftColsEnsured = true;
  }
}

/**
 * Pure, deterministic chronological FIFO replay for a single variant.
 * Ensures historical sales always keep the FIFO batch cost available on their sale date,
 * and later price changes never corrupt earlier memos.
 */
export function replayVariantFifo(events: InventoryEvent[], fallbackCost = 0): FifoReplayResult {
  const sorted = [...events].sort((a, b) => {
    const da = normDate(a.date);
    const db = normDate(b.date);
    if (da !== db) return da.localeCompare(db);
    const pa = EVENT_PRIORITY[a.type];
    const pb = EVENT_PRIORITY[b.type];
    if (pa !== pb) return pa - pb;
    return a.id - b.id;
  });

  // Fallback for rare case where a sale was recorded before the very first paid purchase
  const hasOnlyFreeGifts =
    sorted.some((e) => Boolean(e.is_free_gift)) &&
    !sorted.some((e) => (e.type === 'purchase' || e.type === 'opening' || e.type === 'adjust_in') && !e.is_free_gift && e.unit_cost > 0);
  const firstPurchaseCost = hasOnlyFreeGifts
    ? 0
    : sorted.find((e) => (e.type === 'purchase' || e.type === 'opening') && !e.is_free_gift && e.unit_cost > 0)?.unit_cost ??
      fallbackCost;

  const batches: ReplayedBatch[] = [];
  const saleItems: ReplayedSaleItem[] = [];
  let runningStock = 0;
  let lastKnownCost = 0;
  let lastPurchaseCost: number | null = null;
  let estimatedSalesCount = 0;

  for (const ev of sorted) {
    const qty = Math.max(0, Number(ev.qty || 0));
    if (qty <= 0) continue;
    const evDate = normDate(ev.date);

    if (ev.type === 'opening' || ev.type === 'purchase' || ev.type === 'sale_return' || ev.type === 'adjust_in') {
      const isGift = Boolean(ev.is_free_gift);
      const unitCost = isGift
        ? 0
        : ev.unit_cost > 0
        ? Number(ev.unit_cost)
        : (lastKnownCost > 0 ? lastKnownCost : firstPurchaseCost);

      batches.push({
        purchase_id: ev.type === 'purchase' ? (ev.purchase_id ?? null) : null,
        batch_date: evDate,
        unit_cost: round2(unitCost),
        qty_initial: round6(qty),
        qty_remaining: round6(qty),
        is_free_gift: isGift,
      });

      runningStock = round6(runningStock + qty);
      // Never let a ৳0 Free Gift overwrite the product's normal paid purchase cost!
      if (!isGift && unitCost > 0) lastKnownCost = unitCost;
      if (ev.type === 'purchase' && !isGift) lastPurchaseCost = round2(unitCost);
    } else {
      // Stock-out: sale, purchase_return, or adjust_out
      let remaining = qty;
      let totalBatchCost = 0;
      let costEstimated = false;

      for (const b of batches) {
        if (remaining <= 1e-9) break;
        if (b.qty_remaining <= 1e-9) continue;
        const take = Math.min(remaining, b.qty_remaining);
        totalBatchCost += take * b.unit_cost;
        b.qty_remaining = round6(Math.max(0, b.qty_remaining - take));
        remaining = round6(Math.max(0, remaining - take));
      }

      if (remaining > 1e-9) {
        const estCost = lastKnownCost > 0 ? lastKnownCost : firstPurchaseCost;
        totalBatchCost += remaining * estCost;
        costEstimated = true;
      }

      runningStock = round6(runningStock - qty);

      if (ev.type === 'sale' && ev.sale_id !== undefined && ev.sale_item_id !== undefined) {
        if (costEstimated) estimatedSalesCount++;
        const costSnapshot = qty > 0 ? round2(totalBatchCost / qty) : 0;
        const lineTotal = Number(ev.line_total ?? 0);
        const lineProfit = round2(lineTotal - totalBatchCost);
        const oldCost = round2(Number(ev.old_cost_snapshot ?? 0));
        const oldProfit = round2(Number(ev.old_line_profit ?? 0));
        const changed = Math.abs(costSnapshot - oldCost) >= 0.01 || Math.abs(lineProfit - oldProfit) >= 0.01;

        saleItems.push({
          sale_id: ev.sale_id,
          sale_item_id: ev.sale_item_id,
          cost_snapshot: costSnapshot,
          line_profit: lineProfit,
          old_cost_snapshot: oldCost,
          old_line_profit: oldProfit,
          changed,
          cost_estimated: costEstimated,
        });
      }
    }
  }

  // Compute displayed cost_wac strictly from PAID batches so Free Gift units never distort the product's normal purchase rate!
  let paidRemQty = 0;
  let paidRemVal = 0;
  let hasGiftBatch = false;
  for (const b of batches) {
    if (b.is_free_gift) {
      hasGiftBatch = true;
      continue;
    }
    if (b.qty_remaining > 1e-9) {
      paidRemQty += b.qty_remaining;
      paidRemVal += b.qty_remaining * b.unit_cost;
    }
  }

  const costWac =
    paidRemQty > 1e-9
      ? round2(paidRemVal / paidRemQty)
      : lastPurchaseCost !== null
      ? round2(lastPurchaseCost)
      : lastKnownCost > 0
      ? round2(lastKnownCost)
      : hasGiftBatch
      ? 0
      : round2(fallbackCost);

  const changedSaleItems = saleItems.filter((s) => s.changed);
  const affectedSaleIds = Array.from(new Set(changedSaleItems.map((s) => s.sale_id)));
  const profitDelta = round2(
    changedSaleItems.reduce((sum, s) => sum + (s.line_profit - s.old_line_profit), 0)
  );

  return {
    stock_qty: round6(runningStock),
    cost_wac: costWac,
    last_purchase_cost: lastPurchaseCost,
    batches,
    sale_items: saleItems,
    changed_sale_items: changedSaleItems,
    affected_sale_ids: affectedSaleIds,
    profit_delta: profitDelta,
    estimated_sales_count: estimatedSalesCount,
  };
}

/**
 * Replays all chronological inventory events for a single variant and updates:
 * - stock_batches (exact FIFO layers & qty_remaining)
 * - sale_items (cost_snapshot & line_profit where changed)
 * - sales (total_profit for affected sales)
 * - variants (stock_qty, cost_wac, last_purchase_cost)
 */
export async function recalculateVariantInventory(
  db: D1Database,
  variantId: number,
  options?: { dryRun?: boolean }
): Promise<VariantRecalcResult> {
  await ensureFreeGiftColumns(db);
  const dryRun = Boolean(options?.dryRun);

  const variant = await db
    .prepare('SELECT id, stock_qty, cost_wac, last_purchase_cost FROM variants WHERE id = ?')
    .bind(variantId)
    .first<{ id: number; stock_qty: number; cost_wac: number; last_purchase_cost: number }>();

  if (!variant) {
    return {
      variant_id: variantId,
      old_stock_qty: 0,
      new_stock_qty: 0,
      old_cost_wac: 0,
      new_cost_wac: 0,
      affected_sales_count: 0,
      affected_sale_ids: [],
      profit_delta: 0,
      estimated_sales_count: 0,
    };
  }

  const events: InventoryEvent[] = [];

  // 1. Opening & manual adjustments from stock_moves
  const { results: moves } = await db
    .prepare(
      `SELECT id, date, type, qty_delta, unit_cost, COALESCE(is_free_gift, 0) as is_free_gift
       FROM stock_moves
       WHERE variant_id = ? AND type IN ('opening', 'adjust')
       ORDER BY id ASC`
    )
    .bind(variantId)
    .all<{ id: number; date: string; type: string; qty_delta: number; unit_cost: number; is_free_gift: number }>();

  for (const m of moves) {
    const delta = Number(m.qty_delta || 0);
    if (Math.abs(delta) < 1e-9) continue;
    const isGift = Number(m.is_free_gift || 0) === 1;
    if (m.type === 'opening' && delta > 0) {
      events.push({
        type: 'opening',
        date: m.date,
        id: m.id,
        qty: delta,
        unit_cost: isGift ? 0 : Number(m.unit_cost || 0),
        is_free_gift: isGift,
      });
    } else if (delta > 0) {
      events.push({
        type: 'adjust_in',
        date: m.date,
        id: m.id,
        qty: delta,
        unit_cost: isGift ? 0 : Number(m.unit_cost || 0),
        is_free_gift: isGift,
      });
    } else {
      events.push({
        type: 'adjust_out',
        date: m.date,
        id: m.id,
        qty: Math.abs(delta),
        unit_cost: Number(m.unit_cost || 0),
      });
    }
  }

  // 2. Purchases
  const { results: purchases } = await db
    .prepare(
      `SELECT pi.id, pi.purchase_id, p.date, pi.qty, pi.exact_unit_cost, COALESCE(pi.is_free_gift, 0) as is_free_gift
       FROM purchase_items pi
       JOIN purchases p ON p.id = pi.purchase_id
       WHERE pi.variant_id = ?
       ORDER BY p.date ASC, pi.id ASC`
    )
    .bind(variantId)
    .all<{ id: number; purchase_id: number; date: string; qty: number; exact_unit_cost: number; is_free_gift: number }>();

  for (const p of purchases) {
    const isGift = Number(p.is_free_gift || 0) === 1;
    events.push({
      type: 'purchase',
      date: p.date,
      id: p.id,
      qty: Number(p.qty || 0),
      unit_cost: isGift ? 0 : Number(p.exact_unit_cost || 0),
      is_free_gift: isGift,
      purchase_id: p.purchase_id,
    });
  }

  // 3. Sales
  const { results: sales } = await db
    .prepare(
      `SELECT si.id as sale_item_id, si.sale_id, s.date, si.qty, si.line_total, si.cost_snapshot, si.line_profit
       FROM sale_items si
       JOIN sales s ON s.id = si.sale_id
       WHERE si.variant_id = ?
       ORDER BY s.date ASC, si.id ASC`
    )
    .bind(variantId)
    .all<{
      sale_item_id: number;
      sale_id: number;
      date: string;
      qty: number;
      line_total: number;
      cost_snapshot: number;
      line_profit: number;
    }>();

  for (const s of sales) {
    events.push({
      type: 'sale',
      date: s.date,
      id: s.sale_item_id,
      qty: Number(s.qty || 0),
      unit_cost: 0,
      sale_id: s.sale_id,
      sale_item_id: s.sale_item_id,
      line_total: Number(s.line_total || 0),
      old_cost_snapshot: Number(s.cost_snapshot || 0),
      old_line_profit: Number(s.line_profit || 0),
    });
  }

  // 4. Returns (sale_return adds stock back; purchase_return deducts stock)
  try {
    const { results: rets } = await db
      .prepare(
        `SELECT id, date, return_type, qty, unit_price
         FROM returns
         WHERE variant_id = ?
         ORDER BY date ASC, id ASC`
      )
      .bind(variantId)
      .all<{ id: number; date: string; return_type: string; qty: number; unit_price: number }>();

    for (const r of rets) {
      events.push({
        type: r.return_type === 'purchase_return' ? 'purchase_return' : 'sale_return',
        date: r.date,
        id: r.id,
        qty: Number(r.qty || 0),
        // Sale returns MUST re-enter FIFO inventory at historical purchase cost (lastKnownCost),
        // NEVER at customer selling price (r.unit_price), which would inflate inventory value and hide resale profit.
        unit_cost: r.return_type === 'sale_return' ? 0 : Number(r.unit_price || 0),
      });
    }
  } catch {
    // returns table may not exist on legacy databases
  }

  const fallbackCost = Number(variant.cost_wac || variant.last_purchase_cost || 0);
  const replay = replayVariantFifo(events, fallbackCost);

  if (!dryRun) {
    const stmts: D1PreparedStatement[] = [];

    // Rebuild stock_batches for this variant cleanly
    stmts.push(db.prepare('DELETE FROM stock_batches WHERE variant_id = ?').bind(variantId));
    for (const b of replay.batches) {
      // Keep all purchase batches plus any non-purchase/gift batch that still has remaining qty
      if (b.purchase_id !== null || b.qty_remaining > 1e-9) {
        stmts.push(
          db
            .prepare(
              'INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date, is_free_gift) VALUES (?, ?, ?, ?, ?, ?, ?)'
            )
            .bind(variantId, b.purchase_id, b.unit_cost, b.qty_initial, b.qty_remaining, b.batch_date, b.is_free_gift ? 1 : 0)
        );
      }
    }

    // Update only changed sale_items
    for (const item of replay.changed_sale_items) {
      stmts.push(
        db
          .prepare('UPDATE sale_items SET cost_snapshot = ?, line_profit = ? WHERE id = ?')
          .bind(item.cost_snapshot, item.line_profit, item.sale_item_id)
      );
    }

    // Recompute sales.total_profit only for affected sales
    for (const saleId of replay.affected_sale_ids) {
      stmts.push(
        db
          .prepare(
            `UPDATE sales
             SET total_profit = ROUND(COALESCE((SELECT SUM(line_profit) FROM sale_items WHERE sale_id = sales.id), 0) - less_commission, 2)
             WHERE id = ?`
          )
          .bind(saleId)
      );
    }

    // Update variant stock_qty, cost_wac, and last_purchase_cost
    const nextLastPurCost =
      replay.last_purchase_cost !== null ? replay.last_purchase_cost : Number(variant.last_purchase_cost || 0);
    stmts.push(
      db
        .prepare('UPDATE variants SET stock_qty = ?, cost_wac = ?, last_purchase_cost = ? WHERE id = ?')
        .bind(replay.stock_qty, replay.cost_wac, nextLastPurCost, variantId)
    );

    // Execute in chunks of 100
    for (let i = 0; i < stmts.length; i += 100) {
      await db.batch(stmts.slice(i, i + 100));
    }
  }

  return {
    variant_id: variantId,
    old_stock_qty: Number(variant.stock_qty || 0),
    new_stock_qty: replay.stock_qty,
    old_cost_wac: Number(variant.cost_wac || 0),
    new_cost_wac: replay.cost_wac,
    affected_sales_count: replay.affected_sale_ids.length,
    affected_sale_ids: replay.affected_sale_ids,
    profit_delta: replay.profit_delta,
    estimated_sales_count: replay.estimated_sales_count,
  };
}

/**
 * Recalculates a set of variants and aggregates the downstream sales impact summary.
 */
export async function recalculateVariants(
  db: D1Database,
  variantIds: Iterable<number>,
  options?: { dryRun?: boolean }
): Promise<{
  variants_recalculated: number;
  affected_sales_count: number;
  affected_sale_ids: number[];
  profit_delta: number;
  estimated_sales_count: number;
  details: VariantRecalcResult[];
}> {
  const uniqueIds = Array.from(new Set(Array.from(variantIds).map(Number).filter((n) => n > 0)));
  const details: VariantRecalcResult[] = [];
  const allAffectedSales = new Set<number>();
  let totalProfitDelta = 0;
  let totalEstimated = 0;

  for (const vid of uniqueIds) {
    const res = await recalculateVariantInventory(db, vid, options);
    details.push(res);
    for (const sid of res.affected_sale_ids) allAffectedSales.add(sid);
    totalProfitDelta += res.profit_delta;
    totalEstimated += res.estimated_sales_count;
  }

  return {
    variants_recalculated: uniqueIds.length,
    affected_sales_count: allAffectedSales.size,
    affected_sale_ids: Array.from(allAffectedSales),
    profit_delta: round2(totalProfitDelta),
    estimated_sales_count: totalEstimated,
    details,
  };
}

/**
 * Bulk chronological FIFO reconciliation across ALL variants in ~5 SELECT queries
 * plus batched writes (avoids N+1 queries and stays well within Cloudflare Workers
 * subrequest & CPU limits even for thousands of variants).
 */
export async function recalculateAllInventory(
  db: D1Database,
  options?: { dryRun?: boolean }
): Promise<{
  variants_recalculated: number;
  affected_sales_count: number;
  affected_sale_ids: number[];
  profit_delta: number;
  estimated_sales_count: number;
  details: VariantRecalcResult[];
}> {
  await ensureFreeGiftColumns(db);
  const dryRun = Boolean(options?.dryRun);

  const [variantsRes, movesRes, purchasesRes, salesRes] = await Promise.all([
    db.prepare('SELECT id, stock_qty, cost_wac, last_purchase_cost FROM variants ORDER BY id ASC').all<{
      id: number;
      stock_qty: number;
      cost_wac: number;
      last_purchase_cost: number;
    }>(),
    db
      .prepare(
        `SELECT id, variant_id, date, type, qty_delta, unit_cost, COALESCE(is_free_gift, 0) as is_free_gift
         FROM stock_moves
         WHERE type IN ('opening', 'adjust')
         ORDER BY id ASC`
      )
      .all<{ id: number; variant_id: number; date: string; type: string; qty_delta: number; unit_cost: number; is_free_gift: number }>(),
    db
      .prepare(
        `SELECT pi.id, pi.variant_id, pi.purchase_id, p.date, pi.qty, pi.exact_unit_cost, COALESCE(pi.is_free_gift, 0) as is_free_gift
         FROM purchase_items pi
         JOIN purchases p ON p.id = pi.purchase_id
         ORDER BY p.date ASC, pi.id ASC`
      )
      .all<{ id: number; variant_id: number; purchase_id: number; date: string; qty: number; exact_unit_cost: number; is_free_gift: number }>(),
    db
      .prepare(
        `SELECT si.id as sale_item_id, si.variant_id, si.sale_id, s.date, si.qty, si.line_total, si.cost_snapshot, si.line_profit
         FROM sale_items si
         JOIN sales s ON s.id = si.sale_id
         ORDER BY s.date ASC, si.id ASC`
      )
      .all<{
        sale_item_id: number;
        variant_id: number;
        sale_id: number;
        date: string;
        qty: number;
        line_total: number;
        cost_snapshot: number;
        line_profit: number;
      }>(),
  ]);

  let returnRows: Array<{ id: number; variant_id: number; date: string; return_type: string; qty: number; unit_price: number }> = [];
  try {
    const r = await db
      .prepare('SELECT id, variant_id, date, return_type, qty, unit_price FROM returns ORDER BY date ASC, id ASC')
      .all<{ id: number; variant_id: number; date: string; return_type: string; qty: number; unit_price: number }>();
    returnRows = r.results;
  } catch {
    // returns table may not exist on legacy DB
  }

  const eventsByVariant = new Map<number, InventoryEvent[]>();
  const pushEvent = (vid: number, ev: InventoryEvent) => {
    let arr = eventsByVariant.get(vid);
    if (!arr) {
      arr = [];
      eventsByVariant.set(vid, arr);
    }
    arr.push(ev);
  };

  for (const m of movesRes.results) {
    const delta = Number(m.qty_delta || 0);
    if (Math.abs(delta) < 1e-9) continue;
    const isGift = Number(m.is_free_gift || 0) === 1;
    if (m.type === 'opening' && delta > 0) {
      pushEvent(m.variant_id, { type: 'opening', date: m.date, id: m.id, qty: delta, unit_cost: isGift ? 0 : Number(m.unit_cost || 0), is_free_gift: isGift });
    } else if (delta > 0) {
      pushEvent(m.variant_id, { type: 'adjust_in', date: m.date, id: m.id, qty: delta, unit_cost: isGift ? 0 : Number(m.unit_cost || 0), is_free_gift: isGift });
    } else {
      pushEvent(m.variant_id, { type: 'adjust_out', date: m.date, id: m.id, qty: Math.abs(delta), unit_cost: Number(m.unit_cost || 0) });
    }
  }

  for (const p of purchasesRes.results) {
    const isGift = Number(p.is_free_gift || 0) === 1;
    pushEvent(p.variant_id, {
      type: 'purchase',
      date: p.date,
      id: p.id,
      qty: Number(p.qty || 0),
      unit_cost: isGift ? 0 : Number(p.exact_unit_cost || 0),
      is_free_gift: isGift,
      purchase_id: p.purchase_id,
    });
  }

  for (const s of salesRes.results) {
    pushEvent(s.variant_id, {
      type: 'sale',
      date: s.date,
      id: s.sale_item_id,
      qty: Number(s.qty || 0),
      unit_cost: 0,
      sale_id: s.sale_id,
      sale_item_id: s.sale_item_id,
      line_total: Number(s.line_total || 0),
      old_cost_snapshot: Number(s.cost_snapshot || 0),
      old_line_profit: Number(s.line_profit || 0),
    });
  }

  for (const r of returnRows) {
    pushEvent(r.variant_id, {
      type: r.return_type === 'purchase_return' ? 'purchase_return' : 'sale_return',
      date: r.date,
      id: r.id,
      qty: Number(r.qty || 0),
      // Sale returns must re-enter FIFO inventory at historical purchase cost (0 -> lastKnownCost), never at selling price
      unit_cost: r.return_type === 'sale_return' ? 0 : Number(r.unit_price || 0),
    });
  }

  const details: VariantRecalcResult[] = [];
  const allAffectedSales = new Set<number>();
  let totalProfitDelta = 0;
  let totalEstimated = 0;
  const stmts: D1PreparedStatement[] = [];

  if (!dryRun) {
    stmts.push(db.prepare('DELETE FROM stock_batches'));
  }

  for (const v of variantsRes.results) {
    const events = eventsByVariant.get(v.id) || [];
    const fallbackCost = Number(v.cost_wac || v.last_purchase_cost || 0);
    const replay = replayVariantFifo(events, fallbackCost);

    const oldStock = Number(v.stock_qty || 0);
    const oldWac = Number(v.cost_wac || 0);
    const nextLastPurCost =
      replay.last_purchase_cost !== null ? replay.last_purchase_cost : Number(v.last_purchase_cost || 0);

    details.push({
      variant_id: v.id,
      old_stock_qty: oldStock,
      new_stock_qty: replay.stock_qty,
      old_cost_wac: oldWac,
      new_cost_wac: replay.cost_wac,
      affected_sales_count: replay.affected_sale_ids.length,
      affected_sale_ids: replay.affected_sale_ids,
      profit_delta: replay.profit_delta,
      estimated_sales_count: replay.estimated_sales_count,
    });

    for (const sid of replay.affected_sale_ids) allAffectedSales.add(sid);
    totalProfitDelta += replay.profit_delta;
    totalEstimated += replay.estimated_sales_count;

    if (!dryRun) {
      for (const b of replay.batches) {
        if (b.purchase_id !== null || b.qty_remaining > 1e-9) {
          stmts.push(
            db
              .prepare(
                'INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date, is_free_gift) VALUES (?, ?, ?, ?, ?, ?, ?)'
              )
              .bind(v.id, b.purchase_id, b.unit_cost, b.qty_initial, b.qty_remaining, b.batch_date, b.is_free_gift ? 1 : 0)
          );
        }
      }

      for (const item of replay.changed_sale_items) {
        stmts.push(
          db
            .prepare('UPDATE sale_items SET cost_snapshot = ?, line_profit = ? WHERE id = ?')
            .bind(item.cost_snapshot, item.line_profit, item.sale_item_id)
        );
      }

      if (
        Math.abs(replay.stock_qty - oldStock) >= 1e-6 ||
        Math.abs(replay.cost_wac - oldWac) >= 0.01 ||
        Math.abs(nextLastPurCost - Number(v.last_purchase_cost || 0)) >= 0.01
      ) {
        stmts.push(
          db
            .prepare('UPDATE variants SET stock_qty = ?, cost_wac = ?, last_purchase_cost = ? WHERE id = ?')
            .bind(replay.stock_qty, replay.cost_wac, nextLastPurCost, v.id)
        );
      }
    }
  }

  if (!dryRun) {
    for (const saleId of allAffectedSales) {
      stmts.push(
        db
          .prepare(
            `UPDATE sales
             SET total_profit = ROUND(COALESCE((SELECT SUM(line_profit) FROM sale_items WHERE sale_id = sales.id), 0) - less_commission, 2)
             WHERE id = ?`
          )
          .bind(saleId)
      );
    }

    for (let i = 0; i < stmts.length; i += 100) {
      await db.batch(stmts.slice(i, i + 100));
    }
  }

  return {
    variants_recalculated: variantsRes.results.length,
    affected_sales_count: allAffectedSales.size,
    affected_sale_ids: Array.from(allAffectedSales),
    profit_delta: round2(totalProfitDelta),
    estimated_sales_count: totalEstimated,
    details,
  };
}
