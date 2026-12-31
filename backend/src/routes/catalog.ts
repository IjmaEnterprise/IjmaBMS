import { Hono } from 'hono';
import { authMiddleware, requireAnyPerm, requirePerm } from '../middleware/auth';
import { hasPerm } from '../lib/permissions';
import { ensureFreeGiftColumns, recalculateVariants } from '../lib/inventory';
import { assertPeriodOpen } from '../lib/journal';
import { assertStockAvailable, StockShortageError } from '../lib/stockGuard';
import { getGojPerCoil, parseReturnUnitTag, toDisplaySaleItem } from '../lib/units';
import type { AppVariables, Env } from '../types';

const catalog = new Hono<{ Bindings: Env; Variables: AppVariables }>();
catalog.use('*', authMiddleware);

let purSplitColsChecked = false;
async function ensurePurchaseDiscountSplitCols(db: D1Database) {
  if (purSplitColsChecked) return;
  try {
    const info = await db.prepare('PRAGMA table_info(purchase_items)').all<{ name: string }>();
    const cols = new Set(info.results.map((r) => r.name));
    if (!cols.has('basic_pct')) await db.prepare('ALTER TABLE purchase_items ADD COLUMN basic_pct REAL').run();
    if (!cols.has('spec1_pct')) await db.prepare('ALTER TABLE purchase_items ADD COLUMN spec1_pct REAL').run();
    if (!cols.has('spec2_pct')) await db.prepare('ALTER TABLE purchase_items ADD COLUMN spec2_pct REAL').run();
    purSplitColsChecked = true;
  } catch {
    purSplitColsChecked = true;
  }
}

// --- Main Categories ---
catalog.get('/main-categories', async (c) => {
  const { results } = await c.env.DB.prepare('SELECT * FROM main_categories ORDER BY id ASC').all();
  return c.json({ items: results });
});

catalog.post('/main-categories', requireAnyPerm('page_products', 'tab_settings_catalog'), async (c) => {
  const { name_en, name_bn } = await c.req.json<{ name_en: string; name_bn?: string }>();
  if (!name_en) return c.json({ error: 'name_en required' }, 400);
  const res = await c.env.DB.prepare('INSERT INTO main_categories (name_en, name_bn) VALUES (?, ?)')
    .bind(name_en.trim(), (name_bn ?? '').trim())
    .run();
  return c.json({ id: res.meta.last_row_id }, 201);
});

catalog.patch('/main-categories/:id', requireAnyPerm('page_products', 'tab_settings_catalog'), async (c) => {
  const id = Number(c.req.param('id'));
  const b = await c.req.json<{ name_en?: string; name_bn?: string }>();
  await c.env.DB.prepare('UPDATE main_categories SET name_en = COALESCE(?, name_en), name_bn = COALESCE(?, name_bn) WHERE id = ?')
    .bind(b.name_en?.trim() ?? null, b.name_bn?.trim() ?? null, id)
    .run();
  return c.json({ ok: true });
});

