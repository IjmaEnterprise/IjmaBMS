-- Complete Schema Migration: bring migrations in sync with all live tables & columns

PRAGMA foreign_keys = OFF;

-- 1. Rebuild accounts table to add opening_date, cost_ratio, and allow sim/flexiload types
CREATE TABLE IF NOT EXISTS accounts_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'cash',
  opening_balance REAL NOT NULL DEFAULT 0,
  opening_date TEXT NOT NULL DEFAULT '',
  cost_ratio REAL NOT NULL DEFAULT 1,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT INTO accounts_new (id, name, type, opening_balance, is_active, created_at)
SELECT id, name, type, opening_balance, is_active, created_at FROM accounts;

DROP TABLE accounts;
ALTER TABLE accounts_new RENAME TO accounts;

INSERT OR IGNORE INTO accounts (id, name, type, opening_balance)
VALUES (1, 'Cash in Hand', 'cash', 0);

-- 2. Missing column on sale_items
ALTER TABLE sale_items ADD COLUMN sell_unit TEXT NOT NULL DEFAULT 'Pcs';

-- 3. Expenses, Categories, Staff, Recurring Bills, Capital
CREATE TABLE IF NOT EXISTS expense_categories (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  accounting_type TEXT NOT NULL DEFAULT 'operating_expense',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS expenses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  date TEXT NOT NULL DEFAULT (date('now')),
  category TEXT NOT NULL,
  accounting_type TEXT NOT NULL DEFAULT 'operating_expense',
  amount REAL NOT NULL DEFAULT 0,
  account_id INTEGER,
  paid_by TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  user_id INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS staff_members (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL DEFAULT '',
  monthly_salary REAL NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS staff_payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  staff_id INTEGER NOT NULL,
  date TEXT NOT NULL DEFAULT (date('now')),
  payment_type TEXT NOT NULL DEFAULT 'salary',
  amount REAL NOT NULL DEFAULT 0,
  account_id INTEGER,
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS recurring_bills (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT '',
  amount REAL NOT NULL DEFAULT 0,
  account_id INTEGER,
  due_day INTEGER NOT NULL DEFAULT 1,
  last_paid_month TEXT NOT NULL DEFAULT '',
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS capital_entries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  date TEXT NOT NULL DEFAULT (date('now')),
  source TEXT NOT NULL,
  amount REAL NOT NULL DEFAULT 0,
  account_id INTEGER,
  note TEXT NOT NULL DEFAULT '',
  user_id INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 4. Party Payments
CREATE TABLE IF NOT EXISTS party_payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  party_type TEXT NOT NULL,
  party_id INTEGER NOT NULL,
  memo_type TEXT,
  memo_id INTEGER,
  memo_no TEXT,
  payment_type TEXT NOT NULL DEFAULT 'due_payment',
  amount REAL NOT NULL DEFAULT 0,
  account_id INTEGER,
  paid_at TEXT NOT NULL DEFAULT (datetime('now')),
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 5. Mobile Services, Wallet Reconciliations, Recharge Cards
CREATE TABLE IF NOT EXISTS mobile_transactions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  date TEXT NOT NULL DEFAULT (date('now')),
  tx_type TEXT NOT NULL DEFAULT 'sale',
  sub_type TEXT NOT NULL DEFAULT 'recharge',
  account_id INTEGER,
  account_name TEXT NOT NULL DEFAULT '',
  source_account_id INTEGER,
  amount REAL NOT NULL DEFAULT 0,
  commission REAL NOT NULL DEFAULT 0,
  fee_amount REAL NOT NULL DEFAULT 0,
  cash_amount REAL NOT NULL DEFAULT 0,
  cost_ratio_snapshot REAL NOT NULL DEFAULT 1,
  profit_amount REAL NOT NULL DEFAULT 0,
  paid_amount REAL NOT NULL DEFAULT 0,
  due_amount REAL NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'completed',
  customer_phone TEXT NOT NULL DEFAULT '',
  customer_name TEXT NOT NULL DEFAULT '',
  reference_no TEXT NOT NULL DEFAULT '',
  parent_tx_id INTEGER,
  note TEXT NOT NULL DEFAULT '',
  user_id INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS account_reconciliations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  account_id INTEGER NOT NULL,
  date TEXT NOT NULL DEFAULT (date('now')),
  system_balance REAL NOT NULL DEFAULT 0,
  actual_balance REAL NOT NULL DEFAULT 0,
  difference REAL NOT NULL DEFAULT 0,
  reason TEXT NOT NULL DEFAULT '',
  user_id INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS recharge_cards (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  operator TEXT NOT NULL,
  card_type TEXT NOT NULL DEFAULT 'Minute',
  name TEXT NOT NULL,
  face_value REAL NOT NULL DEFAULT 0,
  stock_qty INTEGER NOT NULL DEFAULT 0,
  avg_cost REAL NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS card_transactions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  card_id INTEGER NOT NULL,
  date TEXT NOT NULL DEFAULT (date('now')),
  tx_type TEXT NOT NULL,
  qty INTEGER NOT NULL DEFAULT 0,
  unit_price REAL NOT NULL DEFAULT 0,
  total_amount REAL NOT NULL DEFAULT 0,
  profit_amount REAL NOT NULL DEFAULT 0,
  account_id INTEGER,
  paid_amount REAL NOT NULL DEFAULT 0,
  due_amount REAL NOT NULL DEFAULT 0,
  customer_name TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  user_id INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 6. Sales & Purchase Returns
CREATE TABLE IF NOT EXISTS returns (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  date TEXT NOT NULL DEFAULT (date('now')),
  return_type TEXT NOT NULL,
  party_id INTEGER,
  party_name TEXT NOT NULL DEFAULT '',
  variant_id INTEGER NOT NULL,
  product_name TEXT NOT NULL DEFAULT '',
  qty REAL NOT NULL DEFAULT 0,
  unit_price REAL NOT NULL DEFAULT 0,
  total_amount REAL NOT NULL DEFAULT 0,
  refund_method TEXT NOT NULL DEFAULT 'due_adjust',
  account_id INTEGER,
  note TEXT NOT NULL DEFAULT '',
  user_id INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 7. Double-Entry Accounting Engine
CREATE TABLE IF NOT EXISTS chart_of_accounts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  type TEXT NOT NULL,
  parent_id INTEGER,
  normal_balance TEXT NOT NULL DEFAULT 'debit',
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT OR IGNORE INTO chart_of_accounts (code, name, type, normal_balance) VALUES
  ('1010', 'Cash & MFS', 'asset', 'debit'),
  ('1100', 'Accounts Receivable (Customer Dues)', 'asset', 'debit'),
  ('1200', 'Inventory', 'asset', 'debit'),
  ('1500', 'Fixed Assets', 'asset', 'debit'),
  ('2010', 'Accounts Payable (Supplier Dues)', 'liability', 'credit'),
  ('3010', 'Owner Capital', 'equity', 'credit'),
  ('3020', 'Owner Drawings', 'equity', 'debit'),
  ('4010', 'Sales Revenue', 'income', 'credit'),
  ('4020', 'Mobile & Card Commission Income', 'income', 'credit'),
  ('5010', 'Cost of Goods Sold', 'expense', 'debit'),
  ('5020', 'Operating Expenses', 'expense', 'debit');

CREATE TABLE IF NOT EXISTS journal_entries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  voucher_no TEXT NOT NULL UNIQUE,
  date TEXT NOT NULL,
  voucher_type TEXT NOT NULL,
  source_table TEXT,
  source_id INTEGER,
  description TEXT NOT NULL DEFAULT '',
  total_dr_paisa INTEGER NOT NULL DEFAULT 0,
  total_cr_paisa INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'posted',
  reversed_by_id INTEGER,
  created_by INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS journal_lines (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  journal_id INTEGER NOT NULL,
  account_id INTEGER NOT NULL,
  dr_paisa INTEGER NOT NULL DEFAULT 0,
  cr_paisa INTEGER NOT NULL DEFAULT 0,
  party_type TEXT,
  party_id INTEGER,
  note TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS accounting_periods (
  year_month TEXT PRIMARY KEY,
  status TEXT NOT NULL DEFAULT 'open',
  locked_by INTEGER,
  locked_at TEXT
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER,
  action TEXT NOT NULL,
  entity_table TEXT NOT NULL DEFAULT '',
  entity_id INTEGER,
  voucher_no TEXT NOT NULL DEFAULT '',
  old_json TEXT,
  new_json TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

PRAGMA foreign_keys = ON;
