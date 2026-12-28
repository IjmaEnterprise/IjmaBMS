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

---

## 2026-12-21 — Full-System Audit, Bug Fixes, Security Hardening & E2E Verification
- **Critical Bugs Found & Fixed:**
  - **Cash double-deduction/double-addition on memo edit (`purchases.ts`, `sales.ts`):** `PUT /api/purchases/:id` and `PUT /api/sales/:id` now reverse `old.paid_amount` on `old.account_id` before applying new payments, re-record `party_payments` (`cash_paid`), and use `ROUND(..., 2)` to stop floating-point drift.
  - **Party payment SQL crash & double-counting (`parties.ts`):** Fixed `POST /api/parties/customer/:id/payments` crashing with `no such column: due_amount` on `sales` (now updates `closing_balance`), stopped mutating `purchases.paid_amount` / `sales.paid_amount` on due collection (prevented 2x subtraction from `current_due`), added period-lock & RBAC checks, and removed 2 duplicate `PATCH /suppliers/:id` routes.
  - **Expenses P&L crash & capital delete bug (`expenses.ts`):** Fixed `GET /api/expenses/pnl` crashing with `no such column: final_payable` (now sums `sales.net_total`), and fixed `DELETE /api/expenses/:id` to subtract (instead of add) when deleting `owner_capital`.
  - **Security Deposit misclassified as Operating Expense (`accounting.ts`, `dashboard.ts`):** Excluded `security_deposit` from `operating_expenses` in `/api/accounting/statements`, `/api/accounting/performance`, and `/api/dashboard/daily-board` (fixed Reports Net Profit from fake `-৳98,368` loss to true `+৳9,631.91` profit).
  - **Dashboard & Balance Sheet cash double-counting (`dashboard.ts`, `expenses.ts`):** `accounts.opening_balance` is already updated live on every transaction; stopped double-subtracting purchases/expenses in `GET /api/dashboard` (`current_cash`: `+৳361,366.16`) and `GET /api/expenses/balance-sheet` (`cash_and_mfs`: `+৳362,778.16`), and rounded dashboard totals to 2 decimals.
  - **Mobile transfer edit guard (`mobile.ts`):** Blocked direct `PUT /tx/:id` edits on `transfer` and `reversal` transactions.
  - **Cloudflare Workers subrequest optimization (`inventory.ts`, `settings.ts`):** Replaced per-variant N+1 queries (~1,710 D1 queries for 285 variants) with `recalculateAllInventory` (5 bulk SELECTs + batched writes — 19ms dry-run, 43.6ms live apply).
  - **Security & RBAC hardening (`auth.ts`, `users.ts`, `accounting.ts`, `dashboard.ts`, `index.ts`, `App.tsx`, `settings.ts`, `CustomersPage.tsx`):** Live DB check in `authMiddleware` (deactivated users revoked immediately), admin self-deactivation/demotion block + min password length, `requireRole('admin', 'accounts')` on `/api/accounting/*`, `sales` role cost/profit masking on `/api/dashboard/daily-board`, frontend route role guards in `App.tsx`, security headers + safe JSON `onError` handler in `index.ts`, and malformed JSON handling on `/api/settings/restore`.
- **Verification:**
  - Unit tests (`test_inventory.ts`, `test_journal.ts`): All passed.
  - E2E API test suite: **15/15 suites passed, 0 failed** (`117` live HTTP calls, avg `19.8ms`, backup/restore 33 tables with `0` skipped rows).
  - Live Browser UI QA: All **12/12 pages** rendered cleanly with **0 console errors** and **0 failed HTTP requests**.
  - Builds & dry-runs: `backend` typecheck + dry-run passed; `frontend` build + dry-run passed.
- **Next Steps:**
  - Deploy updated `backend` and `frontend` to Cloudflare Workers when ready.
  - Set a strong production `JWT_SECRET` via `wrangler secret put JWT_SECRET` (replacing the dev default in `wrangler.jsonc`).

---

## 2026-12-21 — Complete Wire / Cable Unit Handling (`Coil` / `Goj` / `Meter`) Across Save, Edit, Update, Returns & Summaries
- **Root Causes Found:**
  - **Dashboard & Daily Board Summaries (`backend/src/routes/dashboard.ts`):** `GET /api/dashboard/daily-board` selected `v.unit` (`Coil`) and raw `si.qty` / `si.unit_price` without reading `si.sell_unit` or `cable_goj_per_coil`, causing every Goj sale (e.g. `8 Goj @ ৳16`) to appear as a raw fractional Coil (`0.07476636 Coil @ ৳1712`) on both Dashboard "Products Sold" and the Daily Board.
  - **Precision Drift on Save & Update (`backend/src/routes/sales.ts`, `frontend/src/pages/SalesPage.tsx`):** The frontend pre-divided `qty / factor` and pre-multiplied `unit_price * factor` before sending to the backend, introducing floating-point drift on fractional Goj values and relying on the UI's fallback `108` instead of the DB's `cable_goj_per_coil` (`107`) when editing/viewing memos.
  - **Missing Goj/Meter Formatting in Secondary Views (`accounting.ts`, `catalog.ts`, `returns.ts`, `ProductsPage.tsx`, `ReportsPage.tsx`, `ReturnsPage.tsx`, `ProductSearchSelect.tsx`):** Product Ledger, Stock Movement History, Sales Analytics, Opening Audit, Product dropdowns, FIFO batch badges, and Returns (both form & history) showed raw Coil decimals (and broken negative Coil strings like `-1C + -12G`).
