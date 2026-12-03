# jotia — technical design

Goes with `01-product-design.md`, `03-design-details.md` (A3–A6) and `04-final-decisions.md` (last decisions; they override anything older).

**Guiding rule (80/20):** 80% = validate with zero errors + an excellent defense; 20% = jotia credible as a real startup. Every feature must be (1) error-free, (2) demonstrable in under a minute, (3) explainable with why + alternatives. Startup ideas are built only when cheap; otherwise they become defense answers ("in production we would…"). Over-engineering is avoided.

## 1. Architecture, folders, containers
- **Modular monolith:** one Express app, modules with clear borders (auth, users, listings, chat, social, notifications, moderation, public-api…). No microservices.
- **Monorepo, npm workspaces:**
```
jotia/
├── docker-compose.yml   (root — one command)
├── Makefile
├── .env.example
├── frontend/            React + Vite + Tailwind + TypeScript
├── backend/             Express + Prisma + TypeScript
├── shared/              Zod schemas, error codes, Socket.IO event types, normalizeSearchText, password rules
├── infra/               nginx, prometheus, grafana, backup configs, demo photos
└── docs/                design/, learn/, BUILD_GUIDE.md, defense/
```
- **Folders by feature:** `backend/src/modules/<feature>/{routes.ts, service.ts}`, `backend/src/lib/` (db, errors, files, sessions, notify, config, logger), `frontend/src/features/<feature>/`. `routes.ts` = HTTP only; `service.ts` = business rules (called by the website AND the public API).
- **One entry door (same origin):** `https://localhost:8443` → nginx (HTTP/2 on): `/` built React app, `/api` + `/socket.io` backend, `/uploads/public` public files, `/grafana` Grafana (login). Prometheus and exporters internal only. No CORS.
- **Two modes:** `make` = evaluation (built frontend, no dev warnings); `make dev` = hot reload.

## 2. File storage
- **Disk + Docker volume**; DB stores paths. All file code in `lib/files` (swap to S3 later = one module).
- `uploads/public/{avatars,listings}` served by nginx; `uploads/private/attachments` unknown to nginx, only through `GET /api/attachments/:id` (session + membership check).
- **Safety:** random UUID names; real type by magic bytes (JPEG/PNG/WebP/PDF); every image re-encoded to WebP with sharp (strips EXIF/GPS) with **`limitInputPixels` ≈ 40 MP** (image bombs → 415); size limit 5 MB in nginx AND Express; private files sent with `nosniff` + `CSP: sandbox`.
- **Sizes:** avatar 256×256; listing photo max 1600 px + 400 px thumb; chat image max 1600 px + 400 px preview; PDF as is.
- **Order:** nginx receives the whole body first → backend validates + processes + writes the file (no transaction open) → short transaction (lock, re-check, insert) → if it fails, delete the file. Delete = row first, then file (leftover file only logged).

## 3. Search
- `ILIKE` (Prisma `contains`) on a **normalized `searchText`** (lowercase, French accents removed, Arabic variants unified أ/إ/آ→ا, ة→ه, tashkeel removed, spaces collapsed); `normalizeSearchText` in `shared/` used on save and on query.
- **Partial trigram GIN index** (`pg_trgm`) on `searchText` WHERE status IN (AVAILABLE, RESERVED).
- Filters: category, city, condition, price min/max. Sorts: `newest`, `price_asc`, `price_desc` (whitelist). Page numbers for search, cursor ("load more") for chat history.
- Rules: tie-breaker on `id`; Zod on every param (page ≥ 1, pageSize 20 / max 50, prices ≥ 0 and min ≤ max, keys from fixed lists, text ≤ 100); `%` and `_` escaped; results = `visibleListings` (AVAILABLE + RESERVED, never banned/deleted sellers); indexes on status, category, city, price, createdAt.
- Frontend: filters in the URL; 300 ms debounce; outdated requests cancelled. Public API uses the same service.