// --- Sub Categories ---
catalog.get('/sub-categories', async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT s.*, m.name_en as main_name_en, m.name_bn as main_name_bn
     FROM sub_categories s
     JOIN main_categories m ON m.id = s.main_category_id
     ORDER BY s.id ASC`
  ).all();
  return c.json({ items: results });
});

catalog.post('/sub-categories', requireAnyPerm('page_products', 'tab_settings_catalog'), async (c) => {
  const { main_category_id, name_en, name_bn } = await c.req.json<{
    main_category_id: number;
    name_en: string;
    name_bn?: string;
  }>();
  if (!main_category_id || !name_en) return c.json({ error: 'main_category_id and name_en required' }, 400);
  const res = await c.env.DB.prepare(
    'INSERT INTO sub_categories (main_category_id, name_en, name_bn) VALUES (?, ?, ?)'
  )
    .bind(main_category_id, name_en.trim(), (name_bn ?? '').trim())
    .run();
  return c.json({ id: res.meta.last_row_id }, 201);
});

catalog.patch('/sub-categories/:id', requireAnyPerm('page_products', 'tab_settings_catalog'), async (c) => {
  const id = Number(c.req.param('id'));
  const b = await c.req.json<{ name_en?: string; name_bn?: string; main_category_id?: number }>();
  await c.env.DB.prepare(
    'UPDATE sub_categories SET name_en = COALESCE(?, name_en), name_bn = COALESCE(?, name_bn), main_category_id = COALESCE(?, main_category_id) WHERE id = ?'
  )
    .bind(b.name_en?.trim() ?? null, b.name_bn?.trim() ?? null, b.main_category_id ?? null, id)
    .run();
  return c.json({ ok: true });
});

// --- Brands ---
catalog.get('/brands', async (c) => {
  const { results } = await c.env.DB.prepare('SELECT * FROM brands ORDER BY id ASC').all();
  return c.json({ items: results });
});

catalog.post('/brands', requireAnyPerm('page_products', 'tab_settings_catalog', 'page_purchases'), async (c) => {
  const { name_en, name_bn, note } = await c.req.json<{
    name_en: string;
    name_bn?: string;
    note?: string;
  }>();
  if (!name_en) return c.json({ error: 'name_en required' }, 400);
  const res = await c.env.DB.prepare('INSERT INTO brands (name_en, name_bn, note) VALUES (?, ?, ?)')
    .bind(name_en.trim(), (name_bn ?? '').trim(), (note ?? '').trim())
    .run();
  return c.json({ id: res.meta.last_row_id }, 201);
});

catalog.patch('/brands/:id', requireAnyPerm('page_products', 'tab_settings_catalog'), async (c) => {
  const id = Number(c.req.param('id'));
  const { name_en, name_bn, note } = await c.req.json<{
    name_en?: string;
    name_bn?: string;
    note?: string;
  }>();
  await c.env.DB.prepare(
    `UPDATE brands
     SET name_en = COALESCE(?, name_en),
         name_bn = COALESCE(?, name_bn),
         note = COALESCE(?, note)
     WHERE id = ?`
  )
    .bind(name_en?.trim() ?? null, name_bn?.trim() ?? null, note?.trim() ?? null, id)
    .run();
  return c.json({ ok: true });
});

catalog.delete('/brands/:id', requireAnyPerm('tab_settings_catalog', 'edit_delete_records'), async (c) => {
  const id = Number(c.req.param('id'));
  await c.env.DB.prepare('UPDATE products SET brand_id = NULL WHERE brand_id = ?').bind(id).run();
  await c.env.DB.prepare('DELETE FROM brands WHERE id = ?').bind(id).run();
  return c.json({ ok: true });
});

// --- Discount Groups ---
catalog.get('/discount-groups', async (c) => {
  const { results } = await c.env.DB.prepare('SELECT * FROM discount_groups ORDER BY id ASC').all();
  return c.json({ items: results });
});

catalog.post('/discount-groups', requireAnyPerm('tab_settings_catalog', 'page_purchases'), async (c) => {
  const { name, percent, spec1_pct, spec2_pct } = await c.req.json<{
    name: string;
    percent: number;
    spec1_pct?: number;
    spec2_pct?: number;
  }>();
  if (!name) return c.json({ error: 'name required' }, 400);
  const res = await c.env.DB.prepare(
    'INSERT INTO discount_groups (name, percent, spec1_pct, spec2_pct) VALUES (?, ?, ?, ?)'
  )
    .bind(name.trim(), Number(percent ?? 0), Number(spec1_pct ?? 0), Number(spec2_pct ?? 0))
    .run();
  return c.json({ id: res.meta.last_row_id }, 201);
});

catalog.patch('/discount-groups/:id', requireAnyPerm('tab_settings_catalog', 'page_purchases'), async (c) => {
  const id = Number(c.req.param('id'));
  const user = c.get('user');
  const { name, percent, spec1_pct, spec2_pct, is_active } = await c.req.json<{
    name?: string;
    percent?: number;
    spec1_pct?: number;
    spec2_pct?: number;
    is_active?: number;
  }>();

  const old = await c.env.DB.prepare('SELECT * FROM discount_groups WHERE id = ?').bind(id).first<{
    name: string;
    percent: number;
  }>();
  if (!old) return c.json({ error: 'Not found' }, 404);

  await c.env.DB.prepare(
    `UPDATE discount_groups
     SET name = COALESCE(?, name),
         percent = COALESCE(?, percent),
         spec1_pct = COALESCE(?, spec1_pct),
         spec2_pct = COALESCE(?, spec2_pct),
         is_active = COALESCE(?, is_active),
         updated_at = datetime('now')
     WHERE id = ?`
  )
    .bind(name ?? null, percent ?? null, spec1_pct ?? null, spec2_pct ?? null, is_active ?? null, id)
    .run();

  if (percent !== undefined && percent !== old.percent) {
    await c.env.DB.prepare(
      'INSERT INTO audit_log (user_id, action, table_name, row_id, details) VALUES (?, ?, ?, ?, ?)'
    )
      .bind(user.id, 'update_percent', 'discount_groups', id, `${old.percent}% -> ${percent}%`)
      .run();
  }

  return c.json({ ok: true });
});

// --- Products & Variants ---
catalog.get('/variants', async (c) => {
  await ensureFreeGiftColumns(c.env.DB);
  const user = c.get('user');
  const hideCost = !hasPerm(user, 'view_cost');
  const includeArchived = c.req.query('include_archived') === '1';

  const { results } = await c.env.DB.prepare(
    `SELECT v.id, v.product_id, v.name_en as variant_en, v.name_bn as variant_bn,
            v.sku, v.unit, v.cost_wac, v.last_purchase_cost, v.sale_price,
            v.reorder_qty, v.stock_qty, v.is_active,
            p.name_en as product_en, p.name_bn as product_bn, p.sub_category_id,
            p.brand_id, p.discount_group_id,
            sc.name_en as sub_category_en, sc.main_category_id,
            mc.name_en as main_category_en,
            b.name_en as brand_en,
            dg.name as discount_group_name, dg.percent as discount_pct,
            dg.spec1_pct as discount_spec1_pct, dg.spec2_pct as discount_spec2_pct
     FROM variants v
     JOIN products p ON p.id = v.product_id
     JOIN sub_categories sc ON sc.id = p.sub_category_id
     JOIN main_categories mc ON mc.id = sc.main_category_id
     LEFT JOIN brands b ON b.id = p.brand_id
     LEFT JOIN discount_groups dg ON dg.id = p.discount_group_id
     ${includeArchived ? '' : 'WHERE v.is_active = 1'}
     ORDER BY p.id DESC, v.id ASC`
  ).all<Record<string, unknown>>();

  if (!hideCost) {
    await ensurePurchaseDiscountSplitCols(c.env.DB);
  }

  const [batchesRes, lastPurRes, purHist, saleHist, retHist, ctrHist, moveHist, batchHist] = await Promise.all([
    c.env.DB.prepare(
      'SELECT variant_id, unit_cost, qty_remaining, batch_date, COALESCE(is_free_gift, 0) as is_free_gift FROM stock_batches WHERE qty_remaining > 0 ORDER BY id ASC'
    ).all<{ variant_id: number; unit_cost: number; qty_remaining: number; batch_date: string; is_free_gift: number }>(),
    !hideCost
      ? c.env.DB.prepare(
          `SELECT pi.variant_id, pi.unit_price, pi.discount_pct, pi.basic_pct, pi.spec1_pct, pi.spec2_pct, pi.exact_unit_cost
           FROM purchase_items pi
           JOIN purchases p ON p.id = pi.purchase_id
           WHERE COALESCE(pi.is_free_gift, 0) = 0
           ORDER BY p.date DESC, p.id DESC, pi.id DESC`
        ).all<{
          variant_id: number;
          unit_price: number;
          discount_pct: number;
          basic_pct: number | null;
          spec1_pct: number | null;
          spec2_pct: number | null;
          exact_unit_cost: number;
        }>()
      : Promise.resolve({
          results: [] as Array<{
            variant_id: number;
            unit_price: number;
            discount_pct: number;
            basic_pct: number | null;
            spec1_pct: number | null;
            spec2_pct: number | null;
            exact_unit_cost: number;
          }>,
        }),
    includeArchived
      ? c.env.DB.prepare('SELECT variant_id, COUNT(*) as cnt FROM purchase_items GROUP BY variant_id').all<{ variant_id: number; cnt: number }>()
      : Promise.resolve({ results: [] as Array<{ variant_id: number; cnt: number }> }),
    includeArchived
      ? c.env.DB.prepare('SELECT variant_id, COUNT(*) as cnt FROM sale_items GROUP BY variant_id').all<{ variant_id: number; cnt: number }>()
      : Promise.resolve({ results: [] as Array<{ variant_id: number; cnt: number }> }),
    includeArchived
      ? c.env.DB.prepare('SELECT variant_id, COUNT(*) as cnt FROM returns GROUP BY variant_id').all<{ variant_id: number; cnt: number }>().catch(() => ({ results: [] as Array<{ variant_id: number; cnt: number }> }))
      : Promise.resolve({ results: [] as Array<{ variant_id: number; cnt: number }> }),
    includeArchived
      ? c.env.DB.prepare('SELECT variant_id, COUNT(*) as cnt FROM daily_cash_counter GROUP BY variant_id').all<{ variant_id: number; cnt: number }>().catch(() => ({ results: [] as Array<{ variant_id: number; cnt: number }> }))
      : Promise.resolve({ results: [] as Array<{ variant_id: number; cnt: number }> }),
    includeArchived
      ? c.env.DB.prepare('SELECT variant_id, COUNT(*) as cnt FROM stock_moves GROUP BY variant_id').all<{ variant_id: number; cnt: number }>()
      : Promise.resolve({ results: [] as Array<{ variant_id: number; cnt: number }> }),
    includeArchived
      ? c.env.DB.prepare('SELECT variant_id, COUNT(*) as cnt FROM stock_batches GROUP BY variant_id').all<{ variant_id: number; cnt: number }>()
      : Promise.resolve({ results: [] as Array<{ variant_id: number; cnt: number }> }),
  ]);

  const batches = batchesRes.results;
  const batchMap = new Map<number, typeof batches>();
  const giftRemMap = new Map<number, number>();
  for (const b of batches) {
    const arr = batchMap.get(b.variant_id) || [];
    arr.push(b);
    batchMap.set(b.variant_id, arr);
    if (Number(b.is_free_gift || 0) === 1 && Number(b.qty_remaining || 0) > 0) {
      giftRemMap.set(b.variant_id, Math.round(((giftRemMap.get(b.variant_id) || 0) + Number(b.qty_remaining)) * 1e6) / 1e6);
    }
  }

  const lastPurMap = new Map<number, (typeof lastPurRes.results)[number]>();
  for (const row of lastPurRes.results) {
    const vid = Number(row.variant_id);
    if (!lastPurMap.has(vid)) lastPurMap.set(vid, row);
  }

  const historyMap = new Map<number, number>();
  for (const group of [purHist, saleHist, retHist, ctrHist, moveHist, batchHist]) {
    for (const h of group.results) {
      const vid = Number(h.variant_id);
      historyMap.set(vid, (historyMap.get(vid) || 0) + Number(h.cnt || 0));
    }
  }

  const items = results.map((r) => {
    const vid = Number(r.id);
    const histCount = includeArchived ? (historyMap.get(vid) || 0) : undefined;
    if (hideCost) {
      return {
        ...r,
        gift_stock_qty: giftRemMap.get(vid) || 0,
        cost_wac: undefined,
        last_purchase_cost: undefined,
        ...(includeArchived ? { history_count: histCount, has_history: (histCount || 0) > 0 } : {}),
      };
    }
    const lp = lastPurMap.get(vid);
    return {
      ...r,
      gift_stock_qty: giftRemMap.get(vid) || 0,
      batches: batchMap.get(vid) || [],
      last_list_price: lp ? Number(lp.unit_price) : null,
      last_discount_pct: lp ? Number(lp.discount_pct ?? 0) : null,
      last_basic_pct: lp && lp.basic_pct !== null && lp.basic_pct !== undefined ? Number(lp.basic_pct) : null,
      last_spec1_pct: lp && lp.spec1_pct !== null && lp.spec1_pct !== undefined ? Number(lp.spec1_pct) : null,
      last_spec2_pct: lp && lp.spec2_pct !== null && lp.spec2_pct !== undefined ? Number(lp.spec2_pct) : null,
      last_exact_cost: lp ? Number(lp.exact_unit_cost ?? 0) : null,
      ...(includeArchived ? { history_count: histCount, has_history: (histCount || 0) > 0 } : {}),
    };
  });

  return c.json({ items });
});

catalog.post('/products', requireAnyPerm('page_products', 'page_purchases'), async (c) => {
  const body = await c.req.json<{
    sub_category_id: number;
    brand_id?: number | null;
    name_en: string;
    name_bn?: string;
    base_unit?: string;
    discount_group_id?: number | null;
    variants: Array<{
      name_en: string;
      name_bn?: string;
      sku?: string;
      unit?: string;
      cost_wac?: number;
      sale_price?: number;
      reorder_qty?: number;
      stock_qty?: number;
    }>;
  }>();

  if (!body.sub_category_id || !body.name_en || !body.variants?.length) {
    return c.json({ error: 'sub_category_id, name_en, and at least one variant are required' }, 400);
  }

  const prodRes = await c.env.DB.prepare(
    'INSERT INTO products (sub_category_id, brand_id, name_en, name_bn, base_unit, discount_group_id) VALUES (?, ?, ?, ?, ?, ?)'
  )
    .bind(
      body.sub_category_id,
      body.brand_id || null,
      body.name_en.trim(),
      (body.name_bn ?? '').trim(),
      body.base_unit || 'Pcs',
      body.discount_group_id || null
    )
    .run();

  const productId = prodRes.meta.last_row_id;

  for (const v of body.variants) {
    const qty = Number(v.stock_qty ?? 0);
    const cost = Number(v.cost_wac ?? 0);
    const vRes = await c.env.DB.prepare(
      `INSERT INTO variants (product_id, name_en, name_bn, sku, unit, cost_wac, last_purchase_cost, sale_price, reorder_qty, stock_qty)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(
        productId,
        v.name_en.trim(),
        (v.name_bn ?? '').trim(),
        (v.sku ?? '').trim(),
        v.unit || body.base_unit || 'Pcs',
        cost,
        cost,
        Number(v.sale_price ?? 0),
        Number(v.reorder_qty ?? 0),
        qty
      )
      .run();

    if (qty !== 0) {
      await c.env.DB.prepare(
        "INSERT INTO stock_moves (variant_id, type, qty_delta, unit_cost, ref_type, note) VALUES (?, 'opening', ?, ?, 'product_create', 'Opening stock')"
      )
        .bind(vRes.meta.last_row_id, qty, cost)
        .run();
      await recalculateVariants(c.env.DB, [Number(vRes.meta.last_row_id)]);
    }
  }

  return c.json({ id: productId }, 201);
});