- **Changes Made:**
  - Added shared unit conversion & display helpers: `backend/src/lib/units.ts` (`isCoilUnit`, `normalizeSellUnit`, `getGojPerCoil`, `getUnitFactor`, `resolveLinePricing`, `toDisplaySaleItem`, `parseReturnUnitTag`) and `frontend/src/lib/units.ts` (`isCoilUnit`, `getUnitFactor`, `formatCoilStock`, `formatStockQty`).
  - Updated `backend/src/routes/sales.ts` (`POST /`, `PUT /:id`, `GET /:id`) to compute exact line totals directly from `sell_qty * sell_price` with zero rounding drift, store high-precision base Coil qty/price, and return `display_qty`, `display_unit`, `display_price`, `unit_factor`, and `goj_per_coil`.
  - Updated `backend/src/routes/dashboard.ts` (`/daily-board`), `backend/src/routes/accounting.ts` (`/opening-audit`, `/analytics`, `/product-ledger/:variantId`), `backend/src/routes/catalog.ts` (`/variants/:id/history`), and `backend/src/routes/returns.ts` (`GET /`, `POST /`) so every summary, ledger, history, and return displays exact sold/returned `Goj` / `Meter` / `Coil` units and rates.
  - Updated `frontend/src/pages/SalesPage.tsx`, `ProductsPage.tsx`, `ReportsPage.tsx`, `ReturnsPage.tsx`, and `frontend/src/components/ProductSearchSelect.tsx` to send exact `sell_qty`/`sell_price`/`sell_unit`, load backend `display_*` fields on view & edit, and render Coil stocks cleanly (e.g. `2C + 87G`, `93G`, `-11.5G`).
- **Verification:**
  - Unit tests: `backend/test_units.ts`, `backend/test_inventory.ts`, `backend/test_journal.ts`, and `frontend/src/lib/units.ts` formatter checks — **All passed**.
  - Live wire E2E suite (`11/11` passed): Verified real Memo `#108` (`8 Goj @ ৳16`), Save (`15 Goj`), Edit & Update (`20 Goj` with 5% discount), Fractional Goj (`3.5 Goj @ ৳17.50 = ৳61.25`), Unit Switch (`Goj` → `Meter`), Wire Return (`5 Goj`) across Sales, Dashboard/Daily Board, Returns, Product Ledger, Stock History, Analytics, and Opening Audit.
  - Full-system E2E regression suite: **15/15 suites passed, 0 failed** (`117` live HTTP calls).
  - Builds & Wrangler dry-runs: `backend` `tsc --noEmit` + `wrangler deploy --dry-run` and `frontend` `tsc -b && vite build` + `wrangler deploy --dry-run` — **All passed**.
- **Next Steps:**
  - Sign in to `http://localhost:5173/` to spot-check Dashboard (`2026-12-03` Memo `#108`), Sales Edit/View, Products, Reports, and Returns visually.
  - Pull on Home PC (`git pull --rebase origin main`) and deploy `backend` & `frontend` to Cloudflare Workers when ready.

---

## 2026-12-21 — Add Supplier Product Payments & Remaining Due Breakdown to Balance Sheet
- **Changes Made:**
  - Updated `GET /api/expenses/balance-sheet` (`backend/src/routes/expenses.ts`) to include subsequent supplier due settlements (`party_payments`) in `fund_utilization.purchases_paid` and return a complete `supplier_summary` (`opening_due`, `total_purchased`, `total_paid`, `remaining_due`, `paid_pct`, and per-supplier breakdown sorted by remaining due).
  - Updated `frontend/src/pages/BalanceSheetPage.tsx` to display a dedicated **Supplier Product Payments & Remaining Due** section with summary KPI cards (Total Product Purchased, Paid to Suppliers + %, Remaining Due), progress bar, `All` / `Due Remaining` / `Fully Paid` filter tabs, supplier search, per-supplier table with totals, and a quick **Pay Supplier Due →** button linking to `/customers`. Also added a `Due` sub-label under `Product Purchases Paid` in Fund Utilization.
- **Verification:**
  - `backend` (`npm run typecheck`): 0 errors.
  - `frontend` (`npm run build`): Passed.
  - Live API check on real DB: `total_purchased = ৳468,342.26`, `total_paid = ৳381,468.84` (`81.5%`), `remaining_due = ৳86,873.42` across `13` active suppliers.
- **Next Steps:**
  - Optionally fix the 3 cash-book discrepancies identified earlier (T-Account Ledger double-subtraction overdraft, Day-Book historical date closing balance, and Dashboard Live Wallet Cash+Bank overlap).

---

## 2026-12-21 — Fix T-Account Cash Book, Day-Book Historical Balances & Dashboard Live Wallet Cards
- **Root Causes Fixed:**
  - **T-Account Cash Book (`backend/src/routes/accounting.ts` `/t-ledger`):** Previously started from the already-live `accounts.opening_balance` and re-applied prior purchases/expenses a second time (causing a fake overdraft on Dashboard & Reports). Now works backwards from the live balance via `getNetCashFlowAfterDate` (`backend/src/lib/cashflow.ts`) and includes `capital_entries`, cash-refund `returns`, `mobile_transactions`, and `card_transactions` while excluding non-cash return `due_adjust` rows from `party_payments`.
  - **Day-Book (`backend/src/routes/dashboard.ts` `/daybook`):** Previously always used today's live balance as `closing_balance` even on past date ranges and omitted `capital_entries` & cash-refund `returns`. Now computes exact historical `closing_balance` (`live - netCashFlow(date > to)`) and `opening_balance` (`closing - periodNetFlow`) matching T-Account Cash Book and Balance Sheet to the exact paisa.
  - **Dashboard Live Wallet Balances (`frontend/src/pages/DashboardPage.tsx`):** Removed the `a.id === 1` override with `stats.current_cash` so `Cash in Hand` displays its own exact live balance without merging Bank Account balances.
- **Verification:**
  - `backend` (`npm run typecheck`): 0 errors.
  - `frontend` (`npm run build`): Passed.
  - Cross-screen reconciliation assertions on live DB: Dashboard, Balance Sheet (`Cash & MFS`), T-Account Cash Book (`Dec 20` & `Dec 21` & month), and Day-Book (`Dec 1–20` & `Dec 1–21`) all matched with `0.00` discrepancy and `is_balanced: true`.
