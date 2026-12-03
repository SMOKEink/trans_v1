*This project has been created as part of the 42 curriculum by aachata, kbarkan, kraoui, hnemmass.*

# jotia

jotia is a used-goods marketplace for Morocco, built for the 42 project **ft_transcendence** (subject v21.2).

## Table of contents
- [Description](#description)
- [Instructions](#instructions)
- [Disaster recovery](#disaster-recovery)
- [Resources](#resources) and [How AI was used](#how-ai-was-used)
- [Team Information](#team-information)
- [Project Management](#project-management)
- [Technical Stack](#technical-stack)
- [Database Schema](#database-schema)
- [Features List](#features-list)
- [Modules](#modules)
- [Individual Contributions](#individual-contributions)
- [Known limitations](#known-limitations)
- [Browser support](#browser-support)
- [Documentation map](#documentation-map)
- [Credits](#credits)

## Description
**Goal.** People in Morocco publish what they want to sell (photos, price in MAD, city, condition); buyers search and filter, then talk to the seller in a live chat. The site is available in Arabic (right-to-left), French and English. It is built like a small real startup: validated input everywhere, safe file handling, roles and moderation, monitoring and backups.

**Overview.** One command (`make`) starts a PostgreSQL database, an Express backend, an nginx HTTPS entry door and the monitoring stack; the React frontend is built into nginx. One origin, no CORS. Business rules live in services shared by the website and the public API.

**Key features** (details in [Features List](#features-list)):
- Email/password accounts and 42 accounts (OAuth 2.0), optional two-factor authentication (TOTP), sessions you can list and revoke.
- Listings with up to 5 photos, states (available, reserved, sold, removed), favorites, seller ratings.
- Search with text, filters (category, city, condition, price), sorts and pagination, state kept in the URL.
- Live chat per listing with file attachments, friends, online status, blocking.
- Notifications (bell with live push + toasts), reports, moderators, admins, audit log.
- Public API with API keys, rate limiting and Swagger documentation.
- Prometheus + Grafana monitoring, status page, automated backups with a tested restore.
- English / French / Arabic with full right-to-left layout; own design system; Chrome, Firefox and Edge.

## Instructions
### Prerequisites
- Docker with Docker Compose v2 and GNU Make.
- Node.js >= 22.22 **only** to run the checks outside Docker (`make check`, `make test`, `make e2e`, `npm run lint`); running the site needs no Node on your machine.

### Run
```
make env    # creates .env with random secrets (never committed, never printed)
make        # builds and starts everything (first build takes a few minutes)
make demo   # optional: fills an EMPTY database with a demo marketplace
```
Then open **https://localhost:8443**. The certificate is self-signed and generated at start: accept the browser warning once (Chrome: "Advanced > Proceed", Firefox: "Advanced... > Accept the Risk", Edge: "Advanced > Continue").

Optional 42 login: register an app on the 42 intranet (Settings > API) with the redirect URI `https://localhost:8443/api/auth/42/callback`, then paste its UID and secret into `FORTY_TWO_CLIENT_ID` and `FORTY_TWO_CLIENT_SECRET` in `.env` and run `make` again. Without them the "Log in with 42" button shows "unavailable" and everything else works. The four team members are created as super admins at start-up from `SUPER_ADMINS` in `.env` (password: `SUPER_ADMIN_INITIAL_PASSWORD` in your `.env`, change it after the first login).

Other addresses (all behind the same HTTPS port):
| Address | What |
|---|---|
| `/status` | public status page: backend, database, live connections, last backup |
| `/api/public/docs` | Swagger documentation of the public API (try it with an API key from Settings > API keys) |
| `/grafana/` | Grafana dashboards and alerts; login `GRAFANA_ADMIN_USER` / `GRAFANA_ADMIN_PASSWORD` from `.env` |

### Commands
| Command | What it does |
|---|---|
| `make env` | creates `.env` from `.env.example` with random secrets |
| `make` | builds and starts the whole stack (evaluation mode: built frontend) |
| `make dev` | same with hot reload for backend and frontend |
| `make logs` | follows the logs of every service |
| `make db` | opens `psql` in the database container |
| `make demo` | loads the demo dataset through the application's services (empty database only) |
| `make backup` | makes one backup now (database + uploaded files) into `./backups` |
| `make restore` | restores the newest backup (`FILE=<archive>` for another one); asks you to type `RESTORE` |
| `make test` | unit + integration tests against a throw-away PostgreSQL |
| `make check` | everything CI runs except E2E: secrets scan (gitleaks), ESLint, Prettier, TypeScript, i18n keys, hard-coded text, logical CSS, Prisma validate + migrations + drift, tests, Docker build |
| `make e2e` | full stack + Playwright in Chrome (fails on any console error or warning) |
| `make e2e-all` | the same suite in Chrome, Firefox and Edge |
| `make screenshots` | captures the main pages (desktop + phone, en + ar) into `docs/screenshots/` |
| `make down` | stops the stack |
| `make clean` | stops it and removes the images built here |
| `make fclean` | also erases the data (database, uploads, certificate, monitoring); **keeps `./backups`** |
| `make fclean-all` | erases everything, backups included |
| `make re` | `make fclean` then `make` |

### Demo accounts
`make demo` loads a demo marketplace (about 40 listings, chats, ratings, reports...) **through the application's own services**. It only runs on an **empty** database: `make fclean && make && make demo`. Photos are generated placeholders until real ones are put in `infra/demo/photos/` (see the README in that folder). Log in with the email `<username>@demo.ma` and the password **`demo-jotia-2026!`** (a demo-only password, not a secret). The super admins are the ones from your `.env` (`SUPER_ADMIN_INITIAL_PASSWORD`).

| Username | Role | Language | What to show |
|---|---|---|---|
| `karim` | user | FR | Seller in Casablanca: phones, console, TV; sales with ratings; unread chat; a pending friend request |
| `salma` | user | AR (RTL) | Buyer in Rabat: favorites, chats, price-drop notifications, a purchase waiting to be rated, a read-only chat (listing removed) |
| `youssef` | user | EN | Power seller: many listings, a PDF in a chat, a reserved listing, an open report on one listing |
| `imane` | user | FR | Seller in Tanger: furniture, kids, clothes; a listing removed by a moderator; blocks `omar` |
| `omar` | user | AR | Seller in Fes, default avatar: vehicles, tools, books; reported by `imane` (open report) |
| `nadia` | moderator | FR | Report queue (2 open), remove a listing, ban a user |
| `hamza` | admin | EN | Users list, ban / unban, roles, audit log |
| `rachid_promo` | user | FR | **Banned** account (login shows the ban reason) |
| `ex_client` | (deleted) | | **Anonymized** account: shows as "Deleted user" in a chat and in a rating; cannot log in |

Two-factor authentication is not pre-loaded: enable it live on a fresh account.

Backups: `make backup` (one now; an automatic one runs every 24 h) and `make restore` (see **Disaster recovery** below).


## Disaster recovery
**What is backed up.** One archive `jotia-YYYYMMDD-HHMMSS.tar.gz` (UTC) holding the whole database (`db.dump`, PostgreSQL custom format) and every uploaded file (`uploads/`: listing photos, avatars, chat attachments).

**Where, how often, how many.** The `backup` container writes it to the folder `./backups` on the host (next to the code, ignored by git) every 24 hours (`BACKUP_INTERVAL_HOURS`; also once at start-up if no archive is younger than that) and keeps the newest 7 (`BACKUP_KEEP`). `./backups` is a normal folder, not a Docker volume: `make fclean` erases the data but **keeps the backups** (`make fclean-all` erases both). `last-success.json` in the same folder records the last complete backup; the public page `/status` shows it (and warns when it is older than 2 days).

**Everyday commands**
```
make backup                          # one backup right now (prints the archive name)
make restore                         # restore the NEWEST archive (asks you to type RESTORE)
make restore FILE=jotia-20261201-030005.tar.gz   # restore a chosen archive
RESTORE_YES=1 make restore           # no question (scripts)
```
`make restore` replaces the current database and uploaded files: it stops the backend, empties the database schema and loads `db.dump` in one transaction (all or nothing), empties the uploads and extracts the archive's, starts the backend again and waits until it is healthy.

**Scenario A: the data is damaged or erased (same machine)**
1. `make restore` (or `make restore FILE=<an older archive>` if the newest one is already bad).
2. If the stack was destroyed: `make` first (new empty stack, same `.env`), then `make restore`.
3. Verify (below).

**Scenario B: the machine is lost**
1. Install Docker, Make, and get the code (`git clone`).
2. Put back your copy of `.env` (see "Not in the backups"). If you only have the example, `make env` creates new secrets, but the database holds 2FA secrets encrypted with the OLD `TWO_FACTOR_ENCRYPTION_KEY`: without it, 2FA users cannot log in with their app (they would need an admin 2FA reset).
3. Copy your off-site copy of an archive into `./backups/`.
4. `make`, then `make restore`.
5. Verify.

**Verify a restore**: open `https://localhost:8443/status` (backend and database "Working"), log in with a real account, open a listing and check its photos and a chat with an attachment are there.

**Not in the backups**: `.env` (secrets: keep a copy in a password manager, never in git), the self-signed TLS certificate (regenerated by `make`), Prometheus and Grafana data (history of metrics; dashboards come back from files).

**Protect the archives**: they contain password hashes and encrypted 2FA secrets. They are created readable only by their owner (mode 600): keep `./backups` private and encrypt any copy you take off the machine.

**Known limitation**: the backups live on the same machine as the data. A lost disk loses both unless you copy `./backups` elsewhere yourself (for example `rsync -a ./backups/ user@other-host:jotia-backups/` from a cron job). Automatic off-site copies and point-in-time recovery are out of scope. Test your backups: a backup you never restored is only a hope.

## Resources
Classic references used while designing and building:
- Web platform and languages: [MDN Web Docs](https://developer.mozilla.org/), [TypeScript handbook](https://www.typescriptlang.org/docs/).
- Libraries: [Express](https://expressjs.com/), [Prisma](https://www.prisma.io/docs), [Zod](https://zod.dev/), [React](https://react.dev/), [React Router](https://reactrouter.com/), [TanStack Query](https://tanstack.com/query/latest), [React Hook Form](https://react-hook-form.com/), [Socket.IO](https://socket.io/docs/v4/), [i18next](https://www.i18next.com/), [Tailwind CSS](https://tailwindcss.com/docs), [Vitest](https://vitest.dev/), [Playwright](https://playwright.dev/docs/intro).
- Security: OWASP Cheat Sheets (Session Management, CSRF Prevention, Password Storage, File Upload, Authentication, Input Validation).
- Standards: RFC 6238 (TOTP) and RFC 4226 (HOTP), RFC 6749 (OAuth 2.0), RFC 4648 (base32), RFC 9110 (HTTP semantics and status codes).
- 42 API documentation (`api.intra.42.fr`, OAuth application settings on the intranet).
- Operations: [Prometheus](https://prometheus.io/docs/) and [Grafana](https://grafana.com/docs/) documentation, PostgreSQL documentation (`pg_dump`, `pg_restore`, `pg_trgm`, `FOR UPDATE`), Docker Compose documentation, nginx documentation.
- Law: Moroccan law 09-08 and the CNDP guidance on personal data (basis of the Privacy Policy page).
- Subject: ft_transcendence v21.2.
- Our own documents: design in `docs/design/`, build order in `docs/BUILD_GUIDE.md`, explanations in `docs/learn/`, defense kit in `docs/defense/`, library list in `LIBRARIES.md`.

### How AI was used
We want to be exact about this, because the evaluators read the history.

**What the team did.** The four of us wrote the product and technical design (`docs/design/01-product-design.md` to `04-final-decisions.md`): the product, the module choice, the data model, the security rules, the priorities and who owns what. Those documents were the only specification the AI worked from. The team also owns every decision where the design was silent (recorded in `PROGRESS.md` under "Decisions taken during the build"), and the final responsibility for the project.

**What the AI did.** An AI integrator session (Claude, run through Claude Code) built a complete, local **reference version** from our design:
1. It built "Phase 0" itself: monorepo, Docker + nginx + HTTPS, Prisma schema, shared validation, backend and frontend skeletons, the test and check tooling (`T00` to `T07` in `docs/PLAN.md`).
2. It then delegated each feature (`F01` to `F19`) to AI subagents, at most two in parallel, each in its own git worktree on its own branch (`feat/<id>-<name>`), with its own Docker project name, port and test database.
3. For every finished branch the integrator reviewed the code against the design, merged it into `main`, ran `make check` (and `make e2e` at checkpoints, in Chrome and Firefox), fixed what was red, and logged the state in `PROGRESS.md` (task table, every decision taken, every problem).
4. The AI wrote code, tests (normal case, garbage input, 401, 403/404, concurrency), the build-guide sections, the explanation documents and the defense kit.

**What the team does with it.** The reference version is the model we learn from, not something we hand in unread. Each member rebuilds and reviews their own part following `docs/BUILD_GUIDE.md` (one section per feature, one short branch per feature, pull request, CI green, "Rebase and merge"), reads the explanation documents of their part (`docs/learn/`), and prepares the defense answers (`docs/defense/`) until they can explain and modify every line live. Humans also decide and do what an AI session cannot: the 42 application registration, proofreading the French and Arabic texts with native speakers, real demo photos, reviewing screenshots, running Edge, and the evaluation itself.

**Incidents, in one line each** (full text in `PROGRESS.md`, "Problems and blocked items"): a merge was committed once with conflict markers and repaired in the next commit; a local Grafana admin password appeared once in the AI session log (nothing was committed; it must be rotated, see Known limitations); Docker Hub rate limits were worked around with a mirror on the build machine.

## Team Information
Roles (Product Owner, Project Manager, Tech Lead, Developer) are **to be filled by the team**: the design leaves this choice to the four of us.

| Login | Role | Responsibilities (part) |
|---|---|---|
| aachata | to be filled by the team | Part 2: Socket.IO + presence, friends + blocking, chat + attachments, notifications, two-factor authentication |
| kbarkan | to be filled by the team | Part 1: foundation, email/password accounts + sessions, 42 OAuth, profiles + files, listings + favorites, roles + admin + audit log, seller ratings |
| kraoui | to be filled by the team | Part 3: design system + layout + legal pages, languages + RTL, search, reports + moderation, additional browsers |
| hnemmass | to be filled by the team | Part 4: public API + API keys, monitoring (Prometheus, Grafana, alerts), backups + status page, demo dataset, CI |

## Project Management
- **Organisation.** The work is split in four parts, one per member (table above). Design first: the four design documents were closed before any code. The build order is `docs/PLAN.md` (waves and priorities: P0 mandatory, P1 the 14 points, P2 up to 19, P3 margin) and `docs/BUILD_GUIDE.md` (one section per feature).
- **Git workflow.** One short branch per feature (`feat/<id>-<name>`), a pull request, CI green, then **"Rebase and merge"** into `main`. Never squash (the evaluator reads the history and each member's commits must stay visible), never commit directly to `main`, no long-lived personal branches. Conventional commit messages (`feat(listings): ...`, `fix(chat): ...`, `test(...)`, `docs(...)`).
- **Continuous integration.** `.github/workflows/ci.yml` runs `make check`, then the E2E suite in Chrome, Firefox and Edge, on every pull request and every push to `main`.
- **Board.** `PROGRESS.md` is our task board: status of every task, decisions taken, problems, things only humans can do.
- **Definition of done** for every feature (`docs/design/04-final-decisions.md` section 7): code per design, five kinds of tests, en/fr/ar, logical CSS, no console error, build-guide section, explanation, defense entries, `LIBRARIES.md`, `make check` green.
- **Communication channels and meetings:** to be filled by the team.

## Technical Stack
| Layer | Choice | Why |
|---|---|---|
| Frontend | React 19, Vite, TypeScript, Tailwind CSS 4, TanStack Query, React Hook Form, React Router, i18next | React is the "framework" of the subject; Vite builds fast; Tailwind with logical classes gives RTL for free; TanStack Query caches server data and takes Socket.IO events; the same Zod schemas validate forms and server |
| Backend | Node.js 24, Express 5, TypeScript, Zod, Socket.IO, pino, helmet | Express is small and explainable; Zod strict schemas refuse unknown fields; Socket.IO gives reconnection and rooms (server to browser only) |
| Database | PostgreSQL 18 + Prisma 7 (ORM) | relational integrity (CHECK constraints, unique constraints, `FOR UPDATE`), `pg_trgm` search index, typed queries and migrations |
| Infrastructure | Docker Compose, nginx (HTTPS, HTTP/2), Prometheus, Grafana, exporters, a backup container | one command starts everything; nginx is the single entry door; monitoring and backups are services, not code of ours |
| Tests | Vitest, Supertest, socket.io-client, Testing Library, Playwright | unit + integration on a real PostgreSQL, E2E in three browsers that fail on any console error |

Every library has one line in [`LIBRARIES.md`](LIBRARIES.md) (what it does, why it is allowed, what we wrote around it); no library does a whole module (OAuth, 2FA, search, presence, the API are written by hand). The reasoning behind each choice is in [`docs/design/02-technical-design.md`](docs/design/02-technical-design.md).

## Database Schema
PostgreSQL, managed with Prisma (`backend/prisma/schema.prisma`, migrations in `backend/prisma/migrations/`). 19 tables:

| Area | Tables | Notes |
|---|---|---|
| Accounts | `User`, `Session`, `BackupCode`, `ApiKey` | sessions stored hashed in the DB (no JWT); 2FA secret encrypted; API keys and backup codes hashed |
| Market | `Category`, `City`, `Listing`, `ListingPhoto`, `Favorite`, `Rating` | categories / cities are keys, translated by the frontend |
| Chat | `Conversation`, `ConversationMember`, `Message`, `Attachment` | one conversation = buyer + seller + one listing |
| Social | `Friendship`, `Block` | friendship stored as a sorted pair |
| Safety & live | `Report`, `AuditLog`, `Notification` | notifications = type + data + actor, never text |

Relationships (text sketch):
```
User 1-n Listing (seller)             Listing 1-n ListingPhoto (order = upload order)
User n-n Listing via Favorite         Listing 1-1 Rating (only once SOLD to a recorded buyer)
Listing + buyer = one Conversation    Conversation 1-n ConversationMember (BUYER, SELLER; lastReadAt, hiddenAt)
Conversation 1-n Message              Message 1-1 Attachment (optional)
User - User via Friendship            (userLowId < userHighId: one row per pair; PENDING | ACCEPTED)
User -> User via Block                (blocker, blocked)
Report -> Listing XOR User            exactly one target (CHECK)
User 1-n Session, BackupCode, ApiKey  Notification(userId, actorId, type, data, groupKey)
AuditLog(actorId, action, target...)  written in the same transaction as the staff action
```

Integrity rules:
- UUID ids, `timestamptz` dates, `onDelete: Restrict`: users and listings are never hard-deleted (deleting an account anonymizes it, so other people's chats and ratings stay intact); child data is deleted explicitly.
- Unique constraints decide races: one conversation per (listing, buyer), one rating per listing, one notification per (user, groupKey), one friendship per sorted pair, one favorite per (user, listing), one API-key hash. Duplicate reports are checked in the service (a same-millisecond duplicate is accepted by design).
- CHECK constraints in SQL: price 0 to 10 000 000, stars 1 to 5, a report targets exactly one thing, no self-block or self-friendship, account-type consistency (email vs 42 account) unless anonymized.
- State changes are conditional updates ("set SOLD where status is still AVAILABLE or RESERVED"; 0 rows = 409). Count limits (5 photos, 3 API keys) lock the parent row `FOR UPDATE`.
- A partial trigram index (`pg_trgm`, written in raw SQL) serves the search; timeouts `statement_timeout` 30 s and `idle_in_transaction_session_timeout` 10 s are set per connection.
- Secrets: 2FA secret AES-256-GCM, passwords bcrypt (cost 12), session tokens, API keys and backup codes stored as hashes.
- Online status and rate-limit counters live in memory, the OAuth `state` in a short-lived cookie: none of them is in the database.

## Features List
Owners follow `docs/design/04-final-decisions.md` section 6. Paths are relative to the repository root; `modules/` is `backend/src/modules/`, `features/` is `frontend/src/features/`.

| ID | Feature | What it does | Owner | Where |
|---|---|---|---|---|
| T00-T07 | Foundation | monorepo, Docker + nginx + HTTPS, schema, shared validation, error handling, logs, test and check tooling | kbarkan (explains), whole team (uses) | `docker-compose.yml`, `Makefile`, `infra/nginx/`, `backend/src/{app.ts,lib/}`, `shared/src/`, `scripts/` |
| F01 | Accounts and sessions | signup, login, logout, sessions list, "log out others", password and email change, rate limits, timing protection | kbarkan | `modules/auth/`, `backend/src/lib/sessions.ts`, `features/auth/` |
| F02 | Design system, layout, legal pages | about 20 own components, navbar, footer, mobile bar, home, Privacy + Terms in en/fr/ar, 404 | kraoui | `frontend/src/components/ui/`, `frontend/src/layout/`, `frontend/src/pages/`, `frontend/src/styles.css` |
| F03 | Files, profile, avatar | shared file service (magic bytes, re-encode to WebP), profile edit, avatar with progress, public profile | kbarkan | `backend/src/lib/{files,upload}.ts`, `modules/users/`, `features/profile/` |
| F04 | Live connection, presence, friends, blocks | session-bound Socket.IO, online status for friends with a 10 s grace, friend requests, silent blocking | aachata | `backend/src/lib/{socket,presence}.ts`, `modules/social/`, `features/friends/`, `frontend/src/lib/socket*.ts` |
| F05 | Listings | create / edit / view / my listings, photos 0-5, states, sell to a buyer, favorites, notifications on changes | kbarkan | `modules/listings/`, `features/listings/` |
| F06 | Public API | API keys (3 max), `/api/public/v1`, 60 requests/min/key, Swagger from Zod | hnemmass | `modules/api-keys/`, `modules/public-api/`, `features/api-keys/` |
| F07 | Monitoring | metrics, Prometheus, exporters, 3 Grafana dashboards, 7 alert rules, secured Grafana | hnemmass | `backend/src/lib/metrics.ts`, `infra/prometheus/`, `infra/grafana/` |
| F08 | Search | normalized text (accents, Arabic variants), filters, sorts, pagination, URL state, debounce + cancel | kraoui | `modules/listings/search.ts`, `features/search/`, `shared/src/search.ts` |
| F09 | Chat | conversations per listing, messages, unread counts, read-only rules, attachments (image + PDF) | aachata | `modules/chat/`, `features/chat/` |
| F10 | Notifications | bell with live counter, list, mark read / delete, grouping, toasts for own actions, coverage audit | aachata | `backend/src/lib/notify.ts`, `modules/notifications/`, `features/notifications/` |
| F11 | Roles, admin, audit log, account deletion | rank rule, users list / edit / ban / unban / role / delete, audit page, self-delete = anonymize | kbarkan | `backend/src/lib/{rank,anonymize,audit}.ts`, `modules/admin/`, `modules/account/`, `features/admin/`, `features/account/` |
| F12 | Two-factor authentication | TOTP by hand, QR setup, pending login, replay protection, backup codes, admin reset | aachata | `backend/src/lib/{totp,secret-box}.ts`, `modules/two-factor/`, `features/two-factor/` |
| F13 | 42 OAuth | authorization-code flow by hand, `state` cookie, 5 s timeout, 503 page, username suffixes | kbarkan | `modules/oauth42/`, `features/oauth42/` |
| F14 | Reports and moderation | report a listing or user, moderation queue, moderator removal with reason, dismiss / resolve | kraoui | `modules/reports/`, `modules/moderation/`, `features/reports/`, `features/moderation/` |
| F15 | Languages + RTL audit | every text in en/fr/ar, `Intl` for dates and prices, mirroring audit, three automatic checks | kraoui | `frontend/src/i18n/`, `frontend/src/lib/format.ts`, `scripts/check-{i18n,hardcoded-text,logical-css}.mjs` |
| F16 | Seller ratings | 1-5 stars + comment by the recorded buyer, once per sale; average on the profile | kbarkan | `modules/ratings/`, `features/ratings/` |
| F17 | Backups and status | backup container (keep 7), `make backup` / `make restore`, `/api/status` and `/status` | hnemmass | `infra/backup/`, `scripts/{backup,restore}.sh`, `modules/status/`, `features/status/` |
| F18 | Demo dataset | `make demo` builds a month of believable activity through the services | hnemmass | `backend/prisma/demo.ts`, `backend/prisma/demo/`, `scripts/demo.sh`, `infra/demo/photos/` |
| F19 | Additional browsers | the E2E suite in Chrome, Firefox and Edge, console guard, fixes | kraoui | `playwright.config.ts`, `e2e/`, `scripts/e2e.sh` |
| F20 | Final documentation | README, defense kit, build guide complete | whole team | `README.md`, `docs/` |

The order to rebuild them is in [`docs/BUILD_GUIDE.md`](docs/BUILD_GUIDE.md).

## Modules
**Minimum required: 14 points** (design documents, priority P1). We claim **25 points**: 7 Major modules (2 points each = 14) and 11 Minor modules (1 point each = 11). The extra points are margin in case a module is judged incomplete. *The team must check each module name and its points against the subject v21.2 PDF before the evaluation: the PDF is not in the repository and the names below come from our design documents.*

| Module | Type | Points | Owner | Why we chose it | How it is implemented | Status |
|---|---|---|---|---|---|---|
| Use a framework for both frontend and backend | Major | 2 | kbarkan (foundation) | a marketplace needs a UI framework and a structured server | React + Vite (`frontend/`), Express modular monolith (`backend/src/app.ts`, `backend/src/modules/`) | done |
| Standard user management and authentication | Major | 2 | kbarkan (+ aachata for friends) | the base of any marketplace | accounts, sessions, profile + avatar, public profiles, delete account, user content (`modules/auth/`, `modules/users/`, `modules/account/`, `modules/listings/`) | done |
| User interaction (chat, profile, friends) | Major | 2 | aachata | buyers and sellers must talk | chat per listing, friends, blocking, public profiles (`modules/chat/`, `modules/social/`) | done |
| Real-time features using WebSockets | Major | 2 | aachata | live messages, online status, notifications | Socket.IO server to browser, rooms per user and session, presence (`backend/src/lib/socket.ts`, `presence.ts`, `frontend/src/lib/socket-provider.tsx`) | done |
| Public API (secured key, rate limit, docs, 5+ endpoints) | Major | 2 | hnemmass | lets sellers automate their listings | `modules/api-keys/`, `modules/public-api/` (9 endpoints, `X-API-Key`, 60/min/key, Swagger at `/api/public/docs`) | done |
| Advanced permissions system | Major | 2 | kbarkan (roles, admin) + kraoui (reports, moderation) | a marketplace needs moderation | 4 roles + one rank rule, admin users, audit log, reports and moderator removal (`backend/src/lib/rank.ts`, `modules/admin/`, `modules/reports/`, `modules/moderation/`) | done |
| Monitoring system with Prometheus and Grafana | Major | 2 | hnemmass | real startups watch their service | Prometheus + 3 exporters + Grafana, 3 dashboards, 7 alert rules (`infra/prometheus/`, `infra/grafana/`, `backend/src/lib/metrics.ts`) | done |
| Use an ORM | Minor | 1 | kbarkan | typed queries and migrations | Prisma 7 (`backend/prisma/schema.prisma`, `backend/src/lib/db.ts`) | done |
| File upload and management | Minor | 1 | kbarkan (service, avatars, photos) + aachata (chat files) | photos sell; files must be safe | `backend/src/lib/files.ts` (magic bytes, sharp, 5 MB, private folder), listing photos, chat attachments (`modules/chat/attachments.ts`) | done |
| Notification system | Minor | 1 | aachata | users must learn what happened without refreshing | one `notify()`, stored + live, grouped, plus toasts (`backend/src/lib/notify.ts`, `modules/notifications/`) | done |
| Advanced search (filters, sorting, pagination) | Minor | 1 | kraoui | finding an item is the core use | `modules/listings/search.ts`, `features/search/` | done |
| Remote authentication with OAuth 2.0 | Minor | 1 | kbarkan | every 42 student has an account | flow by hand with 42 (`modules/oauth42/`) | done (needs 42 credentials to demo) |
| Two-Factor Authentication (2FA) | Minor | 1 | aachata | protects accounts that hold chats and listings | TOTP by hand, backup codes (`modules/two-factor/`, `backend/src/lib/totp.ts`) | done |
| Support for multiple languages | Minor | 1 | kraoui | Moroccan users speak Arabic and French | en / fr / ar with three checks (`frontend/src/i18n/`, `scripts/check-i18n.mjs`) | done (proofreading pending) |
| Right-to-left (RTL) language support | Minor | 1 | kraoui | Arabic is the main language of the country | `dir="rtl"`, logical CSS only (`scripts/check-logical-css.mjs`), mirrored icons | done |
| Custom design system | Minor | 1 | kraoui | one consistent, accessible look, RTL-safe | about 20 own components (`frontend/src/components/ui/`), tokens in `frontend/src/styles.css` | done |
| Support for additional browsers | Minor | 1 | kraoui | users do not all use Chrome | Playwright projects chromium / firefox / edge (`playwright.config.ts`); **Chrome + Firefox verified locally, Edge in CI** (see Browser support) | done |
| Health check, status page, automated backups and disaster recovery | Minor | 1 | hnemmass | a service you cannot restore is not a service | `/api/health`, `/status`, backup container, `make restore` (`infra/backup/`, `modules/status/`) | done |

**Total claimed: 14 (Major) + 11 (Minor) = 25 points.** The evidence for each row (requirement, code, one-minute demo) is in [`docs/defense/`](docs/defense/README.md).

## Individual Contributions
Each member completes their paragraph **after rebuilding their part** from `docs/BUILD_GUIDE.md` (what they wrote, which branches and pull requests, what they learned, what they can modify live).

| Member | Part | Features of the part | Documents to read | Contribution (to be completed by the member) |
|---|---|---|---|---|
| aachata | Part 2 | F04 live connection + friends, F09 chat + attachments, F10 notifications, F12 two-factor | `docs/learn/part2/`, `docs/defense/part2-aachata.md` | to be completed |
| kbarkan | Part 1 | foundation, F01 accounts, F03 files + profile, F05 listings, F11 roles + admin, F13 42 OAuth, F16 ratings | `docs/learn/part1/`, `docs/defense/part1-kbarkan.md` | to be completed |
| kraoui | Part 3 | F02 design system + legal pages, F08 search, F14 reports + moderation, F15 languages + RTL, F19 browsers | `docs/learn/part3/`, `docs/defense/part3-kraoui.md` | to be completed |
| hnemmass | Part 4 | F06 public API, F07 monitoring, F17 backups + status, F18 demo dataset, CI | `docs/learn/part4/`, `docs/defense/part4-hnemmass.md` | to be completed |

The reference version itself (Phase 0 and every feature) was produced by an AI integrator and its subagents from our design, as described in [How AI was used](#how-ai-was-used).

## Known limitations
- **No email verification and no "forgot password".** The subject does not require them and sending email was left out of the plan. Production plan: an own sender (for example a Gmail or transactional-mail account; Mailpit locally), a single-use token stored hashed and valid 30 minutes, optional verification, and recovering one factor at a time (a password reset must not bypass 2FA). The schema needs one table and one migration.
- **Single-page app: no SEO and no link previews.** Search engines and chat apps see an empty shell. Production fix: server-side rendering or pre-rendered listing pages with Open Graph tags.
- **One backend instance.** Rate-limit counters and online presence are in memory. To scale: several instances behind a load balancer, Redis for counters and presence, the Socket.IO Redis adapter, files on S3 (`backend/src/lib/files.ts` is the only module that touches the disk).
- **Backups live on the same machine** as the data (`./backups`). A lost disk loses both unless you copy the folder off-site; point-in-time recovery is out of scope. See Disaster recovery.
- **No Alertmanager.** Alert rules fire and are visible in Grafana; sending them to Slack or e-mail needs Alertmanager (not installed on purpose).
- **Self-signed certificate** (generated at start): the browser warns once. HSTS is off on localhost and is enabled only by `.env` for a real domain.
- **Demo photos are generated placeholders** until the team adds about 30 real ones to `infra/demo/photos/` (see the README in that folder), then `make fclean && make && make demo`.
- **Edge was not run locally** (it could not be installed on the build machine without root). Chrome and Firefox pass the full suite locally; CI installs Edge. Run `make e2e-all` once with Edge installed. Safari / WebKit is not tested.
- **Translations to be proofread** by native speakers: French and Arabic (including the legal pages) were checked by scripts for keys, placeholders and plural forms, not for style.
- **Accepted millisecond races** (design section 9): two identical reports, favorites or messages in the same millisecond as a removal, block or ban are not locked; locks are used only where a race causes real damage (state changes, photo count, API-key count).
- **Local Grafana password.** The admin password of the Grafana of the build machine appeared once in an AI session log; the team must set a new `GRAFANA_ADMIN_PASSWORD` in their own `.env` (their `.env` is created by `make env` with new random secrets anyway).
- **No browser (desktop) push notifications and no rating edits** (documented small extensions).

## Browser support
| Browser | Tested version | Engine | How it is tested |
|---|---|---|---|
| Google Chrome / Chromium | 159.0 (Playwright 1.65.1 build) | Blink | `make e2e` (default, always) |
| Mozilla Firefox | 159.0 (Playwright 1.65.1 build) | Gecko | `make e2e-all` |
| Microsoft Edge | latest stable (Playwright `msedge` channel) | Blink | `make e2e-all`; **not run on the build machine** (see below), run by CI |

The versions are the latest stable ones when this was written. `npx playwright --version` shows the Playwright version; each browser's version is printed in the HTML report.

**How it is tested.** The same Playwright suite (`e2e/`) runs in the three browsers (`playwright.config.ts` projects `chromium`, `firefox`, `edge`). Every test fails on any console error or warning, in every browser. `make e2e` runs Chrome only (fast); `make e2e-all` runs all three; CI runs all three (`.github/workflows/ci.yml`). To install the browsers on your machine: `npx playwright install chromium firefox msedge` (`msedge` needs root on Linux; add `--with-deps` on a fresh CI machine). If Edge is missing, `make e2e-all` says so and runs Chrome and Firefox.

**Honest status.** Chrome and Firefox passed the full suite locally (28/28 each, on the demo dataset). Microsoft Edge could not be installed on the build machine without root, so the Edge column is verified by CI only (the workflow installs it); the team must run `make e2e-all` once with Edge installed (`sudo npx playwright install --with-deps msedge`) before the evaluation. Edge is Blink-based like Chrome, so differences are unlikely, but this is not proof.

**Known limitations.**
- Safari / WebKit is not tested (it can be added with `devices['Desktop Safari']`, see `docs/learn/part3/browser-support.md`).
- The self-signed certificate warning page looks different in each browser (Chrome: "Advanced > Proceed", Firefox: "Advanced... > Accept the Risk", Edge: "Advanced > Continue"). Tests ignore it; people accept it once.
- Failed requests (for example a wrong password, HTTP 401) show a line in Chrome/Edge consoles but not in Firefox; this is the browser reporting the network answer, not an error of ours.
- Mobile layouts are tested at 390 px wide in Chromium (an emulated screen, not a real phone).
- Clipboard copy ("Copy" for backup codes and API keys) needs a click and a secure page (HTTPS); on refusal the app shows a message instead of failing.


## Documentation map
| Where | What |
|---|---|
| [`docs/design/`](docs/design/) | the design documents (04 wins over 01-03; 05 is the visual redesign) |
| [`docs/PLAN.md`](docs/PLAN.md), [`PROGRESS.md`](PROGRESS.md) | build plan and the progress board (tasks, decisions taken, problems) |
| [`docs/BUILD_GUIDE.md`](docs/BUILD_GUIDE.md) | the order to rebuild jotia, one section per feature |
| [`docs/learn/`](docs/learn/README.md) | one explanation document per feature |
| [`docs/defense/`](docs/defense/README.md) | evidence map per module, likely questions, demo scripts |
| [`LIBRARIES.md`](LIBRARIES.md) | every library and Docker image: what, why allowed, what we wrote around it |
| [`docs/screenshots/`](docs/screenshots/) | screenshots; [`redesign/`](docs/screenshots/redesign/) has every page in en + ar, desktop 1440 px + phone 390 px (`make screenshots` regenerates them) |

## Credits
The zellige photographs used as decoration (home hero and its caption, login / sign-up / 2FA panel, friends page, 404 and empty states) are real photos from Wikimedia Commons, used under their free licences. Only photos with green, red, white and black tiles are used (design `06-lovable-design.md` §4). Changes made by us: rotated upright, metadata removed, cropped to the tiles, resized and converted to WebP (`scripts/zellige/build-photos.mjs`). The changed versions of the CC BY-SA photos are shared under the same licence as their original.

| File (`frontend/src/assets/zellige/originals/`) | Used as | Author | Licence | Source |
|---|---|---|---|---|
| `rabat-fountain.jpg` | `hero`, `detail` | Aemazy | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) | [Jardins d'Essais Botaniques, Rabat - zellij fountain.jpg](https://commons.wikimedia.org/wiki/File:Jardins_d%27Essais_Botaniques,_Rabat_-_zellij_fountain.jpg) |
| `fes-green.jpg` | `green` | just_a_cheeseburger | [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/) | [Dar el-Makhzen (King's Palace), Fes](https://commons.wikimedia.org/wiki/File:Dar_el-Makhzen_(King%27s_Palace),_Fes_(8957022453).jpg) |

The visual design follows a prototype made with Lovable, kept read-only in `docs/design/lovable-reference/` (design `06-lovable-design.md`); none of its code is used.

Fonts: Fraunces, DM Sans and IBM Plex Sans Arabic (SIL Open Font License 1.1), self-hosted through `@fontsource`. Icons: Lucide (ISC licence).
