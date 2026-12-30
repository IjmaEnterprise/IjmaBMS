import { Hono } from 'hono';
import bcrypt from 'bcryptjs';
import { authMiddleware, requirePerm } from '../middleware/auth';
import { resolvePermissions, sanitizePermissionsInput, type Role } from '../lib/permissions';
import { logAudit } from '../lib/audit';
import type { AppVariables, Env } from '../types';

const VALID_ROLES: Role[] = ['admin', 'manager', 'accounts', 'sales'];

const users = new Hono<{ Bindings: Env; Variables: AppVariables }>();

users.use('*', authMiddleware, requirePerm('tab_settings_users'));

function toDbRole(role: Role): { dbRole: 'admin' | 'accounts' | 'sales'; roleLabel: string } {
  if (role === 'manager') return { dbRole: 'accounts', roleLabel: 'manager' };
  return { dbRole: role, roleLabel: '' };
}

function fromDbRole(dbRole: 'admin' | 'accounts' | 'sales', roleLabel: string | null | undefined): Role {
  if (roleLabel === 'manager' && dbRole !== 'admin') return 'manager';
  return dbRole;
}

users.get('/', async (c) => {
  const { results } = await c.env.DB.prepare(
    "SELECT id, name, username, role, COALESCE(role_label, '') as role_label, lang, is_active, permissions, created_at FROM users ORDER BY id ASC"
  ).all<{
    id: number;
    name: string;
    username: string;
    role: 'admin' | 'accounts' | 'sales';
    role_label: string;
    lang: string;
    is_active: number;
    permissions: string | null;
    created_at: string;
  }>();

  const mapped = results.map((u) => {
    const effRole = fromDbRole(u.role, u.role_label);
    return {
      id: u.id,
      name: u.name,
      username: u.username,
      role: effRole,
      lang: u.lang,
      is_active: u.is_active,
      created_at: u.created_at,
      permissions: resolvePermissions(effRole, u.permissions),
    };
  });

  return c.json({ users: mapped });
});

users.post('/', async (c) => {
  const current = c.get('user');
  const { name, username, password, role, permissions } = await c.req.json<{
    name: string;
    username: string;
    password: string;
    role: Role;
    permissions?: unknown;
  }>();

  if (!name || !username || !password || password.length < 4 || !VALID_ROLES.includes(role)) {
    return c.json({ error: 'Name, username, password (min 4 chars), and valid role are required' }, 400);
  }
  if (role === 'admin' && current.role !== 'admin') {
    return c.json({ error: 'Only an Admin can create another Admin account' }, 403);
  }

  const permJson =
    role === 'admin'
      ? null
      : permissions !== undefined
      ? JSON.stringify(sanitizePermissionsInput(role, permissions))
      : null;

  const { dbRole, roleLabel } = toDbRole(role);
  const hash = await bcrypt.hash(password, 10);
  try {
    const res = await c.env.DB.prepare(
      'INSERT INTO users (name, username, password_hash, role, role_label, permissions) VALUES (?, ?, ?, ?, ?, ?)'
    )
      .bind(name.trim(), username.trim().toLowerCase(), hash, dbRole, roleLabel, permJson)
      .run();
    const newId = Number(res.meta.last_row_id);
    await logAudit(c.env.DB, current.id, 'create', 'users', newId, JSON.stringify({ username: username.trim().toLowerCase(), role }));
    return c.json({ id: newId }, 201);
  } catch {
    return c.json({ error: 'Username already exists' }, 409);
  }
});