- **Next Steps:**
  - Pull on Home PC (`git pull --rebase origin main`) and deploy `backend` & `frontend` to Cloudflare Workers when ready.

---

## 2026-12-21 — Forward Cash Ledger Engine (Capital-Based, Zero Manual Override, Historical Date Checker)
- **Accounting Architecture Upgrade:**
  - Replaced mutable running-counter cash balances with a single deterministic **Forward Cash Ledger Engine** (`backend/src/lib/cashflow.ts` — `calculateForwardLedger`, `computeForwardCashLedger`, `syncAccountBalances`).
  - Every account starts at `৳ 0.00` on Day 0 — all starting/opening money enters exclusively through **Capital & Fund Sources** (`/balance-sheet`), keeping `Assets = Liabilities + Equity` auditable and eliminating balance drift on edits/deletes.
  - **Formula (for any date `D`)**:
    `Cash(D) = Capital In + Sales Cash Received + Customer Due Received + Purchase Return Cash Refunds + Mobile/Card Cash In − Purchases Paid − Supplier Due Paid − Operating Expenses − Fixed Assets − Security Deposit − Owner Drawings − Sale Return Cash Refunds − Mobile SIM Loads/Cash-Out − Card Purchases ± Reconciliation Adjustments`.
  - **Disabled manual balance entry in Settings → Payment Accounts** (`backend/src/routes/settings.ts` & `frontend/src/pages/SettingsPage.tsx`): accounts always display read-only auto-calculated balances, allow renaming/adding (starting at `0`), and provide a direct link to `+ Add Capital / Opening Funds →` (`/balance-sheet`).
  - Wired Forward Cash Ledger across `dashboard.ts` (`GET /`, `GET /daybook`), `accounting.ts` (`GET /t-ledger`, new `GET /cash-summary?date=YYYY-MM-DD`), `expenses.ts` (`GET /balance-sheet`), `settings.ts` (`GET /accounts`), and `mobile.ts` (`GET /`).
  - Added interactive **Cash in Hand Calculator (Forward Ledger by Date)** on `frontend/src/pages/BalanceSheetPage.tsx` with quick buttons (`Today`, `Yesterday`, `10 Days Ago`, `1st of Month`, custom date picker), showing exact Opening Cash, Day Change, Closing Cash, MFS Wallets, and full Opening/Closing Formula Proof.
- **Verification:**
  - Unit tests (`test_cashflow.ts`, `test_units.ts`, `test_inventory.ts`, `test_journal.ts`): **All passed**.
  - `backend` (`tsc --noEmit`) & `frontend` (`tsc -b && vite build`): **0 errors**.
  - Live multi-date verification: Checked Today (`2026-12-21`), 10 Days Ago (`2026-12-11`: Opening `+৳101,456.16`, Closing `+৳101,596.16`), and Dec 1 across Dashboard, Balance Sheet, Cash Summary, T-Account Cash Book, and Day-Book — **0.00 discrepancy** across all views, manual Settings balance override blocked, and MFS wallets (`bKash 45`, `GP 429`, `BL 1,245`) matched exactly.
- **Next Steps:**
  - Enter any remaining real capital/investor/owner funds in **Capital & Balance Sheet** so calculated Cash in Hand matches your physical cash drawer.
  - Pull on Home PC (`git pull --rebase origin main`) and deploy `backend` & `frontend` to Cloudflare Workers when ready.

---

## 2026-12-22 — Dynamic Chronological Previous Due & Party Ledger Engine (Sales & Purchases)
- **Root Causes Fixed:**
  - **Purchase Memo Edit (`PurchasesPage.tsx`):** Replaced `Math.max(0, sup.current_due - p.due_amount)` (which wrongly included future purchase memos and clamped Advances to `0`) with exact chronological `previous_balance` from `GET /api/purchases/:id` and live `GET /api/parties/previous-due`.
  - **Sales Memo Edit/View (`SalesPage.tsx`, `sales.ts`):** Stopped returning stale Day-1 `sales.previous_balance` on `GET /api/sales/:id` and stopped polluting older memos with future memos on `PUT /api/sales/:id`. Also included `opening_due` and standalone `party_payments` in `GET /api/sales` history running balances.
- **Changes Made:**
  - Created `backend/src/lib/partyLedger.ts` (`computePartyLedger`, `computePreviousDueAtPosition`, `getPreviousDueForMemo`, `getMemoLedgerSnapshot`, `computeAllPartyMemosLedger`, `recalculatePartyLedger`) ordered deterministically by `(date ASC, id ASC)` with timestamp tie-breaking for same-day payments, full Advance (negative due) support, and zero DB schema changes.
  - Added unit test suite `backend/test_party_ledger.ts` covering multi-memo chains, same-day memos, standalone payments/returns between memos, negative advances, and date changes during edit.
  - Added `GET /api/parties/previous-due?type=customer|supplier&party_id=X&date=YYYY-MM-DD&exclude_id=Y` in `backend/src/routes/parties.ts` and wired `recalculatePartyLedger` across `sales.ts`, `purchases.ts`, `parties.ts`, and `returns.ts`.
  - Updated `frontend/src/pages/SalesPage.tsx` and `frontend/src/pages/PurchasesPage.tsx` to dynamically refresh `Previous Due` whenever Customer/Supplier, Date, or Edit target changes, render Advances cleanly without clamping, display dynamic `Prev Due` & `Closing Due` in View modals, and show cascade feedback when editing an older memo updates subsequent memos.
- **Verification:**
  - All 5 backend unit test suites (`test_party_ledger`, `test_cashflow`, `test_units`, `test_inventory`, `test_journal`): **All passed**.
  - `backend` (`tsc --noEmit`) & `frontend` (`tsc -b && vite build`): **0 errors**.
  - Live multi-memo verification on real DB: Confirmed Hanzala SSG Lighting (3 purchase memos → `0 → 34,132.28 → 34,545.28`) and Mamun Mama (same-day Memos `#137` & `#138` → `0 → 43,491.23 → 67,555.23`) match `GET /:id`, `GET /`, `GET /api/parties/previous-due`, and party `current_due` with `0.00` discrepancy.
