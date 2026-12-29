-- Referrers / Technicians directory (Electricians, Motorcycle Technicians, Plumbers, Contractors, etc.)
CREATE TABLE IF NOT EXISTS referrers (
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
);

CREATE INDEX IF NOT EXISTS idx_referrers_name ON referrers(name);
CREATE INDEX IF NOT EXISTS idx_referrers_type ON referrers(type);

ALTER TABLE sales ADD COLUMN referrer_id INTEGER REFERENCES referrers(id) ON DELETE SET NULL;
ALTER TABLE sale_drafts ADD COLUMN referrer_id INTEGER REFERENCES referrers(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_sales_referrer ON sales(referrer_id, date);
