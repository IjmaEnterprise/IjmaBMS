-- Idempotency key on sales to prevent duplicate memos on double-click or network-drop retries
ALTER TABLE sales ADD COLUMN client_request_id TEXT NOT NULL DEFAULT '';
CREATE UNIQUE INDEX IF NOT EXISTS idx_sales_client_request_id ON sales(client_request_id) WHERE client_request_id != '';