- **Next Steps:**
  - Pull on Home PC (`git pull --rebase origin main`) and deploy `backend` & `frontend` to Cloudflare Workers when ready.

---

## 2026-12-22 — Live Production Deployment to Cloudflare Workers
- **Deployed Versions:**
  - **Backend (`ijma-bms-api`)**: `https://ijma-bms-api.ijma.workers.dev` (Version ID: `d0500093-8798-46e7-9331-84b74f4006b9`, Startup: `5 ms`, D1: `ijma_bms_db`)
  - **Frontend (`ijma-bms-web`)**: `https://ijma-bms-web.ijma.workers.dev` (Version ID: `a5b1a1db-b1a8-4fbb-bb88-f7b9dcd8b2bd`, bundle `index-HObY3N5u.js`)
- **Includes All Recent Verified Updates:**
  - Chronological FIFO Inventory Engine & Accounting Period Locks
  - Full-system audit, security/RBAC hardening & backup/restore fixes
  - Wire/Cable (`Coil` / `Goj` / `Meter`) save, edit, update, returns & summary display fixes
  - Balance Sheet Supplier Product Payments & Remaining Due breakdown
  - Forward Cash Ledger Engine (Capital-based, zero manual balance override in Settings, Historical Date Checker)
  - Dynamic Chronological Previous Due & Party Ledger Engine (Sales & Purchases)
- **Live Verification:**
  - Verified remote D1 schema (all 35+ tables present, zero migrations needed).
  - Smoke-tested live `/api/health` (`200 OK`, security headers active), `/api/parties/previous-due` auth guard (`401`), and live frontend serving fresh bundle `index-HObY3N5u.js` (`200 OK`).
- **Next Steps:**
  - Pull on Home PC (`git pull --rebase origin main`) to keep both PCs synced.
  - Optional security reminder: set a strong production `JWT_SECRET` secret via `npx wrangler secret put JWT_SECRET` in `backend/`.

---

## 2026-12-22 — Daily Cash & Credit Book (`/cash`) — Notebook Flip + Range Register + Live Deploy
- **37-Table Database Audit:**
  - Audited all 37 tables in D1 (`ijma_bms_db`) to guarantee complete coverage with zero double-counting: `capital_entries`, `sales`, `purchases`, `expenses` (incl. `staff_payments` & `recurring_bills` already routed into `expenses`), `party_payments` (excluding `cash_paid` & `return`), `returns` (cash refunds vs non-cash `due_adjust` credit notes), `mobile_transactions` (excluding `reversal` pairs), `card_transactions`, `account_transactions` (`transfer`), and `account_reconciliations`.
  - Handled real-data edge cases: blank `purchases.supplier_name` fallback via `LEFT JOIN suppliers`, overpaid sales/purchase memos (full actual cash in Cash Book with `(incl. ৳X prev due)` note, `0` added to Due), and overdraft double-entry balancing (negative opening/closing flips Dr/Cr so `Total Dr. === Total Cr.` always).
- **Changes Made:**
  - Created `backend/src/lib/cashBook.ts` (`enumerateDateRange`, `buildCashBookDays`, `getCashBookData`) & unit test suite `backend/test_cash_book.ts`.
  - Added `GET /api/accounting/cash-book?from=YYYY-MM-DD&to=YYYY-MM-DD&account_id=...` in `backend/src/routes/accounting.ts`, reconciling every period's closing cash directly against `computeForwardCashLedger`.
  - Built `frontend/src/pages/CashBookPage.tsx` with:
    - **Book Flip (Daily Pages)**: Hand-ruled accounting notebook (`Khata Paper` / `Clean White` toggle), 2-page open spread (`Dr. Cash Received / জমা` left, `Cr. Cash Out / খরচ` right), Opening `b/d` & Closing `c/d`, 3D page-turn animation, clickable curled bottom corners, Prev/Next buttons, day bookmark ribbon, and `←` / `→` keyboard navigation.
    - **Separate Credit / Due Ledger (`বাকি খাতা`)**: Displayed cleanly underneath each day's Cash spread (`Due Sales` left, `Due Purchases` right) so unpaid credit never mixes into physical Cash in Hand.
    - **Week / Range Summary**: Full week or custom `From → To` register (`Day & Date | Opening | + Cash In | − Cash Out | = Closing | Due Sales | Due Purchases | Open →`) with double-underlined period totals and Period Category Breakdown.
    - **All Pages (Print)** mode, Account scope selector, Category filter, Search, `All Dates` toggle, and CSV export.
  - Wired `/cash` route in `frontend/src/App.tsx` and updated sidebar icon to `BookOpen` in `frontend/src/components/Layout.tsx`.
- **Verification:**
  - All 6 backend unit test suites (`test_cash_book`, `test_party_ledger`, `test_cashflow`, `test_units`, `test_inventory`, `test_journal`): **All passed**.
  - `backend` (`tsc --noEmit`) & `frontend` (`tsc -b && vite build`): **0 errors**.
  - Real-D1 reconciliation verification across 10 combinations (`All Cash & Bank` + every individual active cash/bank account across both full history `2026-11-25..2026-12-21` and 7-day range `2026-12-15..2026-12-21`): **100% reconciled (`0.00` discrepancy with Forward Cash Ledger)**, `is_balanced: true` on all days, unbroken day-to-day closing→opening chain, and exact SQL match on Due Sales (`৳75,754.23`) and Due Purchases (`৳87,193.43`).