// Safe edit variant (corrects mistakes in name, sku, cost, sale_price, reorder_qty, or stock_qty with audit + stock_move)
catalog.patch('/variants/:id', requireAnyPerm('page_products', 'edit_price_margin'), async (c) => {
  const id = Number(c.req.param('id'));
  const user = c.get('user');
  const body = await c.req.json<{
    name_en?: string;
    name_bn?: string;
    sku?: string;
    unit?: string;
    cost_wac?: number;
    sale_price?: number;
    reorder_qty?: number;
    stock_qty?: number;
    product_name_en?: string;
    product_name_bn?: string;
    brand_id?: number | null;
    sub_category_id?: number;
    discount_group_id?: number | null;
  }>();

  const existing = await c.env.DB.prepare('SELECT * FROM variants WHERE id = ?').bind(id).first<{
    product_id: number;
    stock_qty: number;
    cost_wac: number;
    sale_price: number;
  }>();
  if (!existing) return c.json({ error: 'Variant not found' }, 404);

  if (
    body.product_name_en !== undefined ||
    body.brand_id !== undefined ||
    body.sub_category_id !== undefined ||
    body.discount_group_id !== undefined
  ) {
    const prod = await c.env.DB.prepare('SELECT name_en, name_bn, brand_id, sub_category_id, discount_group_id FROM products WHERE id = ?')
      .bind(existing.product_id)
      .first<{ name_en: string; name_bn: string | null; brand_id: number | null; sub_category_id: number; discount_group_id: number | null }>();

    if (prod) {
      await c.env.DB.prepare(
        `UPDATE products
         SET name_en = ?,
             name_bn = ?,
             brand_id = ?,
             sub_category_id = ?,
             discount_group_id = ?
         WHERE id = ?`
      )
        .bind(
          body.product_name_en !== undefined ? body.product_name_en : prod.name_en,
          body.product_name_bn !== undefined ? body.product_name_bn : prod.name_bn,
          body.brand_id !== undefined ? body.brand_id : prod.brand_id,
          body.sub_category_id !== undefined ? body.sub_category_id : prod.sub_category_id,
          body.discount_group_id !== undefined ? body.discount_group_id : prod.discount_group_id,
          existing.product_id
        )
        .run();
    }
  }

  // Stock Qty is ALWAYS LOCKED on Edit Product.
  // Cost / WAC is ALSO LOCKED once the product has purchase or stock history (auto-driven from Purchase Memos / FIFO!).
  const [purCnt, moveCnt] = await Promise.all([
    c.env.DB.prepare('SELECT COUNT(*) as c FROM purchase_items WHERE variant_id = ?').bind(id).first<{ c: number }>(),
    c.env.DB.prepare('SELECT COUNT(*) as c FROM stock_moves WHERE variant_id = ?').bind(id).first<{ c: number }>(),
  ]);
  const costLocked = Number(purCnt?.c || 0) + Number(moveCnt?.c || 0) > 0;
  const effectiveCost = costLocked ? null : body.cost_wac !== undefined ? Math.max(0, Number(body.cost_wac)) : null;

  if (body.sale_price !== undefined && (!Number.isFinite(Number(body.sale_price)) || Number(body.sale_price) < 0)) {
    return c.json({ error: 'Sale price cannot be negative' }, 400);
  }

  const canEditPrice = hasPerm(user, 'edit_price_margin');
  if (!canEditPrice && body.sale_price !== undefined && Math.abs(Number(body.sale_price) - Number(existing.sale_price || 0)) >= 0.005) {
    return c.json({ error: 'Forbidden: you do not have permission to edit Selling Price or Margin' }, 403);
  }
  if (!canEditPrice && body.cost_wac !== undefined && Math.abs(Number(body.cost_wac) - Number(existing.cost_wac || 0)) >= 0.005) {
    return c.json({ error: 'Forbidden: you do not have permission to edit Cost Price' }, 403);
  }

  await c.env.DB.prepare(
    `UPDATE variants
     SET name_en = COALESCE(?, name_en),
         name_bn = COALESCE(?, name_bn),
         sku = COALESCE(?, sku),
         unit = COALESCE(?, unit),
         cost_wac = COALESCE(?, cost_wac),
         sale_price = COALESCE(?, sale_price),
         reorder_qty = COALESCE(?, reorder_qty)
     WHERE id = ?`
  )
    .bind(
      body.name_en ?? null,
      body.name_bn ?? null,
      body.sku ?? null,
      body.unit ?? null,
      effectiveCost,
      body.sale_price !== undefined ? Number(body.sale_price) : null,
      body.reorder_qty ?? null,
      id
    )
    .run();

  if (body.sale_price !== undefined && Math.abs(Number(body.sale_price) - Number(existing.sale_price || 0)) >= 0.005) {
    await c.env.DB.prepare(
      'INSERT INTO audit_log (user_id, action, table_name, row_id, details) VALUES (?, ?, ?, ?, ?)'
    )
      .bind(
        user.id,
        'price_change',
        'variants',
        id,
        JSON.stringify({
          old_sale_price: Number(existing.sale_price || 0),
          new_sale_price: Number(body.sale_price),
          by: user.name,
          source: 'edit_product',
        })
      )
      .run();
  }

  await c.env.DB.prepare(
    'INSERT INTO audit_log (user_id, action, table_name, row_id, details) VALUES (?, ?, ?, ?, ?)'
  )
    .bind(
      user.id,
      'edit',
      'variants',
      id,
      JSON.stringify({ ...body, stock_qty: undefined, cost_wac: costLocked ? undefined : effectiveCost })
    )
    .run();

  return c.json({ ok: true, cost_locked: costLocked });
});

