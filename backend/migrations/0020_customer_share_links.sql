-- 0020: Isolated Customer Khata Share Links (tracks per-customer Cloudflare Portal sync tokens)
CREATE TABLE IF NOT EXISTS customer_share_links (
  customer_id INTEGER PRIMARY KEY REFERENCES customers(id) ON DELETE CASCADE,
  token TEXT NOT NULL UNIQUE,
  is_active INTEGER NOT NULL DEFAULT 1,
  last_synced_at TEXT,
  last_sync_status TEXT NOT NULL DEFAULT 'pending',
  last_sync_error TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_customer_share_token ON customer_share_links(token);
