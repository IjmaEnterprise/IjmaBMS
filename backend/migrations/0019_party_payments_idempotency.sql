-- Migration 0019: Idempotency key on party_payments to prevent duplicate Khata payments on network retries
ALTER TABLE party_payments ADD COLUMN client_request_id TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_party_payments_client_req
  ON party_payments(client_request_id)
  WHERE client_request_id IS NOT NULL;
