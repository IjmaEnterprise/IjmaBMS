import { Hono } from 'hono';
import { authMiddleware, requireAnyPerm, requirePerm } from '../middleware/auth';
import { hasPerm, isAccountAllowed } from '../lib/permissions';
import { recalculateAllInventory } from '../lib/inventory';
import { syncAccountBalances } from '../lib/cashflow';
import { logAudit } from '../lib/audit';
import { ensureLiabilityFundTables } from '../lib/liabilityFunds';
import { ensureDraftAndCounterTables } from '../lib/salesDrafts';
import { ensureReferrerTables } from '../lib/referrers';
import { buildRawSqlDump, computeBackupDigest, type SqlDumpTable } from '../lib/backupSql';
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

const SHOP_SETTING_KEYS = new Set([
  'shop_name',
  'shop_name_en',
  'shop_name_bn',
  'shop_tagline',
  'shop_address',
  'shop_phone',
  'print_paper_size',
  'print_header_note',
  'print_footer_note',
]);

const PRICING_SETTING_KEYS = new Set([
  'default_margin_pct',
  'memo_series_prefix',
  'memo_next_seq',
  'cable_goj_per_coil',
  'flexiload_comm_per_1000',
  'card_comm_per_1000',
  'mfs_comm_per_1000',
  'prevent_negative_stock',
]);

