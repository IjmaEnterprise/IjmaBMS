-- Idempotency key on purchases to prevent duplicate purchase memos on double-click or network-drop retries
ALTER TABLE purchases ADD COLUMN client_request_id TEXT NOT NULL DEFAULT '';
CREATE UNIQUE INDEX IF NOT EXISTS idx_purchases_client_request_id ON purchases(client_request_id) WHERE client_request_id != '';