users.patch('/:id', async (c) => {
  const current = c.get('user');
  const id = Number(c.req.param('id'));
  const target = await c.env.DB.prepare(
    "SELECT id, username, role, COALESCE(role_label, '') as role_label, permissions FROM users WHERE id = ?"
  )
    .bind(id)
    .first<{ id: number; username: string; role: 'admin' | 'accounts' | 'sales'; role_label: string; permissions: string | null }>();
  if (!target) return c.json({ error: 'User not found' }, 404);
  const targetEffRole = fromDbRole(target.role, target.role_label);

  const { name, role, is_active, password, permissions } = await c.req.json<{
    name?: string;
    role?: Role;
    is_active?: number;
    password?: string;
    permissions?: unknown;
  }>();

  if (role && !VALID_ROLES.includes(role)) {
    return c.json({ error: 'Invalid role' }, 400);
  }
  if (targetEffRole === 'admin' && current.role !== 'admin') {
    return c.json({ error: 'Only an Admin can edit an Admin account' }, 403);
  }
  if (role === 'admin' && current.role !== 'admin') {
    return c.json({ error: 'Only an Admin can assign Admin role' }, 403);
  }
  if (id === current.id && (is_active === 0 || (role && role !== 'admin'))) {
    return c.json({ error: 'Cannot deactivate or demote your own admin account' }, 400);
  }
  if (password !== undefined && password.length < 4) {
    return c.json({ error: 'New password must be at least 4 characters' }, 400);
  }

  const effectiveRole: Role = role || targetEffRole;
  const { dbRole, roleLabel } = toDbRole(effectiveRole);
  let nextPermJson: string | null | undefined = undefined;
  if (effectiveRole === 'admin') {
    nextPermJson = null;
  } else if (permissions !== undefined) {
    nextPermJson = JSON.stringify(sanitizePermissionsInput(effectiveRole, permissions));
  } else if (role && role !== targetEffRole) {
    nextPermJson = null;
  }

  let passwordHash: string | null = null;
  if (password !== undefined) {
    passwordHash = await bcrypt.hash(password, 10);
  }

  if (nextPermJson !== undefined) {
    await c.env.DB.prepare(
      `UPDATE users
       SET name = COALESCE(?, name),
           role = ?,
           role_label = ?,
           is_active = COALESCE(?, is_active),
           password_hash = COALESCE(?, password_hash),
           permissions = ?
       WHERE id = ?`
    )
      .bind(name?.trim() || null, dbRole, roleLabel, is_active ?? null, passwordHash, nextPermJson, id)
      .run();
  } else {
    await c.env.DB.prepare(
      `UPDATE users
       SET name = COALESCE(?, name),
           role = ?,
           role_label = ?,
           is_active = COALESCE(?, is_active),
           password_hash = COALESCE(?, password_hash)
       WHERE id = ?`
    )
      .bind(name?.trim() || null, dbRole, roleLabel, is_active ?? null, passwordHash, id)
      .run();
  }

  await logAudit(
    c.env.DB,
    current.id,
    'edit',
    'users',
    id,
    JSON.stringify({
      username: target.username,
      role: effectiveRole,
      is_active,
      password_changed: password !== undefined,
      permissions_updated: nextPermJson !== undefined,
    })
  );

  return c.json({ ok: true });
});

users.delete('/:id', async (c) => {
  const current = c.get('user');
  const id = Number(c.req.param('id'));
  if (id === current.id) {
    return c.json({ error: 'Cannot delete your own account' }, 400);
  }
  const target = await c.env.DB.prepare('SELECT id, username, role FROM users WHERE id = ?')
    .bind(id)
    .first<{ id: number; username: string; role: Role }>();
  if (!target) return c.json({ error: 'User not found' }, 404);
  if (target.role === 'admin' && current.role !== 'admin') {
    return c.json({ error: 'Only an Admin can delete an Admin account' }, 403);
  }
  // Safe soft-disable if user has referenced history; hard-delete only if 0 references
  try {
    await c.env.DB.prepare('DELETE FROM users WHERE id = ?').bind(id).run();
    await logAudit(c.env.DB, current.id, 'delete', 'users', id, JSON.stringify({ username: target.username }));
    return c.json({ ok: true, deleted: true });
  } catch {
    await c.env.DB.prepare('UPDATE users SET is_active = 0 WHERE id = ?').bind(id).run();
    return c.json({ ok: true, deactivated: true, message: 'User has transaction history and was deactivated instead of deleted.' });
  }
});

export default users;
