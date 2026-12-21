-- P3 Purchases & Account Transactions Schema

CREATE TABLE IF NOT EXISTS purchases (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  memo_no TEXT NOT NULL,
  supplier_id INTEGER,
  supplier_name TEXT NOT NULL DEFAULT '',
  date TEXT NOT NULL DEFAULT (date('now')),
  subtotal REAL NOT NULL DEFAULT 0,
  group_discount_total REAL NOT NULL DEFAULT 0,
  net_amount REAL NOT NULL DEFAULT 0,
  extra_deduction_1_label TEXT NOT NULL DEFAULT '',
  extra_deduction_1_amount REAL NOT NULL DEFAULT 0,
  extra_deduction_2_label TEXT NOT NULL DEFAULT '',
  extra_deduction_2_amount REAL NOT NULL DEFAULT 0,
  final_payable REAL NOT NULL DEFAULT 0,
  allocation_factor REAL NOT NULL DEFAULT 1,
  paid_amount REAL NOT NULL DEFAULT 0,
  due_amount REAL NOT NULL DEFAULT 0,
  account_id INTEGER,
  notes TEXT NOT NULL DEFAULT '',
  user_id INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (supplier_id) REFERENCES suppliers(id),
  FOREIGN KEY (account_id) REFERENCES accounts(id),
  FOREIGN KEY (user_id) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS purchase_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  purchase_id INTEGER NOT NULL,
  variant_id INTEGER NOT NULL,
  qty REAL NOT NULL,
  unit_price REAL NOT NULL,
  discount_pct REAL NOT NULL DEFAULT 0,
  discount_amount REAL NOT NULL DEFAULT 0,
  net_value REAL NOT NULL DEFAULT 0,
  exact_unit_cost REAL NOT NULL DEFAULT 0,
  line_final_cost REAL NOT NULL DEFAULT 0,
  FOREIGN KEY (purchase_id) REFERENCES purchases(id),
  FOREIGN KEY (variant_id) REFERENCES variants(id)
);

CREATE TABLE IF NOT EXISTS account_transactions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  account_id INTEGER NOT NULL,
  date TEXT NOT NULL DEFAULT (date('now')),
  direction TEXT NOT NULL CHECK (direction IN ('in', 'out')),
  category TEXT NOT NULL,
  amount REAL NOT NULL,
  party_type TEXT NOT NULL DEFAULT '',
  party_id INTEGER,
  ref_type TEXT NOT NULL DEFAULT '',
  ref_id INTEGER,
  note TEXT NOT NULL DEFAULT '',
  user_id INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (account_id) REFERENCES accounts(id),
  FOREIGN KEY (user_id) REFERENCES users(id)
);
