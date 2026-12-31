import { Hono } from 'hono';
import { authMiddleware, requireAnyPerm, requirePerm } from '../middleware/auth';
import { hasPerm } from '../lib/permissions';
import { ensureReferrerTables, importAndLinkPastReferences } from '../lib/referrers';
import { logAudit } from '../lib/audit';
import type { AppVariables, Env } from '../types';

const referrers = new Hono<{ Bindings: Env; Variables: AppVariables }>();
referrers.use('*', authMiddleware);

const MAX_PHOTO_CHARS = 350_000; // ~250 KB base64 safety cap
const SAFE_DATA_IMG_RE = /^data:image\/(png|jpeg|jpg|webp|gif);base64,/i;

function isSafePhotoData(val: string): boolean {
  return !val || SAFE_DATA_IMG_RE.test(val);
}

referrers.get('/', requireAnyPerm('tab_khata_technicians', 'page_sales'), async (c) => {
  await ensureReferrerTables(c.env.DB);
  const user = c.get('user');
  const hideProfit = !hasPerm(user, 'view_profit');

  const from = (c.req.query('from') || '').trim().slice(0, 10);
  const to = (c.req.query('to') || '').trim().slice(0, 10);
  const typeFilter = (c.req.query('type') || '').trim();
  const includeInactive = c.req.query('include_inactive') === '1';

  const saleConds: string[] = [];
  const saleBinds: unknown[] = [];
  if (from) {
    saleConds.push('s.date >= ?');
    saleBinds.push(from);
  }
  if (to) {
    saleConds.push('s.date <= ?');
    saleBinds.push(to);
  }
  const saleWhere = saleConds.length ? `WHERE ${saleConds.join(' AND ')}` : '';
  const refSaleWhere = saleConds.length
    ? `WHERE s.referrer_id IS NOT NULL AND ${saleConds.join(' AND ')}`
    : 'WHERE s.referrer_id IS NOT NULL';

  const [refsRes, statsRes, shopTotRow, unlinkedRow] = await Promise.all([
    c.env.DB.prepare(
      `SELECT id, name, type, phone, address, id_type, id_number, photo_data,
              CASE WHEN COALESCE(id_photo_data, '') != '' THEN 1 ELSE 0 END as has_id_photo,
              note, is_active, created_at
       FROM referrers
       ${includeInactive ? '' : 'WHERE is_active = 1'}
       ORDER BY name ASC`
    ).all<{
      id: number;
      name: string;
      type: string;
      phone: string;
      address: string;
      id_type: string;
      id_number: string;
      photo_data: string;
      has_id_photo: number;
      note: string;
      is_active: number;
      created_at: string;
    }>(),
    c.env.DB.prepare(
      `SELECT s.referrer_id,
              COUNT(*) as memo_count,
              ROUND(COALESCE(SUM(s.net_total), 0), 2) as total_sales,
              ROUND(COALESCE(SUM(s.paid_amount + COALESCE((SELECT SUM(pa.amount) FROM payment_allocations pa WHERE pa.party_type = 'customer' AND pa.memo_id = s.id), 0)), 0), 2) as total_paid,
              ROUND(COALESCE(SUM(s.total_profit), 0), 2) as total_profit,
              MAX(s.date) as last_sale_date
       FROM sales s
       ${refSaleWhere}
       GROUP BY s.referrer_id`
    )
      .bind(...saleBinds)
      .all<{
        referrer_id: number;
        memo_count: number;
        total_sales: number;
        total_paid: number;
        total_profit: number;
        last_sale_date: string | null;
      }>(),
    c.env.DB.prepare(`SELECT ROUND(COALESCE(SUM(net_total), 0), 2) as total_sales FROM sales s ${saleWhere}`)
      .bind(...saleBinds)
      .first<{ total_sales: number }>(),
    c.env.DB.prepare(
      `SELECT COUNT(DISTINCT TRIM(reference)) as cnt
       FROM sales
       WHERE referrer_id IS NULL AND COALESCE(TRIM(reference), '') != ''`
    ).first<{ cnt: number }>(),
  ]);

  const statById = new Map<
    number,
    { memo_count: number; total_sales: number; total_paid: number; total_profit: number; last_sale_date: string | null }
  >();
  for (const st of statsRes.results) {
    statById.set(Number(st.referrer_id), st);
  }

  const allEnriched = refsRes.results.map((r) => {
    const st = statById.get(r.id);
    const totalSales = Number(st?.total_sales || 0);
    const totalPaid = Number(st?.total_paid || 0);
    const totalDue = +Math.max(0, totalSales - totalPaid).toFixed(2);
    const totalProfit = Number(st?.total_profit || 0);
    const marginPct = totalSales > 0 ? +((totalProfit / totalSales) * 100).toFixed(1) : 0;
    return {
      ...r,
      has_id_photo: Boolean(r.has_id_photo),
      memo_count: Number(st?.memo_count || 0),
      total_sales: totalSales,
      total_paid: totalPaid,
      total_due: totalDue,
      total_profit: hideProfit ? undefined : totalProfit,
      margin_pct: hideProfit ? undefined : marginPct,
      last_sale_date: st?.last_sale_date || null,
    };
  });

  const types = Array.from(new Set(allEnriched.map((r) => r.type).filter(Boolean))).sort();
  const filtered = typeFilter ? allEnriched.filter((r) => r.type === typeFilter) : allEnriched;

  const referredSales = +filtered.reduce((s, r) => s + r.total_sales, 0).toFixed(2);
  const referredProfit = hideProfit
    ? undefined
    : +filtered.reduce((s, r) => s + Number(r.total_profit || 0), 0).toFixed(2);
  const shopTotalSales = Number(shopTotRow?.total_sales || 0);
  const referredSharePct = shopTotalSales > 0 ? +((referredSales / shopTotalSales) * 100).toFixed(1) : 0;

  const top = [...filtered].sort((a, b) => b.total_sales - a.total_sales)[0] || null;

  return c.json({
    items: filtered,
    types,
    summary: {
      total_referrers: filtered.length,
      referred_memos: filtered.reduce((s, r) => s + r.memo_count, 0),
      referred_sales: referredSales,
      referred_profit: referredProfit,
      shop_total_sales: shopTotalSales,
      referred_share_pct: referredSharePct,
      top_referrer: top && top.total_sales > 0
        ? {
            id: top.id,
            name: top.name,
            type: top.type,
            total_sales: top.total_sales,
            total_profit: top.total_profit,
            memo_count: top.memo_count,
          }
        : null,
      unlinked_past_count: Number(unlinkedRow?.cnt || 0),
    },
  });
});