settings.put('/', requireAnyPerm('tab_settings_shop', 'tab_settings_pricing'), async (c) => {
  const body = await c.req.json<Record<string, string>>();
  const user = c.get('user');

  // Enforce strict per-tab key permissions (prevents shop-only users from altering margins or stock protection)
  const canShop = hasPerm(user, 'tab_settings_shop');
  const canPricing = hasPerm(user, 'tab_settings_pricing');
  const canEditMargin = hasPerm(user, 'edit_price_margin');

  const existingRes = await c.env.DB.prepare('SELECT key, value FROM settings').all<{ key: string; value: string }>();
  const existingMap: Record<string, string> = {};
  for (const r of existingRes.results) existingMap[r.key] = r.value;

  const payload: Record<string, string> = {};
  for (const [k, rawVal] of Object.entries(body)) {
    const val = String(rawVal ?? '');
    if (existingMap[k] === val) continue; // unchanged key
    if (SHOP_SETTING_KEYS.has(k)) {
      if (!canShop) return c.json({ error: `Forbidden: no permission to modify shop setting "${k}"` }, 403);
      payload[k] = val;
    } else if (PRICING_SETTING_KEYS.has(k)) {
      if (!canPricing) return c.json({ error: `Forbidden: no permission to modify pricing/rule setting "${k}"` }, 403);
      if (k === 'default_margin_pct' && !canEditMargin) {
        return c.json({ error: 'Forbidden: you do not have permission to edit default margin %' }, 403);
      }
      payload[k] = val;
    } else if (user.role === 'admin') {
      payload[k] = val;
    }
  }

  // Keep portal-facing aliases in sync when shop profile fields are saved
  if (payload.shop_name_en !== undefined && payload.shop_name === undefined) {
    payload.shop_name = payload.shop_name_en;
  }
  if (payload.print_header_note !== undefined && payload.shop_tagline === undefined) {
    payload.shop_tagline = payload.print_header_note;
  }

  const stmts = Object.entries(payload).map(([key, value]) =>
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
  const user = c.get('user');
  const includeAll = c.req.query('all') === '1' && (hasPerm(user, 'tab_settings_users') || hasPerm(user, 'tab_settings_accounts'));
  await syncAccountBalances(c.env.DB);
  const { results } = await c.env.DB.prepare(
    'SELECT id, name, type, opening_balance, opening_date, is_active FROM accounts ORDER BY id ASC'
  ).all<{
    id: number;
    name: string;
    type: string;
    opening_balance: number;
    opening_date: string | null;
    is_active: number;
  }>();

  const hideCash = !hasPerm(user, 'view_cash_balance');
  const filtered = includeAll
    ? results
    : results.filter((a) => isAccountAllowed(user, a.id));

  const accounts = filtered.map((a) => ({
    ...a,
    opening_balance: hideCash && !includeAll ? 0 : a.opening_balance,
    balance_hidden: hideCash && !includeAll ? true : undefined,
  }));

  return c.json({ accounts });
});

settings.post('/accounts', requirePerm('tab_settings_accounts'), async (c) => {
  const { name, type } = await c.req.json<{
    name: string;
    type: 'cash' | 'bank' | 'mfs' | 'sim' | 'flexiload';
  }>();

  if (!name || !['cash', 'bank', 'mfs', 'sim', 'flexiload'].includes(type)) {
    return c.json({ error: 'Valid name and type (cash, bank, mfs, sim, flexiload) are required' }, 400);
  }

  // Accounts always start at 0 — opening/capital funds must enter via Capital & Fund Sources for balanced accounting
  const res = await c.env.DB.prepare(
    'INSERT INTO accounts (name, type, opening_balance) VALUES (?, ?, 0)'
  )
    .bind(name.trim(), type)
    .run();

  return c.json({ id: res.meta.last_row_id }, 201);
});

settings.patch('/accounts/:id', requirePerm('tab_settings_accounts'), async (c) => {
  const id = Number(c.req.param('id'));
  const { name, is_active } = await c.req.json<{ name?: string; is_active?: number }>();
  if (name !== undefined && !name.trim()) return c.json({ error: 'Name required' }, 400);
  if (id === 1 && is_active === 0) {
    return c.json({ error: 'Main Cash account cannot be deactivated' }, 400);
  }
  if (name !== undefined) {
    await c.env.DB.prepare('UPDATE accounts SET name = ? WHERE id = ?')
      .bind(name.trim(), id)
      .run();
  }
  if (is_active === 0 || is_active === 1) {
    await c.env.DB.prepare('UPDATE accounts SET is_active = ? WHERE id = ?')
      .bind(is_active, id)
      .run();
  }
  await syncAccountBalances(c.env.DB);
  return c.json({ ok: true });
});

settings.get('/audit-log', requirePerm('tab_settings_controls'), async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT a.*, u.name as user_name
     FROM audit_log a
     LEFT JOIN users u ON u.id = a.user_id
     ORDER BY a.id DESC LIMIT 100`
  ).all();
  return c.json({ items: results });
});

const BACKUP_TABLES_INSERT_ORDER = [
  'settings',
  'accounts',
  'suppliers',
  'customers',
  'referrers',
  'main_categories',
  'sub_categories',
  'brands',
  'discount_groups',
  'products',
  'variants',
  'expense_categories',
  'expenses',
  'recurring_bills',
  'staff_members',
  'staff_payments',
  'capital_entries',
  'fund_holders',
  'fund_transactions',
  'recharge_cards',
  'card_transactions',
  'mobile_transactions',
  'account_reconciliations',
  'purchases',
  'purchase_items',
  'sales',
  'sale_items',
  'sale_drafts',
  'daily_cash_counter',
  'stock_batches',
  'stock_moves',
  'party_payments',
  'payment_allocations',
  'account_transactions',
  'returns',
  'chart_of_accounts',
  'journal_entries',
  'journal_lines',
  'accounting_periods',
];

async function ensureAllExtensionTables(db: D1Database): Promise<void> {
  await ensureLiabilityFundTables(db);
  await ensureDraftAndCounterTables(db);
  await ensureReferrerTables(db, true);
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS payment_allocations (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        payment_id INTEGER NOT NULL REFERENCES party_payments(id) ON DELETE CASCADE,
        party_type TEXT NOT NULL CHECK(party_type IN ('customer', 'supplier')),
        memo_id INTEGER NOT NULL,
        memo_no TEXT NOT NULL DEFAULT '',
        amount REAL NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`
    )
    .run();
}

settings.get('/backup', requirePerm('tab_settings_controls'), async (c) => {
  await ensureAllExtensionTables(c.env.DB);
  const excluded = new Set(['users', 'audit_log', 'audit_logs', 'd1_migrations']);
  const ordered = [...BACKUP_TABLES_INSERT_ORDER];

  // Auto-discover any extra tables so future schema additions are never missed in backups
  try {
    const { results: discovered } = await c.env.DB.prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY name ASC"
    ).all<{ name: string }>();
    for (const row of discovered) {
      if (!excluded.has(row.name) && !ordered.includes(row.name)) {
        ordered.push(row.name);
      }
    }
  } catch {
    // Fallback to known table list
  }

  const tables: Record<string, unknown[]> = {};
  for (const tbl of ordered) {
    try {
      const { results } = await c.env.DB.prepare(`SELECT * FROM ${tbl}`).all();
      tables[tbl] = results;
    } catch {
      tables[tbl] = [];
    }
  }

  const digest = await computeBackupDigest(tables);

  return c.json({
    exported_at: new Date().toISOString(),
    database: 'ijma_bms_db',
    table_count: ordered.length,
    total_rows: digest.total_rows,
    row_counts: digest.row_counts,
    checksum: digest.checksum,
    tables,
  });
});

