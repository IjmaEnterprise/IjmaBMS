-- 0022: Granular Per-User Permissions & Manager Role (100% non-destructive, D1 FK-safe!)
-- Preserves existing `users.role` CHECK constraint ('admin','sales','accounts') while supporting
-- 'manager' via `role_label` and full per-user granular access via `permissions` JSON.
ALTER TABLE users ADD COLUMN role_label TEXT NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN permissions TEXT;