## 4. API conventions
- URLs: `/api/auth/...`, `/api/users/:id`, `/api/listings`, `/api/conversations/:id/messages`, public `/api/public/v1/...`, docs `/api/public/docs`. Plural nouns, HTTP methods, one nesting level. Website `PATCH`, public API `PUT`, same service.
- IDs: UUIDs. Responses: object | `{ items, page, pageSize, total }` | `{ error: { code, message, fields? } }`. Dates ISO 8601 UTC. Money integers.
- **Status codes:** 200/201/204, 400, 401, 403 (role too low), **404 (not found OR someone else's private resource)**, 409, 413/415, 429, **503 (still in conflict after the automatic retry, or 42 unreachable → frontend retries once quietly)**, 500 = real bug only.
- **Security on every route:** strict Zod `validate()` (no mass assignment); mapping functions (`toPublicUser`…) never raw DB objects; CSRF = `SameSite=Lax` + `Origin` check on cookie-authenticated writes; public API only `X-API-Key` header, never the cookie; rate limits (see `03-design-details.md` A3); JSON ≤ 100 KB; **helmet with HSTS disabled on localhost** (enabled only by `.env` for a real domain; CSP configured so Swagger UI works); central error handler.
- **Socket.IO = server → browser only**; events `domain:action` typed in `shared/`; room `user:<id>`; on reconnect the frontend refetches over HTTP.
- Swagger generated from Zod (`zod-to-openapi`); `Retry-After` on 429.

## 5. Database schema (Prisma, PostgreSQL) — 17 tables
**Accounts:** `User` (id uuid, username unique lowercase ≤ 20, email unique nullable — email accounts only, passwordHash nullable, authProvider EMAIL | FORTY_TWO, fortyTwoId unique nullable, role USER | MODERATOR | ADMIN | SUPER_ADMIN, language EN | FR | AR, bio ≤ 300, avatarPath, twoFactorSecret encrypted, twoFactorEnabledAt, **twoFactorLastStep** (replay protection), bannedAt, banReason, deletedAt, timestamps) · `Session` (id, tokenHash unique, userId, twoFactorPending, failedTwoFactorAttempts, expiresAt, lastActiveAt, userAgent, createdAt — the 30-day absolute limit is computed from createdAt) · `BackupCode` (id, userId, codeHash, usedAt) · `ApiKey` (id, userId, name, prefix, keyHash unique, lastUsedAt, revokedAt, createdAt).
(No email tables: email recovery is out of the plan; added by one migration if ever built.)

**Market:** `Category { key @id }`, `City { key @id }` (seeded) · `Listing` (id, sellerId, title ≤ 80, description ≤ 2000, price int 0…10 000 000, negotiable, condition NEW | LIKE_NEW | GOOD | FAIR | FOR_PARTS, categoryKey, cityKey, status AVAILABLE | RESERVED | SOLD | REMOVED, searchText, buyerId nullable, soldAt, removedAt, removedReason, removedById, timestamps) · `ListingPhoto` (id, listingId, path, thumbPath, createdAt; order = upload order) · `Favorite` ((userId, listingId) PK) · `Rating` (id, listingId unique, raterId, sellerId, stars 1–5, comment, createdAt).

**Chat:** `Conversation` (id, listingId, buyerId, lastMessageAt, createdAt; unique (listingId, buyerId)) · `ConversationMember` ((conversationId, userId) PK, role BUYER | SELLER, lastReadAt, hiddenAt) · `Message` (id, conversationId, senderId, body ≤ 2000 nullable, createdAt; index (conversationId, createdAt)) · `Attachment` (id, messageId unique, storagePath, previewPath, mimeType, sizeBytes, originalName, deletedAt, createdAt).

**Social:** `Friendship` ((userLowId, userHighId) PK sorted pair, requesterId, status PENDING | ACCEPTED, createdAt, respondedAt) · `Block` ((blockerId, blockedId) PK).

**Safety & live:** `Report` (id, reporterId, listingId? / targetUserId? exactly one, reason SCAM | FORBIDDEN_ITEM | OFFENSIVE | OTHER, comment, status OPEN | RESOLVED | DISMISSED, handledById, handledAt, resolutionNote, createdAt) · `AuditLog` (id, actorId, action, targetUserId?, targetListingId?, details Json, createdAt) · `Notification` (id, userId, **actorId** nullable (who caused it — name resolved at display, so anonymized users show "Deleted user"), type, data Json (non-personal copies only, e.g. listing title), **groupKey** nullable (`conversation:<id>`, `listing:<id>`), readAt, createdAt, **updatedAt**; **unique (userId, groupKey)**; index (userId, updatedAt)).

**Data-protection rules**
1. `onDelete: Restrict`; users and listings never hard-deleted; child data deleted explicitly.
2. State changes = conditional updates ("set SOLD where status still AVAILABLE/RESERVED"); 0 rows → 409.
3. Count limits (5 photos, 3 API keys) checked in a transaction that first locks the parent row (`FOR UPDATE`).
4. CHECK constraints (raw SQL in a migration): price ≥ 0, stars 1–5, report targets exactly one thing, no self-block/friendship/conversation, account-type consistency unless anonymized.
5. 2FA secret encrypted (AES-256-GCM, key in `.env`); passwords bcrypt; tokens, API keys, backup codes hashed.
6. `timestamptz` everywhere (`@db.Timestamptz(3)`). 7. Max lengths in Zod AND DB. 8. Indexes for all common lookups.
- Not in DB: online status (memory), rate-limit counters (memory), OAuth `state` (short-lived cookie).
- **Growth:** history kept on purpose; daily cleanup (single deletes) removes expired sessions and notifications older than 90 days.

## 6. Tests and checks
- Unit (Vitest), integration (Vitest + Supertest + socket.io-client, real PostgreSQL, sequential, DB emptied between files), E2E (Playwright, full stack over HTTPS).
- **5 tests per route:** normal case + DB state; garbage input → 4xx never 500 (shared helper); not logged in → 401; not allowed → 404/403 + rank rule; concurrent requests where it matters.
- **Special tests:** slow photo upload during a listing removal (removal < 1 s, upload refused, file deleted); idle transaction killed by PostgreSQL ≤ 10 s; image bomb → clean 415; several users logging in from the same machine with typos never blocked; 42 OAuth with simulated responses; `/metrics` not reachable through nginx.
- **E2E:** signup → login → 2FA; publish with photos; two browsers chatting live with a file; search + filters + Back/Forward; switch to Arabic (RTL). Fails on any console error or warning. Chrome always; Firefox + Edge at checkpoints and at the end.
- **`make check`** (local, = what CI will run later): 1 secrets scan (gitleaks) → 2 ESLint + Prettier + `tsc` → 3 i18n same keys + no `ml-/mr-/pl-/pr-/left-/right-` classes → 4 prisma validate + migrations on an empty DB + drift check → 5 unit + integration → 6 `docker compose build`. `make e2e` = full stack + Playwright.
- The repo also contains a ready GitHub Actions workflow (`.github/workflows/ci.yml`) running the same steps, for the team's own repo later.
- **Definition of done:** see `04-final-decisions.md`.
- Commands: `make`, `make env`, `make dev`, `make logs`, `make db`, `make demo`, `make test`, `make check`, `make e2e`, `make backup` / `make restore` (P3), `make down`, `make clean`, `make fclean`, `make re`.

## 7. Frontend
- **Visual identity:** replaced by [`05-visual-redesign.md`](05-visual-redesign.md) (2026-12-02): red / green / white / black tokens only, real zellige photographs as decoration. Light mode only.
- **Fonts:** IBM Plex Sans + IBM Plex Sans Arabic, self-hosted (no Google request).
- **Signature details:** price in brand red; photo-first listing cards (price, title, city, time ago, condition badge); visible trust (rating, member since, Reserved/Sold badges); mobile first with an always-visible red "Sell" button; zellige photos only in the places listed in `05-visual-redesign.md` §5.
- The design system is built first (no separate mockup); screenshots reviewed by the team at the first checkpoint.
- **Data:** TanStack Query + one `api()` wrapper (cookie, `{error:{code}}` → translated message). Socket.IO events update the Query cache (`message:new`, `notification:new`); refetch after reconnect.
- **Local state:** React Context + i18next. **Forms:** React Hook Form + Zod schemas from `shared/`.
- **Routing:** React Router, lazy-loaded areas, comfort guards (security is always the server). Pages:
  - Browse: `/`, `/search`, `/listings/:id`, `/u/:username`
  - Sell: `/sell`, `/listings/:id/edit`, `/me/listings`, `/me/favorites`
  - Social: `/messages`, `/messages/:id`, `/notifications`, `/friends`
  - Account: `/login`, `/signup`, `/login/2fa`, `/settings/profile`, `/settings/security`, `/settings/api-keys`
  - Staff: `/mod/reports`, `/admin/users`, `/admin/users/:id`, `/admin/audit`
  - Required: `/privacy`, `/terms`, `/status` (P3), 404
- **RTL:** Tailwind logical classes only (`ms-`, `me-`, `ps-`, `start-`…), `rtl:` for icons; check script refuses `ml-/mr-/pl-/pr-/left-/right-`.
- **Components:** our own ~12 (Button, Input, Select, Card, Badge, PriceTag, Avatar, Dialog (native `<dialog>`), Toast, Tabs, Pagination, EmptyState), lucide icons → the custom design system Minor.
- **Quality:** error boundaries per page; lazy images + thumbnails + fixed ratios; labels, visible focus, AA contrast, alt text, keyboard; clean console (E2E enforced).
- **Browsers:** Chrome + Firefox + Edge, "Browser support" section in README.

## 8. Real-time & notifications
- **Presence:** in-memory count of open connections per user; online when > 0; announce offline after a **10 s grace period** (no blink on reload); sent only to friends; initial statuses come with the friends list over HTTP; new friendship → both get statuses; ban/delete closes connections.
- **Connections tied to sessions:** each connection remembers its session; logout closes that session's connections; ban / delete / "log out everywhere" close all; every 5 minutes the server checks all open connections in one query and closes those whose session is no longer valid.
- **Blocking cascade:** blocking deletes the friendship and pending requests both ways, silently (no "removed as friend" notification); new requests refused.
- **Two channels → every create/update/delete covered:** (1) stored notifications (bell, list, live push) for things done to you; (2) instant toasts for your own actions. Notifications can be marked read, all read, deleted.
- **Stored notifications:**
  | Action | Recipients |
  |---|---|
  | Listing created | seller's friends |
  | Price changed / reserved / available again / sold / removed by seller | favoriters + people who chatted about it (grouped per listing) |
  | Sold to you | buyer ("you can rate the seller") |
  | Removed by a moderator | seller (with reason) + favoriters + chatters |
  | New message or file | other participant, one per conversation (`groupKey`), text "new messages from X about Y", count from the conversation's unread count |
  | File deleted in chat | other participant |
  | Friend request received / accepted / removed as friend | receiver / sender / removed person |
  | Rating received | seller |
  | Report created / handled | all moderators+ / reporter (no details) |
  | Role changed, profile edited by staff | the user |
  | 2FA on / off / reset by admin, API key created / revoked, new login (not the first one after signup) | the user (security alerts) |
- **Exceptions (README):** blocking never notifies the blocked person; declined requests are not announced.
- **Rules:** one `notify(userIds, type, data, groupKey?)` function; saved in the same transaction as its action; live push only after commit; one bulk insert; grouped = Prisma upsert on (userId, groupKey) → back to unread + `updatedAt` bumped; reading a conversation marks its notification read; frontend ignores duplicate IDs; incoming notifications only update the bell counter (no pop-up).
- **Guests on profiles:** listings, rating, member since; never online status or friends list.
- **Staff actions:** unban (rank rule, audit log); admin profile edits notify the user.

## 9. Listing states & concurrency
- States: `AVAILABLE ⇄ RESERVED`; `AVAILABLE/RESERVED → SOLD` (final); `AVAILABLE/RESERVED → REMOVED` by seller (final); **moderators can remove from any state including SOLD** (rating stays). Editing only while AVAILABLE/RESERVED.
- Rating vs moderator removal at the same time: both succeed (rating is about the sale).
- **Locks only where a race causes real damage:** status changes (conditional update) and photo uploads / count limits (`FOR UPDATE` on the parent). Messages, favorites, reports, ratings use normal checks: a millisecond race with a removal / block / ban is invisible and accepted (documented).
- **A transaction contains only DB work** — never uploads, image processing, network calls (42) or Socket.IO pushes.
- Permission checked **before** locking.
- **Time limits:** Prisma transaction 5 s; PostgreSQL `idle_in_transaction_session_timeout` 10 s (the "never forever" guarantee); `statement_timeout` 30 s (set on the app's DB role, not on migrations).
- Every transaction automatically retried once on deadlock / write conflict (only the DB part re-runs); still failing → 503.
- **Rate limits:** see `03-design-details.md` A3 (login per account + IP pair; never strict per-IP limits, at evaluation everyone shares one IP; all values in `.env`).
- **nginx:** HTTP/2; receives full upload bodies (timeouts are between reads; slow clients only hold nginx connections, never backend locks).

## 10. Production hygiene (details in A4)
- Configuration validated at startup with Zod (clear error, app refuses to start).
- Structured logs with a request ID; secrets redacted.
- Graceful shutdown (finish requests, close sockets and DB).
- Docker health checks and start-up order; `/health` endpoint.
- HSTS only for a real domain.

## 11. Priorities (if time runs out, drop from the bottom, never ship half a module)
| Priority | Content |
|---|---|
| P0 | Mandatory part (email/password auth, HTTPS, Docker, validation, truthful legal pages, responsive, clean console, README) + production hygiene + HSTS fix |
| P1 (14 pts) | Frameworks 2, ORM 1, standard user management 2, user interaction 2, WebSockets 2, public API 2, file upload 1, notifications 1, search 1 |
| P2 (→ 19) | Advanced permissions 2 (incl. reports + moderators), OAuth 1, 2FA 1, multiple languages 1 |
| P3 (margin) | RTL 1, design system 1, additional browsers 1, seller ratings, backups + health (+1 Minor), monitoring 2 |
| Out of plan | Email verification + password recovery (defense answer instead), SSR / link previews (documented limitation) |
RTL and design-system rules are followed from minute 1 (almost free).

## 12. Defense kit (part of the definition of done)
1. **Module evidence map:** for each claimed module, every subject requirement → where in the code → how to demonstrate it in under a minute.
2. **Likely questions & answers** per part (sessions vs JWT, concurrent purchases, how 42 OAuth works, scaling to a million users, why no forgot-password…).
3. **Demo script + demo dataset:** accounts (user, moderator, admin, super admin) and the order of the demo.
- Known limitations section in the README (no email recovery, SPA SEO / link previews) with how we'd fix them in production.
- Code stays simple and readable for live modifications at the evaluation.
