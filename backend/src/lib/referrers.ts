export const DEFAULT_REFERRER_TYPES = [
  'Electrician',
  'Motorcycle Technician',
  'Plumber',
  'Contractor',
  'Mason / Mistri',
  'Shop Partner',
  'Other',
] as const;

let ensuredOnce = false;

/**
 * Idempotently ensures the `referrers` table and `referrer_id` columns on `sales` & `sale_drafts` exist.
 * Safe to call repeatedly across both local and production Cloudflare D1 environments.
 */
export async function ensureReferrerTables(db: D1Database, force = false): Promise<void> {
  if (ensuredOnce && !force) return;

  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS referrers (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        type TEXT NOT NULL DEFAULT 'Electrician',
        phone TEXT NOT NULL DEFAULT '',
        address TEXT NOT NULL DEFAULT '',
        id_type TEXT NOT NULL DEFAULT 'NID',
        id_number TEXT NOT NULL DEFAULT '',
        photo_data TEXT NOT NULL DEFAULT '',
        id_photo_data TEXT NOT NULL DEFAULT '',
        note TEXT NOT NULL DEFAULT '',
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`
    )
    .run();

  await db.prepare('CREATE INDEX IF NOT EXISTS idx_referrers_name ON referrers(name)').run();
  await db.prepare('CREATE INDEX IF NOT EXISTS idx_referrers_type ON referrers(type)').run();

  // Safely add referrer_id column to sales if not already present
  try {
    const { results: saleCols } = await db.prepare('PRAGMA table_info(sales)').all<{ name: string }>();
    if (!saleCols.some((c) => c.name === 'referrer_id')) {
      await db
        .prepare('ALTER TABLE sales ADD COLUMN referrer_id INTEGER REFERENCES referrers(id) ON DELETE SET NULL')
        .run();
    }
    await db.prepare('CREATE INDEX IF NOT EXISTS idx_sales_referrer ON sales(referrer_id, date)').run();
  } catch {
    // ignore if column/index already exists
  }

  // Safely add referrer_id column to sale_drafts if table exists and column missing
  try {
    const { results: draftCols } = await db.prepare('PRAGMA table_info(sale_drafts)').all<{ name: string }>();
    if (draftCols.length > 0 && !draftCols.some((c) => c.name === 'referrer_id')) {
      await db
        .prepare('ALTER TABLE sale_drafts ADD COLUMN referrer_id INTEGER REFERENCES referrers(id) ON DELETE SET NULL')
        .run();
    }
  } catch {
    // ignore if sale_drafts not created yet
  }

  ensuredOnce = true;
}

/**
 * Finds unlinked non-empty `sales.reference` text entries, creates Referrer profiles if needed
 * (matching case-insensitively by trimmed name), and links historical sales to `referrer_id`.
 */
export async function importAndLinkPastReferences(
  db: D1Database,
  defaultType = 'Electrician'
): Promise<{ created: number; linked_sales: number }> {
  await ensureReferrerTables(db);

  const { results: unlinked } = await db
    .prepare(
      `SELECT DISTINCT TRIM(reference) as ref_name
       FROM sales
       WHERE referrer_id IS NULL AND COALESCE(TRIM(reference), '') != ''`
    )
    .all<{ ref_name: string }>();

  if (unlinked.length === 0) return { created: 0, linked_sales: 0 };

  const { results: existing } = await db
    .prepare('SELECT id, name FROM referrers')
    .all<{ id: number; name: string }>();
  const byLowerName = new Map<string, number>();
  for (const r of existing) {
    byLowerName.set(r.name.trim().toLowerCase(), r.id);
  }

  let created = 0;
  let linkedSales = 0;

  for (const row of unlinked) {
    const cleanName = row.ref_name.trim();
    if (!cleanName) continue;
    const key = cleanName.toLowerCase();
    let refId = byLowerName.get(key);
    if (!refId) {
      const ins = await db
        .prepare('INSERT INTO referrers (name, type, note) VALUES (?, ?, ?)')
        .bind(cleanName, defaultType, 'Imported from past sales reference')
        .run();
      refId = Number(ins.meta.last_row_id);
      byLowerName.set(key, refId);
      created++;
    }
    const upd = await db
      .prepare('UPDATE sales SET referrer_id = ? WHERE referrer_id IS NULL AND TRIM(reference) = ?')
      .bind(refId, cleanName)
      .run();
    linkedSales += Number(upd.meta.changes || 0);
  }

  return { created, linked_sales: linkedSales };
}
