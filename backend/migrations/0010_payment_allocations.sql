-- Bill-by-Bill Payment Allocation Table (TallyPrime / QuickBooks / Zoho Books standard)
-- Links standalone Customer/Supplier Khata payments (party_payments) to specific Sales/Purchase memos
-- without mutating Day-1 memo paid_amount (preserving historical Cash Book accuracy & zero double-counting).

CREATE TABLE IF NOT EXISTS payment_allocations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  payment_id INTEGER NOT NULL,
  party_type TEXT NOT NULL CHECK(party_type IN ('customer', 'supplier')),
  memo_type TEXT NOT NULL CHECK(memo_type IN ('sale', 'purchase')),
  memo_id INTEGER NOT NULL,
  memo_no TEXT,
  amount REAL NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_pay_alloc_memo ON payment_allocations(memo_type, memo_id);
CREATE INDEX IF NOT EXISTS idx_pay_alloc_pay ON payment_allocations(payment_id);
CREATE INDEX IF NOT EXISTS idx_pay_alloc_party ON payment_allocations(party_type, memo_id);