// Fast 1-click Sale Price Update (requires edit_price_margin permission + audit trail)
catalog.patch('/variants/:id/price', requirePerm('edit_price_margin'), async (c) => {
  const id = Number(c.req.param('id'));
  const user = c.get('user');
  const body = await c.req.json<{ sale_price: number }>();
  const nextPrice = Number(body.sale_price);
  if (!Number.isFinite(nextPrice) || nextPrice < 0) {
    return c.json({ error: 'Sale price must be a non-negative number' }, 400);
  }

  const existing = await c.env.DB.prepare('SELECT id, sale_price, cost_wac FROM variants WHERE id = ?')
    .bind(id)
    .first<{ id: number; sale_price: number; cost_wac: number }>();
  if (!existing) return c.json({ error: 'Variant not found' }, 404);

  const roundedPrice = Math.round(nextPrice * 100) / 100;
  await c.env.DB.prepare('UPDATE variants SET sale_price = ? WHERE id = ?').bind(roundedPrice, id).run();

  if (Math.abs(roundedPrice - Number(existing.sale_price || 0)) >= 0.005) {
    await c.env.DB.prepare(
      'INSERT INTO audit_log (user_id, action, table_name, row_id, details) VALUES (?, ?, ?, ?, ?)'
    )
      .bind(
        user.id,
        'price_change',
        'variants',
        id,
        JSON.stringify({
          old_sale_price: Number(existing.sale_price || 0),
          new_sale_price: roundedPrice,
          by: user.name,
          source: 'quick_edit',
        })
      )
      .run();
  }

  return c.json({ ok: true, sale_price: roundedPrice });
});

