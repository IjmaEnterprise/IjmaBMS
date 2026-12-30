import { Hono } from 'hono';
import { authMiddleware, requireRole } from '../middleware/auth';
import { logAudit } from '../lib/audit';
import {
  enableOrSyncPortalShare,
  getPortalShareStatus,
  regeneratePortalShare,
  revokePortalShare,
  type PortalEntityType,
} from '../lib/portalShare';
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

function allowedRolesFor(type: PortalEntityType): string[] {
  if (type === 'customer' || type === 'sale_memo') return ['admin', 'accounts', 'sales'];
  return ['admin', 'accounts'];
}

const share = new Hono<{ Bindings: Env; Variables: AppVariables }>();
share.use('*', authMiddleware, requireRole('admin', 'accounts', 'sales'));

share.get('/status', async (c) => {
  const target = parseTarget(c.req.query('type'), c.req.query('key'));
  if (!target) return c.json({ error: 'Valid type and key are required' }, 400);
  const user = c.get('user');
  if (!allowedRolesFor(target.type).includes(user.role)) {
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
  if (!allowedRolesFor(target.type).includes(user.role)) {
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
  if (!allowedRolesFor(target.type).includes(user.role)) {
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
  if (!allowedRolesFor(target.type).includes(user.role)) {
    return c.json({ error: 'Forbidden for this share type' }, 403);
  }
  const result = await revokePortalShare(c.env.DB, c.env, target.type, target.key);
  await logAudit(c.env.DB, user.id, 'share_revoke', target.type, Number(target.key) || 0, JSON.stringify({ key: target.key }));
  return c.json(result);
});

export default share;
