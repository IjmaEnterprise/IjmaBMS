import { Hono } from 'hono';
import { sign } from 'hono/jwt';
import bcrypt from 'bcryptjs';
import { authMiddleware } from '../middleware/auth';
import { resolvePermissions, type Role } from '../lib/permissions';
import type { AppVariables, Env, Lang } from '../types';

const auth = new Hono<{ Bindings: Env; Variables: AppVariables }>();

auth.get('/status', async (c) => {
  const row = await c.env.DB.prepare('SELECT COUNT(*) as count FROM users').first<{ count: number }>();
  return c.json({ needsSetup: (row?.count ?? 0) === 0 });
});

auth.post('/setup', async (c) => {
  const existing = await c.env.DB.prepare('SELECT COUNT(*) as count FROM users').first<{ count: number }>();
  if ((existing?.count ?? 0) > 0) {
    return c.json({ error: 'Setup already completed' }, 400);
  }

  const body = await c.req.json<{ name: string; username: string; password: string }>();
  if (!body.name || !body.username || !body.password || body.password.length < 4) {
    return c.json({ error: 'Name, username, and password (min 4 chars) are required' }, 400);
  }

  const hash = await bcrypt.hash(body.password, 10);
  const res = await c.env.DB.prepare(
    'INSERT INTO users (name, username, password_hash, role, lang) VALUES (?, ?, ?, ?, ?)'
  )
    .bind(body.name.trim(), body.username.trim().toLowerCase(), hash, 'admin', 'en')
    .run();

  return c.json({ id: res.meta.last_row_id, message: 'Admin account created' }, 201);
});

auth.post('/login', async (c) => {
  const body = await c.req.json<{ username: string; password: string }>();
  if (!body.username || !body.password) {
    return c.json({ error: 'Username and password are required' }, 400);
  }

  const user = await c.env.DB.prepare(
    "SELECT id, name, username, password_hash, role, COALESCE(role_label, '') as role_label, lang, is_active, permissions FROM users WHERE username = ?"
  )
    .bind(body.username.trim().toLowerCase())
    .first<{
      id: number;
      name: string;
      username: string;
      password_hash: string;
      role: 'admin' | 'sales' | 'accounts';
      role_label: string;
      lang: Lang;
      is_active: number;
      permissions: string | null;
    }>();

  if (!user || !user.is_active) {
    return c.json({ error: 'Invalid credentials' }, 401);
  }

  const valid = await bcrypt.compare(body.password, user.password_hash);
  if (!valid) {
    return c.json({ error: 'Invalid credentials' }, 401);
  }

  const effectiveRole: Role =
    user.role_label === 'manager' && user.role !== 'admin' ? 'manager' : user.role;
  const permissions = resolvePermissions(effectiveRole, user.permissions);

  const payload = {
    id: user.id,
    username: user.username,
    name: user.name,
    role: effectiveRole,
    lang: user.lang,
    exp: Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 7, // 7 days
  };

  const token = await sign(payload, c.env.JWT_SECRET);
  return c.json({
    token,
    user: {
      id: user.id,
      username: user.username,
      name: user.name,
      role: effectiveRole,
      lang: user.lang,
      permissions,
    },
  });
});

auth.get('/me', authMiddleware, async (c) => {
  const current = c.get('user');
  return c.json({ user: current });
});

auth.patch('/lang', authMiddleware, async (c) => {
  const current = c.get('user');
  const { lang } = await c.req.json<{ lang: Lang }>();
  if (lang !== 'en' && lang !== 'bn') {
    return c.json({ error: 'Invalid language' }, 400);
  }

  await c.env.DB.prepare('UPDATE users SET lang = ? WHERE id = ?').bind(lang, current.id).run();
  return c.json({ lang });
});

export default auth;
