INSERT OR IGNORE INTO settings (key, value) VALUES ('default_margin_pct', '10');
ALTER TABLE purchase_items ADD COLUMN selling_price REAL NOT NULL DEFAULT 0;
