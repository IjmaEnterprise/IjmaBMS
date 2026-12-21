---
name: git-sync
description: >-
  Sync IjmaBMS code, project skills, and PROJECT_LOG.md with GitHub
  (https://github.com/IjmaEnterprise/IjmaBMS.git) so Home PC and Work PC always
  stay up to date. Use at the start or end of a session, or whenever the user
  asks to sync, pull, or push changes.
---

# IjmaBMS Git Sync Workflow

Use this workflow whenever syncing between Home PC and Work PC.

## 1. Pull Latest Changes (Start of Session)
1. Check working tree status: `git status`
2. If there are uncommitted local edits, either commit them or stash (`git stash push -u`) before pulling.
3. Pull with rebase: `git pull --rebase origin main`
4. Read `PROJECT_LOG.md` to review what was done on the other PC.

## 2. Save & Push Changes (End of Task / Switching PCs)
1. Update `PROJECT_LOG.md` with a short dated entry covering:
   - What changed
   - Verification results (`backend` typecheck / `frontend` build)
   - Next steps / open items
2. Check `git status` and `git diff --stat` to confirm no secrets (`.env`, `.dev.vars`, credentials) or build artifacts are staged.
3. Commit and push:
   - `git add -A`
   - `git commit -m "<clear summary>"`
   - `git pull --rebase origin main`
   - `git push origin main`

## Notes for Windows PowerShell
- If `npm` fails due to PowerShell script execution policy, call `npm.cmd` instead.
- Never commit binary Antigravity chat databases (`conversation_summaries.db`); keep shared project context in `PROJECT_LOG.md` and shared skills in `.agents/skills/`.
