# jotia — build plan

The integrator (lead session) executes this plan **in order**. Rules for every task: `CLAUDE.md` + `docs/design/` (04 wins over 01–03).
- **Waves:** tasks in the same wave can run in parallel (max **2 subagents** at a time). A wave starts only when the previous wave is merged and `make check` is green.
- **Priorities:** P0 mandatory · P1 the 14 points · P2 up to 19 · P3 margin. If something blocks, never ship half a module: finish or revert it, record it in `PROGRESS.md`, and continue with the next task of the same or higher priority.
- Each task ID = branch name `feat/<id>-<short-name>`, e.g. `feat/f05-listings`.

## Phase 0 — foundation (integrator alone, sequential) — P0
| ID | Task | Done when |
|---|---|---|
| T00 | Monorepo: npm workspaces `frontend`, `backend`, `shared`; TypeScript strict (simple), ESLint, Prettier, root scripts; `.gitignore`; `LIBRARIES.md`; README skeleton with every section required by the subject | `npm install` + `npm run lint` + `npm run typecheck` pass |
| T01 | Docker: `docker-compose.yml` at root (nginx with built frontend, backend `node:24-slim`, postgres pinned, `init: true`, health checks, start order, volumes, only `HTTPS_PORT` published), self-signed cert generated at nginx start, nginx config (HTTP/2, 6 MB, WebSocket, real IP, request ID, cache rules, CSP, `/uploads/public`), `Makefile` (all targets of design A4), `.env.example`, `make env` script with random secrets, config validation at startup | `make env && make` → `https://localhost:8443` serves the app shell and `/api/health` → ok |
| T02 | Prisma: the full schema (17 tables, design §5 + 04), migrations incl. raw-SQL CHECK constraints and the partial `pg_trgm` index, `timestamptz`, idempotent seed (categories, cities, missing super admins); DB role timeouts (`statement_timeout`, `idle_in_transaction_session_timeout`) | migrations apply on an empty DB; seed re-runs without changes |
| T03 | `shared/`: error codes, Zod helpers, password + username rules, `normalizeSearchText`, category / city / condition keys, Socket.IO event types, notification type list + data schemas, pagination schema | unit tests pass |
| T04 | Backend skeleton: app, pino logger (redact, request ID), central error handler (4xx / 503 / 500), strict `validate()`, `trust proxy`, helmet (HSTS by env, CSP compatible with Swagger), Origin check, rate-limit helpers (values from env), `db.transaction` helper (5 s timeout + one retry on deadlock/conflict → 503), session middleware skeleton, `notify()` (bulk insert, upsert by groupKey, push after commit), Socket.IO server bootstrap, metrics endpoint on an internal port, graceful shutdown, daily cleanup job | integration test: health, 404 JSON, garbage body → 400 |
| T05 | Frontend skeleton: Vite + React + TS, Tailwind theme tokens (Clay & zellige), self-hosted IBM Plex Sans + Plex Sans Arabic, React Router with every route of design §7 as a stub, `api()` wrapper, TanStack Query, i18next (en/fr/ar files) + language switcher + `dir` switching, error boundary, toast system | app shell renders in the 3 languages, Arabic is RTL, no console warning |
| T06 | Tests + checks: Vitest (backend/shared/frontend), Supertest helpers, test database setup (emptied between files), garbage-input helper, Playwright config (fails on console errors/warnings), `make check` (gitleaks, lint, prettier, tsc, i18n same keys, logical-classes check, prisma validate + drift, unit + integration, docker build), `make e2e`; `.github/workflows/ci.yml` with the same steps | `make check` green |
| T07 | Docs skeleton: `docs/BUILD_GUIDE.md` (intro + Phase 0 section), `docs/learn/part1/foundation.md`, `docs/defense/` index | files exist and follow the templates |
**Checkpoint 0:** commit on `main`, tag `checkpoint-0`, update `PROGRESS.md`.

