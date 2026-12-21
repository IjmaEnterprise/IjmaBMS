# IjmaBMS — Workspace Rules & Multi-PC Sync Guide

This repository (`https://github.com/IjmaEnterprise/IjmaBMS.git`) is developed across **two machines (Home PC and Work PC)**. Follow these rules automatically in every session so both PCs always stay in sync.

## 1. Project Architecture
- **`backend/`**: Cloudflare Workers API using **Hono**, **TypeScript**, and **Cloudflare D1** (`wrangler.jsonc`, `ijma_bms_db`).
  - Typecheck: `npm run typecheck` (on Windows PowerShell with restricted execution policy, use `npm.cmd run typecheck`)
  - Local dev: `npm run dev`
  - Local migrations: `npm run db:migrate:local`
- **`frontend/`**: **React 19 + Vite + Tailwind CSS v4 + TypeScript** deployed via Cloudflare Workers assets (`wrangler.jsonc`).
  - Build: `npm run build`
  - Local dev: `npm run dev`

## 2. Multi-PC Sync Workflow (Mandatory)
1. **Start of Session:**
   - Run `git status` and `git pull --rebase origin main` before editing files so you have the latest code, skills, and handoff notes from the other PC.
   - Read `PROJECT_LOG.md` to pick up full context, recent decisions, and pending tasks.
2. **Skills & Customizations:**
   - Store all project-specific Antigravity skills inside `.agents/skills/<skill-name>/SKILL.md` so they sync automatically across both PCs through Git.
   - Store project-wide rules in this `GEMINI.md` file (or `.agents/rules/`).
3. **End of Task / Before Switching PCs:**
   - Run relevant verification (`npm run typecheck` in `backend`, `npm run build` in `frontend`).
   - Append a concise entry to `PROJECT_LOG.md` (date, summary of changes, key files touched, and next steps).
   - Stage, commit with a clear message, and push to `origin main` so the other PC gets everything on its next `git pull`.
4. **Safety:**
   - Never commit `.env`, `.env.local`, `.dev.vars`, API keys, passwords, or Antigravity binary/SQLite files.
   - Keep `main` clean; avoid force-pushing.