- **Live Production Deployment:**
  - **Backend (`ijma-bms-api`)**: `https://ijma-bms-api.ijma.workers.dev` (Version ID: `8a6e0910-7103-41ef-86ef-196eeea6e652`, Startup: `1 ms`).
  - **Frontend (`ijma-bms-web`)**: `https://ijma-bms-web.ijma.workers.dev` (Version ID: `d1104bc4-8466-4c01-90db-8b0d6e64fce9`, bundle `index-XCirZmV_.js`).
  - Live smoke tests passed: `/api/health` (`200 OK`), `/api/accounting/cash-book` auth guard (`401`), live frontend (`200 OK`).
- **Next Steps:**
  - Pull on Home PC (`git pull --rebase origin main`) to stay in sync.

---

## 2026-12-23 — Monthly & Selected-Range Profit & Loss (`লাভ-ক্ষতি`) in Cash & Credit Book (`/cash`)
- **Accounting Architecture:**
  - Extended `backend/src/lib/cashBook.ts` (`DayProfitSummary`, `PeriodProfitSummary`, `buildCashBookDays`, `getCashBookData`) to compute exact daily and period accrual Profit & Loss with **zero extra D1 queries** (reusing existing parallel queries) and raised date-range window to `366` days.
  - Strictly separates physical Cash Flow (`Opening + Cash In − Cash Out = Closing`) from Accrual Profit (`Product Sales − FIFO COGS − Sale Return Reversal + MFS/Card Profit − Operating Expenses = True Net Profit`), automatically excluding Fixed Assets, Security Deposits, Owner Drawings, and Capital from expenses.
  - Aligned `/api/accounting/statements` (`backend/src/routes/accounting.ts`) to also exclude `sub_type = 'reversal'` from `mobile_transactions` profit for 100% parity with Cash & Credit Book.
- **UI Additions (`frontend/src/pages/CashBookPage.tsx`):**
  - Added **`Profit & Loss (লাভ-ক্ষতি)`** 4th tab (compatible with both `Khata Paper` & `Clean White` themes): Income Statement waterfall with **True Net Profit** headline + Margin Breakdown bars + Operating Expenses by Category + Accountant Guardrail note + **"Why Cash ≠ Profit" Accountant Bridge** (4-card explanation) + Day-by-Day Profit & Loss Register with `Open →` jump links.
  - Added clickable **★ Net Profit (Accrual)** summary card and toggleable **`Show Profit Column`** in `Week / Range Summary`.
  - Added dashed **`Day Profit & Loss Memo (Separate from Cash Drawer)`** footer strip below every Daily Book Page.
  - Added **`Last Month`** quick date preset and included all Profit & Loss columns in CSV export.
- **Verification:**
  - All 6 backend unit test suites (`test_cash_book` incl. new accrual P&L/return-reversal/excluded-CapEx tests, `test_party_ledger`, `test_cashflow`, `test_units`, `test_inventory`, `test_journal`): **All passed**.
  - Real-D1 reconciliation across `NOV_2026`, `DEC_2026`, and `ALL_TIME`: **0.00 discrepancy** between `period_profit.net_profit`, direct SQL P&L, and sum of daily `profit.net_profit`, with `reconciled_with_forward_ledger: true`.
  - `backend` (`tsc --noEmit`) & `frontend` (`tsc -b && vite build`): **0 errors**.
- **Live Production Deployment:**
  - **Backend (`ijma-bms-api`)**: `https://ijma-bms-api.ijma.workers.dev` (Version ID: `460dfd41-6eee-4fb2-8844-0bff3f311ea9`, Startup: `2 ms`).
  - **Frontend (`ijma-bms-web`)**: `https://ijma-bms-web.ijma.workers.dev` (Version ID: `c7bb9f70-ac75-49e6-b4db-4a5b692ec239`, bundle `index-CUbuNFVN.js`).
  - Live smoke tests passed: `/api/health` (`200 OK`), `/api/accounting/cash-book` auth guard (`401`), live frontend (`200 OK`).
- **Next Steps:**
  - Pull on Home PC (`git pull --rebase origin main`) to stay in sync.

---

## 2026-12-24 — Bill-by-Bill Payment Allocation (Tally / QuickBooks Standard) Across Khata, Sales & Purchases
- **Accounting Architecture (Zero Double-Counting, Immutable Day-1 Cash):**
  - Added `backend/migrations/0010_payment_allocations.sql` (`payment_allocations` table + 3 indexes, applied to both local SQLite and remote production D1 `ijma_bms_db` → `38` tables) and added `payment_allocations` to `BACKUP_TABLES_INSERT_ORDER` in `backend/src/routes/settings.ts`.
  - Created `backend/src/lib/paymentAllocations.ts` (`computeMemoAllocationSummary`, `autoAllocateFifo`, `validateAllocations`, `getLaterPaidTotalsByMemo`, `getLinkedPaymentsForMemo`, `getAllocationsByPaymentForParty`, `getPartyOpenMemos`, `savePaymentAllocations`, `capAllocationsForMemo`) and unit test suite `backend/test_payment_allocations.ts`.
  - Original Day-1 `sales.paid_amount` / `purchases.paid_amount` stay untouched so historical Cash Book dates and signed paper memos never break; later Khata payments stay on their true payment date and link to 1 or more open memos via `payment_allocations`.