// Dedicated Admin Stock Adjustment Voucher (mandatory reason + Period Lock + audit trail + FIFO replay)
catalog.post('/variants/:id/adjust', requirePerm('edit_delete_records'), async (c) => {
  await ensureFreeGiftColumns(c.env.DB);
  const id = Number(c.req.param('id'));
  const user = c.get('user');
  const body = await c.req.json<{
    new_stock_qty?: number;
    qty_delta?: number;
    reason: string;
    note?: string;
    unit_cost?: number;
    is_free_gift?: boolean;
    date?: string;
  }>();

  const existing = await c.env.DB.prepare('SELECT id, stock_qty, cost_wac, last_purchase_cost FROM variants WHERE id = ?')
    .bind(id)
    .first<{ id: number; stock_qty: number; cost_wac: number; last_purchase_cost: number }>();
  if (!existing) return c.json({ error: 'Variant not found' }, 404);

  const reason = (body.reason || '').trim();
  if (!reason) {
    return c.json({ error: 'A clear reason is required for manual stock adjustments' }, 400);
  }

  let delta = 0;
  if (body.qty_delta !== undefined && body.qty_delta !== null) {
    delta = Number(body.qty_delta);
  } else if (body.new_stock_qty !== undefined && body.new_stock_qty !== null) {
    delta = Number(body.new_stock_qty) - Number(existing.stock_qty || 0);
  }
  delta = Math.round(delta * 1e6) / 1e6;
  if (!Number.isFinite(delta) || Math.abs(delta) < 1e-6) {
    return c.json({ error: 'Adjustment quantity must be non-zero' }, 400);
  }

  const adjDate = (body.date || new Date().toISOString().slice(0, 10)).slice(0, 10);
  try {
    await assertPeriodOpen(c.env.DB, adjDate);
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Accounting period is locked' }, 400);
  }

  const isFreeGift = delta > 0 && (Boolean(body.is_free_gift) || /free gift/i.test(reason));
  const rawCost = isFreeGift
    ? 0
    : body.unit_cost !== undefined && body.unit_cost !== null
    ? Number(body.unit_cost)
    : Number(existing.cost_wac || existing.last_purchase_cost || 0);
  if (!Number.isFinite(rawCost) || rawCost < 0) {
    return c.json({ error: 'Unit cost cannot be negative' }, 400);
  }
  const unitCost = isFreeGift ? 0 : Math.round(rawCost * 100) / 100;
  const fullNote = body.note?.trim() ? `${reason} — ${body.note.trim()} (by ${user.name})` : `${reason} (by ${user.name})`;

  const ins = await c.env.DB.prepare(
    "INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, note, is_free_gift) VALUES (?, ?, 'adjust', ?, ?, 'stock_adjustment', ?, ?)"
  )
    .bind(id, adjDate, delta, unitCost, fullNote, isFreeGift ? 1 : 0)
    .run();

  await recalculateVariants(c.env.DB, [id]);

  const updated = await c.env.DB.prepare('SELECT stock_qty, cost_wac FROM variants WHERE id = ?')
    .bind(id)
    .first<{ stock_qty: number; cost_wac: number }>();

  await c.env.DB.prepare(
    'INSERT INTO audit_log (user_id, action, table_name, row_id, details) VALUES (?, ?, ?, ?, ?)'
  )
    .bind(
      user.id,
      'stock_adjust',
      'variants',
      id,
      JSON.stringify({
        old_stock: Number(existing.stock_qty || 0),
        new_stock: Number(updated?.stock_qty ?? 0),
        delta,
        unit_cost: unitCost,
        reason,
        note: body.note || '',
        date: adjDate,
      })
    )
    .run();

  return c.json(
    {
      ok: true,
      move_id: Number(ins.meta.last_row_id),
      stock_qty: Number(updated?.stock_qty ?? 0),
      cost_wac: Number(updated?.cost_wac ?? 0),
    },
    201
  );
});

// Shop-Wide Manual Stock Adjustment History
catalog.get('/adjustments', requirePerm('page_products'), async (c) => {
  const user = c.get('user');
  const hideCost = !hasPerm(user, 'view_cost');
  const gojPerCoil = await getGojPerCoil(c.env.DB);
  const { results } = await c.env.DB.prepare(
    `SELECT sm.id, sm.variant_id, sm.date, sm.qty_delta, sm.unit_cost, sm.note,
            p.name_en as product_en, v.name_en as variant_en,
            COALESCE(v.unit, 'Pcs') as unit,
            COALESCE(b.name_en, '') as brand_en
     FROM stock_moves sm
     JOIN variants v ON v.id = sm.variant_id
     JOIN products p ON p.id = v.product_id
     LEFT JOIN brands b ON b.id = p.brand_id
     WHERE sm.type = 'adjust'
     ORDER BY substr(sm.date, 1, 10) DESC, sm.id DESC
     LIMIT 500`
  ).all<{
    id: number;
    variant_id: number;
    date: string;
    qty_delta: number;
    unit_cost: number;
    note: string;
    product_en: string;
    variant_en: string;
    unit: string;
    brand_en: string;
  }>();

  const items = results.map((r) => {
    const qtyDelta = Number(r.qty_delta || 0);
    const unitCost = Number(r.unit_cost || 0);
    const valueImpact = Math.round(qtyDelta * unitCost * 100) / 100;
    return {
      ...r,
      qty_delta: qtyDelta,
      unit_cost: hideCost ? 0 : unitCost,
      value_impact: hideCost ? 0 : valueImpact,
    };
  });

  return c.json({ items, goj_per_coil: gojPerCoil });
});

// Admin-only Safe Delete: ONLY allowed when variant has ZERO transaction / stock history
catalog.delete('/variants/:id', requirePerm('edit_delete_records'), async (c) => {
  const id = Number(c.req.param('id'));
  const user = c.get('user');

  const existing = await c.env.DB.prepare(
    `SELECT v.id, v.product_id, v.name_en as variant_en, v.stock_qty, p.name_en as product_en
     FROM variants v JOIN products p ON p.id = v.product_id WHERE v.id = ?`
  )
    .bind(id)
    .first<{ id: number; product_id: number; variant_en: string; stock_qty: number; product_en: string }>();
  if (!existing) return c.json({ error: 'Product not found' }, 404);

  const [purC, saleC, retC, ctrC, moveC, batchC] = await Promise.all([
    c.env.DB.prepare('SELECT COUNT(*) as c FROM purchase_items WHERE variant_id = ?').bind(id).first<{ c: number }>(),
    c.env.DB.prepare('SELECT COUNT(*) as c FROM sale_items WHERE variant_id = ?').bind(id).first<{ c: number }>(),
    c.env.DB.prepare('SELECT COUNT(*) as c FROM returns WHERE variant_id = ?').bind(id).first<{ c: number }>(),
    c.env.DB.prepare('SELECT COUNT(*) as c FROM daily_cash_counter WHERE variant_id = ?').bind(id).first<{ c: number }>(),
    c.env.DB.prepare('SELECT COUNT(*) as c FROM stock_moves WHERE variant_id = ?').bind(id).first<{ c: number }>(),
    c.env.DB.prepare('SELECT COUNT(*) as c FROM stock_batches WHERE variant_id = ?').bind(id).first<{ c: number }>(),
  ]);

  const counts = {
    purchases: Number(purC?.c || 0),
    sales: Number(saleC?.c || 0),
    returns: Number(retC?.c || 0),
    cash_counter: Number(ctrC?.c || 0),
    stock_moves: Number(moveC?.c || 0),
    stock_batches: Number(batchC?.c || 0),
  };
  const totalRefs = Object.values(counts).reduce((a, b) => a + b, 0);

  if (totalRefs > 0 || Math.abs(Number(existing.stock_qty || 0)) > 1e-4) {
    const parts: string[] = [];
    if (counts.purchases > 0) parts.push(`${counts.purchases} purchase${counts.purchases > 1 ? 's' : ''}`);
    if (counts.sales > 0) parts.push(`${counts.sales} sale${counts.sales > 1 ? 's' : ''}`);
    if (counts.returns > 0) parts.push(`${counts.returns} return${counts.returns > 1 ? 's' : ''}`);
    if (counts.cash_counter > 0) parts.push(`${counts.cash_counter} cash-counter row${counts.cash_counter > 1 ? 's' : ''}`);
    if (counts.stock_moves > 0) parts.push(`${counts.stock_moves} stock move${counts.stock_moves > 1 ? 's' : ''}`);
    return c.json(
      {
        error: `Cannot delete "${existing.product_en}" — it has transaction history (${parts.join(', ') || 'non-zero stock'}). Archive it instead to hide safely while preserving memos.`,
        counts,
      },
      400
    );
  }

  await c.env.DB.prepare('DELETE FROM variants WHERE id = ?').bind(id).run();
  const sibling = await c.env.DB.prepare('SELECT COUNT(*) as c FROM variants WHERE product_id = ?')
    .bind(existing.product_id)
    .first<{ c: number }>();
  if (Number(sibling?.c || 0) === 0) {
    await c.env.DB.prepare('DELETE FROM products WHERE id = ?').bind(existing.product_id).run();
  }

  await c.env.DB.prepare(
    'INSERT INTO audit_log (user_id, action, table_name, row_id, details) VALUES (?, ?, ?, ?, ?)'
  )
    .bind(user.id, 'delete', 'variants', id, JSON.stringify(existing))
    .run();

  return c.json({ ok: true, deleted: true });
});