// Full Raw SQLite (.sql) Dump Export — includes schemas, indexes, users, and every single row in strict FK order
settings.get('/backup-sql', requirePerm('tab_settings_controls'), async (c) => {
  await ensureAllExtensionTables(c.env.DB);
  const skipInternal = new Set(['d1_migrations']);
  const preferredOrder = ['users', ...BACKUP_TABLES_INSERT_ORDER, 'audit_log', 'audit_logs'];

  const { results: masterTables } = await c.env.DB.prepare(
    "SELECT name, sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY name ASC"
  ).all<{ name: string; sql: string | null }>();

  const schemaMap = new Map<string, string>();
  for (const row of masterTables) {
    if (!skipInternal.has(row.name) && row.sql) {
      schemaMap.set(row.name, row.sql);
    }
  }

  const ordered: string[] = [];
  for (const t of preferredOrder) {
    if (schemaMap.has(t) && !ordered.includes(t)) ordered.push(t);
  }
  for (const name of schemaMap.keys()) {
    if (!ordered.includes(name)) ordered.push(name);
  }

  const { results: masterIndexes } = await c.env.DB.prepare(
    "SELECT sql FROM sqlite_master WHERE type = 'index' AND sql IS NOT NULL AND tbl_name NOT LIKE 'sqlite_%' AND tbl_name NOT LIKE '_cf_%' ORDER BY name ASC"
  ).all<{ sql: string }>();

  const dumpTables: SqlDumpTable[] = [];
  const rawTablesMap: Record<string, unknown[]> = {};
  for (const tbl of ordered) {
    try {
      const { results } = await c.env.DB.prepare(`SELECT * FROM "${tbl}"`).all<Record<string, unknown>>();
      dumpTables.push({ name: tbl, createSql: schemaMap.get(tbl) || '', rows: results });
      rawTablesMap[tbl] = results;
    } catch {
      dumpTables.push({ name: tbl, createSql: schemaMap.get(tbl) || '', rows: [] });
      rawTablesMap[tbl] = [];
    }
  }

  const exportedAt = new Date().toISOString();
  const digest = await computeBackupDigest(rawTablesMap);
  const dump = buildRawSqlDump({
    database: 'ijma_bms_db',
    exportedAt,
    checksum: digest.checksum,
    tables: dumpTables,
    indexes: masterIndexes.map((r) => r.sql),
  });

  return c.json({
    filename: `ijma_bms_raw_backup_${exportedAt.slice(0, 10)}.sql`,
    exported_at: exportedAt,
    database: 'ijma_bms_db',
    table_count: dump.table_count,
    total_rows: dump.total_rows,
    row_counts: digest.row_counts,
    checksum: digest.checksum,
    sql: dump.sql,
  });
});

