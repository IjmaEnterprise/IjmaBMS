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