referrers.get('/:id', requireAnyPerm('tab_khata_technicians', 'page_sales'), async (c) => {
  await ensureReferrerTables(c.env.DB);
  const id = Number(c.req.param('id'));
  const user = c.get('user');
  const hideProfit = !hasPerm(user, 'view_profit');

  const from = (c.req.query('from') || '').trim().slice(0, 10);
  const to = (c.req.query('to') || '').trim().slice(0, 10);

  const profile = await c.env.DB.prepare('SELECT * FROM referrers WHERE id = ?').bind(id).first();
  if (!profile) return c.json({ error: 'Technician / referrer not found' }, 404);

  const conds = ['s.referrer_id = ?'];
  const binds: unknown[] = [id];
  if (from) {
    conds.push('s.date >= ?');
    binds.push(from);
  }
  if (to) {
    conds.push('s.date <= ?');
    binds.push(to);
  }

  const { results: salesRows } = await c.env.DB.prepare(
    `SELECT s.id, s.memo_no, s.date,
            COALESCE(NULLIF(s.customer_name, ''), c.name, 'Walk-in') as customer_name,
            s.net_total, s.paid_amount,
            COALESCE(s.total_profit, 0) as total_profit,
            COALESCE((SELECT SUM(pa.amount) FROM payment_allocations pa WHERE pa.party_type = 'customer' AND pa.memo_id = s.id), 0) as later_paid
     FROM sales s
     LEFT JOIN customers c ON c.id = s.customer_id
     WHERE ${conds.join(' AND ')}
     ORDER BY s.date DESC, s.id DESC`
  )
    .bind(...binds)
    .all<{
      id: number;
      memo_no: string;
      date: string;
      customer_name: string;
      net_total: number;
      paid_amount: number;
      total_profit: number;
      later_paid: number;
    }>();

  const memos = salesRows.map((s) => {
    const totalPaid = +(Number(s.paid_amount || 0) + Number(s.later_paid || 0)).toFixed(2);
    const billDue = +Math.max(0, Number(s.net_total || 0) - totalPaid).toFixed(2);
    const payment_status = billDue <= 0.01 ? 'paid' : totalPaid > 0.01 ? 'partial' : 'unpaid';
    return {
      id: s.id,
      memo_no: s.memo_no,
      date: s.date,
      customer_name: s.customer_name,
      net_total: +Number(s.net_total || 0).toFixed(2),
      total_paid: totalPaid,
      bill_due: billDue,
      payment_status,
      total_profit: hideProfit ? undefined : +Number(s.total_profit || 0).toFixed(2),
    };
  });

  const totalSales = +memos.reduce((acc, m) => acc + m.net_total, 0).toFixed(2);
  const totalPaid = +memos.reduce((acc, m) => acc + m.total_paid, 0).toFixed(2);
  const totalDue = +memos.reduce((acc, m) => acc + m.bill_due, 0).toFixed(2);
  const totalProfit = hideProfit
    ? undefined
    : +memos.reduce((acc, m) => acc + Number(m.total_profit || 0), 0).toFixed(2);

  return c.json({
    referrer: profile,
    memos,
    stats: {
      memo_count: memos.length,
      total_sales: totalSales,
      total_paid: totalPaid,
      total_due: totalDue,
      total_profit: totalProfit,
      margin_pct: hideProfit || totalSales <= 0 ? undefined : +(((totalProfit || 0) / totalSales) * 100).toFixed(1),
    },
  });
});