- **Backend & Frontend Updates:**
  - `backend/src/routes/parties.ts`: Enhanced `GET /:type/:id/payments` & `POST /:type/:id/payments` to support explicit multi-memo `allocations[]`, `auto_fifo`, and `On Account`, plus added `POST /:type/:id/payments/:payId/allocate` to retroactively link existing unallocated payments (zero impact on Cash Book or total due).
  - `backend/src/routes/sales.ts` & `purchases.ts`: Enriched list & detail responses with `paid_at_memo`, `later_paid`, `total_paid`, `bill_due`, `payment_status` (`paid` | `partial` | `unpaid`), and `linked_payments`, plus safe allocation capping on downward memo edits (`PUT /:id`).
  - `frontend/src/pages/CustomersPage.tsx`: Added 3 ERP allocation mode pills (`Against Specific Memo(s)`, `Auto-Fill Oldest First (FIFO)`, `On Account / Advance`), interactive Open Memos allocation table with `Pay Full` & live allocation summary, bill-by-bill status badges in All Memos, linked memo pills in Payment History, and a 1-click **`Assign Memo` / `Edit Link`** sub-panel for existing payments.
  - `frontend/src/pages/SalesPage.tsx` & `PurchasesPage.tsx`: History tables now show **Total Paid** (with `+৳X Khata` badge when later Khata payments exist), **Bill Due** with **`PAID` / `PARTIAL` / `UNPAID`** status badges, AND **Account Balance**; View Memo modals now show `Paid at Memo (Day 1)`, `Later Khata Paid`, `Bill Remaining Due`, and a **Later Khata Payments Applied to This Memo** receipt table.
- **Verification:**
  - All 7 backend unit test suites (`test_payment_allocations`, `test_cash_book`, `test_party_ledger`, `test_cashflow`, `test_units`, `test_inventory`, `test_journal`): **All passed**.
  - Real-DB E2E verification on copied live SQLite: confirmed historical Cash Book on memo date unchanged, payment-date Cash Book decreased by exact payment amount (zero double-counting), memo `later_paid` / `linked_payments` synced, and downward-edit allocation cap verified.
  - `backend` (`tsc --noEmit`) & `frontend` (`tsc -b && vite build`): **0 errors**.
- **Live Production Deployment:**
  - **Backend (`ijma-bms-api`)**: `https://ijma-bms-api.ijma.workers.dev` (Version ID: `213fa738-a0fe-4701-87a8-c1f6f68ee962`, Startup: `3 ms`).
  - **Frontend (`ijma-bms-web`)**: `https://ijma-bms-web.ijma.workers.dev` (Version ID: `0e703d57-5659-418c-b76c-3b877ea66c9c`, bundle `index-DPaUjJ2o.js`).
  - Live smoke tests passed: `/api/health` (`200 OK`), `/api/parties/supplier/1/payments` auth guard (`401`), live frontend (`200 OK`).
- **Next Steps:**
  - Open **Customers / Suppliers → Payments / Advance** on the live app and click **`Assign Memo`** on your existing `৳ 10,000` supplier payment to link it to its purchase memo in 1 click.
  - Pull on Home PC (`git pull --rebase origin main`) to stay in sync.

---

## 2026-12-24 — Draft Sales Memos (Quotations) + Daily Walk-in Cash Counter (`নগদ বিক্রি`)
- **Database & Backend Architecture:**
  - Added `backend/migrations/0011_drafts_and_cash_counter.sql` (`sale_drafts` and `daily_cash_counter` tables + indexes, applied to both local SQLite and remote production D1 `ijma_bms_db` → `40` tables) and added both tables to `BACKUP_TABLES_INSERT_ORDER` in `backend/src/routes/settings.ts`.
  - Created `backend/src/lib/salesDrafts.ts` (`computeDraftTotals`, `consolidateCashCounterItems`, `summarizeUnclosedDates`, `ensureDraftAndCounterTables`) and unit test suite `backend/test_sales_drafts.ts`.
  - Wired full CRUD & closing routes into `backend/src/routes/sales.ts`:
    - **Draft Memos (`GET/POST/PUT/DELETE /api/sales/drafts`):** Numbered `DRF-0001`… with zero impact on Stock, Cash Book, Customer Due, or Profit; `POST /api/sales` auto-deletes `draft_id` once converted into a final Sale Memo.
    - **Daily Cash Counter (`GET/POST/DELETE /api/sales/cash-counter` + `POST /api/sales/cash-counter/close`):** Logs small walk-in cash sales immediately in D1 with full Wire/Cable (`Coil`/`Goj`/`Meter`) unit support, detects unclosed previous days (`unclosed_dates`), and at closing time merges identical `(variant_id, sell_unit, sell_price, discount_pct)` entries into **1 official `নগদ বিক্রি` Sale Memo** running full FIFO costing & Cash Book posting.
- **UI Enhancements (`frontend/src/pages/SalesPage.tsx`, `PurchasesPage.tsx`, `CustomersPage.tsx`):**
  - Added clean 3-tab bar on `/sales`: **`Sale Memo`** (with **`Save as Draft (Quote)`**, quotation banner, and automatic conversion), **`Cash Counter (নগদ)`** (live open count & `৳` badge, unclosed previous-day warning, 1-row quick entry, running list, and 1-click **Close Day & Save Final Memo** bar), and **`Drafts`** (open/convert or delete).
  - Also refined Bill-by-Bill Payment Allocation UI (`CustomersPage.tsx`) and added dedicated **`Paid Later (Khata)`**, **`Total Paid`**, **`Current Due`**, and collapsible bottom **`Payment / Receive History`** (with inline **`+ Record Payment / Receive`**) on both `SalesPage.tsx` and `PurchasesPage.tsx`.
- **Verification:**
  - All 8 backend unit test suites (`test_sales_drafts`, `test_payment_allocations`, `test_cash_book`, `test_party_ledger`, `test_cashflow`, `test_units`, `test_inventory`, `test_journal`): **All passed**.
  - Real-DB E2E check verified zero Cash Book distortion while drafts/open counter rows exist, exact item consolidation, and previous-day unclosed detection.
  - `backend` (`tsc --noEmit`) & `frontend` (`tsc -b && vite build`): **0 errors**.
- **Live Production Deployment:**
  - **Backend (`ijma-bms-api`)**: `https://ijma-bms-api.ijma.workers.dev` (Version ID: `8d2873f6-10d0-44c3-8f60-c045b3148f70`, Startup: `2 ms`).
  - **Frontend (`ijma-bms-web`)**: `https://ijma-bms-web.ijma.workers.dev` (Version ID: `655c914c-2fb0-4be2-b153-5777a94e624c`, live bundle `index-OS3mg5DP.js`).
  - Live smoke tests passed: `/api/health` (`200 OK`), `/api/sales/drafts` & `/api/sales/cash-counter` auth guards (`401`), live frontend (`200 OK`).
