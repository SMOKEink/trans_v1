# jotia — progress

Updated by the integrator after every merge. The next session starts from here.

## Current state
- Phase: ALL DONE (T00–T07, F01–F20). Final state tagged `final`. Since then: marketplace home, then the Lovable visual design (2026-12-02, see Decisions).
- Last checkpoint: `final` (2026-12-01), after `checkpoint-0`, `checkpoint-1`, `checkpoint-2`
- `make check`: exit 0 on `main` after the Lovable design (862 unit + integration tests: 23 shared, 657 backend, 182 frontend; gitleaks clean, migrations without drift, Docker build)
- `make e2e`: exit 0 after the Lovable design (28/28 in Chrome)
- `make e2e-all`: exit 0 at the final state — 28/28 specs in Chrome AND 28/28 in Firefox (56 runs); Edge configured (and installed by CI) but not installable on this machine without sudo → see "For the team"

## Tasks
| ID | Status (todo / in progress / done / blocked / dropped) | Branch | Notes |
|---|---|---|---|
| T00 | done | main | npm workspaces, TS 6.0 strict, ESLint 10 flat config, Prettier |
| T01 | done | main | compose (postgres/backend/nginx), self-signed cert at start, Makefile, `make env` |
| T02 | done | main | 19 tables (see decisions), CHECKs + partial trigram index in raw SQL, idempotent seed |
| T03 | done | main | codes instead of sentences (global Zod config), rules, normalizeSearchText, notification types |
| T04 | done | main | error handler, validate(), sessions, origin check, transaction(), notify(), Socket.IO, metrics port, shutdown, cleanup |
| T05 | done | main | theme tokens, Plex fonts, 26 routes as stubs, api(), Query, i18n en/fr/ar + RTL, toasts |
| T06 | done | main | Vitest ×3, Playwright console guard, `make check`, `make e2e`, ci.yml |
| T07 | done | main | BUILD_GUIDE (Phase 0), learn/part1/foundation.md, defense index |
| F01 | done | feat/f01-auth | signup/login/logout, sessions list, logout others, password + email change, rate limits, timing protection; 60 tests |
| F02 | done | feat/f02-design-system | ~20 own components, layout (navbar/footer/mobile bar), home shell, legal pages en/fr/ar, screenshots in docs/screenshots/ |
| F03 | done | feat/f03-profile | lib/files.ts (magic bytes, sharp WebP, 40 MP limit, order rule), multer upload middleware, profile edit, avatar with progress, public profile |
| F07 | done | feat/f07-monitoring | prom-client metrics (route patterns), Prometheus + 3 exporters + Grafana /grafana, 3 dashboards, 7 alerts; verified live: targets up, BackendDown fires in 75 s and clears |
| F05 | done | feat/f05-listings | listings CRUD, photos 0–5 (FOR UPDATE count), conditional state changes, sell to a chatter, seller removal (notify then delete favorites), favorites, visibleListings |
| F04 | done | feat/f04-social | presence (10 s grace, friends only), 5-min session check, friends (sorted pair), silent block cascade, socket provider |
| F08 | done | feat/f08-search | normalized ILIKE (AND of words, %/_ escaped), filters, whitelisted sorts + id tie-break, URL state, 300 ms debounce + abort |
| F09 | done | feat/f09-chat | conversations (start rules), cursor history, one canSendMessage rule, read-only banners, unread with hiddenAt, hide, attachments (upload = message, private download 404 for others, nosniff + CSP sandbox, delete); safety exit NOT needed |
| F06 | done | feat/f06-public-api | API keys (3 max FOR UPDATE, hashed, shown once, revoke), /api/public/v1 (9 endpoints, X-API-Key only, 60/min + Retry-After), Swagger from Zod at /api/public/docs |
| F10 | done | feat/f10-notifications | bell + live counter, list/read/read-all/delete, count for NEW_MESSAGES, coverage audit (13 rows tested, 0 gaps), toast audit (2 gaps fixed) |
| F11 | done | feat/f11-admin | rank rule in conditional updates, admin users list/detail/edit/ban/unban/role/delete, one anonymize function (admin + self-delete), audit log page; 42 self-delete requires the 2FA code (wired to F12) |
| F12 | done | feat/f12-two-factor | TOTP + base32 by hand (RFC vectors), AES-256-GCM secret, pending session 5 min / 5 attempts, replay protection (conditional lastStep), 10 hashed backup codes, disable/regenerate, admin reset + audit |
| F13 | done | feat/f13-oauth42 | authorization-code flow by hand (fetch + 5 s timeout), state cookie + timingSafeEqual, match by 42 id only, username suffixes, 2FA after 42 login, 503 page; tests with a fake 42 server |
| F14 | done | feat/f14-moderation | reports (listing XOR user, reasons, duplicate 409, 10/10 min), moderators notified, queue (oldest open first), dismiss/resolve (conditional, reporter told without details), moderator removal any state incl. SOLD with reason + rank rule on the owner, audit |
| F15 | done | feat/f15-i18n-rtl | hard-coded-text check (TS parser), check-i18n covers every server code/list value, Intl helpers (en-GB/fr-FR/ar-MA), dir=auto + bidi isolation for user content, icon mirroring audit, profile language applied once per account |
| F16 | done | feat/f16-ratings | rating by the recorded buyer once per sale (unique listingId), RATING_RECEIVED, average + count on profile (one aggregate), ratings list, StarRating component |
| F17 | done | feat/f17-backups | backup container (pg_dump custom + uploads, keep 7) into ./backups, make backup/restore, /api/status + /status page, README disaster recovery; verified live: fclean → restore brought back 116 listings, 21 attachments, 42 files in 17 s |
| F18 | done | feat/f18-demo | `make demo` through the services on an empty DB (refuses otherwise): 9 demo accounts (+ super admins), 40 listings in every state, 66 photos (generated placeholders), 14 chats with photo + PDF + read-only ones, friends/block, reports, ratings, audit, ~165 notifications, dates over 28 days; verified live in 13 s |
| F19 | done | feat/f19-browsers | Playwright projects chromium/firefox/edge, `make e2e-all`, Firefox Blob-download fix, README Browser support; full suite green in Chrome + Firefox; Edge project ready (CI installs it) but Edge itself could not be installed here (needs sudo) |
| F20 | done | feat/f20-final-docs | README complete (all subject sections, 18 modules = 25 points claimed, known limitations, AI usage), defense kit + BUILD_GUIDE (PLAN order) + learn index complete, final make check + make e2e-all green (Chrome + Firefox; Edge pending a human install) |

