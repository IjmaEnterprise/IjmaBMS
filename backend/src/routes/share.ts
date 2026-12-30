import { Hono } from 'hono';
import { authMiddleware, requirePerm } from '../middleware/auth';
import { hasPerm, type BoolPermKey } from '../lib/permissions';
import { logAudit } from '../lib/audit';
import {
  buildUniversalShareUrl,
  enableOrSyncPortalShare,
  ensurePortalShareTable,
  getPortalShareStatus,
  regeneratePortalShare,
  revokePortalShare,
  type PortalEntityType,
  type UniversalDocType,
} from '../lib/portalShare';
import {
  buildPublicShareUrl,
  ensureCustomerShareTable,
  resolvePortalConfig,
} from '../lib/customerShare';
import type { AppVariables, Env } from '../types';

const VALID_TYPES = new Set<PortalEntityType>([
  'customer',
  'supplier',
  'sale_memo',
  'purchase_memo',
  'capital_source',
  'fund_holder',
]);

function parseTarget(typeRaw: string | undefined, keyRaw: string | undefined): { type: PortalEntityType; key: string } | null {
  const type = String(typeRaw || '').trim() as PortalEntityType;
  const key = String(keyRaw || '').trim();
  if (!VALID_TYPES.has(type) || !key) return null;
  if (type !== 'capital_source' && !(Number(key) > 0)) return null;
  return { type, key };
}

function requiredPermFor(type: PortalEntityType): BoolPermKey {
  if (type === 'customer') return 'tab_khata_customers';
  if (type === 'supplier') return 'tab_khata_suppliers';
  if (type === 'sale_memo') return 'page_sales';
  if (type === 'purchase_memo') return 'page_purchases';
  if (type === 'capital_source') return 'tab_capital_sources';
  return 'tab_capital_funds';
}

const share = new Hono<{ Bindings: Env; Variables: AppVariables }>();
share.use('*', authMiddleware);

// Admin / Authorized overview of ALL active shared portal links
share.get('/active-links', requirePerm('tab_settings_shared'), async (c) => {
  await Promise.all([ensureCustomerShareTable(c.env.DB), ensurePortalShareTable(c.env.DB)]);
  const { portalUrl } = resolvePortalConfig(c.env);

  const [custLinks, uniLinks] = await Promise.all([
    c.env.DB.prepare(
      `SELECT l.customer_id, l.token, l.last_synced_at, l.last_sync_status,
              COALESCE(cu.name, 'Customer #' || l.customer_id) as label,
              COALESCE(cu.phone, '') as sublabel
       FROM customer_share_links l
       LEFT JOIN customers cu ON cu.id = l.customer_id
       WHERE l.is_active = 1
       ORDER BY l.updated_at DESC`
    ).all<{
      customer_id: number;
      token: string;
      last_synced_at: string | null;
      last_sync_status: string;
      label: string;
      sublabel: string;
    }>(),
    c.env.DB.prepare(
      `SELECT l.entity_type, l.entity_key, l.token, l.last_synced_at, l.last_sync_status,
              CASE l.entity_type
                WHEN 'supplier' THEN COALESCE((SELECT name FROM suppliers WHERE id = CAST(l.entity_key AS INTEGER)), 'Supplier #' || l.entity_key)
                WHEN 'sale_memo' THEN COALESCE((SELECT 'Sales Memo #' || memo_no FROM sales WHERE id = CAST(l.entity_key AS INTEGER)), 'Sale #' || l.entity_key)
                WHEN 'purchase_memo' THEN COALESCE((SELECT 'Purchase Memo #' || memo_no FROM purchases WHERE id = CAST(l.entity_key AS INTEGER)), 'Purchase #' || l.entity_key)
                WHEN 'fund_holder' THEN COALESCE((SELECT name FROM fund_holders WHERE id = CAST(l.entity_key AS INTEGER)), 'Holder #' || l.entity_key)
                ELSE l.entity_key
              END as label
       FROM portal_share_links l
       WHERE l.is_active = 1
       ORDER BY l.updated_at DESC`
    ).all<{
      entity_type: UniversalDocType;
      entity_key: string;
      token: string;
      last_synced_at: string | null;
      last_sync_status: string;
      label: string;
    }>(),
  ]);

  const items = [
    ...custLinks.results.map((r) => ({
      type: 'customer' as PortalEntityType,
      key: String(r.customer_id),
      label: r.label,
      sublabel: r.sublabel,
      url: buildPublicShareUrl(portalUrl, r.token),
      last_synced_at: r.last_synced_at,
      last_sync_status: r.last_sync_status,
    })),
    ...uniLinks.results.map((r) => ({
      type: r.entity_type as PortalEntityType,
      key: r.entity_key,
      label: r.label,
      sublabel: '',
      url: buildUniversalShareUrl(portalUrl, r.entity_type, r.token),
      last_synced_at: r.last_synced_at,
      last_sync_status: r.last_sync_status,
    })),
  ];

  return c.json({ items, portal_configured: Boolean(portalUrl) });
});