## Phase 1 — the 14 points (P1)
| Wave | ID | Task (owner) | Depends on | Notes |
|---|---|---|---|---|
| 1 | F01 | Email/password signup + login + sessions (sliding 7 d / 30 d max), logout, sessions list, "log out others", login rate limits, timing protection (Part 1) | T0x | design A3 |
| 1 | F02 | Design system (~12 components, PriceTag, condition badges), layout (navbar, footer with legal links, mobile "Sell" button), home page shell, Privacy + Terms in en/fr/ar, 404 + empty states (Part 3) | T05 | screenshots to `docs/screenshots/` |
| 2 | F03 | Shared file service (magic bytes, sharp + `limitInputPixels`, WebP, thumbnails, public/private folders, delete order), profile edit, avatar upload with progress + default avatar, public profile page with guest rules (Part 1) | F01 | design §2 |
| 2 | F07 | Monitoring: prom-client metrics (route patterns only), Prometheus + exporters + Grafana behind `/grafana`, 3 provisioned dashboards, 7 alert rules, Grafana security (Part 4) | T04 | design A6; `/metrics` not reachable via nginx |
| 3 | F05 | Listings: create / edit / view / my listings, photos 0–5 (endpoints shared with the API), states + conditional updates, sell to a buyer, remove (photos + favorites deleted), favorites, `visibleListings`, notifications for listing events (Part 1) | F03 | design §9 + 04 |
| 3 | F04 | Socket.IO session auth, presence (count + 10 s grace, friends only), friends (sorted pair, request/accept/decline/remove), block (silent cascade), connection closing on logout/ban/5-min check (Part 2) | F01 | design §8 |
| 4 | F08 | Search: normalized text, filters, sorts, pagination, URL state, debounce + cancel, guest access (Part 3) | F05 | design §3 |
| 4 | F09 | Chat: conversations (start rules), messages (cursor history), `canSendMessage`, read-only banners, unread counts (hiddenAt), delete from inbox, attachments (upload = message, progress, 404 for non-members, preview, delete) (Part 2) | F03, F04, F05 | safety exit: PDFs on listings |
| 5 | F06 | Public API: keys (3 max, hashed, prefix, revoke), `X-API-Key` only, 60/min per key + `Retry-After`, all endpoints of the product design, Swagger generated from Zod (Part 4) | F05, F08 | |
| 5 | F10 | Notification center: bell + counter, list, mark read / all read / delete, grouping, toasts for own actions everywhere, coverage audit against the table in design §8 (Part 2) | F04, F05, F09 | |
**Checkpoint 1:** `make check` + `make e2e` (Chrome) green; screenshots; `PROGRESS.md`. Decide the attachments safety exit here if F09 is not complete.

## Phase 2 — up to 19 points (P2)
| Wave | ID | Task (owner) | Depends on |
|---|---|---|---|
| 6 | F11 | Roles + rank rule, admin users list / view / edit / delete (anonymize) / ban / unban / role change, audit log page, staff notifications (Part 1) | F05 |
| 6 | F12 | 2FA: setup with QR + text key, verification after every login (pending session, 5 attempts), replay protection, backup codes, disable, regenerate, admin reset (Part 2) | F01 |
| 7 | F13 | 42 OAuth: authorization-code flow written by hand, `state` cookie, 5 s timeout + 503 page, username suffixes, 2FA after 42 login, tests with simulated 42 responses (Part 1) | F01, F12 |
| 7 | F14 | Reports (listing or user, reasons), moderation queue, remove listing with reason (any state), dismiss / resolve, reporter notified (Part 3) | F11 |
| 8 | F15 | Languages + RTL audit: every user-facing string translated (en/fr/ar), dates and prices with `Intl`, full layout mirroring check of every page (Part 3) | all above |
**Checkpoint 2:** `make check` + `make e2e` green; `PROGRESS.md`.

## Phase 3 — margin (P3)
| Wave | ID | Task (owner) | Depends on |
|---|---|---|---|
| 9 | F16 | Seller ratings (Part 1) | F05 |
| 9 | F17 | Backups (DB + uploads, keep 7), `make backup` / `make restore`, `/status` page, disaster-recovery procedure in README (Part 4) | T01 |
| 10 | F18 | Demo dataset `make demo` through the services, placeholder photos until the team adds real ones (Part 4) | all features |
| 10 | F19 | Additional browsers: E2E in Firefox + Edge, fixes, "Browser support" README section (Part 3) | all features |
| 11 | F20 | Final: README complete (all subject sections, modules + points, known limitations, AI usage), defense kit complete, BUILD_GUIDE complete, final `make check` + `make e2e` in 3 browsers (integrator) | everything |