referrers.post('/', requirePerm('tab_khata_technicians'), async (c) => {
  await ensureReferrerTables(c.env.DB);
  const user = c.get('user');
  const body = await c.req.json<{
    name: string;
    type?: string;
    phone?: string;
    address?: string;
    id_type?: string;
    id_number?: string;
    photo_data?: string;
    id_photo_data?: string;
    note?: string;
  }>();

  const name = (body.name || '').trim();
  if (!name) return c.json({ error: 'Name is required' }, 400);

  const photoData = String(body.photo_data || '');
  const idPhotoData = String(body.id_photo_data || '');
  if (photoData.length > MAX_PHOTO_CHARS || idPhotoData.length > MAX_PHOTO_CHARS) {
    return c.json({ error: 'Photo is too large. Please pick a smaller image.' }, 400);
  }
  if (!isSafePhotoData(photoData) || !isSafePhotoData(idPhotoData)) {
    return c.json({ error: 'Only PNG, JPEG, WebP, or GIF images are allowed.' }, 400);
  }

  const res = await c.env.DB.prepare(
    `INSERT INTO referrers (name, type, phone, address, id_type, id_number, photo_data, id_photo_data, note)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      name,
      (body.type || 'Electrician').trim() || 'Electrician',
      (body.phone || '').trim(),
      (body.address || '').trim(),
      (body.id_type || 'NID').trim() || 'NID',
      (body.id_number || '').trim(),
      photoData,
      idPhotoData,
      (body.note || '').trim()
    )
    .run();

  const newId = Number(res.meta.last_row_id);

  // Auto-link any historical unlinked sales that already used this exact reference name
  await c.env.DB.prepare(
    'UPDATE sales SET referrer_id = ? WHERE referrer_id IS NULL AND LOWER(TRIM(reference)) = LOWER(?)'
  )
    .bind(newId, name)
    .run()
    .catch(() => {});

  await logAudit(c.env.DB, user.id, 'create', 'referrers', newId, JSON.stringify({ name, type: body.type }));
  return c.json({ id: newId }, 201);
});

referrers.patch('/:id', requirePerm('tab_khata_technicians'), async (c) => {
  await ensureReferrerTables(c.env.DB);
  const id = Number(c.req.param('id'));
  const user = c.get('user');
  const existing = await c.env.DB.prepare('SELECT id, name FROM referrers WHERE id = ?')
    .bind(id)
    .first<{ id: number; name: string }>();
  if (!existing) return c.json({ error: 'Referrer not found' }, 404);

  const body = await c.req.json<{
    name?: string;
    type?: string;
    phone?: string;
    address?: string;
    id_type?: string;
    id_number?: string;
    photo_data?: string;
    id_photo_data?: string;
    note?: string;
    is_active?: number;
  }>();

  const name = (body.name ?? existing.name).trim();
  if (!name) return c.json({ error: 'Name is required' }, 400);

  if (body.photo_data && body.photo_data.length > MAX_PHOTO_CHARS) {
    return c.json({ error: 'Profile photo is too large.' }, 400);
  }
  if (body.id_photo_data && body.id_photo_data.length > MAX_PHOTO_CHARS) {
    return c.json({ error: 'ID photo is too large.' }, 400);
  }
  if ((body.photo_data && !isSafePhotoData(body.photo_data)) || (body.id_photo_data && !isSafePhotoData(body.id_photo_data))) {
    return c.json({ error: 'Only PNG, JPEG, WebP, or GIF images are allowed.' }, 400);
  }

  const updates: string[] = [];
  const binds: unknown[] = [];
  const addField = (col: string, val: unknown) => {
    updates.push(`${col} = ?`);
    binds.push(val);
  };

  addField('name', name);
  if (body.type !== undefined) addField('type', body.type.trim() || 'Electrician');
  if (body.phone !== undefined) addField('phone', body.phone.trim());
  if (body.address !== undefined) addField('address', body.address.trim());
  if (body.id_type !== undefined) addField('id_type', body.id_type.trim() || 'NID');
  if (body.id_number !== undefined) addField('id_number', body.id_number.trim());
  if (body.photo_data !== undefined) addField('photo_data', body.photo_data);
  if (body.id_photo_data !== undefined) addField('id_photo_data', body.id_photo_data);
  if (body.note !== undefined) addField('note', body.note.trim());
  if (body.is_active !== undefined) addField('is_active', body.is_active ? 1 : 0);

  await c.env.DB.prepare(`UPDATE referrers SET ${updates.join(', ')} WHERE id = ?`)
    .bind(...binds, id)
    .run();

  // Keep reference display text synced on linked sales memos if name changed
  if (name !== existing.name) {
    await c.env.DB.prepare('UPDATE sales SET reference = ? WHERE referrer_id = ?')
      .bind(name, id)
      .run()
      .catch(() => {});
  }

  await logAudit(c.env.DB, user.id, 'update', 'referrers', id, JSON.stringify({ name }));
  return c.json({ ok: true });
});

referrers.delete('/:id', requirePerm('tab_khata_technicians'), requirePerm('edit_delete_records'), async (c) => {
  await ensureReferrerTables(c.env.DB);
  const id = Number(c.req.param('id'));
  const user = c.get('user');
  await c.env.DB.prepare('UPDATE sales SET referrer_id = NULL WHERE referrer_id = ?').bind(id).run().catch(() => {});
  await c.env.DB.prepare('UPDATE sale_drafts SET referrer_id = NULL WHERE referrer_id = ?').bind(id).run().catch(() => {});
  await c.env.DB.prepare('DELETE FROM referrers WHERE id = ?').bind(id).run();
  await logAudit(c.env.DB, user.id, 'delete', 'referrers', id, '');
  return c.json({ ok: true });
});

referrers.post('/import-past', requirePerm('tab_khata_technicians'), async (c) => {
  const result = await importAndLinkPastReferences(c.env.DB);
  return c.json(result);
});

export default referrers;
