# IjmaBMS Project Log (Cross-PC Handoff)

> Keep this file updated after every coding session so both **Home PC** and **Work PC** always share full project history, decisions, and next steps.

---

## 2026-12-21 — Work PC Initial Setup & Cross-PC Git Sync
- **Summary:**
  - Installed Git and Node.js (`v26.15.1`) on Work PC.
  - Cloned `IjmaBMS` at commit `445e0f9` (*Update dashboard, reports, product ledger, and WAC fixes*) and installed `backend` & `frontend` npm dependencies.
  - Added `GEMINI.md`, `.agents/skills/git-sync/SKILL.md`, and this `PROJECT_LOG.md` so both PCs share rules, skills, and session handoff history automatically through Git.
- **Verification Snapshot:**
  - `frontend` (`npm run build`): Passing (`tsc -b && vite build`).
  - `backend` (`npm run typecheck`): 4 pre-existing TypeScript errors found:
    1. `backend/src/routes/mobile.ts:468` — `sim_commission` not on parsed body type.
    2. `backend/src/routes/mobile.ts:629` — `Cannot find name 'user'`.
    3. `backend/src/routes/sales.ts:159` — `sell_unit` not on item type.
    4. `backend/src/routes/sales.ts:406` — `sell_unit` not on item type.
- **Next Steps:**
  - On **Home PC**: run `git pull --rebase origin main` to receive `GEMINI.md`, `.agents/skills/`, and `PROJECT_LOG.md`.
  - On **Home PC**: copy any existing project skill files into `.agents/skills/<skill-name>/SKILL.md` and `git push`.
  - Fix the 4 TypeScript errors in `backend/src/routes/mobile.ts` and `backend/src/routes/sales.ts` (or proceed with next requested feature).

---

## 2026-12-21 — Fix Backend TypeScript Errors
- **Summary:**
  - Fixed all 4 backend TypeScript errors:
    - `backend/src/routes/mobile.ts`: Added `sim_commission?: number` to `/transfer` request body type, and added missing `const user = c.get('user');` in `PUT /cards/:id` (also prevented a runtime `ReferenceError` when updating card stock).
    - `backend/src/routes/sales.ts`: Added `sell_unit: string` to `resolvedLines` types in both create and update sale routes.
- **Verification:**
  - `backend` (`npm run typecheck`): Passing (0 errors).
- **Next Steps:**
  - Pull on Home PC (`git pull --rebase origin main`) to stay in sync.
  - Run local dev servers / D1 migrations or start next feature/update.

---

## 2026-12-21 — Fix Backup/Restore Missing Records & Complete D1 Schema Migrations
- **Root Cause Found:**
  - Migrations in `backend/migrations/` stopped at `0008_purchase_selling_price.sql`, missing newer tables (`party_payments`, `expenses`, `expense_categories`, `staff_members`, `staff_payments`, `recurring_bills`, `capital_entries`, `mobile_transactions`, `account_reconciliations`, `recharge_cards`, `card_transactions`, `returns`, `chart_of_accounts`, `journal_entries`, `journal_lines`, `accounting_periods`, `audit_logs`) and columns (`accounts.opening_date`, `accounts.cost_ratio`, `sale_items.sell_unit`).
  - Because `accounts` failed to restore (`no such column: opening_date`) and D1 does not persist `PRAGMA foreign_keys = OFF` across statements, every `purchases`, `purchase_items`, `sales`, `sale_items`, and `stock_batches` row failed foreign-key checks silently during restore, leaving Dashboard, Sales, and Purchases empty.
- **Changes Made:**
  - Added `backend/migrations/0009_complete_schema.sql` with all missing tables, missing columns, default COA rows, and relaxed `accounts.type` constraint for `sim`/`flexiload`.
  - Updated `backend/src/routes/settings.ts`: expanded backup/restore to all 33 tables plus automatic `sqlite_master` table discovery for future tables, preserved seeded `chart_of_accounts` when restoring older backups, added `PRAGMA table_info` schema-aware column filtering, automatic `user_id` remapping to valid users on the target PC, nullable dangling FK cleanup, and detailed `table_stats` / `errors` reporting.
  - Updated `frontend/src/pages/SettingsPage.tsx` to display `skipped_rows` and error details if any rows fail during restore.
- **Verification:**
  - `npx wrangler d1 migrations apply ijma_bms_db --local`: `0009_complete_schema.sql` applied (27 commands ✅).
  - `backend` (`npm run typecheck`): Passing (0 errors).
  - `frontend` (`npm run build`): Passing.
- **Next Steps:**
  - Re-upload your `.json` backup file in **Settings → Restore DB Backup** on `http://localhost:5173` and verify Dashboard, Sales, and Purchases history all populate completely.
  - Note: Do **not** blindly run `0009_complete_schema.sql` against a remote production DB that already has `sale_items.sell_unit` without checking first (since `ALTER TABLE ADD COLUMN` throws if the column already exists on production).

---

## 2026-12-21 — Chronological FIFO Inventory Costing Engine & Accounting Period Locks
- **Root Cause Solved:**
  - Removed the dangerous `UPDATE sale_items SET cost_snapshot = ? ... WHERE variant_id = ?` global overwrite in `backend/src/routes/purchases.ts` that previously corrupted all historical sale profits whenever a later purchase was edited at a different price.
  - Fixed `PUT /api/sales/:id` so editing an old sale memo uses its true historical FIFO batch cost from that sale's date (never today's `cost_wac`) and keeps `stock_batches` synced.
- **Changes Made:**
  - Created `backend/src/lib/inventory.ts` (`replayVariantFifo`, `recalculateVariantInventory`, `recalculateVariants`) — deterministic chronological FIFO cost layer engine with same-day purchase-before-sale ordering and exact remaining-batch WAC calculation.
  - Created `backend/test_inventory.ts` covering 5 real-world historical edit scenarios (later purchase edit, earlier purchase edit, old sale edit with split batches, same-day ordering, and fractional cable units).
  - Wired `recalculateVariants` + `assertPeriodOpen` (locked month protection) + `logAudit` into `backend/src/routes/purchases.ts`, `backend/src/routes/sales.ts`, `backend/src/routes/returns.ts`, and `backend/src/routes/catalog.ts`.
  - Added `POST /api/settings/recalculate-inventory` (supports `?dry_run=1` preview and live reconciliation) in `backend/src/routes/settings.ts`.
  - Updated `frontend/src/pages/PurchasesPage.tsx` and `frontend/src/pages/SalesPage.tsx` to display FIFO recalculation feedback & locked-period errors.
  - Added **Period Locks & FIFO** tab in `frontend/src/pages/SettingsPage.tsx` for locking/unlocking accounting months and running FIFO dry-run/reconciliation.
- **Verification:**
  - `node test_inventory.ts` & `node test_journal.ts`: All tests passed.
  - `backend` (`npm run typecheck`): 0 errors.
  - `frontend` (`npm run build`): Passed.
- **Next Steps:**
  - Test **Settings → Period Locks & FIFO → Preview FIFO Audit (Dry Run)** on `http://localhost:5173`, then apply when satisfied.
  - Deploy updated `backend` & `frontend` to Cloudflare Workers once verified locally.
