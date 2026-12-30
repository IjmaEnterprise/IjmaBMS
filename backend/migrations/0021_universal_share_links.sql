-- 0021: Universal Isolated Share Portal Links
-- Tracks per-entity Cloudflare Portal sync tokens for:
--   supplier | sale_memo | purchase_memo | capital_source | fund_holder
-- (customer links remain in customer_share_links for 100% backwards compatibility)
CREATE TABLE IF NOT EXISTS portal_share_links (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  entity_type TEXT NOT NULL,
  entity_key TEXT NOT NULL,
  token TEXT NOT NULL UNIQUE,
  is_active INTEGER NOT NULL DEFAULT 1,
  last_synced_at TEXT,
  last_sync_status TEXT NOT NULL DEFAULT 'pending',
  last_sync_error TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(entity_type, entity_key)
);
CREATE INDEX IF NOT EXISTS idx_portal_share_token ON portal_share_links(token);
CREATE INDEX IF NOT EXISTS idx_portal_share_entity ON portal_share_links(entity_type, entity_key);