settings.post('/restore', requirePerm('tab_settings_controls'), async (c) => {
  const currentUser = c.get('user');
  const body = await c.req
    .json<{
      tables?: Record<string, Record<string, unknown>[]>;
      expected_total_rows?: number;
      expected_checksum?: string;
    }>()
    .catch(() => null);
  if (!body?.tables || typeof body.tables !== 'object') {
    return c.json({ error: 'Invalid backup file' }, 400);
  }

  // Verify SHA-256 integrity BEFORE wiping any existing data (prevents restoring a truncated/corrupted file)
  let checksumVerified: boolean | null = null;
  if (typeof body.expected_checksum === 'string' && body.expected_checksum.trim()) {
    const computed = await computeBackupDigest(body.tables);
    if (computed.checksum !== body.expected_checksum.trim()) {
      return c.json(
        { error: 'Backup file checksum mismatch — file may be corrupted or incomplete. Restore aborted safely.' },
        400
      );
    }
    checksumVerified = true;
  }

  await ensureAllExtensionTables(c.env.DB);

  const insertOrder = [...BACKUP_TABLES_INSERT_ORDER];
  const excludedRestore = new Set(['users', 'audit_log', 'audit_logs', 'd1_migrations']);
  const { results: realTablesRes } = await c.env.DB.prepare(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'"
  ).all<{ name: string }>();
  const validDbTables = new Set(realTablesRes.map((r) => r.name));
  for (const key of Object.keys(body.tables)) {
    if (/^[a-zA-Z0-9_]+$/.test(key) && validDbTables.has(key) && !excludedRestore.has(key) && !insertOrder.includes(key)) {
      insertOrder.push(key);
    }
  }
  const deleteOrder = [...insertOrder].reverse();

  const totalInputRows = insertOrder.reduce((sum, tbl) => {
    const rows = body.tables?.[tbl];
    return sum + (Array.isArray(rows) ? rows.length : 0);
  }, 0);
  if (totalInputRows === 0) {
    return c.json({ error: 'Backup file contains no restorable data' }, 400);
  }

  // Fetch valid user IDs so foreign keys to users(id) never fail across machines
  const { results: userRows } = await c.env.DB.prepare('SELECT id FROM users').all<{ id: number }>();
  const validUserIds = new Set(userRows.map((u) => Number(u.id)));
  const fallbackUserId = validUserIds.has(currentUser.id)
    ? currentUser.id
    : (userRows[0]?.id ?? null);

  for (const tbl of deleteOrder) {
    // Preserve seeded reference tables (like chart_of_accounts) when restoring an older backup that omits them
    if (tbl === 'chart_of_accounts' && !Array.isArray(body.tables[tbl])) {
      continue;
    }
    try {
      await c.env.DB.prepare(`DELETE FROM ${tbl}`).run();
    } catch {
      // Ignore if table doesn't exist
    }
  }

  let restoredRows = 0;
  let skippedRows = 0;
  const tableStats: Record<string, { restored: number; skipped: number }> = {};
  const errors: string[] = [];

  // Track restored IDs for nullable foreign key safety (e.g. account_id=0 or deleted supplier/customer)
  const restoredIds: Record<string, Set<number>> = {
    accounts: new Set(),
    suppliers: new Set(),
    customers: new Set(),
    brands: new Set(),
    discount_groups: new Set(),
    purchases: new Set(),
  };

  const nullableFkTables: Record<string, string> = {
    account_id: 'accounts',
    source_account_id: 'accounts',
    supplier_id: 'suppliers',
    customer_id: 'customers',
    brand_id: 'brands',
    discount_group_id: 'discount_groups',
    purchase_id: 'purchases',
  };

  for (const tbl of insertOrder) {
    const rows = body.tables[tbl];
    if (!Array.isArray(rows) || rows.length === 0) continue;

    // Inspect actual table columns (including NOT NULL constraints) so extra/legacy columns or dangling FKs never break restore
    let validCols: Set<string>;
    const notNullCols = new Set<string>();
    try {
      const { results: colInfo } = await c.env.DB.prepare(`PRAGMA table_info(${tbl})`).all<{
        name: string;
        notnull: number;
      }>();
      validCols = new Set(colInfo.map((col) => col.name));
      for (const col of colInfo) {
        if (Number(col.notnull) === 1) notNullCols.add(col.name);
      }
    } catch (err) {
      skippedRows += rows.length;
      tableStats[tbl] = { restored: 0, skipped: rows.length };
      if (errors.length < 15) {
        errors.push(`${tbl}: table missing (${err instanceof Error ? err.message : String(err)})`);
      }
      continue;
    }

    if (validCols.size === 0) {
      skippedRows += rows.length;
      tableStats[tbl] = { restored: 0, skipped: rows.length };
      if (errors.length < 15) errors.push(`${tbl}: table does not exist`);
      continue;
    }

    let tblRestored = 0;
    let tblSkipped = 0;
    const stmts: D1PreparedStatement[] = [];

    for (const row of rows) {
      if (!row || typeof row !== 'object') {
        tblSkipped++;
        continue;
      }
      const cols = Object.keys(row).filter((k) => /^[a-zA-Z0-9_]+$/.test(k) && validCols.has(k));
      if (cols.length === 0) {
        tblSkipped++;
        continue;
      }

      const vals = cols.map((k) => {
        let val = row[k] ?? null;
        // Remap user_id / created_by / locked_by if user doesn't exist on this machine
        if ((k === 'user_id' || k === 'created_by' || k === 'locked_by') && val !== null) {
          const num = Number(val);
          if (!validUserIds.has(num)) {
            val = fallbackUserId;
          }
        }
        // Clean dangling FKs (e.g. 0 or referencing a deleted parent) while respecting NOT NULL constraints
        const refTbl = nullableFkTables[k];
        if (refTbl && val !== null && tbl !== refTbl) {
          const num = Number(val);
          if (num === 0 || (restoredIds[refTbl].size > 0 && !restoredIds[refTbl].has(num))) {
            if (notNullCols.has(k)) {
              if (refTbl === 'accounts') {
                const firstAcc = restoredIds.accounts.values().next().value;
                val = firstAcc ?? 1;
              }
            } else {
              val = null;
            }
          }
        }
        return val;
      });

      const placeholders = cols.map(() => '?').join(', ');
      stmts.push(
        c.env.DB.prepare(`INSERT OR REPLACE INTO ${tbl} (${cols.join(', ')}) VALUES (${placeholders})`).bind(...vals)
      );

      if (restoredIds[tbl] && row.id !== undefined && row.id !== null) {
        restoredIds[tbl].add(Number(row.id));
      }
    }

    for (let i = 0; i < stmts.length; i += 100) {
      const chunk = stmts.slice(i, i + 100);
      try {
        await c.env.DB.batch(chunk);
        tblRestored += chunk.length;
      } catch {
        for (const s of chunk) {
          try {
            await s.run();
            tblRestored++;
          } catch (err) {
            tblSkipped++;
            if (errors.length < 15) {
              errors.push(`${tbl}: ${err instanceof Error ? err.message : String(err)}`);
            }
          }
        }
      }
    }

    restoredRows += tblRestored;
    skippedRows += tblSkipped;
    tableStats[tbl] = { restored: tblRestored, skipped: tblSkipped };
  }

  // Re-sync account balances from the deterministic Forward Cash Ledger (incl. restored fund_transactions)
  await syncAccountBalances(c.env.DB).catch(() => {});

  const expectedRows =
    typeof body.expected_total_rows === 'number' && body.expected_total_rows > 0
      ? body.expected_total_rows
      : totalInputRows;

  return c.json({
    ok: true,
    restored_rows: restoredRows,
    expected_rows: expectedRows,
    skipped_rows: skippedRows,
    verified_100_pct: skippedRows === 0 && restoredRows === expectedRows,
    checksum_verified: checksumVerified,
    table_stats: tableStats,
    errors,
  });
});

