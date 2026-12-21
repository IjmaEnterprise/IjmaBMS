-- FIFO Stock Batches Schema
CREATE TABLE IF NOT EXISTS stock_batches (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  variant_id INTEGER NOT NULL,
  purchase_id INTEGER,
  unit_cost REAL NOT NULL DEFAULT 0,
  qty_initial REAL NOT NULL DEFAULT 0,
  qty_remaining REAL NOT NULL DEFAULT 0,
  batch_date TEXT NOT NULL DEFAULT (date('now')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (variant_id) REFERENCES variants(id),
  FOREIGN KEY (purchase_id) REFERENCES purchases(id)
);

-- Seed opening batches for existing stock
INSERT INTO stock_batches (variant_id, unit_cost, qty_initial, qty_remaining, batch_date)
SELECT id, cost_wac, stock_qty, stock_qty, date('now')
FROM variants
WHERE stock_qty > 0;
