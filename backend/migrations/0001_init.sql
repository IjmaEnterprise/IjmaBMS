-- P1 Foundation Schema: Users, Accounts, Settings, Audit Log

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin', 'sales', 'accounts')),
  lang TEXT NOT NULL DEFAULT 'en' CHECK (lang IN ('en', 'bn')),
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS accounts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('cash', 'bank', 'mfs')),
  opening_balance REAL NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER,
  action TEXT NOT NULL,
  table_name TEXT NOT NULL,
  row_id INTEGER,
  details TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (user_id) REFERENCES users(id)
);

-- Seed default settings
INSERT OR IGNORE INTO settings (key, value) VALUES
  ('shop_name_en', 'Ijma Enterprise'),
  ('shop_name_bn', 'ইজমা এন্টারপ্রাইজ'),
  ('shop_address', ''),
  ('shop_phone', ''),
  ('currency_symbol', '৳'),
  ('print_paper_size', 'A4'),
  ('print_header_note', ''),
  ('print_footer_note', 'Thank you for your business!');

-- Seed default Cash account
INSERT OR IGNORE INTO accounts (id, name, type, opening_balance) VALUES
  (1, 'Cash in Hand', 'cash', 0);