share.get('/status', async (c) => {
  const target = parseTarget(c.req.query('type'), c.req.query('key'));
  if (!target) return c.json({ error: 'Valid type and key are required' }, 400);
  const user = c.get('user');
  if (!hasPerm(user, 'share_links') || !hasPerm(user, requiredPermFor(target.type))) {
    return c.json({ error: 'Forbidden for this share type' }, 403);
  }
  const status = await getPortalShareStatus(c.env.DB, c.env, target.type, target.key);
  return c.json(status);
});

share.post('/enable', async (c) => {
  const body = await c.req.json<{ type?: string; key?: string | number }>().catch((): { type?: string; key?: string | number } => ({}));
  const target = parseTarget(body.type, body.key !== undefined ? String(body.key) : undefined);
  if (!target) return c.json({ error: 'Valid type and key are required' }, 400);
  const user = c.get('user');
  if (!hasPerm(user, 'share_links') || !hasPerm(user, requiredPermFor(target.type))) {
    return c.json({ error: 'Forbidden for this share type' }, 403);
  }
  const result = await enableOrSyncPortalShare(c.env.DB, c.env, target.type, target.key);
  await logAudit(c.env.DB, user.id, 'share_enable', target.type, Number(target.key) || 0, JSON.stringify({ key: target.key, sync_ok: result.sync_ok }));
  return c.json(result);
});

share.post('/regenerate', async (c) => {
  const body = await c.req.json<{ type?: string; key?: string | number }>().catch((): { type?: string; key?: string | number } => ({}));
  const target = parseTarget(body.type, body.key !== undefined ? String(body.key) : undefined);
  if (!target) return c.json({ error: 'Valid type and key are required' }, 400);
  const user = c.get('user');
  if (!hasPerm(user, 'share_links') || !hasPerm(user, requiredPermFor(target.type))) {
    return c.json({ error: 'Forbidden for this share type' }, 403);
  }
  const result = await regeneratePortalShare(c.env.DB, c.env, target.type, target.key);
  await logAudit(c.env.DB, user.id, 'share_regenerate', target.type, Number(target.key) || 0, JSON.stringify({ key: target.key, sync_ok: result.sync_ok }));
  return c.json(result);
});

share.delete('/revoke', async (c) => {
  const target = parseTarget(c.req.query('type'), c.req.query('key'));
  if (!target) return c.json({ error: 'Valid type and key are required' }, 400);
  const user = c.get('user');
  if (!hasPerm(user, 'share_links') || !hasPerm(user, requiredPermFor(target.type))) {
    return c.json({ error: 'Forbidden for this share type' }, 403);
  }
  const result = await revokePortalShare(c.env.DB, c.env, target.type, target.key);
  await logAudit(c.env.DB, user.id, 'share_revoke', target.type, Number(target.key) || 0, JSON.stringify({ key: target.key }));
  return c.json(result);
});

export default share;
