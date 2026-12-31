-- Migration 0023: Company Free Gift / Bonus Products (৳0 Cost, Untouched Paid Rate)
-- & Post-Month Supplier Commissions / Rebates (Earned Month Attribution + Named Titles)

ALTER TABLE purchase_items ADD COLUMN is_free_gift INTEGER NOT NULL DEFAULT 0;
ALTER TABLE stock_moves ADD COLUMN is_free_gift INTEGER NOT NULL DEFAULT 0;
ALTER TABLE stock_batches ADD COLUMN is_free_gift INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS supplier_commissions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  supplier_id INTEGER NOT NULL REFERENCES suppliers(id),
  date TEXT NOT NULL,
  target_month TEXT NOT NULL,
  earned_date TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  memo_ids_json TEXT NOT NULL DEFAULT '[]',
  memo_nos_summary TEXT NOT NULL DEFAULT '',
  amount REAL NOT NULL,
  settlement_mode TEXT NOT NULL CHECK(settlement_mode IN ('due_adjust', 'cash_received')),
  account_id INTEGER,
  party_payment_id INTEGER,
  note TEXT NOT NULL DEFAULT '',
  user_id INTEGER,
  client_request_id TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_sup_comm_supplier ON supplier_commissions(supplier_id, date DESC);
CREATE INDEX IF NOT EXISTS idx_sup_comm_earned ON supplier_commissions(earned_date, target_month);
CREATE INDEX IF NOT EXISTS idx_sup_comm_date ON supplier_commissions(date);
CREATE UNIQUE INDEX IF NOT EXISTS idx_sup_comm_client_req ON supplier_commissions(client_request_id) WHERE client_request_id IS NOT NULL AND client_request_id != '';
