export interface SqlDumpTable {
  name: string;
  createSql: string;
  rows: Record<string, unknown>[];
}

/**
 * Escapes any JS/SQLite value into a valid, single-line SQLite SQL literal.
 * Handles NULL, numbers, booleans, quotes, and embedded CR/LF safely.
 */
export function escapeSqlLiteral(val: unknown): string {
  if (val === null || val === undefined) return 'NULL';
  if (typeof val === 'number') {
    return Number.isFinite(val) ? String(val) : 'NULL';
  }
  if (typeof val === 'boolean') {
    return val ? '1' : '0';
  }
  if (val instanceof Uint8Array) {
    let hex = '';
    for (let i = 0; i < val.length; i++) {
      hex += val[i].toString(16).padStart(2, '0');
    }
    return `X'${hex}'`;
  }
  const str = String(val);
  // Strip NUL bytes if any; encode newlines via SQLite CHAR() concatenation so each INSERT stays single-line
  const clean = str.replace(/\0/g, '');
  if (!clean.includes('\n') && !clean.includes('\r')) {
    return `'${clean.replace(/'/g, "''")}'`;
  }
  const parts: string[] = [];
  let buf = '';
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (ch === '\r') {
      if (buf) {
        parts.push(`'${buf.replace(/'/g, "''")}'`);
        buf = '';
      }
      parts.push('CHAR(13)');
    } else if (ch === '\n') {
      if (buf) {
        parts.push(`'${buf.replace(/'/g, "''")}'`);
        buf = '';
      }
      parts.push('CHAR(10)');
    } else {
      buf += ch;
    }
  }
  if (buf) parts.push(`'${buf.replace(/'/g, "''")}'`);
  return parts.join(' || ');
}

function makeCreateIfNotExists(sql: string): string {
  const trimmed = sql.trim().replace(/;+$/, '');
  if (/^CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\b/i.test(trimmed)) return `${trimmed};`;
  if (/^CREATE\s+TABLE\b/i.test(trimmed)) {
    return `${trimmed.replace(/^CREATE\s+TABLE\b/i, 'CREATE TABLE IF NOT EXISTS')};`;
  }
  if (/^CREATE\s+UNIQUE\s+INDEX\s+IF\s+NOT\s+EXISTS\b/i.test(trimmed)) return `${trimmed};`;
  if (/^CREATE\s+UNIQUE\s+INDEX\b/i.test(trimmed)) {
    return `${trimmed.replace(/^CREATE\s+UNIQUE\s+INDEX\b/i, 'CREATE UNIQUE INDEX IF NOT EXISTS')};`;
  }
  if (/^CREATE\s+INDEX\s+IF\s+NOT\s+EXISTS\b/i.test(trimmed)) return `${trimmed};`;
  if (/^CREATE\s+INDEX\b/i.test(trimmed)) {
    return `${trimmed.replace(/^CREATE\s+INDEX\b/i, 'CREATE INDEX IF NOT EXISTS')};`;
  }
  return `${trimmed};`;
}

/**
 * Deterministic SHA-256 checksum & row counts over a backup's `tables` map.
 * Works natively in both Cloudflare Workers and Node.js (Web Crypto API).
 */
export async function computeBackupDigest(
  tables: Record<string, unknown[]>
): Promise<{
  total_rows: number;
  row_counts: Record<string, number>;
  checksum: string;
}> {
  const keys = Object.keys(tables).sort();
  const rowCounts: Record<string, number> = {};
  let totalRows = 0;
  const canonical: Record<string, unknown[]> = {};
  for (const k of keys) {
    const arr = Array.isArray(tables[k]) ? tables[k] : [];
    rowCounts[k] = arr.length;
    totalRows += arr.length;
    canonical[k] = arr;
  }
  const encoded = new TextEncoder().encode(JSON.stringify(canonical));
  const hashBuf = await crypto.subtle.digest('SHA-256', encoded);
  const hashArr = Array.from(new Uint8Array(hashBuf));
  const checksum = hashArr.map((b) => b.toString(16).padStart(2, '0')).join('');
  return { total_rows: totalRows, row_counts: rowCounts, checksum };
}

/**
 * Builds a complete, standalone, valid SQLite `.sql` dump file with schemas,
 * indexes, and all rows in strict foreign-key order.
 */
export function buildRawSqlDump(opts: {
  database: string;
  exportedAt: string;
  checksum: string;
  tables: SqlDumpTable[];
  indexes: string[];
}): { sql: string; total_rows: number; table_count: number } {
  const lines: string[] = [];
  let totalRows = 0;
  for (const t of opts.tables) totalRows += t.rows.length;

  lines.push(`-- ============================================================`);
  lines.push(`-- IjmaBMS Full Raw SQLite Backup (${opts.database})`);
  lines.push(`-- Exported At : ${opts.exportedAt}`);
  lines.push(`-- Tables      : ${opts.tables.length}`);
  lines.push(`-- Total Rows  : ${totalRows}`);
  lines.push(`-- SHA-256     : ${opts.checksum}`);
  lines.push(`-- ============================================================`);
  lines.push(`PRAGMA foreign_keys = OFF;`);
  lines.push('');

  lines.push('-- 1. Table Schemas');
  for (const t of opts.tables) {
    if (t.createSql && t.createSql.trim()) {
      lines.push(makeCreateIfNotExists(t.createSql));
    }
  }
  lines.push('');

  lines.push('-- 2. Clear Existing Rows (Reverse Foreign-Key Order)');
  for (let i = opts.tables.length - 1; i >= 0; i--) {
    lines.push(`DELETE FROM "${opts.tables[i].name}";`);
  }
  lines.push('');

  lines.push('-- 3. Insert All Rows (Strict Foreign-Key Order)');
  for (const t of opts.tables) {
    lines.push(`-- Table: ${t.name} (${t.rows.length} rows)`);
    for (const row of t.rows) {
      const cols = Object.keys(row).filter((k) => /^[a-zA-Z0-9_]+$/.test(k));
      if (cols.length === 0) continue;
      const colSql = cols.map((c) => `"${c}"`).join(', ');
      const valSql = cols.map((c) => escapeSqlLiteral(row[c])).join(', ');
      lines.push(`INSERT INTO "${t.name}" (${colSql}) VALUES (${valSql});`);
    }
  }
  lines.push('');

  if (opts.indexes.length > 0) {
    lines.push('-- 4. Indexes');
    for (const idxSql of opts.indexes) {
      if (idxSql && idxSql.trim()) {
        lines.push(makeCreateIfNotExists(idxSql));
      }
    }
    lines.push('');
  }

  lines.push(`PRAGMA foreign_keys = ON;`);
  lines.push(`-- End of backup (${opts.tables.length} tables, ${totalRows} rows)`);
  lines.push('');

  return {
    sql: lines.join('\n'),
    total_rows: totalRows,
    table_count: opts.tables.length,
  };
}
