import { createMiddleware } from 'hono/factory';
import { verify } from 'hono/jwt';
import {
  hasPerm,
  resolvePermissions,
  type BoolPermKey,
  type Role,
} from '../lib/permissions';
import type { AppVariables, Env, JwtUser, Lang } from '../types';

export const authMiddleware = createMiddleware<{
  Bindings: Env;
  Variables: AppVariables;
}>(async (c, next) => {
  const authHeader = c.req.header('Authorization');
  if (!authHeader?.startsWith('Bearer ')) {
    return c.json({ error: 'Unauthorized' }, 401);
  }

  const token = authHeader.slice(7);
  try {
    const payload = (await verify(token, c.env.JWT_SECRET, 'HS256')) as unknown as { id: number };
    const dbUser = await c.env.DB.prepare(
      'SELECT id, username, name, role, COALESCE(role_label, \'\') as role_label, lang, is_active, permissions FROM users WHERE id = ?'
    )
      .bind(payload.id)
      .first<{
        id: number;
        username: string;
        name: string;
        role: 'admin' | 'sales' | 'accounts';
        role_label: string;
        lang: Lang;
        is_active: number;
        permissions: string | null;
      }>();

    if (!dbUser || !dbUser.is_active) {
      return c.json({ error: 'Account inactive or not found' }, 401);
    }

    const effectiveRole: Role =
      dbUser.role_label === 'manager' && dbUser.role !== 'admin' ? 'manager' : dbUser.role;

    const resolved: JwtUser = {
      id: dbUser.id,
      username: dbUser.username,
      name: dbUser.name,
      role: effectiveRole,
      lang: dbUser.lang,
      permissions: resolvePermissions(effectiveRole, dbUser.permissions),
    };

    c.set('user', resolved);
    await next();
  } catch {
    return c.json({ error: 'Invalid or expired token' }, 401);
  }
});

export function requireRole(...roles: Role[]) {
  return createMiddleware<{
    Bindings: Env;
    Variables: AppVariables;
  }>(async (c, next) => {
    const user = c.get('user');
    if (!user || !roles.includes(user.role)) {
      return c.json({ error: 'Forbidden' }, 403);
    }
    await next();
  });
}

export function requirePerm(perm: BoolPermKey) {
  return createMiddleware<{
    Bindings: Env;
    Variables: AppVariables;
  }>(async (c, next) => {
    const user = c.get('user');
    if (!user || !hasPerm(user, perm)) {
      return c.json({ error: 'Forbidden: you do not have permission for this section' }, 403);
    }
    await next();
  });
}

export function requireAnyPerm(...perms: BoolPermKey[]) {
  return createMiddleware<{
    Bindings: Env;
    Variables: AppVariables;
  }>(async (c, next) => {
    const user = c.get('user');
    if (!user || !perms.some((p) => hasPerm(user, p))) {
      return c.json({ error: 'Forbidden: you do not have permission for this action' }, 403);
    }
    await next();
  });
}
