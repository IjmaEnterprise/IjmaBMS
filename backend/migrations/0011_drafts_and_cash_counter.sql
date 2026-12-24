-- Draft Memos (Quotations) & Daily Walk-in Cash Counter (নগদ বিক্রি)
-- Neither table affects inventory, Cash Book, Customer Due, or Profit until finalized/converted into an official Sale Memo.

CREATE TABLE IF NOT EXISTS sale_drafts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  draft_no TEXT NOT NULL,
  title TEXT DEFAULT '',
  date TEXT NOT NULL,
  customer_id INTEGER,
  customer_name TEXT DEFAULT '',
  customer_phone TEXT DEFAULT '',
  customer_address TEXT DEFAULT '',
  reference TEXT DEFAULT '',
  less_commission REAL DEFAULT 0,
  delivery_cost REAL DEFAULT 0,
  paid_amount REAL DEFAULT 0,
  account_id INTEGER DEFAULT 1,
  notes TEXT DEFAULT '',
  items_json TEXT NOT NULL,
  subtotal REAL DEFAULT 0,
  net_total REAL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft', 'converted')),
  converted_sale_id INTEGER,
  created_by INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_sale_drafts_status ON sale_drafts(status, updated_at);

CREATE TABLE IF NOT EXISTS daily_cash_counter (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  date TEXT NOT NULL,
  logged_time TEXT NOT NULL,
  variant_id INTEGER NOT NULL,
  product_label TEXT NOT NULL,
  sell_unit TEXT NOT NULL DEFAULT 'Pcs',
  sell_qty REAL NOT NULL,
  sell_price REAL NOT NULL,
  discount_pct REAL DEFAULT 0,
  line_total REAL NOT NULL,
  account_id INTEGER DEFAULT 1,
  note TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open', 'closed')),
  closed_sale_id INTEGER,
  created_by INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_cash_counter_date_status ON daily_cash_counter(date, status);
CREATE INDEX IF NOT EXISTS idx_cash_counter_status ON daily_cash_counter(status);