// Admin-only Archive / Restore (hides product from Sales/Purchase dropdowns without breaking historical memos)
catalog.patch('/variants/:id/archive', requirePerm('edit_delete_records'), async (c) => {
  const id = Number(c.req.param('id'));
  const user = c.get('user');
  const body = await c.req.json<{ is_active: number | boolean }>();
  const nextActive = body.is_active ? 1 : 0;

  const existing = await c.env.DB.prepare(
    `SELECT v.id, v.stock_qty, v.unit, p.name_en as product_en
     FROM variants v JOIN products p ON p.id = v.product_id WHERE v.id = ?`
  )
    .bind(id)
    .first<{ id: number; stock_qty: number; unit: string; product_en: string }>();
  if (!existing) return c.json({ error: 'Product not found' }, 404);

  if (nextActive === 0 && Math.abs(Number(existing.stock_qty || 0)) > 1e-4) {
    return c.json(
      {
        error: `Cannot archive "${existing.product_en}" while stock is non-zero (${existing.stock_qty} ${existing.unit}). Adjust stock to 0 first.`,
      },
      400
    );
  }

  await c.env.DB.prepare('UPDATE variants SET is_active = ? WHERE id = ?').bind(nextActive, id).run();
  await c.env.DB.prepare(
    'INSERT INTO audit_log (user_id, action, table_name, row_id, details) VALUES (?, ?, ?, ?, ?)'
  )
    .bind(user.id, nextActive === 0 ? 'archive' : 'restore', 'variants', id, JSON.stringify({ product_en: existing.product_en, is_active: nextActive }))
    .run();

  return c.json({ ok: true, is_active: nextActive });
});

// Admin-only Reverse / Delete a mistaken manual stock adjustment (Period Lock + Sold-Stock Guard!)
catalog.delete('/stock-moves/:moveId', requirePerm('edit_delete_records'), async (c) => {
  const moveId = Number(c.req.param('moveId'));
  const user = c.get('user');
  const move = await c.env.DB.prepare('SELECT id, variant_id, date, type, qty_delta, note FROM stock_moves WHERE id = ?')
    .bind(moveId)
    .first<{ id: number; variant_id: number; date: string; type: string; qty_delta: number; note: string }>();
  if (!move) return c.json({ error: 'Stock move not found' }, 404);
  if (move.type !== 'adjust') {
    return c.json({ error: 'Only manual stock adjustments can be reversed here. Edit the Purchase or Sale memo instead.' }, 400);
  }

  const moveDate = String(move.date || '').slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(moveDate)) {
    try {
      await assertPeriodOpen(c.env.DB, moveDate);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : 'Accounting period is locked' }, 400);
    }
  }

  // Reversing a positive adjustment removes stock back out -> block if those units were already sold!
  if (Number(move.qty_delta || 0) > 1e-6) {
    try {
      await assertStockAvailable(c.env.DB, [{ variant_id: move.variant_id, qty: Number(move.qty_delta) }]);
    } catch (err) {
      if (err instanceof StockShortageError) {
        return c.json(
          {
            error: `Cannot reverse this +${move.qty_delta} adjustment because those units have already been sold (${err.message}).`,
            shortfalls: err.shortfalls,
          },
          400
        );
      }
      throw err;
    }
  }

  await c.env.DB.prepare('DELETE FROM stock_moves WHERE id = ?').bind(moveId).run();
  await recalculateVariants(c.env.DB, [move.variant_id]);
  await c.env.DB.prepare(
    'INSERT INTO audit_log (user_id, action, table_name, row_id, details) VALUES (?, ?, ?, ?, ?)'
  )
    .bind(user.id, 'delete_adjust', 'stock_moves', moveId, JSON.stringify(move))
    .run();

  return c.json({ ok: true });
});

