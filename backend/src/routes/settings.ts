import { Hono } from 'hono';
import { authMiddleware, requireRole } from '../middleware/auth';
import type { AppVariables, Env } from '../types';

const settings = new Hono<{ Bindings: Env; Variables: AppVariables }>();

settings.use('*', authMiddleware);

settings.get('/', async (c) => {
  const { results } = await c.env.DB.prepare('SELECT key, value FROM settings').all<{
    key: string;
    value: string;
  }>();

  const map: Record<string, string> = {};
  for (const row of results) {
    map[row.key] = row.value;
  }
  return c.json({ settings: map });
});

settings.put('/', requireRole('admin'), async (c) => {
  const body = await c.req.json<Record<string, string>>();
  const user = c.get('user');

  const stmts = Object.entries(body).map(([key, value]) =>
    c.env.DB.prepare(
      "INSERT INTO settings (key, value, updated_at) VALUES (?, ?, datetime('now')) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')"
    ).bind(key, String(value ?? ''))
  );

  if (stmts.length > 0) {
    await c.env.DB.batch(stmts);
    await c.env.DB.prepare(
      'INSERT INTO audit_log (user_id, action, table_name, details) VALUES (?, ?, ?, ?)'
    )
      .bind(user.id, 'update', 'settings', JSON.stringify(Object.keys(body)))
      .run();
  }

  return c.json({ ok: true });
});

settings.get('/accounts', async (c) => {
  const { results } = await c.env.DB.prepare(
    'SELECT id, name, type, opening_balance, opening_date, is_active FROM accounts ORDER BY id ASC'
  ).all();
  return c.json({ accounts: results });
});

settings.post('/accounts', requireRole('admin'), async (c) => {
  const { name, type, opening_balance } = await c.req.json<{
    name: string;
    type: 'cash' | 'bank' | 'mfs';
    opening_balance?: number;
  }>();

  if (!name || !['cash', 'bank', 'mfs'].includes(type)) {
    return c.json({ error: 'Valid name and type (cash, bank, mfs) are required' }, 400);
  }

  const res = await c.env.DB.prepare(
    'INSERT INTO accounts (name, type, opening_balance) VALUES (?, ?, ?)'
  )
    .bind(name.trim(), type, Number(opening_balance ?? 0))
    .run();

  return c.json({ id: res.meta.last_row_id }, 201);
});

settings.patch('/accounts/:id', requireRole('admin'), async (c) => {
  const id = Number(c.req.param('id'));
  const { name, opening_balance, opening_date } = await c.req.json<{ name?: string; opening_balance?: number; opening_date?: string }>();
  if (name !== undefined && !name.trim()) return c.json({ error: 'Name required' }, 400);
  await c.env.DB.prepare(
    'UPDATE accounts SET name = COALESCE(?, name), opening_balance = COALESCE(?, opening_balance), opening_date = COALESCE(?, opening_date) WHERE id = ?'
  )
    .bind(
      name !== undefined ? name.trim() : null,
      opening_balance !== undefined ? Number(opening_balance) : null,
      opening_date !== undefined ? opening_date : null,
      id
    )
    .run();
  return c.json({ ok: true });
});

settings.get('/audit-log', requireRole('admin'), async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT a.*, u.name as user_name
     FROM audit_log a
     LEFT JOIN users u ON u.id = a.user_id
     ORDER BY a.id DESC LIMIT 100`
  ).all();
  return c.json({ items: results });
});

settings.get('/backup', requireRole('admin'), async (c) => {
  const tableNames = [
    'settings',
    'accounts',
    'main_categories',
    'sub_categories',
    'brands',
    'discount_groups',
    'products',
    'variants',
    'suppliers',
    'customers',
    'purchases',
    'purchase_items',
    'sales',
    'sale_items',
    'stock_batches',
    'stock_moves',
    'expenses',
    'expense_categories',
    'staff_members',
    'staff_payments',
    'recurring_bills',
    'party_payments',
    'mobile_transactions',
    'account_transactions',
  ];

  const tables: Record<string, unknown[]> = {};
  for (const tbl of tableNames) {
    try {
      const { results } = await c.env.DB.prepare(`SELECT * FROM ${tbl}`).all();
      tables[tbl] = results;
    } catch {
      tables[tbl] = [];
    }
  }

  return c.json({
    exported_at: new Date().toISOString(),
    database: 'ijma_bms_db',
    tables,
  });
});

settings.post('/restore', requireRole('admin'), async (c) => {
  const body = await c.req.json<{ tables?: Record<string, Record<string, unknown>[]> }>();
  if (!body?.tables || typeof body.tables !== 'object') {
    return c.json({ error: 'Invalid backup file' }, 400);
  }

  const deleteOrder = [
    'sale_items',
    'sales',
    'stock_batches',
    'stock_moves',
    'purchase_items',
    'purchases',
    'account_transactions',
    'party_payments',
    'mobile_transactions',
    'staff_payments',
    'staff_members',
    'recurring_bills',
    'expenses',
    'expense_categories',
    'variants',
    'products',
    'discount_groups',
    'brands',
    'sub_categories',
    'main_categories',
    'suppliers',
    'customers',
    'accounts',
    'settings',
  ];

  const totalInputRows = deleteOrder.reduce((sum, tbl) => {
    const rows = body.tables?.[tbl];
    return sum + (Array.isArray(rows) ? rows.length : 0);
  }, 0);
  if (totalInputRows === 0) {
    return c.json({ error: 'Backup file contains no restorable data' }, 400);
  }

  for (const tbl of deleteOrder) {
    try {
      await c.env.DB.prepare(`DELETE FROM ${tbl}`).run();
    } catch {
      // Ignore if table doesn't exist
    }
  }

  const insertOrder = [...deleteOrder].reverse();
  let restoredRows = 0;
  let skippedRows = 0;

  try {
    await c.env.DB.prepare('PRAGMA foreign_keys = OFF').run();
  } catch {
    // Ignore
  }

  for (const tbl of insertOrder) {
    const rows = body.tables[tbl];
    if (!Array.isArray(rows) || rows.length === 0) continue;
    const stmts: D1PreparedStatement[] = [];
    for (const row of rows) {
      if (!row || typeof row !== 'object') {
        skippedRows++;
        continue;
      }
      const cols = Object.keys(row).filter((k) => /^[a-zA-Z0-9_]+$/.test(k));
      if (cols.length === 0) {
        skippedRows++;
        continue;
      }
      const placeholders = cols.map(() => '?').join(', ');
      const vals = cols.map((k) => row[k] ?? null);
      stmts.push(
        c.env.DB.prepare(`INSERT OR REPLACE INTO ${tbl} (${cols.join(', ')}) VALUES (${placeholders})`).bind(...vals)
      );
    }
    for (let i = 0; i < stmts.length; i += 100) {
      const chunk = stmts.slice(i, i + 100);
      try {
        await c.env.DB.batch(chunk);
        restoredRows += chunk.length;
      } catch {
        for (const s of chunk) {
          try {
            await s.run();
            restoredRows++;
          } catch {
            skippedRows++;
          }
        }
      }
    }
  }

  try {
    await c.env.DB.prepare('PRAGMA foreign_keys = ON').run();
  } catch {
    // Ignore
  }

  return c.json({ ok: true, restored_rows: restoredRows, skipped_rows: skippedRows });
});

export default settings;