// Admin Inventory & Historical COGS Reconciliation (Bulk Chronological FIFO Replay)
settings.post('/recalculate-inventory', requirePerm('tab_settings_controls'), async (c) => {
  const user = c.get('user');
  const dryRun = c.req.query('dry_run') === '1' || c.req.query('dry_run') === 'true';

  const summary = await recalculateAllInventory(c.env.DB, { dryRun });

  const stockChanged = summary.details.filter(
    (d) => Math.abs(d.new_stock_qty - d.old_stock_qty) >= 0.0001
  );
  const wacChanged = summary.details.filter(
    (d) => Math.abs(d.new_cost_wac - d.old_cost_wac) >= 0.01
  );

  if (!dryRun) {
    await logAudit(
      c.env.DB,
      user.id,
      'recalculate_inventory',
      'variants',
      null,
      JSON.stringify({
        variants_recalculated: summary.variants_recalculated,
        stock_changed: stockChanged.length,
        wac_changed: wacChanged.length,
        affected_sales_count: summary.affected_sales_count,
        profit_delta: summary.profit_delta,
      })
    );
  }

  return c.json({
    ok: true,
    dry_run: dryRun,
    variants_recalculated: summary.variants_recalculated,
    stock_changed_count: stockChanged.length,
    wac_changed_count: wacChanged.length,
    affected_sales_count: summary.affected_sales_count,
    profit_delta: summary.profit_delta,
    estimated_sales_count: summary.estimated_sales_count,
    sample_changes: summary.details
      .filter(
        (d) =>
          Math.abs(d.new_stock_qty - d.old_stock_qty) >= 0.0001 ||
          Math.abs(d.new_cost_wac - d.old_cost_wac) >= 0.01 ||
          d.affected_sales_count > 0
      )
      .slice(0, 25),
  });
});

export default settings;