## Decisions taken during the build
(Anything the design did not specify, with the reason.)
- **Lovable visual design (2026-12-02, on request, design `docs/design/06-lovable-design.md`, overrides the visual parts of 05).** The Lovable prototype export lives read-only in `docs/design/lovable-reference/` (moved there from `JOTIA-for-claude/`), excluded from ESLint, Prettier and the Docker context (tsc, Vitest and the colour/contrast checks were already scoped to our folders; noted explicitly). The look is ported onto our components, not its code: same 13 token names with the reference's values (oklch → hex), Fraunces + DM Sans + IBM Plex Sans Arabic via `@fontsource` (IBM Plex Sans Latin removed), 6 px corners (`rounded-md` everywhere), borders instead of shadows (`--shadow-float` only for menus/dialogs/toasts), wordmark logo "JOTIA جوطية", red only for "Sell an item", prices in ink (big green on the listing page), light green-tint footer. Home = zellige hero with translated photo credit → category strip → listing feed (city select "All Morocco", condition chips, "More filters", infinite loading) → "souk promise" band; the category sidebar of the previous step is replaced by the strip. **Photo deviation:** the requested Ben Youssef photo (M0tty, CC BY-SA 3.0) is mostly brown/orange/ochre/cream tiles, which breaks the same request's rule "remove any zellige photo with brown/ochre/yellow tiles" and the brief's palette; we use instead *Jardins d'Essais Botaniques, Rabat – zellij fountain* (Aemazy, CC BY-SA 4.0, green/white/red/black), two crops (`hero`, `detail`). Removed photos: Fès royal palace, Fès red-green, Marrakesh Ben Youssef (إيان), Marrakesh green-black (all with yellow/ochre/brown tiles); `ZelligeBand` removed. Kept our 3:1 input border (reference ≈ 1.5:1, WCAG 1.4.11), 2 cards per row on phones, no heart button inside the card link, no navbar city picker, no dark theme (see 06 §8). Screenshots: `docs/screenshots/lovable/` (112 files, en + ar, 1440 + 390). `make demo` was loaded into the local stack (the database had been reset to the 4 super admins) so the screenshots show real pages.
- **Marketplace home (2026-12-02, on request: "listings like Avito / Facebook Marketplace").** The home is now a listing feed instead of hero + sections: desktop = sticky category column (All + 14) on the start side and the feed beside it; phones = sideways-scrolling category chips. Category and city live in the URL (`/?category=phones&city=rabat`, bad values ignored), a city select and a "More filters" link to `/search` (same filters) sit in the feed header. Feed = `useInfiniteQuery` over `GET /api/listings` (24 per page, newest first, no new endpoint), next page loaded by an `IntersectionObserver` near the end + a "Show more" button (keyboard / fallback). The big hero, "How it works" and the ink sell banner are replaced by one short zellige banner (uniform `bg-ink/65`; contrast check updated), shown only when nothing is filtered. `ListingCard` is marketplace-style everywhere (square photo, price first, title, "city · time"; no box), a grey camera placeholder when there is no photo. Page width is `max-w-7xl` on every page. Unused home texts removed from en/fr/ar.
- **Visual redesign (2026-12-02, on request, design `docs/design/05-visual-redesign.md`).** Replaces the two entries below. Exactly 13 colour tokens (`--color-*: initial` removes Tailwind's palette): green-700 primary, red-600 brand (logo, price, "Sell" — one red CTA per screen), `danger`, `ink`, `text`, `muted`, `line`, `surface`, `white`, `amber`. New `make check` steps: `scripts/check-colors.mjs` (token classes only, no hex/rgb/arbitrary colours) and `scripts/check-contrast.mjs` (WCAG AA of every pair, incl. white text over a white tile under the hero overlay). The generated textures (the Python `generate.py` script and the `public/zellige` JPEGs) are deleted: 5 real zellige photos from Wikimedia Commons (CC BY / BY-SA, credited in README → Credits), originals in `frontend/src/assets/zellige/originals/` (auto-rotated, EXIF/GPS stripped, ≤ 2560 px), WebP 640/1280/1920 ≤ 300 KB + generated `photos.ts` by `scripts/zellige/build-photos.mjs` (sizes wider than a crop are skipped, never upscaled). New components: `ZelligePhoto`/`ZelligeBand`/`ZelligeFrame`, `Alert` (icon + text), skeletons (`ListingGridSkeleton`, `RowsSkeleton`, `PageSkeleton`) replace content spinners. Home is full width (`AppShell` drops its column on `/`), hero overlay `ink/75 → ink/60 (60 %) → ink/30` (a bit darker than "≈70→30" so body text keeps 4.5:1). Auth pages split layout; profile cover is plain green-50 (not a listed photo place); status badges Reserved amber / Sold ink / Removed danger outline; condition For parts = outlined grey. `make screenshots` now shoots every page en + ar at 1440 and 390 px into `docs/screenshots/redesign/` (2FA page not included: needs a pending 2FA session; it uses the same `AuthCard`). Older `docs/screenshots/*.png` show the previous look.
- **Zellige palette (2026-12-02, on request).** The brown "Clay & zellige" look is replaced by red, green, white and black only: tokens renamed `clay`→`crimson` (Moroccan red, primary), `cream`→`snow` (whites), `ink` made neutral black, `zellige` green kept (success/online), `saffron` removed, `warning` = black on light grey (condition badge "Fair" is solid black, "Good" neutral). Photo-like zellige tile textures (`frontend/public/zellige/*.jpg`, ~100 KB each, seamless) were rendered by a Python script, `generate.py` (numpy + Pillow, dev-only; deleted in the redesign) rather than downloaded, so there is no licence/attribution question and the colours match the palette exactly; same-origin, so the CSP is unchanged. Logo, favicon, default images and demo placeholder colours follow the palette.
- **Visual polish pass (after F20, on request).** Same "Clay & zellige" identity, more finish: extra tokens (clay-50/200/600/900, zellige-50/300, saffron accent, warm `--shadow-card`/`--shadow-lift`/`--shadow-glow`, `fade-up`), a logo mark (8-point star tile, `components/Logo.tsx`, also the favicon), translucent sticky navbar, pill search box, deep-clay hero with the zellige pattern + "How it works" + a green sell banner on the home page, lifted cards with floating condition badges, sticky price card on the listing page, `AuthCard` frame for login/sign-up/2FA, profile cover band, dark footer with a zellige tile band. Patterns are still CSS data-URI SVGs (CSP unchanged); no new library; logical CSS only; new texts in en/fr/ar.
- **Demo dataset (F18).** `make demo` = `scripts/demo.sh` -> `node --import tsx prisma/demo.ts` in the backend container; builder in `backend/prisma/demo/` (exported `buildDemo()`, tested). Everything through the services; the only direct writes are timestamps (`clock.ts`, one monotonic mapping per scene) and deleting the build's own login sessions. Staff are `nadia` (MODERATOR) and `hamza` (ADMIN) because usernames cannot contain admin/moderator; roles are given by a super admin loaded by role (its password is never used). Login = `<username>@demo.ma` + `demo-jotia-2026!` (documented, demo-only). Photos: `infra/demo/photos/` mounted read-only at `/app/demo-photos` (`DEMO_PHOTOS_DIR`), generated `sharp` placeholders when empty. Empty means: no listing and no non-super-admin user.
- **Pinned versions (checked 2026-12-01).** Images: `node:24.17.0-slim`, `postgres:18.7-trixie` (newest 18.x; 19.0 is a fresh x.0 release), `nginx:1.30.8-alpine` (stable branch), `ghcr.io/gitleaks/gitleaks:v8.30.1`; for F07: `prom/prometheus:v3.16.0`, `grafana/grafana:13.3.2`, `prom/node-exporter:v1.13.1`, `prometheuscommunity/postgres-exporter:v0.21.1` (nginx exporter tag to confirm in F07). npm: exact versions (`.npmrc` save-exact).
- **Prisma 7.10.1, not 8.0.** npm's `latest` tag for `prisma` points to `8.0.0-rc.36` (a release candidate); the stable line is 7.10.1. Prisma 7 needs `prisma.config.ts` and the `@prisma/adapter-pg` driver adapter.
- **TypeScript 6.0.3, not 7.0.** typescript-eslint 8.74 supports TypeScript < 6.1 only.
- **19 tables, not 17.** The design text says 17 but lists 19 models (Category and City included); all 19 are built.
- **Partial trigram index in raw SQL.** Prisma 7.10 cannot express `WHERE` on an index; Prisma's diff ignores it, so the drift check stays clean.
- **Timeouts per connection, not per DB role.** `statement_timeout` 30 s and `idle_in_transaction_session_timeout` 10 s are set by the app's `pg` pool (`lib/db.ts`); migrations use their own connection without them. Same effect as an app-only role, one role less to manage.
- **No CHECK for "no self-conversation".** `Conversation` has no `sellerId` (design §5), so a CHECK cannot see the seller; the rule lives in the chat service (F09).
- **`tsx` runs the backend in production** (`node --import tsx src/server.ts`, one process so SIGTERM reaches the graceful shutdown); `tsc --noEmit` checks types. No `dist/` build step to explain.
- **Zod errors are codes** via a global `z.config({ customError })` in `shared/src/zod.ts`, format `CODE` or `CODE:limit` (e.g. `TOO_SHORT:8`); `jitless: true` so Zod never calls `new Function` (blocked by our CSP → console error).
- **Origin check accepts PUBLIC_URL or the request's own host** (nginx forwards `Host` with the port), so `https://127.0.0.1:8443` also works; a cookie-authenticated write without `Origin` is refused.
- **`validate(schema, data)` is a function called at the top of each handler** (typed result), not a middleware.
- **`notify(tx, afterCommit, …)`** registers its own live push with `afterCommit`, so a push can never happen before the commit or be forgotten.
- **Test database:** `docker-compose.test.yml` (tmpfs PostgreSQL on 127.0.0.1:`TEST_DB_PORT`, project `<COMPOSE_PROJECT_NAME>_test`); `make check` also creates an empty `jotia_check` database in it for the migration + drift step.
- **Logical-CSS check** also refuses `text-left/right`, `border-l/r`, `rounded-l/r`, `float-left/right` (they break RTL like `ml-`/`mr-`).
- **42 credentials optional:** empty `FORTY_TWO_CLIENT_ID/SECRET` allowed by the config; the 42 button will show "unavailable" (F13).
- **Guests ask `GET /api/auth/session`** (always 200, `{ user: null }` for guests) instead of `/api/auth/me` (401 kept for API semantics): Chrome logs every 4xx fetch as a console error, so a guest page load must not produce one. E2E guard: tests that deliberately cause a 4xx opt in with `test.use({ allowedHttpErrors: [...] })`.
- **bcrypt cost 4 when `NODE_ENV=test`** (12 otherwise) to keep tests fast (F01).
- **Re-confirmation brute force:** 5 wrong "current password" attempts / min / user → 429 (F01).
- **Login while already logged in** replaces the old session (no orphan) (F01).
- **Session browser text** from a ~15-line `describeBrowser` (no UA library, design A3) (F01).
- **Lazy pages** use React Router's `lazy:` through a `page(() => import(...))` helper in `router.tsx`, with `hydrateFallbackElement` on the shell route (avoids a console warning) (F02).
- **`/__gallery`** component gallery only in dev builds (`import.meta.env.DEV`) (F02).
- **Arabic prices** formatted with `ar-MA` (Western digits) (F02).
- **Locales** (F15): `en-GB`, `fr-FR`, `ar-MA` in `lib/format.ts` (day before month; `fr-MA` prints `1.500`, which looks like a decimal). One `localeOf()`, no `i18n.language` passed straight to `Intl`.
- **Hard-coded text check** (F15): `scripts/check-hardcoded-text.mjs` uses the TypeScript parser already in devDependencies; exceptions are marked `i18n-ignore: reason`; the dev-only gallery page is skipped.
- **`check-i18n` reads the shared `.ts` lists as text** (F15, `scripts/lib/i18n-checks.mjs`): no build step, unit-tested.
- **User content uses `dir="auto"`**, and `isolate()` (FSI/PDI) wraps it inside translated sentences, only when it contains RTL letters or the page is Arabic (F15).
- **Profile language applied once per account** in `AppShell` (reload, return from 42), besides after login (F15).
- **42's 503 page has no words** (`42 → jotia`), it redirects to the translated React page (F15).
- **Brand name stays `jotia` in Latin letters in Arabic text** (F15).
- **Search icon is not mirrored** in RTL (not directional); arrows, chevrons and the send icon are (F15).
- **Backend `env_file` is optional** (`required: false`) so `docker compose build` works in CI without `.env`; `make` still refuses to start without it.
- **nginx-exporter has no health check** (distroless image, no shell); it starts after nginx (F07).
- **Grafana dashboards mounted at `/etc/grafana/dashboards`** (not inside the data volume) (F07).
- **Upload error codes** `FILE_REQUIRED`, `UNEXPECTED_FILE`, `INVALID_UPLOAD`; multer `fields: 0` (extra text field → 400); upload rate limit keyed by user id (F03).
- **Avatar uploads immediately** after the file is chosen (no confirm step) (F03).
- **Public profile with a malformed username in the URL → 400**, shown as the 404 page (F03).
- **Self-service account deletion** (anonymize) is built with the admin delete in F11 (same anonymize function), not in F03.
- **Socket.IO handshake accepts a missing Origin** (same-origin GET polling requests carry none); a foreign Origin is refused (integrator fix after F04).
- **Friends-of list at `GET /api/friends/of/:username`** (social module owns it); online status only for the viewer's own friends (F04).
- **Decline/cancel/block push `friends:changed`** (refetch signal, no notification row); declining is not announced to the requester (F04).
- **A user counts as online during the 10 s grace**, so HTTP lists and socket events agree (F04).
- **Blocked user's friend request → same 404 as an unknown user** (silent block) (F04).
- **Socket provider connects in `setTimeout(0)`** so React StrictMode's dev double-mount never opens a throw-away socket (F04).
- **Listing mutations without body → 204;** state changes return the owner's ListingDetailDto; photo upload → 201 `{id,url,thumbUrl}` (F05).
- **Non-owner edit/state change → 404; owner on SOLD/REMOVED → 409** `LISTING_NOT_EDITABLE` (edit/photos) or `INVALID_LISTING_STATE` (reserve/sell/remove) (F05).
- **searchText recomputed after the conditional update** from the re-read row (row already locked by the update) (F05).
- **`LISTING_CREATED` not grouped;** state/price notifications grouped `listing:<id>` (F05).
- **Sell buyer** must have a Conversation for the listing and not be deleted (a banned buyer is allowed) (F05).
- **`GET /api/listings` refuses unknown query keys** — F08 extends `listListingsQuerySchema` (F05).
- **NUL characters (U+0000) refused for every route** by one middleware (`middleware/reject-nul.ts`, 400 `INVALID_CHARACTER`): PostgreSQL cannot store them in text (found by F08's garbage tests; a bio with NUL gave a 500).
- **Prisma `contains` does not escape `%`/`_`** → `escapeLike` in `listings/search.ts` (F08).
- **Search price params parsed by a digits-only parser** (`z.coerce.number()` accepts `""` and arrays) (F08).
- **i18n check accepts `t('x', { count })` when `x_other` exists;** en/fr carry all six plural forms so keys stay identical to ar (F08).
- **Contact seller** keeps the link `/messages?listing=<id>`; the chat page starts/opens the conversation and redirects to `/messages/:id` (F09).
- **Inbox capped at 50, no paging;** a conversation with no message after my `hiddenAt` is not listed (an unused "Contact" click does not clutter the seller's inbox) (F09).
- **Attachment upload = file only (no caption);** a bad `before` cursor → 400; deleting one's own file is allowed in a read-only conversation; hiding a conversation also marks its notification read (F09).
- **Upload file names** re-read as UTF-8 (multer gives Latin-1) and sanitized (F09).
- **`res.sendFile` with `dotfiles: 'allow'`** (paths come from the DB only; needed when the repo lives under a dot-folder such as `.claude/worktrees`) (F09).
- **`conversation:changed` socket event** to the actor's own tabs after read/hide (badge + inbox refresh) (F09).
- **API key revoke is idempotent** (second DELETE → 204, no second notification); someone else's key → 404 (F06).
- **Public API `PUT` = full replacement** with the same strict create schema, same `updateListing` service as the website PATCH (F06).
- **Public API `GET /listings/:id`** follows the website owner rule (visible to all + the key owner's own listing in any state) (F06).
- **Public API mounted before `originCheck`/`loadSession`:** cookies are never read; unknown `/v1` URLs answer 401 before 404 (F06).
- **No IP limiter on bad API keys** (256-bit keys, one indexed lookup) — documented, not built (F06).
- **Notifications:** mark-read idempotent (204); delete of a missing row → 404; a grouped notification unknown to the cache refetches the counter; NEW_MESSAGES count 0 shown as "1 new message"; no live "read" sync between one user's tabs (next event/reconnect) (F10).
- **Bell = dropdown panel** (full width on phones), not a Dialog (F10).
- **Chat unread SQL moved to `modules/chat/unread.ts`** so `lib/notify.ts` can compute `count` without a circular import (F10).
- **E2E selectors are scoped to `<main>`** (lists/list items in the footer otherwise match too).
- **PriceTag wraps** ("negotiable" goes to the next line on narrow cards) — found on the checkpoint-1 phone screenshots.
- **2FA QR drawn server-side** (`qrcode` → SVG `data:` URL; CSP `img-src data:`) (F12).
- **Backup codes generated server-side** (`crypto.randomInt`, stored as SHA-256); the browser offers Copy + `.txt` Blob download — our reading of A3 "generated in the browser" (F12).
- **Extra 2FA limit: 5 wrong codes / min / user** on top of 5 per pending session (many pending sessions cannot multiply guesses; side effect documented: someone with the password can briefly slow the owner's 2FA step) (F12).
- **Pending 2FA session:** expires 5 min after creation (re-checked from createdAt); a reset meanwhile → `TWO_FACTOR_CANCELLED`; disabling 2FA does not log out other sessions; regenerating codes sends no notification; admin reset on a user without 2FA → 409 (F12).
- **Rank rule enforced inside the conditional update** (`where role in roles-below-mine`), so a ban racing a promotion can never let a moderator ban a moderator; 0 rows → re-read → 404/403/409 (F11).
- **Moderators see `email: null`** in staff lists; admins+ see emails (F11).
- **Anonymize:** role reset to USER, `bannedAt` kept / `banReason` cleared, the user's own notifications deleted (those they caused stay as "Deleted user"); audit `USER_DELETED` stores only `{role}`; staff actions on a deleted user → 404 (F11).
- **Super admins cannot delete themselves** through the app (403 `CANNOT_DELETE_SUPER_ADMIN`) (F11).
- **Moderators get a "Users" link** in the user menu (they need `/admin/users` to ban) (F11).
- **42-account self-delete with 2FA** verifies the code with F12's `verifyTwoFactorCode` (code or backup code); reset-2FA button on the admin user page shown when `canEdit` and 2FA is on (integrator wiring).
- **Delete account → navigate home BEFORE refreshing "who am I"** (otherwise the settings page guard redirects to /login) (integrator fix found by E2E).
- **`make e2e` creates a fresh ADMIN per run** (signup + SQL promotion inside the postgres container) so the staff E2E tests always run without touching the real super admins' secret password.
- **42 unavailable → real 503** with a tiny HTML page (meta refresh + link) to the translated SPA page `/login/42-unavailable` (timeout, 5xx, broken JSON, unexpected shape, missing credentials) (F13).
- **OAuth state cookie** = one unsigned base64url-JSON cookie `{state, next, lang}` (next accepted only as a relative path), path `/api/auth/42`, 10 min (F13).
- **42 usernames:** invalid login → `u_<cleaned>`, else `user_<42 id>`; suffixes `_2`, `_3`… trimmed to 20 chars; race on `fortyTwoId` reuses the other tab's account (F13).
- **Strict callback query:** any unexpected parameter → `OAUTH_STATE_INVALID`; 42 4xx (expired/reused code) → same; `access_denied` → `OAUTH_DENIED`; banned → `?error=ACCOUNT_BANNED&reason=` (F13).
- **`FORTY_TWO_API_URL`** (optional, default `https://api.intra.42.fr`) so tests use a fake 42 server; the request log strips the callback query (code never logged) (F13).
- **E2E button selectors are exact** ("Sign up" vs "Sign up with 42").
- **Report comment required only for reason OTHER;** only publicly visible listings can be reported (SOLD/REMOVED → 404); banned users can be reported, deleted users cannot (F14).
- **Duplicate reports:** check-then-insert in the transaction (no partial unique index); a same-millisecond duplicate is accepted per design §9 (F14).
- **Report rate limit 10 / 10 min / user** (hard-coded constant) (F14).
- **Moderator removal with `reportId`** resolves ALL open reports on that listing in the same transaction (reporters told); banning from the queue uses F11's ban endpoint and does not auto-resolve (F14).
- **Staff "Remove (moderator)" button** on the listing page shows for MODERATOR+ non-owners; the seller's role is not in the listing DTO, so a 403 is shown as "role too low" (the queue's button follows the server flags) (F14).
- **Socket.IO client connects WebSocket-first** (`transports: ['websocket', 'polling']`): the default polling→upgrade probe made Chrome log "WebSocket is closed before the connection is established" when a socket closed mid-probe (flaky E2E, found at checkpoint 2).
- **Live data refetched on EVERY socket connect, including the first** (an event between page load and socket ready, e.g. a new message, was otherwise missed until reload — flaky chat E2E at checkpoint 2).
- **`make screenshots`** signs up per language and creates a fresh ADMIN (same way as `make e2e`) so staff pages are captured; the profile language wins after login (F15), so accounts are created with the run's language.
- **Ratings:** eligibility = `soldAt` set and `buyerId = me` in any status (a moderator removal does not cancel the sale); 404 can't see / 409 `CANNOT_RATE` unsold or outside jotia / 403 `NOT_THE_BUYER` / 409 `ALREADY_RATED`; the recorded buyer can open their SOLD listing; deleted seller → rating accepted, no notification; no edit/delete of ratings (F16).
- **Delete account → full page load to `/?accountDeleted=1`** (the app shell shows the goodbye toast and cleans the URL): an in-app navigation could still race with a refetch of the current user (flaky E2E at wave 10).
- **Demo dataset:** staff accounts `nadia` (MODERATOR) / `hamza` (ADMIN) (usernames with admin/moderator are refused); the only direct writes are timestamps (spread over 28 days) and deleting the build's own login sessions; real photos go in `infra/demo/photos/` (read-only bind mount, no rebuild needed) (F18).
- **`make e2e` stays Chrome-only; `make e2e-all` runs Chrome + Firefox + Edge** (a missing Edge → warning + Chrome/Firefox run) (F19).
- **Firefox console guard:** only the `downloadable font … status=2152398850` (NS_BINDING_ABORTED — font download cancelled because the test navigated away) message is ignored; any other font/console problem still fails (final run).
- **Chat/ratings E2E look for message texts inside the open thread** (the inbox preview shows the same text on wide screens) (final run).
- **Lint fails on warnings** (`--max-warnings 0`).
- **Super admin e-mails** in `.env.example`: `<login>@student.1337.ma` (editable).

## Problems and blocked items
(What failed, why, what was done.)
- Wave 9 merge: a scripting mistake committed the F16 merge with conflict markers in the i18n files and BUILD_GUIDE; repaired forward in the next commit (`fix(merge): repair F16 merge`) by rebuilding those files from both parents (history not rewritten).
- **Secret exposed in the integrator's session log (2026-12-01, F07 verification):** a BusyBox `wget --password=…` call inside the Grafana container failed and echoed the local Grafana admin password (random value from `make env`, localhost only) into the AI session transcript. Nothing was committed. **Action for the team:** rotate it — set a new `GRAFANA_ADMIN_PASSWORD` in `.env` and run `docker compose exec grafana grafana cli admin reset-admin-password <new>` (or `make fclean` + `make`). Later checks use an `Authorization` header built inside the container, which never echoes the value.
- **Disk space on this machine:** the host disk is 92 % full (12 GB free) — the new `DiskAlmostFull` alert correctly goes pending. Docker build cache holds ~5.5 GB reclaimable but is shared with other projects on the machine, so it is not pruned by the agent unless free space drops below ~5 GB.
- Merge of wave 1: `.claude/worktrees/` got staged once by `git add -A`; removed from the index and added to `.gitignore`, ESLint and Prettier ignores.
- Docker Hub answered `429 Too Many Requests` (anonymous pull limit) during T01. Workaround on this machine: pulled the same pinned images from Google's Docker Hub mirror (`mirror.gcr.io/library/...`) and tagged them with their normal names; compose files unchanged. Gitleaks comes from `ghcr.io` (not affected).

## For the team when they come back
(Things that need a human: 42 credentials, real demo photos, Arabic/French proofreading, screenshots to review.)
- Register the 42 app and paste `FORTY_TWO_CLIENT_ID` / `FORTY_TWO_CLIENT_SECRET` into `.env`.
- Proofread `frontend/src/i18n/fr.json` and `ar.json` (incl. the legal pages `legal.*`). F15 only checked keys, placeholders, terms (annonce / vendeur / acheteur / signalement; إعلان / البائع / المشتري / بلاغ) and plural forms: a native speaker must still read them.
- **Install Microsoft Edge** (`sudo npx playwright install --with-deps msedge`, or the .deb from Microsoft) and run `make e2e-all` once to confirm the Edge column (Chrome + Firefox are green; CI installs Edge automatically).
- Add ~30 real photos to `infra/demo/photos/` (see its README), then `make fclean && make && make demo`.
- **Rotate the local Grafana admin password** (see Problems: it appeared in the AI session log).
- Check the module names/points and the subject wording quoted in `README.md` → Modules and `docs/defense/` against the subject v21.2 PDF (not in the repo).
- Fill in README → Team roles, Project management channels and Individual contributions.
- Check the defense row for "Advanced search" against the exact subject wording (`docs/defense/part3-kraoui.md`; the subject PDF is not in the repo).
- Review the screenshots in `docs/screenshots/`: F02 set (home, privacy, terms, 404, gallery, mobile) and the checkpoint-1 set `cp1-*` (home, search, listing, login, signup, profile, sell, friends, messages, notifications, security; desktop + phone; en + ar). Regenerate any time with `make screenshots`.

### F17 decisions (backups + status)
- **Backups in the host folder `./backups`** (bind mount, git-ignored), not a volume: `make fclean` keeps them; `make fclean-all` erases them too. The `backup` service runs as the host user (`BACKUP_UID`/`BACKUP_GID`, exported by the Makefile from `id`, default 1000) so archives are owned by you, mode 600; `make e2e` and `make up` do `mkdir -p backups` first (otherwise Docker creates the folder as root).
- **First backup at start-up only if no archive is younger than the interval**, so `make fclean && make` does not make an archive of the empty site (which would hide the real one from `make restore`); the loop re-checks every hour in that case.
- **`/api/status` always answers 200** (`database: "error"` when `SELECT 1` fails or takes > 2 s) so the page can render; `lastBackup: null` for a missing or garbage `last-success.json`; no `onlineUsers`, file name or version (nothing to leak). 60 requests/min/IP.
- **Restore** = drop and recreate schema `public`, then `pg_restore --single-transaction` (works on an empty database), uploads emptied and extracted by a root throw-away `backend` container; `make restore FILE=<name>`; `RESTORE_YES=1` skips the question.
- No new image or library (the `backup` service reuses `postgres:18.7-trixie`), so `LIBRARIES.md` is unchanged. Shared: `shared/src/status.ts` (`StatusDto`).
