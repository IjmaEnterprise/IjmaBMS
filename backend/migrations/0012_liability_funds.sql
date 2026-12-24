-- Member Deposits, Temporary Funds & Loans (Current Liabilities — আমানত / ঋণ খাতা)
-- Strictly tracked as Liabilities (Assets += Cash, Liabilities += Payable, Profit = 0).

CREATE TABLE IF NOT EXISTS fund_holders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  phone TEXT DEFAULT '',
  holder_type TEXT NOT NULL DEFAULT 'member_deposit'
    CHECK(holder_type IN ('member_deposit', 'loan', 'temporary_fund')),
  note TEXT DEFAULT '',
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS fund_transactions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  holder_id INTEGER NOT NULL REFERENCES fund_holders(id),
  date TEXT NOT NULL,
  direction TEXT NOT NULL CHECK(direction IN ('in', 'out')),
  amount REAL NOT NULL,
  account_id INTEGER NOT NULL DEFAULT 1,
  note TEXT DEFAULT '',
  user_id INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_fund_tx_holder ON fund_transactions(holder_id, date, id);
CREATE INDEX IF NOT EXISTS idx_fund_tx_date ON fund_transactions(date);