// Bulk CSV import for products + variants
catalog.post('/import', requirePerm('page_products'), async (c) => {
  const { rows } = await c.req.json<{
    rows: Array<{
      main_category?: string;
      sub_category?: string;
      brand?: string;
      product_name: string;
      variant_name?: string;
      sku?: string;
      unit?: string;
      cost_wac?: number;
      sale_price?: number;
      stock_qty?: number;
      reorder_qty?: number;
    }>;
  }>();

  if (!Array.isArray(rows) || rows.length === 0) {
    return c.json({ error: 'No rows provided' }, 400);
  }

  let imported = 0;
  const importedVariantIdsWithStock: number[] = [];
  for (const r of rows) {
    if (!r.product_name?.trim()) continue;

    const mainName = (r.main_category || 'General').trim();
    let main = await c.env.DB.prepare('SELECT id FROM main_categories WHERE name_en = ?')
      .bind(mainName)
      .first<{ id: number }>();
    if (!main) {
      const mRes = await c.env.DB.prepare('INSERT INTO main_categories (name_en) VALUES (?)')
        .bind(mainName)
        .run();
      main = { id: Number(mRes.meta.last_row_id) };
    }

    const subName = (r.sub_category || 'General').trim();
    let sub = await c.env.DB.prepare(
      'SELECT id FROM sub_categories WHERE main_category_id = ? AND name_en = ?'
    )
      .bind(main.id, subName)
      .first<{ id: number }>();
    if (!sub) {
      const sRes = await c.env.DB.prepare(
        'INSERT INTO sub_categories (main_category_id, name_en) VALUES (?, ?)'
      )
        .bind(main.id, subName)
        .run();
      sub = { id: Number(sRes.meta.last_row_id) };
    }

    let brandId: number | null = null;
    if (r.brand?.trim()) {
      const bName = r.brand.trim();
      const b = await c.env.DB.prepare('SELECT id FROM brands WHERE name_en = ?')
        .bind(bName)
        .first<{ id: number }>();
      if (b) {
        brandId = b.id;
      } else {
        const bRes = await c.env.DB.prepare('INSERT INTO brands (name_en) VALUES (?)').bind(bName).run();
        brandId = Number(bRes.meta.last_row_id);
      }
    }

    const pRes = await c.env.DB.prepare(
      'INSERT INTO products (sub_category_id, brand_id, name_en, base_unit) VALUES (?, ?, ?, ?)'
    )
      .bind(sub.id, brandId, r.product_name.trim(), r.unit || 'Pcs')
      .run();

    const qty = Number(r.stock_qty ?? 0);
    const cost = Number(r.cost_wac ?? 0);
    const vRes = await c.env.DB.prepare(
      `INSERT INTO variants (product_id, name_en, sku, unit, cost_wac, last_purchase_cost, sale_price, reorder_qty, stock_qty)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(
        pRes.meta.last_row_id,
        (r.variant_name || 'Standard').trim(),
        (r.sku || '').trim(),
        r.unit || 'Pcs',
        cost,
        cost,
        Number(r.sale_price ?? 0),
        Number(r.reorder_qty ?? 5),
        qty
      )
      .run();

    if (qty !== 0) {
      const newVid = Number(vRes.meta.last_row_id);
      await c.env.DB.prepare(
        "INSERT INTO stock_moves (variant_id, type, qty_delta, unit_cost, ref_type, note) VALUES (?, 'opening', ?, ?, 'csv_import', 'CSV Import')"
      )
        .bind(newVid, qty, cost)
        .run();
      importedVariantIdsWithStock.push(newVid);
    }
    imported++;
  }

  if (importedVariantIdsWithStock.length > 0) {
    await recalculateVariants(c.env.DB, importedVariantIdsWithStock);
  }

  return c.json({ imported });
});

// 360° Product Stock, Purchase & Sales History (enriched with Supplier, Customer, Memo #, Discount %, Running Stock)
catalog.get('/variants/:id/history', requireAnyPerm('page_products', 'page_sales', 'page_purchases'), async (c) => {
  await ensureFreeGiftColumns(c.env.DB);
  const id = Number(c.req.param('id'));
  const user = c.get('user');
  const hideCost = !hasPerm(user, 'view_cost');
  const hideProfit = !hasPerm(user, 'view_profit');
  const gojPerCoil = await getGojPerCoil(c.env.DB);
  const vRow = await c.env.DB.prepare("SELECT COALESCE(unit, 'Pcs') as unit, stock_qty FROM variants WHERE id = ?")
    .bind(id)
    .first<{ unit: string; stock_qty: number }>();
  const baseUnit = vRow?.unit || 'Pcs';

  const [movesRes, purRes, salesRes, batchesRes, priceLogRes] = await Promise.all([
    c.env.DB.prepare(
      `SELECT sm.*,
              (SELECT si.sell_unit FROM sale_items si WHERE sm.ref_type = 'sale' AND si.sale_id = sm.ref_id AND si.variant_id = sm.variant_id LIMIT 1) as sell_unit,
              (SELECT r.product_name FROM returns r WHERE sm.ref_type = 'return' AND r.id = sm.ref_id LIMIT 1) as return_product_name,
              p.memo_no as pur_memo_no,
              COALESCE(NULLIF(p.supplier_name, ''), sup.name, '') as pur_supplier,
              s.memo_no as sale_memo_no,
              COALESCE(NULLIF(s.customer_name, ''), cust.name, 'Walk-in') as sale_customer
       FROM stock_moves sm
       LEFT JOIN purchases p ON sm.ref_type = 'purchase' AND p.id = sm.ref_id
       LEFT JOIN suppliers sup ON sup.id = p.supplier_id
       LEFT JOIN sales s ON sm.ref_type = 'sale' AND s.id = sm.ref_id
       LEFT JOIN customers cust ON cust.id = s.customer_id
       WHERE sm.variant_id = ?
       ORDER BY substr(sm.date, 1, 10) ASC, sm.id ASC`
    )
      .bind(id)
      .all<Record<string, unknown>>(),
    hideCost
      ? Promise.resolve({ results: [] as Record<string, unknown>[] })
      : c.env.DB.prepare(
          `SELECT pi.id, p.id as purchase_id, p.date, p.memo_no,
                  COALESCE(NULLIF(p.supplier_name, ''), sup.name, 'Cash Supplier') as supplier_name,
                  pi.qty, pi.unit_price, pi.discount_pct, pi.exact_unit_cost, pi.net_value,
                  COALESCE(pi.is_free_gift, 0) as is_free_gift,
                  COALESCE((SELECT SUM(sb.qty_remaining) FROM stock_batches sb WHERE sb.purchase_id = p.id AND sb.variant_id = pi.variant_id), 0) as qty_remaining
           FROM purchase_items pi
           JOIN purchases p ON p.id = pi.purchase_id
           LEFT JOIN suppliers sup ON sup.id = p.supplier_id
           WHERE pi.variant_id = ?
           ORDER BY p.date DESC, p.id DESC`
        )
          .bind(id)
          .all<Record<string, unknown>>(),
    c.env.DB.prepare(
      `SELECT si.id, s.id as sale_id, s.date, s.memo_no,
              COALESCE(NULLIF(s.customer_name, ''), cust.name, 'Walk-in') as customer_name,
              si.qty, si.unit_price, COALESCE(si.sell_unit, ?) as sell_unit,
              si.line_total, si.line_profit
       FROM sale_items si
       JOIN sales s ON s.id = si.sale_id
       LEFT JOIN customers cust ON cust.id = s.customer_id
       WHERE si.variant_id = ?
       ORDER BY s.date DESC, s.id DESC`
    )
      .bind(baseUnit, id)
      .all<Record<string, unknown>>(),
    hideCost
      ? Promise.resolve({ results: [] as Record<string, unknown>[] })
      : c.env.DB.prepare(
          'SELECT id, purchase_id, batch_date, unit_cost, qty_initial, qty_remaining, COALESCE(is_free_gift, 0) as is_free_gift FROM stock_batches WHERE variant_id = ? AND qty_remaining > 0 ORDER BY batch_date ASC, id ASC'
        )
          .bind(id)
          .all<Record<string, unknown>>(),
    c.env.DB.prepare(
      `SELECT al.id, al.created_at, al.details, COALESCE(u.name, 'Admin') as user_name
       FROM audit_log al
       LEFT JOIN users u ON u.id = al.user_id
       WHERE al.table_name = 'variants' AND al.row_id = ? AND al.action = 'price_change'
       ORDER BY al.id DESC
       LIMIT 50`
    )
      .bind(id)
      .all<{ id: number; created_at: string; details: string; user_name: string }>()
      .catch(() => ({ results: [] as Array<{ id: number; created_at: string; details: string; user_name: string }> })),
  ]);

  // Compute chronological running balance, then reverse to newest-first for display
  let running = 0;
  const enrichedAsc = movesRes.results.map((m) => {
    const qtyDelta = Number(m.qty_delta || 0);
    running = Math.round((running + qtyDelta) * 1e6) / 1e6;
    const returnUnit = m.return_product_name ? parseReturnUnitTag(String(m.return_product_name)) : null;
    const sellUnit = m.sell_unit ? String(m.sell_unit) : returnUnit || baseUnit;
    const disp = toDisplaySaleItem(Math.abs(qtyDelta), Number(m.unit_cost || 0), sellUnit, baseUnit, gojPerCoil);
    const party =
      m.ref_type === 'purchase'
        ? String(m.pur_supplier || '')
        : m.ref_type === 'sale'
        ? String(m.sale_customer || '')
        : '';
    const memoNo =
      m.ref_type === 'purchase'
        ? String(m.pur_memo_no || '')
        : m.ref_type === 'sale'
        ? String(m.sale_memo_no || '')
        : '';
    return {
      ...m,
      unit_cost: hideCost ? undefined : m.unit_cost,
      memo_no: memoNo,
      party_name: party,
      running_balance: running,
      display_qty_delta: qtyDelta < 0 ? -disp.display_qty : disp.display_qty,
      display_unit: disp.display_unit,
      display_unit_cost: hideCost ? undefined : disp.display_price,
    };
  });

  const salesHistory = salesRes.results.map((s) => {
    const disp = toDisplaySaleItem(
      Number(s.qty || 0),
      Number(s.unit_price || 0),
      String(s.sell_unit || baseUnit),
      baseUnit,
      gojPerCoil
    );
    return {
      id: s.id,
      sale_id: s.sale_id,
      date: s.date,
      memo_no: s.memo_no,
      customer_name: s.customer_name,
      display_qty: disp.display_qty,
      display_unit: disp.display_unit,
      display_price: disp.display_price,
      line_total: Number(s.line_total || 0),
      line_profit: hideProfit ? undefined : Number(s.line_profit || 0),
    };
  });

  const priceChanges = priceLogRes.results.map((r) => {
    let parsed: { old_sale_price?: number; new_sale_price?: number; source?: string } = {};
    try {
      parsed = JSON.parse(r.details || '{}');
    } catch {
      // ignore malformed json
    }
    return {
      id: r.id,
      created_at: r.created_at,
      user_name: r.user_name,
      old_sale_price: Number(parsed.old_sale_price ?? 0),
      new_sale_price: Number(parsed.new_sale_price ?? 0),
      source: parsed.source || 'edit',
    };
  });

  return c.json({
    items: enrichedAsc.reverse(),
    purchases: purRes.results,
    sales: salesHistory,
    batches: batchesRes.results,
    price_changes: priceChanges,
    base_unit: baseUnit,
    current_stock: Number(vRow?.stock_qty ?? 0),
    goj_per_coil: gojPerCoil,
  });
});

// Bulk Rename Export (with IDs + Bangla/Alias)
catalog.get('/export-rename-csv', async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT v.id as variant_id, p.id as product_id, p.brand_id, p.sub_category_id,
            COALESCE(b.name_en, '') as company_name,
            COALESCE(sc.name_en, '') as category_name,
            p.name_en as product_name,
            COALESCE(p.name_bn, '') as product_name_bn,
            v.name_en as variant_name,
            COALESCE(v.name_bn, '') as variant_name_bn,
            COALESCE(v.unit, 'Pcs') as unit,
            COALESCE(v.sku, '') as sku
     FROM variants v
     JOIN products p ON p.id = v.product_id
     LEFT JOIN brands b ON b.id = p.brand_id
     LEFT JOIN sub_categories sc ON sc.id = p.sub_category_id
     ORDER BY v.id ASC`
  ).all();
  return c.json({ rows: results });
});

// Bulk Rename Import (ID-safe, with optional duplicate merge confirmation)
catalog.post('/import-rename-csv', requirePerm('page_products'), async (c) => {
  const body = await c.req.json<{
    rows: Array<{
      variant_id: number;
      product_id: number;
      brand_id?: number | null;
      sub_category_id?: number | null;
      company_name?: string;
      category_name?: string;
      product_name?: string;
      product_name_bn?: string;
      variant_name?: string;
      variant_name_bn?: string;
      unit?: string;
      sku?: string;
    }>;
    merge_duplicates?: boolean;
  }>();

  const rows = body.rows || [];
  if (!rows.length) return c.json({ error: 'No rows provided' }, 400);

  // Detect duplicate company/category names across different IDs
  const brandMap = new Map<string, Set<number>>();
  const catMap = new Map<string, Set<number>>();
  for (const r of rows) {
    if (r.brand_id && r.company_name?.trim()) {
      const key = r.company_name.trim().toLowerCase();
      if (!brandMap.has(key)) brandMap.set(key, new Set());
      brandMap.get(key)!.add(Number(r.brand_id));
    }
    if (r.sub_category_id && r.category_name?.trim()) {
      const key = r.category_name.trim().toLowerCase();
      if (!catMap.has(key)) catMap.set(key, new Set());
      catMap.get(key)!.add(Number(r.sub_category_id));
    }
  }

  const dupBrands = Array.from(brandMap.entries()).filter(([, ids]) => ids.size > 1).map(([name]) => name);
  const dupCats = Array.from(catMap.entries()).filter(([, ids]) => ids.size > 1).map(([name]) => name);

  if (body.merge_duplicates === undefined && (dupBrands.length > 0 || dupCats.length > 0)) {
    return c.json({
      needs_confirm: true,
      duplicate_companies: dupBrands,
      duplicate_categories: dupCats,
    });
  }

  let updatedVariants = 0;
  for (const r of rows) {
    if (r.brand_id && r.company_name?.trim()) {
      await c.env.DB.prepare('UPDATE brands SET name_en = ? WHERE id = ?')
        .bind(r.company_name.trim(), Number(r.brand_id))
        .run();
    }
    if (r.sub_category_id && r.category_name?.trim()) {
      await c.env.DB.prepare('UPDATE sub_categories SET name_en = ? WHERE id = ?')
        .bind(r.category_name.trim(), Number(r.sub_category_id))
        .run();
    }
    if (r.product_id && r.product_name?.trim()) {
      await c.env.DB.prepare('UPDATE products SET name_en = ?, name_bn = ? WHERE id = ?')
        .bind(r.product_name.trim(), (r.product_name_bn || '').trim(), Number(r.product_id))
        .run();
    }
    if (r.variant_id && r.variant_name?.trim()) {
      await c.env.DB.prepare('UPDATE variants SET name_en = ?, name_bn = ?, unit = ?, sku = ? WHERE id = ?')
        .bind(r.variant_name.trim(), (r.variant_name_bn || '').trim(), (r.unit || 'Pcs').trim(), (r.sku || '').trim(), Number(r.variant_id))
        .run();
      updatedVariants++;
    }
  }

  if (body.merge_duplicates) {
    for (const [, idsSet] of brandMap.entries()) {
      if (idsSet.size > 1) {
        const ids = Array.from(idsSet).sort((a, b) => a - b);
        const primaryId = ids[0];
        for (const dupId of ids.slice(1)) {
          await c.env.DB.prepare('UPDATE products SET brand_id = ? WHERE brand_id = ?').bind(primaryId, dupId).run();
          await c.env.DB.prepare('DELETE FROM brands WHERE id = ?').bind(dupId).run();
        }
      }
    }
    for (const [, idsSet] of catMap.entries()) {
      if (idsSet.size > 1) {
        const ids = Array.from(idsSet).sort((a, b) => a - b);
        const primaryId = ids[0];
        for (const dupId of ids.slice(1)) {
          await c.env.DB.prepare('UPDATE products SET sub_category_id = ? WHERE sub_category_id = ?').bind(primaryId, dupId).run();
          await c.env.DB.prepare('DELETE FROM sub_categories WHERE id = ?').bind(dupId).run();
        }
      }
    }
  }

  return c.json({ ok: true, updated_variants: updatedVariants });
});

export default catalog;
