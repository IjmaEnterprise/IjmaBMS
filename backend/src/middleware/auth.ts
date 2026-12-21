import { createMiddleware } from 'hono/factory';
import { verify } from 'hono/jwt';
import type { AppVariables, Env, JwtUser, Role } from '../types';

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
    const payload = (await verify(token, c.env.JWT_SECRET, 'HS256')) as unknown as JwtUser;
    const dbUser = await c.env.DB.prepare(
      'SELECT id, username, name, role, lang, is_active FROM users WHERE id = ?'
    )
      .bind(payload.id)
      .first<JwtUser & { is_active: number }>();

    if (!dbUser || !dbUser.is_active) {
      return c.json({ error: 'Account inactive or not found' }, 401);
    }

    c.set('user', {
      id: dbUser.id,
      username: dbUser.username,
      name: dbUser.name,
      role: dbUser.role,
      lang: dbUser.lang,
    });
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
