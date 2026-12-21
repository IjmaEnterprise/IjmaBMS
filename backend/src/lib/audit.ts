export async function logAudit(
  db: D1Database,
  userId: number,
  action: string,
  tableName: string,
  rowId: number | string | null,
  details?: string
) {
  try {
    await db
      .prepare(
        'INSERT INTO audit_log (user_id, action, table_name, row_id, details) VALUES (?, ?, ?, ?, ?)'
      )
      .bind(userId, action, tableName, rowId !== null ? Number(rowId) : null, details || '')
      .run();
  } catch {
    // Do not block main transaction if audit_log schema differs
  }
}