- **Next Steps:**
  - Pull on Home PC (`git pull --rebase origin main`) to stay in sync.

---

## 2026-12-24 — Fix Recharge Card Missing Buy Record, Edit Sync & Cash Book Accounting
- **Root Causes Found in Live DB & Code:**
  - `recharge_cards` Card `#1` (`BL • Minute 29 · 6 pcs`, `avg_cost ৳28.30`) had `4 pcs` sold (`Dec 13, 17, 18, 22`) but **0 `'buy'` rows** in `card_transactions` (only Card `#2` `40 pcs · ৳1,125` had a buy row), so its initial `10 pcs` (`৳283.00`) purchase never appeared in Buy History or Cash & Bank / Cash Book.
  - `MobileServicesPage.tsx` omitted `date` on `PUT /api/mobile/cards/:id` and had no `try/catch` or Cancel button.
  - `PUT /api/mobile/cards/:id` skipped creating a buy row when qty/paid were unchanged, created negative `paid_amount` rows on downward edits (breaking Cash Book vs Forward Cash Ledger reconciliation), and ignored already-sold quantities.
  - `PUT /api/mobile/cards/tx/:id` never recalculated `recharge_cards.avg_cost` or sell profits when a buy row was edited.
- **Fixes Applied (`backend/src/routes/mobile.ts`, `frontend/src/pages/MobileServicesPage.tsx`):**
  - Added deterministic `recalculateCardStockAndAvg(db, cardId)` + `syncAccountBalances(db)` across card create, card edit, buy/sell create, edit, and new `DELETE /api/mobile/cards/tx/:id`.
  - `PUT /api/mobile/cards/:id` now cleanly backfills missing initial `'buy'` rows (`buy_tx_count === 0`) accounting for already-sold units (`bought = remaining + sold`), updates single-batch buy rows in place (zero duplicate/negative rows), and respects chosen `date` and `account_id`.
  - Added amber **`Missing Buy Record · Click to Fix`** button on orphan cards, `Total Bought` / `Buy Date` / `Cancel Edit` controls, Account selector, and Delete button on Card Transactions.
- **Live Deployment:**
  - **Backend (`ijma-bms-api`)**: Version `2ac26837-9cad-4eb1-a440-c6e33f1539a6` (`200 OK`).
  - **Frontend (`ijma-bms-web`)**: Version `692c4de2-a49b-40e1-b257-e2f28bfcb9f2` (live bundle `index-wzQrhuAR.js`).
- **Next Steps:**
  - Open **Mobile Services → Recharge Cards**, click **`Missing Buy Record · Click to Fix`** on `BL • Minute 29 (6 pcs)`, verify the buy date & total paid (`10 pcs · ৳283.00`), and click **Save Update** to immediately sync it into Buy History and Cash & Bank.
  - Pull on Home PC (`git pull --rebase origin main`).

---

## 2026-12-24 — Member Deposits, Temporary Funds & Loans (Liabilities — আমানত / ঋণ খাতা)
- **Database & Accounting Architecture (Zero P&L Impact, 100% Cash Reconciled):**
  - Added `backend/migrations/0012_liability_funds.sql` (`fund_holders` & `fund_transactions` tables + indexes, applied to local SQLite) and added both tables to `BACKUP_TABLES_INSERT_ORDER` in `backend/src/routes/settings.ts`.
  - Created `backend/src/lib/liabilityFunds.ts` (`summarizeFundHolders`, `computeMemberStatement`, `validateFundReturn`, `ensureLiabilityFundTables`) and unit test suite `backend/test_liability_funds.ts`.
  - Integrated `fund_transactions` into `backend/src/lib/cashflow.ts` (`fund_deposit_in` / `fund_return_out`), `backend/src/lib/cashBook.ts` (`Member Deposit / Loan` Dr. Left & `Deposit / Loan Return` Cr. Right, 0% P&L impact), `backend/src/routes/accounting.ts` (`GET /t-ledger`), `backend/src/routes/dashboard.ts` (`GET /daybook`), and `backend/src/routes/expenses.ts` (`GET /balance-sheet` `member_deposits_payable` liability row, `GET /funds`, `POST /funds/holders`, `POST /funds/tx` supporting 1-step `holder_name` auto-create or `holder_id` with over-return & period-lock guards, `DELETE /funds/tx/:id`, and `POST /capital/:id/move-to-liability` with `0.00` cash impact).
- **Simple UI (`frontend/src/pages/BalanceSheetPage.tsx`, `CashBookPage.tsx`):**
  - Added **Member Deposits & Loans** tab inside **Capital & Balance Sheet (`/balance-sheet`)** with 3 KPI cards, a single 1-step form (**Person Name** with autocomplete, **Detail / Note**, **Amount**, **Account**, **Date**) for both Receive & Pay Back (`Pay Full` shortcut), a **Person Balances** table (`Payable` / `Paid OK` status + `+ Add` & `Pay Back` actions), and an always-visible **All Transaction Records** table (filterable by clicking any person) with running liability & delete.
  - Added **`Member Deposits & Loans (Payable)`** row to the Balance Sheet T-account table, updated Cash in Hand Formula Proof, added **`Move to Liability`** button on Capital & Fund Sources entries, and added category dot colors to `CashBookPage.tsx`.
- **Verification:**
  - All 9 backend unit test suites (`test_liability_funds`, `test_sales_drafts`, `test_payment_allocations`, `test_cash_book`, `test_party_ledger`, `test_cashflow`, `test_units`, `test_inventory`, `test_journal`): **All passed**.
  - Real-DB E2E test verified `+50,000` deposit & `-20,000` return reconcile `0.00` across Forward Cash Ledger & Cash Book, have `0.00` impact on Profit & Loss, and `Move to Liability` has `0.00` cash impact.
  - `backend` (`tsc --noEmit`) & `frontend` (`tsc -b && vite build`, bundle `index-5UMMgivI.js`): **0 errors**.
