import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { escapeSqlLiteral, computeBackupDigest, buildRawSqlDump } from './src/lib/backupSql.ts';

// 1. Literal escaping edge cases (quotes, Bangla, newlines, NULL, numbers)
assert.equal(escapeSqlLiteral(null), 'NULL');
assert.equal(escapeSqlLiteral(undefined), 'NULL');
assert.equal(escapeSqlLiteral(123.45), '123.45');
assert.equal(escapeSqlLiteral("O'Reilly"), "'O''Reilly'");
assert.equal(escapeSqlLiteral('রুবেল মামা'), "'রুবেল মামা'");
assert.equal(escapeSqlLiteral('Line 1\nLine 2'), "'Line 1' || CHAR(10) || 'Line 2'");

// 2. Deterministic SHA-256 digest regardless of key insertion order
const d1 = await computeBackupDigest({
  b: [{ id: 1, name: 'x' }],
  a: [{ id: 1 }, { id: 2 }],
});
const d2 = await computeBackupDigest({
  a: [{ id: 1 }, { id: 2 }],
  b: [{ id: 1, name: 'x' }],
});
assert.equal(d1.total_rows, 3);
assert.equal(d1.checksum, d2.checksum);
assert.equal(d1.checksum.length, 64);

// 3. Round-trip Raw SQL dump -> execute into fresh in-memory SQLite with PRAGMA foreign_keys = ON
const src = new DatabaseSync(':memory:');
src.exec(`
  PRAGMA foreign_keys = ON;
  CREATE TABLE users (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL);
  CREATE TABLE fund_holders (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, note TEXT DEFAULT '');
  CREATE TABLE fund_transactions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    holder_id INTEGER NOT NULL REFERENCES fund_holders(id),
    amount REAL NOT NULL,
    note TEXT DEFAULT '',
    user_id INTEGER REFERENCES users(id)
  );
  CREATE INDEX idx_ft_holder ON fund_transactions(holder_id);
`);
src.prepare("INSERT INTO users (name) VALUES ('Admin')").run();
src.prepare("INSERT INTO fund_holders (name, note) VALUES ('রুবেল মামা', 'O''Brien\nLine 2')").run();
src.prepare("INSERT INTO fund_transactions (holder_id, amount, note, user_id) VALUES (1, 7000.5, 'Deposit ''test''', 1)").run();

const schemaRows = src
  .prepare("SELECT name, sql FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")
  .all() as Array<{ name: string; sql: string }>;
const schemaMap = new Map(schemaRows.map((r) => [r.name, r.sql]));
const idxRows = src
  .prepare("SELECT sql FROM sqlite_master WHERE type='index' AND sql IS NOT NULL")
  .all() as Array<{ sql: string }>;

const order = ['users', 'fund_holders', 'fund_transactions'];
const tablesData: Record<string, Record<string, unknown>[]> = {};
const dumpTables = order.map((name) => {
  const rows = src.prepare(`SELECT * FROM ${name}`).all() as Record<string, unknown>[];
  tablesData[name] = rows;
  return { name, createSql: schemaMap.get(name) || '', rows };
});

const digest = await computeBackupDigest(tablesData);
const dump = buildRawSqlDump({
  database: 'ijma_bms_db',
  exportedAt: '2026-12-28T10:00:00.000Z',
  checksum: digest.checksum,
  tables: dumpTables,
  indexes: idxRows.map((r) => r.sql),
});

assert.equal(dump.table_count, 3);
assert.equal(dump.total_rows, 3);

// Execute raw SQL dump into brand-new empty SQLite database
const dst = new DatabaseSync(':memory:');
dst.exec(dump.sql);
const fkErrs = dst.prepare('PRAGMA foreign_key_check').all();
assert.deepEqual(fkErrs, []);

const restoredHolder = dst.prepare('SELECT * FROM fund_holders WHERE id = 1').get() as any;
assert.equal(restoredHolder.name, 'রুবেল মামা');
assert.equal(restoredHolder.note, "O'Brien\nLine 2");

const restoredTx = dst.prepare('SELECT * FROM fund_transactions WHERE id = 1').get() as any;
assert.equal(restoredTx.amount, 7000.5);
assert.equal(restoredTx.note, "Deposit 'test'");

src.close();
dst.close();
console.log('ALL RAW SQL BACKUP & CHECKSUM UNIT TESTS PASSED');
