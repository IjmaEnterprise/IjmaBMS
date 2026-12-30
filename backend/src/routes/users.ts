import { Hono } from 'hono';
import bcrypt from 'bcryptjs';
import { authMiddleware, requireRole } from '../middleware/auth';
import type { AppVariables, Env, Role } from '../types';

const users = new Hono<{ Bindings: Env; Variables: AppVariables }>();

users.use('*', authMiddleware, requireRole('admin'));

users.get('/', async (c) => {
  const { results } = await c.env.DB.prepare(
    'SELECT id, name, username, role, lang, is_active, created_at FROM users ORDER BY id ASC'
  ).all();
  return c.json({ users: results });
});

users.post('/', async (c) => {
  const { name, username, password, role } = await c.req.json<{
    name: string;
    username: string;
    password: string;
    role: Role;
  }>();

  if (!name || !username || !password || password.length < 4 || !['admin', 'sales', 'accounts'].includes(role)) {
    return c.json({ error: 'Name, username, password (min 4 chars), and valid role are required' }, 400);
  }

  const hash = await bcrypt.hash(password, 10);
  try {
    const res = await c.env.DB.prepare(
      'INSERT INTO users (name, username, password_hash, role) VALUES (?, ?, ?, ?)'
    )
      .bind(name.trim(), username.trim().toLowerCase(), hash, role)
      .run();
    return c.json({ id: res.meta.last_row_id }, 201);
  } catch {
    return c.json({ error: 'Username already exists' }, 409);
  }
});

users.patch('/:id', async (c) => {
  const current = c.get('user');
  const id = Number(c.req.param('id'));
  const { name, role, is_active, password } = await c.req.json<{
    name?: string;
    role?: Role;
    is_active?: number;
    password?: string;
  }>();

  if (role && !['admin', 'sales', 'accounts'].includes(role)) {
    return c.json({ error: 'Invalid role' }, 400);
  }
  if (id === current.id && (is_active === 0 || (role && role !== 'admin'))) {
    return c.json({ error: 'Cannot deactivate or demote your own admin account' }, 400);
  }
  if (password !== undefined && password.length < 4) {
    return c.json({ error: 'New password must be at least 4 characters' }, 400);
  }

  let passwordHash: string | null = null;
  if (password !== undefined) {
    passwordHash = await bcrypt.hash(password, 10);
  }

  await c.env.DB.prepare(
    `UPDATE users
     SET name = COALESCE(?, name),
         role = COALESCE(?, role),
         is_active = COALESCE(?, is_active),
         password_hash = COALESCE(?, password_hash)
     WHERE id = ?`
  )
    .bind(name?.trim() || null, role ?? null, is_active ?? null, passwordHash, id)
    .run();

  return c.json({ ok: true });
});

export default users;
