-- Migration 0018: Hardening Returns (memo linkage for over-return protection + client_request_id idempotency)
ALTER TABLE returns ADD COLUMN memo_id INTEGER;
ALTER TABLE returns ADD COLUMN memo_no TEXT NOT NULL DEFAULT '';
ALTER TABLE returns ADD COLUMN client_request_id TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_returns_client_req
  ON returns(client_request_id)
  WHERE client_request_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_returns_memo_lookup
  ON returns(return_type, memo_id, variant_id)
  WHERE memo_id IS NOT NULL;