- **Live Production Deployment:**
  - **Remote D1 (`ijma_bms_db`)**: Applied `0012_liability_funds.sql` (`4` queries, `42` total tables).
  - **Backend (`ijma-bms-api`)**: `https://ijma-bms-api.ijma.workers.dev` (Version ID: `535a0b3e-5cf5-4d31-af56-29d922b8c5f4`, Startup: `3 ms`).
  - **Frontend (`ijma-bms-web`)**: `https://ijma-bms-web.ijma.workers.dev` (Version ID: `777a22c0-4428-4f09-9283-29d53f984932`, bundle `index-5UMMgivI.js`).
- **Database & Backup/Restore Full Audit & Hardening (`settings.ts`, `cashBook.ts`):**
  - Audited all `42` tables across local SQLite and remote D1 (`38` business tables + `4` system/audit tables = `100%` coverage in `BACKUP_TABLES_INSERT_ORDER`).
  - Hardened `GET /api/settings/backup` & `POST /api/settings/restore` to auto-ensure newer extension tables (`fund_holders`, `fund_transactions`, `sale_drafts`, `daily_cash_counter`, `payment_allocations`), respect `NOT NULL` columns when healing dangling FKs (`account_id = 0` → `1` instead of `null`), and run `syncAccountBalances` immediately after restore.
  - Aligned `cashBook.ts` `normalizeAccId` with `cashflow.ts` for `0.00` reconciliation even on invalid/zero `account_id` rows.
  - Verified full Backup → Drop Tables → Restore cycle (`2,249 / 2,249` rows restored, `0` skipped, `0` FK violations, `0.00` Cash & P&L discrepancy).
- **Next Steps:**
  - Pull on Home PC (`git pull --rebase origin main`) to stay in sync.

---

## 2026-12-28 — Fix Flexiload & MFS Transaction History Edit 500 Error
- **Root Cause Found:**
  - `PUT /api/mobile/tx/:id` (`backend/src/routes/mobile.ts`) called `.trim()` directly on `b.customer_name`, `b.customer_phone`, and `b.note` whenever `!== undefined`. Because `POST /load` leaves `customer_phone` as `NULL` in D1 and `MobileServicesPage.tsx` passed raw `{ ...t }` values (sending `null` in JSON), `null !== undefined` evaluated to `true` and threw `TypeError: Cannot read properties of null (reading 'trim')` (HTTP 500).
  - Also fixed `sim_load` edits overwriting `commission` with `fee_amount` (`0`) instead of `received - cash_paid`, added `syncAccountBalances(c.env.DB)` across `PUT /tx/:id`, `POST /tx/:id/reverse`, and `POST /tx/:id/collect-due`, and updated `MobileServicesPage.tsx` Edit modal to normalize nullable fields and display clear `Received in Wallet (৳)` / `Cash Paid (৳)` labels for loads.
- **Live Deployment:**
  - **Backend (`ijma-bms-api`)**: Version `3fbb0d59-b847-48d6-ba8f-b52d9573959e` (`200 OK`).
  - **Frontend (`ijma-bms-web`)**: Version `5e1dea94-33b5-454e-9453-ce76d28481c0` (bundle `index-CuLI7HAU.js`).
- **Next Steps:**
  - Pull on Home PC (`git pull --rebase origin main`).

---

## 2026-12-28 — Raw SQLite (`.sql`) Full Backup Download + SHA-256 Verified JSON Backup & Restore
- **Changes Made:**
  - Created `backend/src/lib/backupSql.ts` (`escapeSqlLiteral`, `computeBackupDigest`, `buildRawSqlDump`) and unit test suite `backend/test_backup_sql.ts`.
  - Updated `backend/src/routes/settings.ts`:
    - `GET /api/settings/backup`: Now includes `total_rows`, per-table `row_counts`, and deterministic Web Crypto `SHA-256` `checksum`.
    - `GET /api/settings/backup-sql`: New admin endpoint exporting a complete standalone SQLite `.sql` file (`CREATE TABLE IF NOT EXISTS`, reverse-FK `DELETE`, all properly escaped `INSERT INTO` rows across all tables incl. `users`, `fund_holders`, `fund_transactions`, and `CREATE INDEX IF NOT EXISTS`, with `SHA-256` header).
    - `POST /api/settings/restore`: Verifies `expected_checksum` BEFORE touching existing DB rows (aborts safely if corrupted/truncated), and returns `expected_rows`, `verified_100_pct`, and `checksum_verified`.
  - Updated `frontend/src/pages/SettingsPage.tsx`: Added **`Download Raw SQL (.sql)`** button alongside **`Download Backup (.json)`** and **`Restore Backup (.json)`**, plus an inline green verification banner showing exact table/row counts and `✓ 100% Verified — X / X rows restored, 0 missing · SHA-256 Checksum OK`.
- **Verification:**
  - Unit tests (`test_backup_sql.ts`) & real-DB round-trip test (executing the generated `.sql` dump directly into a brand-new empty SQLite database): **`41` tables, `2,249 / 2,249` rows, `0` missing, `0` foreign-key errors**.
  - `backend` (`tsc --noEmit`) & `frontend` (`tsc -b && vite build`, bundle `index-DyTYezH5.js`): **0 errors**.
- **Live Deployment:**
  - **Backend (`ijma-bms-api`)**: Version `30334ffa-0615-4f13-bf57-4b2685f71129` (`200 OK`, `/api/settings/backup-sql` `401` auth guard verified).
  - **Frontend (`ijma-bms-web`)**: Version `706459d1-2da5-4788-95d4-da84ef33786a` (bundle `index-DyTYezH5.js`).
- **Next Steps:**
  - Pull on Home PC (`git pull --rebase origin main`).
