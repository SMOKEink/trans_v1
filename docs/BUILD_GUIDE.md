# jotia — build guide

This guide is the **order in which you rebuild jotia** in your own repository, one feature at a time.
Each section follows the same template (`docs/templates/build-guide-section.md`): what it does, the choices,
the rebuild order, how to push it, how to test it, defense notes.

## How to use this guide
- Work in order: a section only depends on the sections above it.
- **One short branch per feature → pull request → CI green → "Rebase and merge"** into `main`
  (never squash: the evaluator reads the history; every member's meaningful commits must stay visible).
  Never commit directly to `main`; no long-lived personal branches.
- Each feature is "done" only when it meets the definition of done (`docs/design/04-final-decisions.md` §7):
  code per design, the 5 kinds of tests, en/fr/ar, logical CSS, clean console, docs, `make check` green.
- Explanations: `docs/learn/<part>/`. Defense answers: `docs/defense/`.

## Commands you will use all the time
| Command | What it does |
|---|---|
| `make env` | creates `.env` with random secrets (never committed) |
| `make` | builds and starts everything at https://localhost:8443 |
| `make dev` | same with hot reload (run `npm install` once first) |
| `make test` | unit + integration tests (uses a throw-away PostgreSQL) |
| `make check` | everything CI runs: secrets, lint, format, types, i18n, CSS, migrations, tests, docker build |
| `make e2e` | full stack + Playwright (fails on any console error or warning) |
| `make e2e-all` | the same suite in Chrome, Firefox and Edge |
| `make logs` / `make db` | follow the logs / open `psql` |
| `make demo` | load the demo marketplace (empty database only) |
| `make backup` / `make restore` | archive the database + uploads / restore the newest archive |
| `make down` / `make fclean` | stop / stop and erase all data |


## Rebuild order at a glance

Work top to bottom; each section depends only on the ones above it.

1. [T00–T07 — Foundation (Phase 0)](#t00t07--foundation-phase-0)
2. [F01 — Email/password signup + login + sessions](#f01--emailpassword-signup--login--sessions)
3. [F02 — Design system, layout, home shell and legal pages](#f02--design-system-layout-home-shell-and-legal-pages)
4. [F03 — Shared file service, profile edit, avatar upload and public profile](#f03--shared-file-service-profile-edit-avatar-upload-and-public-profile)
5. [F07 — Monitoring: Prometheus, Grafana, exporters, dashboards, alerts](#f07--monitoring-prometheus-grafana-exporters-dashboards-alerts)
6. [F05 — Listings: create, edit, view, states, photos, favorites](#f05--listings-create-edit-view-states-photos-favorites)
7. [F04 — Socket.IO session auth, presence, friends, blocks](#f04--socketio-session-auth-presence-friends-blocks)
8. [F08 — Search: text, filters, sorts, pagination, URL state](#f08--search-text-filters-sorts-pagination-url-state)
9. [F09 — Chat: conversations, messages, unread counts, attachments](#f09--chat-conversations-messages-unread-counts-attachments)
10. [F06 — Public API: API keys, `/api/public/v1`, Swagger](#f06--public-api-api-keys-apipublicv1-swagger)
11. [F10 — Notification center: bell, list, grouping, toast audit, coverage audit](#f10--notification-center-bell-list-grouping-toast-audit-coverage-audit)
12. [F11 — Roles, admin users, audit log, account deletion](#f11--roles-admin-users-audit-log-account-deletion)
13. [F12 — Two-factor authentication: setup with QR, verification after every login, backup codes, admin reset](#f12--two-factor-authentication-setup-with-qr-verification-after-every-login-backup-codes-admin-reset)
14. [F13 — 42 OAuth: authorization-code flow by hand, state cookie, 5 s timeout, 503 page, username suffixes, 2FA after 42](#f13--42-oauth-authorization-code-flow-by-hand-state-cookie-5-s-timeout-503-page-username-suffixes-2fa-after-42)
15. [F14 — Reports, moderation queue, moderator removal](#f14--reports-moderation-queue-moderator-removal)
16. [F15 — Languages + RTL audit: three checks, `Intl` everywhere, user content that aligns itself](#f15--languages--rtl-audit-three-checks-intl-everywhere-user-content-that-aligns-itself)
17. [F16 — Seller ratings: 1–5 stars from the recorded buyer, once per sale](#f16--seller-ratings-15-stars-from-the-recorded-buyer-once-per-sale)
18. [F17 — Backups (DB + uploads, keep 7), `make backup` / `make restore`, `/status` page](#f17--backups-db--uploads-keep-7-make-backup--make-restore-status-page)
19. [F18 — Demo dataset: `make demo` through the services, placeholder photos until real ones exist](#f18--demo-dataset-make-demo-through-the-services-placeholder-photos-until-real-ones-exist)
20. [F19 — Additional browsers: the E2E suite in Chrome, Firefox and Edge](#f19--additional-browsers-the-e2e-suite-in-chrome-firefox-and-edge)
21. [F20 — Final checks and the team-repo workflow](#f20--final-checks-and-the-team-repo-workflow)

---

## T00–T07 — Foundation (Phase 0)

**Owner:** kbarkan (explains it; everyone uses it) · **Module(s):** part of the mandatory part; supports "Frameworks" (2) and "ORM" (1) · **Priority:** P0 · **Depends on:** —

### What it does
Everything the features stand on: one repository with three packages (`frontend`, `backend`, `shared`),
one command that starts the whole site over HTTPS, a database with every table, shared validation rules,
a backend skeleton (errors, logs, sessions, live connections, notifications), a frontend shell in three
languages, and the tests/checks that keep all of it green.

### Choices
| Decision | Options | Chosen | Why it wins / why the others lose |
|---|---|---|---|
| Repository layout | separate repos / monorepo with npm workspaces / Nx-Turborepo | npm workspaces | one `git clone`, `shared/` imported by both sides without publishing; Nx/Turbo add tooling nobody needs at this size |
| Runtime for TypeScript on the server | compile with `tsc` to `dist/` / `tsx` / Node type stripping | `tsx` (dev + production), `tsc --noEmit` for checking | no build step to explain or forget; Node's type stripping refuses some syntax Prisma generates |
| Entry door | expose backend and frontend separately / nginx in front | nginx | one origin (no CORS), HTTPS, uploads served fast, request IDs, body limits |
| Certificate | mkcert / Let's Encrypt / self-signed generated at start | self-signed at first nginx start | works offline on any machine, never committed; mkcert needs installing a CA; Let's Encrypt needs a domain |
| ORM | raw SQL / Knex / TypeORM / Prisma | Prisma 7 (pg adapter) | typed queries, migrations, readable schema; raw SQL only for what Prisma cannot express (CHECK constraints, partial index) |
| Validation | hand-written checks / Joi / Zod | Zod in `shared/` | same schema in the form and on the server; strict objects refuse unknown fields |
| Error messages | sentences from the server / codes | codes (`TOO_SHORT:8`, `RATE_LIMITED`) | the frontend translates them into en/fr/ar |
| Sessions | JWT / sessions in the database | database sessions (hashed token in an httpOnly cookie) | logout, ban, role change are instant; nothing to sign |
| Logs | `console.log` / pino | pino (JSON) | structured, fast, secrets redacted, request ID shared with nginx |
| Tests | Jest / Vitest | Vitest + Supertest + Playwright | Vitest works with Vite and TypeScript without config; Playwright drives real browsers |

### How to build it (rebuild order)
1. **T00 monorepo:** root `package.json` with workspaces, `tsconfig.base.json` (strict), `eslint.config.js`, Prettier, `.npmrc` (exact versions), `LIBRARIES.md`, README skeleton.
2. **T01 Docker:** `docker-compose.yml` (postgres → backend → nginx, health checks, only `HTTPS_PORT` published), `backend/Dockerfile`, `infra/nginx/` (2-stage image, `nginx.conf`, snippets, `generate-cert.sh`), `.env.example` + `scripts/make-env.sh`, `Makefile`, `backend/src/lib/config.ts` (Zod check of `.env`), `backend/start.sh` (check config → migrate → seed → start).
3. **T02 database:** `backend/prisma/schema.prisma`, first migration (`prisma migrate dev --create-only`), second migration with the raw-SQL CHECK constraints and the partial trigram index, `backend/prisma/seed.ts`, `backend/src/lib/db.ts` (timeouts).
4. **T03 shared:** `shared/src/zod.ts` (codes instead of sentences, `jitless` for the CSP), `errors.ts`, `rules.ts`, `search.ts`, `lists.ts`, `pagination.ts`, `common.ts`, `notifications.ts`, `socket.ts` + unit tests.
5. **T04 backend skeleton:** `lib/errors.ts`, `lib/validate.ts`, `lib/logger.ts`, `lib/transaction.ts`, `lib/rate-limit.ts`, `lib/sessions.ts`, `lib/notify.ts`, `lib/socket.ts`, `lib/metrics.ts`, `lib/cleanup.ts`, `middleware/` (auth, origin, error handler), `app.ts`, `server.ts` + integration tests.
6. **T05 frontend shell:** Tailwind theme in `styles.css`, fonts, `i18n/` (en/fr/ar + RTL), `lib/api.ts`, `lib/query-client.ts`, toasts, error boundary, `router.tsx` with every page as a stub.
7. **T06 checks:** Vitest configs, test helpers (`backend/test/helpers/`), `playwright.config.ts` + `e2e/fixtures.ts` (console guard), `scripts/check.sh`, `scripts/check-i18n.mjs`, `scripts/check-logical-css.mjs`, `.github/workflows/ci.yml`.
8. **T07 docs:** this guide, `docs/learn/part1/foundation.md`, `docs/defense/`.

### How to push it (team repo)
- Branches: `feat/t00-monorepo`, `feat/t01-docker`, `feat/t02-database`, `feat/t03-shared`, `feat/t04-backend-skeleton`, `feat/t05-frontend-shell`, `feat/t06-checks`, `feat/t07-docs`.
- Suggested commits (each small and meaningful), e.g. for T04:
  1. `feat(backend): central error handler and validate()`
  2. `feat(backend): sessions, origin check, rate limiter`
  3. `feat(backend): transaction helper and notify()`
  4. `feat(backend): socket.io server with session auth`
  5. `test(backend): foundation integration tests`
- PR → CI green → **Rebase and merge**.

### How to test it
- `make env && make` → open https://localhost:8443 (accept the certificate warning): the app shell shows; `https://localhost:8443/api/health` → `{"status":"ok"}`; `https://localhost:8443/metrics` → 404.
- `make test` → shared, backend and frontend tests pass (the backend tests need Docker for the test database).
- `make check` → ends with `✓ make check: all green`.
- `make e2e` → 4 shell tests pass in Chrome.
- Try: break `.env` (e.g. `TWO_FACTOR_ENCRYPTION_KEY=bad`), `make` → the backend refuses to start and names the bad variable (never its value).

### Defense notes
- Demo in under a minute: `make fclean && make` (one command), show HTTPS + `/api/health`, switch to Arabic (RTL), show `make check`.
- Likely questions: see `docs/defense/part1-kbarkan.md#foundation`.

---

## F01 — Email/password signup + login + sessions

**Owner:** kbarkan · **Module(s):** Standard user management (2 pts, shared with profiles F03) · **Priority:** P0 · **Depends on:** T00–T07 (Phase 0)

### What it does
A visitor creates an account with a username, an email and a password (live rule hints while typing), is
logged in right away, and can log in and out later. In Settings → Security they see where they are logged in
(one line per browser), log out any of them or all the others, change their password and change their email
(both ask for the current password again).

### Choices
| Decision | Options | Chosen | Why it wins / why the others lose |
|---|---|---|---|
| Password hashing | SHA-256 / bcrypt / Argon2 | bcrypt cost 12 | slow on purpose, native package, simple to explain; SHA-256 is too fast |
| Login failure message | specific / generic | generic `INVALID_CREDENTIALS` + dummy bcrypt compare | does not reveal which emails exist, same response time |
| Brute-force limit | per IP / per account / per (account + IP) | per pair for failures + per account + loose per IP | attacker blocked, real owner not locked out |
| Browser name in sessions | UA library / small function | ~15-line `describeBrowser` | library left out on purpose; "Chrome on Linux" is enough |
| Forgot password | build / leave out | leave out | needs email sending, outside the plan |

### How to build it (rebuild order)
1. No schema change (`User` and `Session` exist from Phase 0).
2. `shared/src/errors.ts`: codes `EMAIL_TAKEN`, `USERNAME_TAKEN`, `INVALID_CREDENTIALS`, `ACCOUNT_BANNED`, `WRONG_PASSWORD`, `NOT_AN_EMAIL_ACCOUNT`, and an optional `details` in the error body (`AppError` + error handler send it). `shared/src/auth.ts`: strict schemas (`signupSchema`, `loginSchema`, `changePasswordSchema`, `changeEmailSchema`, `changeLanguageSchema`) and `SessionDto`.
3. `backend/src/modules/auth/dto.ts` (`toCurrentUserDto`, `describeBrowser`), `limits.ts` (rate limiters + `resetAuthRateLimits()`), `service.ts` (signup, login, sessions, password, email), `routes.ts`; register with `apiRouter.use('/auth', authRouter)`.
4. Tests (`backend/test/auth.test.ts`, `auth-account.test.ts`, helper `helpers/cookies.ts`): normal + DB state, garbage, 401, 404 for someone else's session, concurrent signups, timing path, rate limits (another IP is not blocked), banned login, NEW_LOGIN only after signup, password change kills other sessions, cookie flags.
5. Frontend `features/auth/`: `TextField`, `PasswordRules`, `LoginPage`, `SignupPage`, `SecurityPage` (+ `SessionsList`, `ChangePasswordForm`, `ChangeEmailForm`), `auth-api.ts`; lazy routes in `router.tsx`; `LanguageSwitcher` also saves the language to the profile when logged in; `ApiError` keeps `details` (ban reason).
6. Translations: `auth.*`, new `errors.*` and `validation.*` codes in en, fr, ar (same keys).
7. `e2e/auth.spec.ts`.

### How to push it (team repo)
- Branch: `feat/f01-auth`
- Suggested commits:
  1. `feat(auth): signup, login, sessions, password and email services and routes`
  2. `test(auth): signup, login, rate limits, sessions, password and email`
  3. `feat(auth-ui): login, signup and security pages with en/fr/ar texts`
  4. `docs(auth): build guide, explanation and defense entries`
- PR → CI green → **Rebase and merge**.

### How to test it
- `make test` (backend auth tests need Docker for the test database), `make check`, `make e2e` (`e2e/auth.spec.ts`).
- By hand: sign up with a weak password (hints), log out, log in with a wrong password (translated error), 6 wrong tries in a minute (rate limit message), Settings → Security → "log out all other browsers".

### Defense notes
- Demo in under a minute: signup → logout → login → sessions list → change password (other browser is logged out).
- Likely questions: see `docs/defense/part1-kbarkan.md#f01`.

---

## F02 — Design system, layout, home shell and legal pages

**Owner:** kraoui · **Module(s):** Custom design system (Minor, P3) + mandatory legal pages and responsive layout (P0) · **Priority:** P0 (pages) / P3 (design-system module) · **Depends on:** T05

### What it does
Gives the whole site one look — the "Lovable" design ([`06-lovable-design.md`](design/06-lovable-design.md), which overrides the visual parts of [`05-visual-redesign.md`](design/05-visual-redesign.md)): green / red / white / black tokens only, Fraunces + DM Sans + IBM Plex Sans Arabic, 6 px corners, thin borders instead of shadows, real green/red/white/black zellige photographs as decoration. It is built from about 25 small components of our own, a responsive layout (white navbar with the "JOTIA جوطية" wordmark and a red "Sell an item", light green-tint footer, phone bottom bar with an always-visible red Sell button), the full-width home page (zellige hero with a photo credit, category strip, listing feed with city and condition filters that loads more while scrolling, "souk promise" band), the truthful Privacy policy and Terms of service in en/fr/ar, and a 404 page and empty states with a framed zellige photo.

### Choices
| Decision | Options | Chosen | Why it wins / why the others lose |
|---|---|---|---|
| UI components | UI library (MUI, Chakra…) / headless library / our own | Own components + Tailwind | Libraries are forbidden by our rules and the "custom design system" Minor asks for our own; ours are small enough to explain live. |
| Modal | Library / hand-made div / native `<dialog>` | Native `<dialog>` | The browser gives focus trap, Escape, backdrop and focus return for free. |
| RTL | CSS flip / `dir` + logical classes | Logical classes (`ms-`, `pe-`, `start-`) + `rtl:` for icons | One code base, checked by `scripts/check-logical-css.mjs`. |
| Legal text | Hard-coded in JSX / i18n files | i18n files (`legal.privacy.*`, `legal.terms.*`) | Translated in 3 languages and checked for identical keys. |
| Colours | Tailwind's default palette / our tokens on top / our tokens only | Only the 13 tokens (`--color-*: initial`) | A class like `bg-gray-100` simply does not exist; `check-colors.mjs` also refuses hex/`rgb()` and `bg-[#…]`. |
| Contrast proof | Check by eye / browser tool / script | `scripts/check-contrast.mjs` in `make check` | Ratios computed from the real token values, so a shade change that breaks AA fails the build. |
| Moroccan identity | Drawn ornaments / generated textures / real photos | Real zellige photographs, decoration only | The design asks for "no fake ornaments"; a photo is honest and recognisable. Always under a solid layer or next to text, never behind it. |
| Photo delivery | One big JPEG / CSS background / `<img srcset>` WebP | `<img>` with `srcset` + `sizes`, WebP 640/1280/1920, ≤ 300 KB | The browser downloads the smallest sharp-enough file; `loading="lazy"` except the hero (`fetchpriority="high"`); same origin, so the CSP is unchanged. |
| Photo source | Search engine images / stock sites / free licences | Wikimedia Commons, CC BY / BY-SA, credited in README | A known licence for each file; no photo without one. |
| Visual reference | Copy the Lovable code / redesign by hand / port the look onto our components | Port the look: the export stays read-only in `docs/design/lovable-reference/` (excluded from lint, format, tsc, Docker) | Its code is another stack (TanStack Start, shadcn/Radix, localStorage) and a UI library we may not use; our components keep our tests, i18n and RTL. |
| Depth | Shadows / borders | 1 px borders (green on hover); one soft shadow only for floating layers | The reference's flat, crafted look; a border also works in Arabic and in forced-colours mode. |
| Fonts | System fonts / Google Fonts link / self-hosted | Fraunces + DM Sans + IBM Plex Sans Arabic through `@fontsource` | No request to Google (privacy, CSP `'self'`); Fraunces has no Arabic, so Arabic pages switch both font tokens to Plex Arabic. |
| Loading state | Spinner / skeleton | Skeletons (`ListingGridSkeleton`, `RowsSkeleton`, `PageSkeleton`) | The page keeps its shape; nothing jumps when data arrives. |
| Lazy pages | `React.lazy` / router `lazy` | Router `lazy` + `hydrateFallbackElement` | No console warning on the first load. |

### How to build it (rebuild order)
1. Fonts (`npm install -w frontend @fontsource/fraunces @fontsource/dm-sans @fontsource/ibm-plex-sans-arabic`) and tokens in `frontend/src/styles.css` (`@theme`: the two font tokens, `--color-*: initial` then the 13 colours, `--radius-md: 0.375rem`, `--shadow-float`, type scale; the base layer puts headings in the display font and gives every border the `line` colour); default avatar and listing SVGs in `frontend/public/`; `scripts/check-colors.mjs` and `scripts/check-contrast.mjs` in `scripts/check.sh`.
2. Zellige photos: put the licensed originals (green / red / white / black tiles only) in `frontend/src/assets/zellige/originals/`, run `node scripts/zellige/build-photos.mjs` (crops, WebP sizes + generated `photos.ts`), credit each photo in the README; `components/ZelligePhoto.tsx` (`ZelligePhoto`, `ZelligeFrame`).
3. Translations of fixed data (`categories`, `cities`, `conditions`, `statuses`) and `lib/format.ts` (`formatPrice`, `timeAgo`, `formatDate`, `sortedCities`).
4. Components in `frontend/src/components/ui/` (Button, Spinner + skeletons + `LISTING_GRID`, Field, Input, Checkbox, Card, Alert, Badge, PriceTag, Avatar, Dialog, Tabs, Pagination, EmptyState, ListingCard) and `index.ts`; the wordmark `components/Logo.tsx`.
5. Layout in `frontend/src/layout/` (Navbar, SearchBox, UserMenu, MobileNav, Footer, AppShell).
6. Pages: `HomePage` (full width: `AppShell` drops the centred column on `/`; hero, `home/CategoryNav.tsx` strip, `home/ListingFeed.tsx`, promise band), `LegalPage` (+ Privacy/Terms), `NotFoundPage`; routes in `router.tsx`. The login / sign-up / 2FA frame is `features/auth/AuthCard.tsx` (split layout with the photo panel).
7. Legal text in the three i18n files, written from what the database really stores (design §5, A3).
8. Tests in `frontend/test/ui.test.tsx` and `layout.test.tsx`; dev-only gallery `/__gallery`.

### How to push it (team repo)
- Branch: `feat/f02-design-system`
- Suggested commits:
  1. `feat(i18n): categories, cities, conditions, statuses, layout and legal texts in en/fr/ar`
  2. `feat(ui): design system components`
  3. `feat(layout): navbar, footer and mobile bottom bar with Sell button`
  4. `feat(pages): home shell, privacy policy, terms of service and 404`
  5. `test(ui): design system, layout and legal pages tests`
  6. `docs(ui): screenshots`
- PR → CI green → **Rebase and merge**.

### How to test it
- `make test` (frontend tests: components, navbar guest/logged-in, legal pages in 3 languages).
- `make dev`, open `/__gallery` (all components), `/`, `/privacy`, `/terms`, `/nothing` (404); switch to Arabic and check everything flips; resize to 320 px.
- `node scripts/check-colors.mjs` and `node scripts/check-contrast.mjs` (both part of `make check`).
- Screenshots of every page, en + ar, 1440 px + 390 px: `make screenshots` → `docs/screenshots/lovable/` (fails on any console error or warning). `docs/screenshots/redesign/` keeps the previous look for comparison.

### Defense notes
- Demo in under a minute: gallery page, switch to Arabic, narrow the window, open the privacy page.
- Likely questions: see `docs/defense/part3-kraoui.md`.

---

## F03 — Shared file service, profile edit, avatar upload and public profile

**Owner:** kbarkan · **Module(s):** File upload (Minor, 1; shared with chat attachments) + Standard user management (2, shared) · **Priority:** P0 · **Depends on:** F01, F02

### What it does
A user opens Settings → Profile to change the username and bio and to upload (or remove) a profile photo, with a preview and a progress bar. Anybody, even a guest, can open `/u/<username>` to see the avatar, bio, member-since date, rating (placeholder until F16) and listings (placeholder until F05). Behind it, `lib/files.ts` is the one safe place for uploaded files, reused later by listing photos and chat attachments.

### Choices
| Decision | Options | Chosen | Why it wins / why the others lose |
|---|---|---|---|
| Storage | Database blobs / S3 / disk + volume | Disk + Docker volume, DB stores paths | Simple, nginx serves public files fast, backups stay light; S3 needs an account and is a one-file swap later. |
| Real file type | Extension / `Content-Type` / magic bytes | Magic bytes, written by hand | Name and header are typed by the sender; first bytes are the file's real identity. |
| Image handling | Store as sent / re-encode | Re-encode to WebP with sharp, 40 MP limit | Strips EXIF/GPS and hidden content, uniform sizes, blocks image bombs. |
| Multipart | Disk storage / memory storage | multer, memory, 1 file, 5 MB | The file must be checked and re-encoded before touching the disk. |
| File names | Visitor's name / random | UUID | No path tricks, no collisions, not guessable. |
| Write order | File inside transaction / file then short DB write | File first (no transaction), then DB, delete the file if the DB fails | Transactions stay short; no orphan files. |
| Public profile | Return the user row / mapping function | `toPublicProfileDto` whitelist | A new column can never leak by accident. |

### How to build it (rebuild order)
1. `npm i -w backend sharp multer` (+ `@types/multer`); add both to `LIBRARIES.md`; ignore `test-uploads/` in `.gitignore`.
2. `shared/src/profile.ts` (`updateProfileSchema`, `usernameParamsSchema`, `PublicProfileDto`) and the codes `FILE_REQUIRED`, `UNEXPECTED_FILE`, `INVALID_UPLOAD` in `errors.ts`.
3. `backend/src/lib/files.ts`: `detectFileType`, `toWebp`, `processAvatar` / `processListingPhoto` / `processChatFile`, `deletePublicFile` / `deletePrivateFile`, `keepFilesUnlessFails`.
4. `backend/src/lib/upload.ts`: `singleUpload(field)` (multer + error mapping), `uploadRateLimit`, `requireFile`.
5. `backend/src/modules/users/`: `dto.ts` (mapping), `service.ts` (`updateProfile`, `setAvatar`, `removeAvatar`, `getPublicProfile`), `routes.ts`; register `/users` in `routes.ts`.
6. Tests: `files.test.ts`, `users.test.ts` (helpers in `test/helpers/images.ts`: pictures made with sharp, a hand-built image bomb).
7. Frontend: `lib/upload.ts` (XHR with progress), `features/profile/` (`profile-api`, `AvatarEditor`, `ProfileForm`, `SettingsProfilePage`, `PublicProfilePage`), the two routes in `router.tsx`, test `frontend/test/profile.test.tsx`.
8. Translations `profile.*` and the new `errors.*` in en / fr / ar; `e2e/profile.spec.ts`.

### How to push it (team repo)
- Branch: `feat/f03-profile`
- Suggested commits:
  1. `feat(files): shared file service (magic bytes, sharp, UUID names) and upload middleware`
  2. `feat(users): edit profile, avatar upload/remove, public profile API`
  3. `test(files): magic bytes, EXIF, image bomb, delete order; users routes`
  4. `feat(profile-ui): settings/profile with avatar progress, public profile page`
  5. `docs(profile): build guide, explanation, defense kit`
- PR → CI green → **Rebase and merge**.

### How to test it
- `make test` (backend: `files.test.ts`, `users.test.ts`; frontend: `profile.test.tsx`); `make e2e` runs `e2e/profile.spec.ts`.
- By hand: upload a JPEG with GPS data, download the stored file from `/uploads/public/avatars/…` and check it has no EXIF; upload a `.txt` renamed `.png` → error message.

### Defense notes
- Demo in under a minute: see "Demo: profile and files (F03)" in `docs/defense/part1-kbarkan.md`.
- Likely questions: see `docs/defense/part1-kbarkan.md#f03`.

---

## F07 — Monitoring: Prometheus, Grafana, exporters, dashboards, alerts

**Owner:** hnemmass · **Module(s):** Monitoring system with Prometheus and Grafana (Major, 2 pts) · **Priority:** P3 · **Depends on:** T04

### What it does
The backend measures itself (requests by route pattern, response times, live connections, signups, failed logins…). Prometheus collects those numbers every 15 s, plus the machine, PostgreSQL and nginx through exporters, and keeps 7 days. Grafana, served by nginx at `/grafana/` behind a login, shows 3 ready-made dashboards and the 7 alert rules (for example `BackendDown`).

### Choices
| Decision | Options | Chosen | Why it wins / why the others lose |
|---|---|---|---|
| Collecting | Push (app sends) / pull (Prometheus fetches) | Pull | A dead app is detected by `up == 0`; the app needs no knowledge of Prometheus. |
| Where metrics live | Public `/metrics` / separate internal port | Port 9100, never in nginx | Metrics reveal internals; `/metrics` → 404 through nginx. |
| Route label | Real URL / route pattern | Pattern (`/api/listings/:id`) | A label per real URL or user ID creates endless time series (cardinality) and leaks private data. |
| Machine, DB, nginx numbers | Write our own collectors / official exporters | Exporters | Maintained, standard names, no code for us to defend. |
| nginx numbers | Public status page / internal server block | `stub_status` on internal port 8080, private IPs only | Never published, only the exporter reads it. |
| Dashboards | Prometheus UI only / Grafana | Grafana, provisioned from files | Readable graphs, rules page, and everything is in git (no clicking to rebuild). |
| Alert delivery | Alertmanager + Slack / rules only | Rules only, seen in Grafana | Out of scope; answer: Alertmanager → Slack/email in production. |
| nginx and Grafana | Wait for Grafana health / resolve at request time | `resolver 127.0.0.11` + variable `proxy_pass` | nginx (and the whole app) starts even if Grafana is slow. |

### How to build it (rebuild order)
1. `backend/src/lib/metrics.ts`: registry, HTTP counter + histogram, gauges, business counters with small `count…()` functions; `middleware/metrics.ts`; register it in `app.ts` before the routes.
2. One-line calls: `countSignup()` and `countFailedLogin()` in `auth/service.ts`; `socketConnections` in `lib/socket.ts`. Later features call `setOnlineUsers` (F04), `countListingPublished` (F05), `countMessageSent` (F09).
3. `infra/prometheus/prometheus.yml`, `alerts.yml`, `alerts.test.yml`.
4. nginx: internal `stub_status` server (port 8080) and `location /grafana/`.
5. `docker-compose.yml`: `prometheus`, `node-exporter`, `postgres-exporter`, `nginx-exporter`, `grafana` + two volumes.
6. `infra/grafana/provisioning/{datasources,dashboards}` and the 3 JSON files in `infra/grafana/dashboards/`.
7. Tests: `backend/test/metrics.test.ts`, `e2e/monitoring.spec.ts`; docs.

### How to push it (team repo)
- Branch: `feat/f07-monitoring`
- Suggested commits:
  1. `feat(monitoring): prom-client HTTP, live and business metrics`
  2. `test(monitoring): route-pattern labels and business counters`
  3. `feat(monitoring): prometheus, alert rules and promtool tests`
  4. `feat(monitoring): exporters, grafana and nginx /grafana/ route`
  5. `feat(monitoring): provisioned dashboards`
  6. `docs(monitoring): build guide, explanation, defense kit`
- PR → CI green → **Rebase and merge**.

### How to test it
- `make test` (metrics tests), `npm run lint`, `npm run typecheck`.
- Static checks (no stack needed):
  - `docker run --rm --entrypoint promtool -v "$PWD/infra/prometheus:/etc/prometheus:ro" prom/prometheus:v3.16.0 check config /etc/prometheus/prometheus.yml`
  - same with `check rules /etc/prometheus/alerts.yml` and `test rules /etc/prometheus/alerts.test.yml`
  - `docker compose --env-file .env.example config -q` (needs a `.env` next to it for the backend `env_file`; run `make env` first)
- With the running stack (`make`), from the repo root:
  1. All services healthy: `docker compose ps` (prometheus, grafana, node-exporter, postgres-exporter show `healthy`; nginx-exporter has no health check and must be `Up`).
  2. Grafana health through nginx: `curl -sk https://localhost:8443/grafana/api/health` → `"database": "ok"`.
  3. Anonymous refused: `curl -sk -o /dev/null -w '%{http_code}\n' https://localhost:8443/grafana/api/search` → `401`. `/metrics`: `curl -sk -o /dev/null -w '%{http_code}\n' https://localhost:8443/metrics` → `404`.
  4. Data source and dashboards (credentials from `.env`: `GRAFANA_ADMIN_USER` / `GRAFANA_ADMIN_PASSWORD`, typed by you, never printed in logs): `curl -sk -u "$USER:$PASS" https://localhost:8443/grafana/api/datasources` → one `prometheus`; `curl -sk -u "$USER:$PASS" 'https://localhost:8443/grafana/api/search?type=dash-db'` → 3 dashboards in folder `jotia`.
  5. Targets up: `docker compose exec prometheus wget -qO- http://localhost:9090/api/v1/targets | grep -o '"health":"[a-z]*"'` → all `up` (backend, node, postgres, nginx, prometheus).
  6. Rules loaded: `docker compose exec prometheus wget -qO- http://localhost:9090/api/v1/rules | grep -o '"name":"[A-Za-z]*"'` → the 7 rule names; also visible in Grafana → Alerting → Alert rules.
  7. Metrics flow: log in a few times in the browser, then in Grafana open "jotia: Overview": requests per second moves.
  8. Demo: `docker compose stop backend` → after about 1 minute `BackendDown` is firing (Grafana alerting page, or `…/api/v1/alerts` in Prometheus) → `docker compose start backend` → it clears.
  9. Machine panels on Docker Desktop (Mac/Windows) show the Linux VM, not the laptop: expected.
- E2E (integrator): `make e2e` runs `e2e/monitoring.spec.ts`.

### Defense notes
- Demo in under a minute: open `/grafana/`, show the Overview dashboard moving while you click around the site, stop the backend and show `BackendDown`.
- Likely questions: see `docs/defense/part4-hnemmass.md`.

---

## F05 — Listings: create, edit, view, states, photos, favorites

**Owner:** kbarkan · **Module(s):** Standard user management (user-generated content, shared) + File upload (listing photos) · **Priority:** P1 · **Depends on:** T02, T03, T04, F01, F03

### What it does
A logged-in user sells an item: a form (title, description, price, condition, category, city), then up to 5 photos with a progress bar. Anybody, even a guest, sees available and reserved listings on the home page, on the seller's profile and on the listing page. The seller can edit, reserve, make it available again, mark it sold (choosing the buyer among the people who wrote to them, or "sold outside jotia") or remove it. Visitors can save listings as favorites. People who saved or chatted about a listing get a notification when it changes.

### Choices
| Decision | Options | Chosen | Why it wins / why the others lose |
|---|---|---|---|
| State changes | Lock the row / version column / conditional update | `UPDATE … WHERE id AND sellerId AND status IN (…)`, 0 rows → look again → 404 or 409 | One SQL statement, atomic, no lock held while we think, no extra column. A version column forces the client to send it; a lock needs a transaction around every change. |
| Photo count limit (5) | Count then insert / unique constraint / lock the listing | `SELECT … FOR UPDATE` on the listing row, then count, then insert | "At most 5" cannot be expressed as a unique constraint; without the lock 6 uploads all count "0" and all insert. The one place a race does real damage. |
| What the public sees | `if` in every query / one reusable `where` | `visibleListings` (status AVAILABLE/RESERVED, seller not banned/deleted) | One definition, impossible to forget in one route. Search (F08), API (F06) reuse it. |
| Removing a listing | Delete the row / mark REMOVED | Mark REMOVED, delete favorites + photo rows, keep the listing row | Chats, reports and the audit log keep pointing at it; `onDelete: Restrict` forbids hard deletes anyway. |
| Notifications on removal | Delete favorites first / notify first | Notify first, then delete favorites (same transaction) | The favorites table is how we know who to tell. |
| Files vs transaction | Process the photo inside the transaction / before | Process + write files first, short transaction after (lock, re-check, insert), delete the files if it fails | A slow image never holds a lock; a removal is never blocked by an upload. |
| Wrong owner | 403 / 404 | 404 | Never reveals that someone else's listing exists. |
| "Who watches a listing" | Query in each place / one function | `listingWatcherIds(tx, listingId)`: favoriters + buyers of its conversations | F09 creates conversations and needs no change here. |

### How to build it (rebuild order)
1. No migration: `Listing`, `ListingPhoto`, `Favorite`, `Conversation` already exist (T02).
2. `shared/src/listings.ts` (`createListingSchema`, `updateListingSchema`, `sellListingSchema`, `listListingsQuerySchema`, `myListingsQuerySchema`, DTO types) and the codes `LISTING_NOT_EDITABLE`, `INVALID_LISTING_STATE`, `PHOTO_LIMIT`, `INVALID_BUYER`, `CANNOT_FAVORITE_OWN` in `errors.ts`.
3. `backend/src/modules/listings/visible.ts` (`visibleListings`), `dto.ts` (`toListingCardDto`, `toListingDetailDto`…).
4. `service.ts`: `createListing`, `getListing`, `updateListing`, `searchListings`, `reserveListing`, `makeListingAvailable`, `sellListing`, `listBuyerCandidates`, `removeListing`, `addPhoto` / `attachStoredPhoto`, `deletePhoto`, favorites, `listingWatcherIds`.
5. `routes.ts` (`listingsRouter` under `/api/listings`, `meListingsRouter` under `/api/me`) registered in `backend/src/routes.ts`; the public profile calls `listSellerListings`.
6. Tests: `listings.test.ts`, `listings-state.test.ts`, `listings-photos.test.ts` (+ `test/helpers/listings.ts`).
7. Frontend `features/listings/`: `listings-api`, `ListingForm`, `PhotoManager`, `SellPage`, `EditListingPage`, `ListingDetailPage` (+ `PhotoGallery`, `OwnerActions`, `MarkSoldDialog`), `MyListingsPage`, `FavoritesPage`, `ListingGrid`; routes in `router.tsx`; home and profile show real listings; test `frontend/test/listings.test.tsx`.
8. Translations `listings.*` and the new `errors.*` in en / fr / ar; `e2e/listings.spec.ts`.

### How to push it (team repo)
- Branch: `feat/f05-listings`
- Suggested commits:
  1. `feat(listings): shared schemas, listings API with states, photos, favorites and visibleListings`
  2. `test(listings): states, concurrency, photos, removal`
  3. `feat(listings-ui): sell, edit, listing page, my listings, favorites, home and profile feeds`
  4. `test(e2e): sell, reserve, favorite, remove`
  5. `docs(listings): build guide, explanation, defense kit`
- PR → CI green → **Rebase and merge**.

### How to test it
- `make test` (backend: the three `listings*.test.ts`; frontend: `listings.test.tsx`); `make e2e` runs `e2e/listings.spec.ts`.
- By hand: sell an item, add 6 photos (the 6th is refused), mark it sold in two tabs at the same time (one succeeds, one gets "changed in the meantime"), remove it and open its URL in a private window (404).

### Defense notes
- Demo in under a minute: see "Demo: listings (F05)" in `docs/defense/part1-kbarkan.md`.
- Likely questions: see `docs/defense/part1-kbarkan.md#f05`.

---

## F04 — Socket.IO session auth, presence, friends, blocks

**Owner:** aachata · **Module(s):** Real-time features using WebSockets (Major, 2) + User interaction (Major, 2; shared with chat F09 and profiles) · **Priority:** P0 · **Depends on:** F01

### What it does
Logged-in users keep one live connection (Socket.IO) tied to their session. Friends see a green "online" dot that follows the real state (several tabs counted, a 10 s grace period so a reload does not blink). Members can send, accept, decline, cancel and remove friend requests from a profile or the `/friends` page, and block people: blocking deletes the friendship silently and the blocked person cannot find out. The server closes live connections on logout, ban and, as a safety net, every 5 minutes for sessions that are no longer valid.

### Choices
| Decision | Options | Chosen | Why it wins / why the others lose |
|---|---|---|---|
| Push technology | Polling / SSE / WebSocket | Socket.IO | Subject module; rooms, reconnection and fallback built in. |
| Socket direction | Two-way / server → browser | Server → browser only | Every action stays an HTTP request with the same validation and tests. |
| Presence | Memory / DB / Redis | In memory + 10 s grace | Simple, instant; reload does not blink; Redis only needed with several servers. |
| Presence audience | Everyone / friends | Friends only | Privacy and less traffic. |
| Friendship storage | Two rows / one sorted pair | One sorted pair, PK on the pair | Cannot disagree; a race gives a unique error we turn into a consistent answer. |
| Blocking | Tell the person / silent | Silent, same 404 as "unknown user" | The blocked person learns nothing. |
| Dead sessions | Only on logout / periodic check too | Both (5-minute check, one query) | Catches every path we might have forgotten. |
| Friends of a member | `/users/:username/friends` / `/friends/of/:username` | `/friends/of/:username` | The social module owns its routes; no clash with the users router. |

### How to build it (rebuild order)
1. No schema change (`Friendship` and `Block` already exist, with the CHECKs).
2. `shared/src/social.ts` (schemas + DTOs), `friends:changed` in `shared/src/socket.ts`, codes `ALREADY_FRIENDS`, `REQUEST_ALREADY_SENT`, `CANNOT_TARGET_SELF` in `errors.ts`.
3. `backend/src/lib/presence.ts` (connection counts, grace timers, `announce` to friends, `shareStatusBetween`, `onlineAmong`, metric `online_users`); call it from the `connection` / `disconnect` handlers in `lib/socket.ts`.
4. `lib/socket.ts`: `checkOpenConnections()` + `startConnectionCheck()`; start/stop it in `server.ts`.
5. `backend/src/modules/social/`: `dto.ts`, `service.ts` (`sendRequest`, `acceptRequest`, `declineRequest`, `cancelRequest`, `removeFriend`, `listFriends`, `getRelation`, `listFriendsOf`, `blockUser`, `unblockUser`, `listBlocked`, `isBlockedEitherWay`), `routes.ts`; register `/friends` and `/blocks` in `routes.ts`.
6. Tests: `backend/test/social.test.ts` (normal, garbage, 401, 404/403, concurrency) and `presence.test.ts` (real socket.io-client: friends-only announcements, grace, reload, logout, 5-minute check, metric).
7. Frontend: `npm i -w frontend socket.io-client@4.8.4` (+ `LIBRARIES.md`), `lib/socket.ts`, `lib/socket-context.ts` (`useSocketEvent`), `lib/socket-provider.tsx` (mounted in `main.tsx`), `features/friends/` (`friends-api`, `FriendsLive`, `FriendsPage`, `ProfileSocial`, `OnlineDot`, `ConfirmDialog`), the `/friends` route, buttons + friends section in `PublicProfilePage`.
8. Translations `friends.*` and the three new `errors.*` codes in en / fr / ar; `frontend/test/friends.test.tsx`; `e2e/friends.spec.ts`.

### How to push it (team repo)
- Branch: `feat/f04-social`
- Suggested commits:
  1. `feat(social): presence with grace period, friends, blocks, 5-minute connection check`
  2. `test(social): friends, blocks, presence and session-closing tests`
  3. `feat(friends-ui): socket provider, useSocketEvent, /friends page, profile friend actions`
  4. `docs(social): build guide, explanation, defense kit`
- PR → CI green → **Rebase and merge**.

### How to test it
- `make test` (backend: `social.test.ts`, `presence.test.ts`; frontend: `friends.test.tsx`); `make e2e` runs `e2e/friends.spec.ts` (takes about 30 s: it waits for the grace period).
- By hand: two browsers, two accounts; request → accept → green dot; F5 on one side (no blink); close the tab (offline after ~10 s); block (friend disappears, no notification).

### Defense notes
- Demo in under a minute: "Demo script" in `docs/defense/part2-aachata.md`.
- Likely questions: see `docs/defense/part2-aachata.md#presence`. Full explanation: `docs/learn/part2/realtime-and-friends.md`.

---

## F08 — Search: text, filters, sorts, pagination, URL state

**Owner:** kraoui · **Module(s):** Advanced search with filters, sorting and pagination (Minor, 1) · **Priority:** P1 · **Depends on:** F05

### What it does
Anybody, guests included, opens `/search` and finds listings by typing words (case, French accents and Arabic spelling variants are ignored), narrows them by category, city, condition and price range, sorts by newest or price, and moves through pages. The whole search is in the URL, so Back, reload and shared links give the same results. Typing waits 300 ms and outdated requests are cancelled.

### Choices
| Decision | Options | Chosen | Why it wins / why the others lose |
|---|---|---|---|
| Text matching | PostgreSQL full-text / Elasticsearch or Meilisearch / `contains` on a normalized column + trigram index | `contains` + `pg_trgm` partial index | One database, no extra service to sync; full-text needs one language per row; the engines add a container to run and secure. |
| Several words | OR / AND / phrase | AND of words | Predictable, no ranking to explain. |
| Wildcards | Trust Prisma / escape `%` `_` `\` ourselves | Escape (`escapeLike`) | Prisma does not escape them; tested with `100% cotton_shirt`. |
| Pagination | Page numbers / cursor | Page numbers | Users jump to a page and the URL holds it. |
| Sorting | Column name from the client / whitelist | Whitelist of 3 names + `id` tie-breaker | No injection; stable pages. |
| Search state | React state / URL | URL (`useSearchParams`) | Back, reload, sharing; one source of truth. |
| Typing | Request per key / debounce + cancel | 300 ms debounce, `AbortSignal`, `keepPreviousData` | Fewer requests, no stale overwrite, no flicker. |

### How to build it (rebuild order)
1. No migration: the partial trigram index on `searchText` and the indexes on status, category, city, price, createdAt already exist (T02).
2. `shared/src/listings.ts`: extend `listListingsQuerySchema` (`q`, `category`, `city`, `condition`, `minPrice`, `maxPrice`, `sort`) with digits-only prices, the `PRICE_RANGE` refinement and the NUL check; add `validation.PRICE_RANGE` translations.
3. `backend/src/modules/listings/search.ts`: `searchWords`, `escapeLike`, `searchWhere`, `searchOrder` (no Express).
4. `service.ts`: `searchListings` calls them; `pageOfListings` takes the `orderBy`. `routes.ts` needs no change (it already validates with the schema).
5. Tests: `backend/test/search.test.ts`.
6. Frontend `features/search/`: `search-params.ts`, `search-api.ts`, `use-debounced-field.ts`, `use-is-desktop.ts`, `FiltersPanel.tsx`, `SearchPage.tsx`; the `/search` route in `router.tsx`; `layout/SearchBox.tsx` pre-fills from `?q=`; test `frontend/test/search.test.tsx`.
7. Translations `search.*` (six plural forms of `results_*` in all three languages) in en / fr / ar; `scripts/check-i18n.mjs` accepts counted keys; `e2e/search.spec.ts`.

### How to push it (team repo)
- Branch: `feat/f08-search`
- Suggested commits:
  1. `feat(search): filters, sorts, literal LIKE matching and strict query schema`
  2. `test(search): normalization, filters, sorts, paging stability, garbage input`
  3. `feat(search-ui): /search page with URL state, debounce, cancel, filters dialog`
  4. `test(e2e): type, filter, sort, back, reload, guest`
  5. `docs(search): build guide, explanation, defense kit`
- PR → CI green → **Rebase and merge**.

### How to test it
- `make test` (backend `search.test.ts`; frontend `search.test.tsx`); `make e2e` runs `e2e/search.spec.ts`.
- By hand: search `telephone` and find `Téléphone`; search `%`; open `/search?sort=; DROP TABLE` (the bad value is ignored by the page; `curl` shows the API answering 400); press Back after a filter.

### Defense notes
- Demo in under a minute: see the demo script in `docs/defense/part3-kraoui.md`.
- Likely questions: see `docs/defense/part3-kraoui.md#search`.

---

## F09 — Chat: conversations, messages, unread counts, attachments

**Owner:** aachata · **Module(s):** User interaction (chat) + File upload (chat attachments) + WebSockets (live messages) · **Priority:** P0 · **Depends on:** T02, T03, T04, F03 (file service), F04 (sockets, `isBlockedEitherWay`), F05 (listings)

### What it does
A buyer clicks "Contact the seller" on a listing and a conversation opens (one per buyer and listing). Both people send text (up to 2000 characters) and one picture or PDF (up to 5 MB) per message; the other person sees it live and the Messages link in the navbar shows the number of unread messages. A conversation becomes read-only (with a banner saying why) when the listing is removed, the other person is deleted or banned, or one blocked the other. Each person can delete a conversation from their own inbox; it comes back if a new message arrives. Files are private: only the two members can open them, the sender can delete theirs.

### Choices
| Decision | Options | Chosen | Why it wins / why the others lose |
|---|---|---|---|
| Who may write | `if` in every route / one function | `decide()` + `canSendMessage()` in `chat/can-send.ts` | One rule: the message route, the upload route (twice) and the inbox/header all use it. |
| Send path | over the socket / HTTP + push | HTTP to send, Socket.IO `message:new` to push (after commit, to both members) | Validation, login, rate limit and tests exist once. |
| History | page numbers / cursor | `?before=<id>&limit=30`, order `(createdAt, id)` | New messages shift page numbers; the cursor never skips or repeats, ties broken by id. |
| Unread | counter column / timestamps | other person's messages newer than `max(lastReadAt, hiddenAt)` (one SQL query) | Never drifts; ignores what I deleted from my inbox (04 §3.4). |
| Delete from inbox | delete rows / `hiddenAt` | `hiddenAt = now` on my member row | The other person keeps everything; a new message reappears it. |
| Upload | upload then attach (2 requests) / upload = message | One multipart request creates the message | No orphan files, no draft state. |
| File order | process inside the transaction / before | check `canSendMessage` first, process + write outside any transaction, re-check, short transaction, delete files if it fails | Slow images never hold a lock; refused users cost nothing. |
| File access | public folder / private folder + API | `uploads/private/attachments`, `GET /api/attachments/:id` | nginx does not know the folder; membership check; `nosniff` + `CSP: sandbox`. |
| Foreign file | 403 / 404 | 404 | Reveals nothing about existence. |
| Inbox size | paginate / limit 50 | limit 50 | Small lists; the same cursor trick is available if needed. |
| Empty conversations | show / hide until a message | hide | A "Contact" click without a message does not clutter the seller's inbox. |

### How to build it (rebuild order)
1. No migration: `Conversation`, `ConversationMember`, `Message`, `Attachment` exist since T02.
2. `shared/src/chat.ts` (`startConversationSchema`, `sendMessageSchema`, `messagesQuerySchema`, `attachmentQuerySchema`, DTO types), codes `CANNOT_CHAT_OWN_LISTING`, `LISTING_NOT_AVAILABLE`, `CANNOT_SEND` in `errors.ts`, events `message:new` (typed), `message:updated`, `conversation:changed` in `socket.ts`.
3. `backend/src/modules/chat/can-send.ts` (`decide`, `canSendMessage`) and `dto.ts` (`toMessageDto`, `toConversationDto`, `sanitizeFileName`, `contentDisposition`).
4. `service.ts`: `startConversation` (race-safe), `listConversations`, `getConversation`, `listMessages`, `sendMessage`, `createMessageIn` (shared by text and files), `markRead`, `hideConversation`, `totalUnread`.
5. `attachments.ts`: `sendAttachment`, `findDownloadable`, `deleteAttachment`.
6. `routes.ts` (`conversationsRouter` at `/api/conversations`, `attachmentsRouter` at `/api/attachments`, `messageLimiter`), registered in `backend/src/routes.ts`.
7. Tests: `chat.test.ts`, `chat-attachments.test.ts`, `chat-socket.test.ts` (+ `test/helpers/chat.ts`).
8. Frontend `features/chat/`: `chat-api`, `ChatPage`, `InboxList`, `ThreadView`, `MessageBubble`, `Composer`, `ConfirmDialog`, `use-unread` + `UnreadBadge`; routes `/messages`, `/messages/:id` in `router.tsx`; badge in `Navbar` / `MobileNav`; `formatMessageTime` in `lib/format.ts`; test `frontend/test/chat.test.tsx`.
9. Translations `chat.*` and new `errors.*` in en / fr / ar; `e2e/chat.spec.ts`.

### How to push it (team repo)
- Branch: `feat/f09-chat`
- Suggested commits:
  1. `feat(chat): conversations, messages, canSendMessage, attachments API`
  2. `test(chat): conversations, messages, attachments and live events`
  3. `feat(chat-ui): inbox, thread, composer, attachments, unread badge, en/fr/ar`
  4. `test(chat-ui): thread, composer, upload progress, live events`
  5. `test(e2e): chat between two browsers`
  6. `docs(chat): build guide, explanation, defense kit`
- PR → CI green → **Rebase and merge**.

### How to test it
- `make test` (backend: the three `chat*.test.ts`; frontend: `chat.test.tsx`); `make e2e` runs `e2e/chat.spec.ts`.
- By hand, two browsers: contact a seller, write both ways (no reload), send a picture and a PDF (progress bar), open the picture URL in a third logged-in browser (404), remove the listing as the seller (banner on the buyer's side), delete the conversation from one side (it stays on the other, reappears on a new message).

### Defense notes
- Demo in under a minute: see "Demo: chat (F09)" in `docs/defense/part2-aachata.md`.
- Likely questions: see `docs/defense/part2-aachata.md#f09`. Full explanation: `docs/learn/part2/chat-and-attachments.md`.

---

## F06 — Public API: API keys, `/api/public/v1`, Swagger

**Owner:** hnemmass · **Module(s):** Public API (Major, 2) · **Priority:** P1 · **Depends on:** F05 (listings service), F08 (search), F01 (users, sessions)

### What it does
A logged-in user creates up to 3 API keys in Settings → API keys. The full key (`jotia_...`) is shown once. With the key, a script calls `/api/public/v1/...` to search listings, read the categories, list its own listings, and create / replace / remove its own listings and photos. Each key is limited to 60 requests per minute. The documentation (Swagger UI) is at `/api/public/docs`, generated from the same Zod schemas that validate the requests.

### Choices
| Decision | Options | Chosen | Why it wins / why the others lose |
|---|---|---|---|
| Credential for scripts | API key / OAuth client credentials / JWT | API key in `X-API-Key` | One header, one table, nothing to refresh; OAuth and JWT need token endpoints and expiry handling that a marketplace script does not need |
| Where the key travels | Header / query string | Header only | Query strings end up in logs, history and `Referer`; a header does not |
| Storage | Plain / encrypted / SHA-256 hash | SHA-256 hash + 12-char prefix | A database leak gives no usable key (like passwords). Fast hash is enough: the secret is 256 random bits, nobody can guess it, so bcrypt's slowness would only cost CPU on every request |
| Cookies on the API | Accept / ignore | Ignore completely | The router is mounted before `loadSession`; a logged-in browser can never be tricked into an API call (no CSRF), and tests prove it |
| Rate limit | Per IP / per key | Per key, 60 / min, `Retry-After` | Many scripts share one IP (NAT), one key = one client. Same `RateLimiter` class as login |
| Business rules | Copy in the API / reuse the service | Reuse `listings/service.ts` | One rule, one place: the website and the API cannot disagree |
| Update verb | PATCH on both / PUT on the API | PUT = full replacement (same body as POST), website keeps PATCH | PUT really means "replace"; both call `updateListing` |
| Documentation | Hand-written YAML / generated | Generated from Zod (`zod-to-openapi`) | The doc cannot drift: it is built from the validation schemas, and response schemas use `satisfies z.ZodType<Dto>` so TypeScript refuses to compile when a DTO changes |
| 3-key limit | Count then insert / lock | Lock the user row `FOR UPDATE`, then count | Without the lock 5 parallel requests all count 0 and create 5 keys; test: exactly 3 succeed |

### How to build it (rebuild order)
1. No migration: the `ApiKey` table exists since T02.
2. `shared/src/api-keys.ts` (`createApiKeySchema`, `ApiKeyDto`, `CreatedApiKeyDto`), error codes `API_KEY_LIMIT`, `INVALID_API_KEY` in `shared/src/errors.ts`.
3. `backend/src/modules/api-keys/service.ts`: create (lock + count + insert + `API_KEY_CREATED` notification), list, revoke (conditional update, idempotent 204, `API_KEY_REVOKED`).
4. `backend/src/modules/api-keys/routes.ts` mounted at `/api/api-keys` in `routes.ts`.
5. `backend/src/modules/public-api/auth.ts`: header → SHA-256 → active key + owner not banned/deleted → `req.apiUser`; per-key `RateLimiter`; `lastUsedAt` at most once a minute.
6. `backend/src/modules/public-api/routes.ts`: thin handlers calling `listings/service.ts`; `openapi.ts` + `docs.ts` for the document and Swagger UI. Mounted in `app.ts` at `/api/public` BEFORE the cookie middlewares.
7. Tests: `backend/test/api-keys.test.ts`, `public-api.test.ts`, `public-api-docs.test.ts`; `frontend/test/api-keys.test.tsx`; `e2e/public-api.spec.ts`.
8. Frontend `features/api-keys/` (page, one-time key dialog, revoke confirm), route `/settings/api-keys`, one menu link.
9. Translations `apiKeys.*`, `layout.apiKeys`, two error codes in en / fr / ar.

### How to push it (team repo)
- Branch: `feat/f06-public-api`
- Suggested commits:
  1. `feat(api-keys): create, list and revoke keys (hash, 3 max, notifications)`
  2. `feat(public-api): X-API-Key auth, 60/min per key, v1 endpoints`
  3. `feat(public-api): OpenAPI from Zod and Swagger UI`
  4. `test(public-api): auth, rate limit, endpoints, docs under CSP`
  5. `feat(api-keys-ui): settings page, key shown once, revoke`
- PR → CI green → **Rebase and merge**.

### How to test it
- `make test` (backend: 3 new files; frontend: `api-keys.test.tsx`), `make e2e` for `e2e/public-api.spec.ts`.
- By hand: create a key on `/settings/api-keys`, then
  `curl -sk -H "X-API-Key: jotia_..." https://localhost:8443/api/public/v1/me/listings`; open `https://localhost:8443/api/public/docs`, click Authorize, paste the key, try an endpoint.

### Defense notes
- Demo in under a minute: create a key, `curl` it, show the 401 without it, run a loop of 61 requests and show the 429 + `Retry-After`, open Swagger.
- Likely questions: see `docs/defense/part4-hnemmass.md#f06`.

---

## F10 — Notification center: bell, list, grouping, toast audit, coverage audit

**Owner:** aachata · **Module(s):** Notification system (Minor, 1) · **Priority:** P1 · **Depends on:** T02 (Notification table), T03 (`shared/src/notifications.ts`), T04 (`lib/notify.ts`), F04 (sockets), F09 (unread counts)

### What it does
Every user has a bell in the navbar with the number of unread notifications. A click opens a small panel with the latest eight and a link to `/notifications`, the full list (paging, "Mark as read", "Mark all as read", "Delete"). Notifications arrive live and only change the counter (no pop-up). Each one is stored as type + data + actor and written as a sentence in the reader's language; a deleted actor is shown as "Deleted user". Clicking a notification opens the page it is about and marks it read. The feature also contains the audit that every create / update / delete action of the site reaches the right people (stored notification) or the actor (toast).

### Choices
| Decision | Options | Chosen | Why it wins / why the others lose |
|---|---|---|---|
| Two channels | one tool / stored + toasts | stored notifications for what is done to you, toasts for your own actions | Offline users need storage; the actor only needs instant feedback. |
| Stored content | sentence / type + data + actor | type + data + actor | Translation, anonymized names, price formats. |
| Chat rows | one per message / grouped | grouped upsert on `(userId, groupKey)` | Readable list, back to unread + `updatedAt` bumped. |
| Message count | stored / computed | computed from the chat's unread SQL (`chat/unread.ts`), batched | Never drifts; honours "deleted from my inbox". |
| Counter | poll / push + refetch | socket push patches the cache, reconnect refetches | Instant, no useless traffic. |
| Panel | page only / dialog / dropdown | dropdown (fixed full-width on phones) | Quick look without leaving the page. |
| Incoming notification | toast / counter only | counter only (design §8) | A busy chat would bury the screen in pop-ups. |

### How to build it (rebuild order)
1. No migration (`Notification` exists since T02).
2. Move the unread SQL from `chat/service.ts` into `backend/src/modules/chat/unread.ts` (export `unreadCounts`). `lib/notify.ts`: `notificationInclude`, `toNotificationDtos` (batch `count` for `NEW_MESSAGES`), `toNotificationDto(row, count?)`; the live push uses them too.
3. `backend/src/modules/notifications/{service,routes}.ts`; register `/notifications` in `backend/src/routes.ts`.
4. Tests: `backend/test/notifications.test.ts` (5 kinds per route), `backend/test/notifications-coverage.test.ts` (the audit).
5. Translations: top-level `notifications` object (one sentence per type, six plural forms for `NEW_MESSAGES` and `bellLabel`) in en / fr / ar.
6. Frontend `features/notifications/`: `notifications-api.ts`, `use-notifications.ts`, `use-notification-actions.ts`, `describe.ts`, `NotificationItem.tsx`, `NotificationBell.tsx`, `NotificationsPage.tsx`; the bell in `layout/Navbar.tsx`; the `/notifications` route in `router.tsx`; test `frontend/test/notifications.test.tsx`.
7. Toast audit: success toast for a photo upload (`listings.photos.added`), error toast when saving the language fails.
8. `e2e/notifications.spec.ts`.

### How to push it (team repo)
- Branch: `feat/f10-notifications`
- Suggested commits:
  1. `feat(notifications): list, unread count, mark read, read all, delete + coverage audit tests`
  2. `feat(notifications): bell with live counter, panel, /notifications page, translated sentences, toast audit`
  3. `test(e2e): notifications between two browsers`
  4. `docs(notifications): build guide, explanation, defense kit`
- PR → CI green → **Rebase and merge**.

### How to test it
- `make test` (backend: `notifications.test.ts`, `notifications-coverage.test.ts`; frontend: `notifications.test.tsx`); `make e2e` runs `e2e/notifications.spec.ts`.
- By hand, two browsers: B saves A's listing; A changes the price twice. B's counter goes up live, the panel shows both prices, clicking opens the listing, the second change brings the same row back to unread (still one row). Switch to Arabic: sentences and plurals change, the panel flips right-to-left.

### Defense notes
- Demo in under a minute: see "Demo: notifications (F10)" in `docs/defense/part2-aachata.md`.
- Likely questions: see `docs/defense/part2-aachata.md#f10`. Full explanation and the audit table: `docs/learn/part2/notifications.md`.

---

## F11 — Roles, admin users, audit log, account deletion

**Owner:** kbarkan · **Module(s):** Advanced permissions system (Major, 2) + delete account (standard user management) · **Priority:** P1 · **Depends on:** F01, F03, F05, F09, F10 (and T-rank: `lib/rank.ts`, `lib/audit.ts`)

### What it does
Staff open `/admin/users` (moderators and above): search by username prefix, filter by role and status, open a user. On the user page only the actions the viewer may do are shown (rank rule): moderators ban / unban, admins also edit (username, bio, remove photo), change role and delete (anonymize). Every staff action is written to the audit log (`/admin/audit`, admins and above) in the same transaction. Users can delete their own account from Settings → Profile (password, or username + 2FA code for 42 accounts); super admins cannot delete themselves through the app.

### Choices
| Decision | Options | Chosen | Why it wins / why the others lose |
|---|---|---|---|
| Permissions | table per role / ACL / ranks + one rule | ranks + `canActOn` / `canGrantRole` | Two numbers, one comparison, works for every future feature. |
| Where the rule is enforced | check then write / inside the conditional update | inside the update (`where role in below-mine`) | No window between check and write (ban vs promotion race). |
| Delete | hard delete / soft flag only / anonymize | anonymize, one function for both paths | Keeps other people's chats and ratings; wipes personal data. |
| Ban vs delete | one action / two | two | Ban is reversible and erases nothing. |
| Audit | after the action / same transaction | same transaction | A committed action always has its line; a rollback removes it. |
| Moderators and emails | show / hide | hidden (null) | Data minimisation; they only need usernames. |
| UI permissions | duplicate the rule / server `flags` | server `flags` | One source of truth; buttons are comfort, the server decides. |

### How to build it (rebuild order)
1. No migration. Error codes in `shared/src/errors.ts`; `shared/src/admin.ts` (strict schemas + DTO types), export from `index.ts`.
2. `backend/src/modules/listings/service.ts`: split `removeListing` into `removeListingInTransaction(tx, afterCommit, …)` (database part, reusable) + `deletePhotoFiles`.
3. `backend/src/lib/anonymize.ts`: `anonymizeUser(tx, afterCommit, userId, guard?)`.
4. `backend/src/modules/admin/{dto,service,routes}.ts`; `backend/src/modules/account/{service,routes}.ts`; register `/admin` and `/account` in `backend/src/routes.ts`.
5. Tests: `admin.test.ts` (routes + rank matrix + races), `admin-anonymize.test.ts`, `admin-socket.test.ts`, `account-delete.test.ts`.
6. Translations: `admin` and `account` objects, six error codes, `validation.WRONG_CONFIRMATION`, `layout.users` in en / fr / ar.
7. Frontend `features/admin/` (`admin-api.ts`, `StaffGuard.tsx`, `AdminUsersPage.tsx`, `AdminUserPage.tsx`, `UserDialogs.tsx`, `AdminAuditPage.tsx`, `AuditEntryRow.tsx`, `badges.tsx`, `use-staff-action.ts`, `admin-errors.ts`) and `features/account/` (`DeleteAccountSection.tsx`, `account-api.ts`); the three admin routes in `router.tsx`; the section in `SettingsProfilePage.tsx`; a "Users" link for moderators in `layout/UserMenu.tsx`. Test `frontend/test/admin.test.tsx`.
8. `e2e/admin.spec.ts`.

### How to push it (team repo)
- Branch: `feat/f11-admin`
- Suggested commits:
  1. `feat(admin): staff API, anonymize function, self-service account deletion`
  2. `feat(admin-ui): users list, user page with rank-rule actions, audit page, delete-my-account section`
  3. `test(e2e): self-service deletion and staff ban flow`
  4. `docs(admin): build guide, explanation, defense kit`
- PR → CI green → **Rebase and merge**.

### How to test it
- `make test` (backend `admin*.test.ts`, `account-delete.test.ts`; frontend `admin.test.tsx`); `make e2e` runs `e2e/admin.spec.ts` (the staff test needs `E2E_ADMIN_EMAIL` / `E2E_ADMIN_PASSWORD`, otherwise it is skipped).
- By hand: ban a user with two tabs open (both log out), unban, change a role (the user's bell shows it, their live session already has the new role), delete an account with listings and chats, then read the audit log.

### Defense notes
- Demo: "Demo: roles and admin (F11)" in `docs/defense/part1-kbarkan.md`. Likely questions: `docs/defense/part1-kbarkan.md#f11`. Full explanation: `docs/learn/part1/roles-and-admin.md`.

---

## F12 — Two-factor authentication: setup with QR, verification after every login, backup codes, admin reset

**Owner:** aachata · **Module(s):** Two-Factor Authentication (2FA) (Minor, 1) · **Priority:** P1 · **Depends on:** F01 (login, sessions), T04 (`lib/notify.ts`, `TWO_FACTOR_*` notification types), rank rule + `audit()` helper

### What it does
Any user (email or 42 account) can turn on TOTP 2FA in Settings → Security: scan a QR code (or type the key), confirm with a first code, receive 10 single-use backup codes (copy / download, shown once). From then on, every login is two steps: the password gives a **pending session** (5 minutes, not a login), `/login/2fa` asks for the 6-digit code or a backup code; 5 wrong codes cancel the attempt. A code cannot be used twice (replay protection). Turning 2FA off needs a current or backup code; new backup codes need a current code; an admin can reset a user's 2FA (notification + audit log).

### Choices
| Decision | Options | Chosen | Why it wins / why the others lose |
|---|---|---|---|
| Second factor | SMS / email / TOTP / WebAuthn | TOTP | Free, offline, standard; SMS and email need providers and are weaker; WebAuthn is a much bigger flow. |
| Implementation | library / by hand | by hand (`lib/totp.ts`, `lib/secret-box.ts`) | Project rule: no library does a whole module; TOTP is ~60 lines and testable with the RFC vectors. |
| QR | client library / server | `qrcode` on the server, SVG as a `data:` URL | It only draws; no secret handling in extra browser code; CSP already allows `img-src data:`. |
| Secret storage | plain / hashed / encrypted | AES-256-GCM, key in `.env`, `v1:iv:tag:data` | Must be read back at each login, so not hashed; tamper-evident. |
| Backup codes | stored clear / hashed | SHA-256 hashes, 8 chars, no ambiguous characters | Only compared, never read back. Generated by the server (hashes), browser gives Copy + Download. |
| Login | code with the password / pending session | pending session | The server can count attempts and expire the step. |
| Replay | none / store code / store step | `twoFactorLastStep` + conditional `updateMany` | Atomic, blocks the ±1 neighbours too. |
| Failed-code limits | per session / per user | both (5 per pending session, 5/min per user) | Many pending sessions cannot multiply the guesses. |

### How to build it (rebuild order)
1. No migration (`User.twoFactor*`, `BackupCode`, `Session.twoFactorPending/failedTwoFactorAttempts` exist since T02). `npm i -E -w backend qrcode` and `-D @types/qrcode`; one line in `LIBRARIES.md`.
2. `backend/src/lib/totp.ts` (base32, HOTP, TOTP, `verify` returning the matching step, `otpauthUrl`) and `lib/secret-box.ts`. Tests first: `backend/test/totp.test.ts` with the RFC 4226 / 6238 vectors.
3. `shared/src/two-factor.ts` (schemas, DTOs, constants) + error codes in `shared/src/errors.ts`.
4. `backend/src/modules/two-factor/{limits,service,routes}.ts`; mount `/two-factor` and `/admin/users/:id/two-factor` in `backend/src/routes.ts` (before the admin module's router).
5. `modules/auth/service.ts`: `login()` returns the pending result for 2FA accounts (no `NEW_LOGIN`); `modules/auth/routes.ts`: pending cookie, `POST /api/auth/two-factor`, `dropCurrentSession` also removes a pending session.
6. Tests: `backend/test/two-factor.test.ts` (every route; pending is not a login; new token; 5 attempts; 5 minutes; replay with two simultaneous requests; backup code once; rank matrix; notifications; garbage).
7. Translations: `twoFactor.*`, `errors.INVALID_TWO_FACTOR_CODE` etc., `validation.INVALID_CODE` in en / fr / ar (plural forms for "attempts left" and "codes left").
8. Frontend `features/two-factor/`: `api.ts`, `CodeEntry.tsx`, `TwoFactorLoginPage.tsx` (route `/login/2fa`), `TwoFactorSection.tsx`, `BackupCodesPanel.tsx`, `backup-codes.ts`; `LoginPage.tsx` redirects on `twoFactorRequired`; section added to `SecurityPage.tsx`; test `frontend/test/two-factor.test.tsx`.
9. `e2e/two-factor.spec.ts`.

### How to push it (team repo)
- Branch: `feat/f12-two-factor`
- Suggested commits:
  1. `feat(two-factor): hand-written TOTP, AES-GCM secret box, setup/enable/login/disable/regenerate/admin reset`
  2. `feat(two-factor): login step page, security page section, backup codes download, en/fr/ar`
  3. `test(e2e): two-factor flow`
  4. `docs(two-factor): build guide, explanation, defense kit`
- PR → CI green → **Rebase and merge**.

### How to test it
- `make test` (backend `totp.test.ts`, `two-factor.test.ts`; frontend `two-factor.test.tsx`); `make e2e` runs `e2e/two-factor.spec.ts` (it computes the TOTP itself with `node:crypto`).
- By hand with a phone: Settings → Security → turn on, scan, confirm, download the codes. Log out, log in: the password leads to `/login/2fa`; a wrong code shows the attempts left; the right code logs in. Log in again using a backup code. Turn 2FA off. Try the same code twice in a row: the second is refused.

### Defense notes
- Demo in under a minute: see "Demo: two-factor authentication (F12)" in `docs/defense/part2-aachata.md`.
- Likely questions: see `docs/defense/part2-aachata.md#f12`. Full explanation: `docs/learn/part2/two-factor.md`.

---

## F13 — 42 OAuth: authorization-code flow by hand, state cookie, 5 s timeout, 503 page, username suffixes, 2FA after 42

**Owner:** kbarkan · **Module(s):** Remote authentication with OAuth 2.0 (Minor, 1) · **Priority:** P1 · **Depends on:** F01 (sessions, NEW_LOGIN), F12 (`startPendingTwoFactor`), F11 (anonymization wipes the 42 link)

### What it does
"Log in with 42" on `/login` and `/signup`. The browser goes to 42, the person accepts, 42 sends the browser back to `/api/auth/42/callback`; we trade the one-time code for a token, ask 42 who it is (id + login only), find or create the jotia account, and log in (through the 2FA step when the account has 2FA). When the server has no 42 credentials the button is disabled with an explanation. When 42 is slow or broken, the visitor gets a translated "42 login unavailable" page (the HTTP status is 503).

### Choices
| Decision | Options | Chosen | Why it wins / why the others lose |
|---|---|---|---|
| Flow | implicit / authorization code | authorization code | The token never passes through the browser; the secret stays on the server. Implicit is deprecated. |
| Implementation | passport / any OAuth library / by hand | by hand (`fetch`, two calls) | Subject rule in CLAUDE.md: no library does a whole module. It is about 60 lines. |
| CSRF protection | `state` in DB / signed cookie / plain cookie | random `state` in a short-lived httpOnly cookie | No table to clean; the browser that started the flow must be the one that finishes it. Compared in constant time. |
| Cookie SameSite | Strict / Lax | Lax | The callback is a top-level GET coming from 42: Strict would not send the cookie. |
| Account matching | by email / by 42 id | by 42 id, never by email | 42 accounts have no email in jotia; email accounts and 42 accounts are never linked (no takeover by claiming an email). |
| 42 failure | error JSON / redirect / 503 | 503 + tiny HTML that moves on to a translated SPA page | Evaluators see a real 503; users see a translated page (`meta refresh`, allowed by our CSP). |
| Username | 42 login as is / suffix | login if valid + free, else `login_2`, `login_3`... (or a derived valid base) | Unique race handled by retrying on the database unique error. |
| Token | store / forget | forget | We only need identity once. |

### How to build it (rebuild order)
1. No migration (`User.fortyTwoId`, `authProvider` exist since T02). `FORTY_TWO_API_URL` (optional, default `https://api.intra.42.fr`) in `lib/config.ts` so tests can point to a fake 42.
2. `shared/src/oauth42.ts` (query schemas, 42 answer schemas, cookie schema) + codes `OAUTH_STATE_INVALID`, `OAUTH_DENIED`, `FORTY_TWO_UNAVAILABLE`.
3. `modules/auth/service.ts`: extract `finishLogin(user, ctx, { isNewAccount })` (pending 2FA session, or new session + NEW_LOGIN) and make `login()` use it; export `dropCurrentSession` from `auth/routes.ts`.
4. `modules/oauth42/fortyTwoClient.ts` (the two calls, 5 s timeout), `service.ts` (start, callback, username rules), `routes.ts`; mount `/auth/42` BEFORE `/auth` in `backend/src/routes.ts`.
5. `app.ts`: the request log never prints the callback query (it holds the code and the state).
6. Tests: `backend/test/helpers/fake-42.ts` (a `node:http` server on port 0), `backend/test/oauth42.test.ts`.
7. Translations `oauth42.*`, `errors.OAUTH_*`, `pages.login42Unavailable` in en / fr / ar.
8. Frontend `features/oauth42/` (`FortyTwoButton`, `FortyTwoUnavailablePage`), button added to `LoginPage` / `SignupPage`, `?error=` display on the login page, route `/login/42-unavailable`; test `frontend/test/oauth42.test.tsx`.
9. `e2e/oauth42.spec.ts`.

### How to push it (team repo)
- Branch: `feat/f13-oauth42`
- Suggested commits:
  1. `feat(oauth42): 42 login by hand (state cookie, 5 s timeout, 503 page, username suffixes, 2FA)`
  2. `feat(oauth42): login/signup 42 button, unavailable page, error messages (en/fr/ar), tests`
  3. `docs(oauth42): build guide, explanation, defense kit`
- PR → CI green → **Rebase and merge**.

### How to test it
- `make test` (backend `oauth42.test.ts`, frontend `oauth42.test.tsx`); `make e2e` runs `e2e/oauth42.spec.ts` (no real credentials: it checks the disabled button and the 503 page).
- By hand with a real 42 account: register the app (see `LAUNCH.md`), put UID and SECRET in `.env`, `make`, click "Log in with 42". Try Cancel on 42 (message on the login page), log in twice (second time: a "new login" notification), turn on 2FA and log in again.

### Defense notes
- Demo: "Demo: 42 login (F13)" in `docs/defense/part1-kbarkan.md`. Likely questions: `docs/defense/part1-kbarkan.md#f13`. Full explanation: `docs/learn/part1/oauth42.md`.

---

## F14 — Reports, moderation queue, moderator removal

**Owner:** kraoui · **Module(s):** Advanced permissions system (Major, 2), with F11 · **Priority:** P1 · **Depends on:** F05, F09, F10, F11 (and `lib/rank.ts`, `lib/audit.ts`)

### What it does
Any logged-in user can report a listing or a user (scam, forbidden item, offensive, other) from a flag button on the listing page and the public profile. Moderators and above open `/mod/reports`: tabs Open / Resolved / Dismissed, filter listings / users, oldest open first. For each report they can remove the listing (any state, with a reason; one removal also resolves every open report on that listing), ban the user (F11's ban), resolve or dismiss with a note. The reporter is only told "handled". Staff also get "Remove (moderator)" on a listing page.

### Choices
| Decision | Options | Chosen | Why it wins / why the others lose |
|---|---|---|---|
| Report storage | two tables / one table + CHECK | one table, exactly one target (CHECK) | One queue and one set of routes. |
| Queue order | newest / oldest first | oldest open first | The oldest waits longest. |
| Reporter feedback | outcome / "handled" | "handled" only | Privacy of the reported person. |
| Removal | seller rules / any state | any state incl. SOLD, reason required | A sold listing can still be a scam; rating stays. |
| Rank rule | check first / inside update | inside the conditional update, on the seller | No race with a promotion. |
| Duplicates | unique index / look then insert | look then insert, no migration | Design 02 §9 accepts a rare double. |
| Auto-hide after N reports | yes / no | no | Abusable by fake accounts. |

### How to build it (rebuild order)
1. No migration (`Report` and its CHECK exist since T-schema). `shared/src/reports.ts` (strict schemas + DTOs), three error codes in `errors.ts`, export from `index.ts`.
2. `listings/service.ts`: `removeListingAsModerator` (conditional update with the rank rule on the seller, reason, notifications, audit, optional `inTransaction` hook, files deleted after commit).
3. `modules/reports/{service,routes}.ts` (create, rate limit) and `modules/moderation/{dto,service,routes}.ts` (queue, resolve / dismiss, remove); register `/reports` and `/mod` in `routes.ts`.
4. Tests: `reports.test.ts`, `moderation.test.ts`.
5. Translations: `reports` and `moderation` objects + three error codes in en / fr / ar.
6. Frontend: `features/reports/` (button + dialog), `features/moderation/` (page, card, dialogs, api); small additions to `ListingDetailPage.tsx` and `PublicProfilePage.tsx`; route `/mod/reports` in `router.tsx`. Test `frontend/test/moderation.test.tsx`.
7. `e2e/moderation.spec.ts`.

### How to push it (team repo)
- Branch: `feat/f14-moderation`
- Suggested commits:
  1. `feat(moderation): reports, moderation queue and moderator listing removal (backend)`
  2. `feat(moderation): report dialog, moderation queue page and moderator remove action`
  3. `test(e2e): report a listing, remove it from the queue`
  4. `docs(moderation): build guide, explanation, defense kit`
- PR → CI green → **Rebase and merge**.

### How to test it
- `make test` (backend `reports.test.ts`, `moderation.test.ts`; frontend `moderation.test.tsx`); `make e2e` runs `e2e/moderation.spec.ts` (needs `E2E_ADMIN_EMAIL` / `E2E_ADMIN_PASSWORD`, otherwise skipped).
- By hand: report a listing with two accounts, see the staff bell, open `/mod/reports`, remove the listing, check the seller's bell (with the reason), the reporter's bell ("handled"), and the 404 for a guest.

### Defense notes
- Demo: "Demo: reports and moderation (F14)" in `docs/defense/part3-kraoui.md`. Full explanation: `docs/learn/part3/reports-and-moderation.md`.

---

## F15 — Languages + RTL audit: three checks, `Intl` everywhere, user content that aligns itself

**Owner:** kraoui · **Module(s):** Multiple languages (Minor) + Right-to-left support (Minor) · **Priority:** P2 (languages) / P3 (RTL) · **Depends on:** T05, F02 and every feature that shows text

### What it does
Nothing new appears on screen: this is the quality pass that makes the promise true. Every sentence, error, notification, fixed list, date, price and number follows the current language (English, French, Arabic); Arabic flips the whole layout. A user's own words (titles, descriptions, bios, messages, comments) are never translated and are displayed in their own direction. Three scripts now stop anyone from breaking the promise.

### Choices
| Decision | Options | Chosen | Why it wins / why the others lose |
|---|---|---|---|
| Translation files | i18next + JSON / ICU MessageFormat / server-rendered text | i18next + one JSON per language | Already in the stack, one `t()` call, plural rules for Arabic's 6 forms built in. ICU is heavier to read; server text would put sentences in the API (forbidden: the server sends codes). |
| Proving nothing is untranslated | review by eye / three scripts in `make check` | `check-i18n`, `check-hardcoded-text`, `check-logical-css` | A human forgets; CI does not. |
| Finding hard-coded text | regex on source / TypeScript parser | TypeScript parser (`typescript` is already a dev dependency) | It sees real JSX nodes, so a `>` in a string or an arrow function cannot fool it. No new library. |
| Reading the shared lists in `check-i18n` | build `shared/` first / `tsx` / read the `.ts` as text | Read as text with tiny functions (`scripts/lib/i18n-checks.mjs`) | The check runs in 100 ms with `node`, no build step, and the functions are unit-tested. |
| Mirroring | `[dir=rtl]` overrides / separate RTL stylesheet / logical classes | Logical classes (`ms-`, `pe-`, `start-`, `rounded-s-`) + `rtl:` only for direction icons | One stylesheet, the browser does the flip, the check forbids `ml-`, `pr-`, `left-`… |
| User content direction | force the page direction / `dir="auto"` | `dir="auto"` on every element that shows or edits user text | An Arabic title on an English page aligns right and reads right; a French message in an Arabic chat aligns left. The browser looks at the first strong letter. |
| User content inside a sentence | nothing / `<bdi>` / Unicode isolates | `isolate()` (FSI…PDI characters) in translated strings, `<bdi>` in JSX | The title stays in one piece, so the quotes and the full stop around it do not jump to the wrong side. Added only when needed, so plain English stays plain. |
| Dates, prices, numbers | hand-made strings / `Intl` | `Intl` through `lib/format.ts` only, with the current language | Month names, separators, units and digit shapes come from the browser. `en-GB`, `fr-FR`, `ar-MA` (Western digits). |
| Which language wins after login | browser / profile | profile (applied once per account when the user loads) | The user chose it on purpose; a reload or a return from 42 must not undo it. |

### How to build it (rebuild order)
1. `lib/format.ts`: one `localeOf(language)`, then `formatPrice`, `formatNumber`, `formatDate`, `formatDay`, `formatDateTime`, `timeAgo`, `formatMessageTime`, `formatFileSize`, `isolate`. Replace every `toLocaleString`, `new Intl.DateTimeFormat(i18n.language…)` and hand-made "MB" in components.
2. `dir="auto"` on user content: `Textarea` (default), titles, descriptions, bios, messages, report comments, ban reasons.
3. `scripts/lib/hardcoded-text.mjs` + `scripts/check-hardcoded-text.mjs` (JSX text, `{'text'}` children, `aria-label` / `title` / `alt` / `placeholder` / `label`; exceptions marked `i18n-ignore: reason`).
4. `scripts/lib/i18n-checks.mjs` + extend `scripts/check-i18n.mjs`: every `ERROR_CODES`, notification type, category, city, condition, status, role, report reason, validation code, chat read-only reason and audit action has its key in all three files.
5. Add the missing keys (found: `validation.EXACTLY_ONE_TARGET`), fix terms in `fr.json` / `ar.json`.
6. `AppShell`: apply the profile language once per account. 42's 503 page has no words.
7. Add the new script to `scripts/check.sh` step 3 (CI runs `make check`).
8. Tests: `frontend/test/rtl-i18n.test.tsx`.

### How to push it (team repo)
- Branch: `feat/f15-i18n-rtl`
- Suggested commits: `feat(i18n): hard-coded text check and server-value translation check`, `fix(i18n): Intl helpers for dates and file sizes`, `fix(rtl): dir=auto for user content and bidi isolates`, `test(i18n): format helpers, mirrored icons, check scripts`, `docs(i18n): build guide, explanation, defense kit`.
- PR → CI green → **Rebase and merge**.

### How to test it
- `node scripts/check-i18n.mjs`, `node scripts/check-hardcoded-text.mjs`, `node scripts/check-logical-css.mjs` (all run by `make check`).
- `make test` (frontend: `rtl-i18n.test.tsx`).
- By eye: `make dev`, switch to Arabic, visit home, search, a listing, messages, the bell, settings. Menus open toward the inside of the page, the send plane points left, pagination arrows point toward the reading direction, your own chat bubbles sit at the end side.

### Defense notes
- Demo in under a minute: switch to Arabic on five pages (home, search, listing, messages, bell panel); create a listing titled in Arabic while the site is in English.
- Likely questions: see `docs/defense/part3-kraoui.md#f15`.

---

## F16 — Seller ratings: 1–5 stars from the recorded buyer, once per sale

**Owner:** kbarkan · **Module(s):** part of the user-interaction story (no module of its own) · **Priority:** P3 · **Depends on:** F05 (sold + buyer), F10 (notifications), F14 (moderator removal)

### What it does
After a listing is sold to a person who chatted about it, that buyer opens the listing and sees "Rate the seller": 1–5 stars and an optional comment of 500 characters at most. It can be done once. The seller is notified; the seller's public profile shows the average ("4.3 / 5 (12 ratings)") and the list of ratings (stars, comment, who, which item, when). "Sold outside jotia" has no buyer, so nobody can rate it.

### Choices
| Decision | Options | Chosen | Why it wins / why the others lose |
|---|---|---|---|
| Who can rate | anybody / anybody who chatted / the recorded buyer | The recorded buyer only (`Listing.buyerId`) | The seller chose the buyer when marking it sold, so a rating always matches a real sale. "Anybody who chatted" would let a rival leave 1 star. |
| How often | many / once per listing | Once: `Rating.listingId` is UNIQUE | The database itself refuses a second row, even when two requests arrive together (P2002 → 409 `ALREADY_RATED`). |
| Does it depend on the listing's status now | must be SOLD / only `soldAt` + `buyerId` | `soldAt` set and `buyerId` = me, any status | The rating is about the sale. A moderator removing the listing later must not cancel the buyer's right (design §9). |
| Errors | one code / one per reason | 404 (cannot see it) · 409 `CANNOT_RATE` (not sold / no jotia buyer) · 403 `NOT_THE_BUYER` · 409 `ALREADY_RATED` | The buyer's screen can say exactly what is wrong; strangers learn nothing (404). |
| Edit / delete a rating | allow / refuse | Refuse (v1) | A rating is history; editing needs rules (time window, notifications). Listed in "How to change it". |
| The average | stored counter / computed on read | Computed on read: one `aggregate` (`_avg`, `_count`) on `sellerId` | Always right; no counter to keep in sync when an account is anonymized. An index on `sellerId` makes it cheap. |
| Deleted seller | refuse / allow | Allow, no notification | The rating is history of the sale; nobody can read a notification of an anonymized account. |

### How to build it (rebuild order)
1. `shared/src/ratings.ts`: `createRatingSchema` (strict; `stars` int 1–5; `comment` trimmed ≤ 500, empty → `null`), `RatingDto`, `ProfileRatingDto`; add `CANNOT_RATE`, `NOT_THE_BUYER`, `ALREADY_RATED` to `errors.ts`; add `canRate` / `myRating` to `ListingDetailDto`.
2. `backend/src/modules/ratings/service.ts`: `createRating` (one transaction: read listing → 404 / 409 / 403 / 409 → insert → `notify` RATING_RECEIVED; `catch` P2002 outside the transaction), `ratingStateFor`, `ratingSummary`, `listRatings`.
3. `dto.ts` (mapping functions: no `raterId` / `sellerId` leak; a deleted rater has no name), `routes.ts` (two tiny routers mounted before `/users` and `/listings` in `routes.ts`).
4. `listings/service.ts` `getListing`: the recorded buyer may also open their SOLD listing; `users/service.ts`: fill the profile `rating` with `ratingSummary`.
5. Frontend: `components/ui/StarRating.tsx` (display with one `aria-label`, input = radio group), `features/ratings/{RateSeller,RatingSummary,RatingsList}.tsx`, plug them into `ListingDetailPage` and `PublicProfilePage`; `ratings.*` keys in en / fr / ar (six plural forms for Arabic).
6. Tests: `backend/test/ratings.test.ts`, `frontend/test/ratings.test.tsx`, `e2e/ratings.spec.ts`.

### How to push it (team repo)
- Branch: `feat/f16-ratings`
- Suggested commits: `feat(ratings): rate the seller of a sold listing, public ratings list, profile average`, `feat(ratings): star rating component, rate form for the buyer, ratings on the profile`, `test(ratings): e2e spec`, `docs(ratings): build guide, explanation, defense kit`.

### Definition of done for F16
- [x] 5 kinds of tests (normal, garbage, 401, wrong person, concurrency) · [x] en / fr / ar · [x] logical CSS · [x] keyboard-usable stars · [x] explanation + defense entries

---

## F17 — Backups (DB + uploads, keep 7), `make backup` / `make restore`, `/status` page

**Owner:** hnemmass · **Module(s):** the subject's Minor "health check + backups" · **Priority:** P3 · **Depends on:** T01

### What it does
Every 24 hours a small container makes ONE archive with the whole database and all uploaded files into the host folder `./backups`, and keeps the newest 7. `make backup` makes one now; `make restore` puts everything back (photos included), even on a brand new empty stack. The public page `/status` shows backend, database, live connections and the time of the last successful backup. The README has the step-by-step disaster-recovery procedure.

### Choices
| Decision | Options | Chosen | Why it wins / why the others lose |
|---|---|---|---|
| Database dump | plain SQL / custom format / WAL archiving (PITR) | `pg_dump --format=custom` | Compressed, restorable with `pg_restore`, one transaction; WAL/PITR is much heavier to run and explain |
| Archive | two files / one archive | one `.tar.gz` (`db.dump` + `uploads/`) | A photo path in the database must match a file: one name = one consistent moment |
| Where | Docker volume / host folder `./backups` | host folder | `make fclean` removes volumes; the demo "erase, then restore" needs the backups to survive |
| Scheduler | host cron / cron in a container / sleep loop | `sh` loop in a `postgres:18.7-trixie` container | No new image, same on every machine, 15 lines to explain |
| Keep | 7 / more | 7 (`BACKUP_KEEP`) | Matches the privacy policy (deleted data leaves backups within 7 days) |
| Status | Grafana only / `/api/status` + page | endpoint + page | Public, simple; Grafana needs a login |
| File owner | root / host user | host user (`BACKUP_UID`/`BACKUP_GID` from `id`) | You can read, copy and delete archives without sudo; mode 600 |

### How to build it (rebuild order)
1. `infra/backup/backup-once.sh`: `pg_dump` → `tar` (temp folder) → `mv` to the final name (atomic) → delete old → write `last-success.json` (only now).
2. `infra/backup/backup-loop.sh`: wait for the database, `backup-once.sh`, `sleep`, repeat. A failure is logged, never fatal.
3. `docker-compose.yml`: service `backup` (uploads `:ro`, `./backups` rw, healthcheck "can I write?"); the backend mounts `./backups` `:ro` for the status file.
4. `scripts/backup.sh`, `scripts/restore.sh`; Makefile (`FILE=`, `fclean-all`, `mkdir -p backups`, uid/gid).
5. `shared/src/status.ts` (`StatusDto`), `backend/src/modules/status/` (`SELECT 1` with a 2 s limit, tolerant file reader, 60/min/IP), route `/api/status`, config `BACKUP_STATUS_FILE`.
6. Frontend `features/status/StatusPage.tsx` (refetch every 30 s, icon + word, warning after 2 days), router and footer link.
7. Translations (`status.*`, `legal.privacy` backup sentence), README "Disaster recovery".

### How to push it (team repo)
- Branch: `feat/f17-backups`
- Suggested commits: `feat(backup): backup container and scripts` · `feat(status): /api/status and status page` · `docs(backup): disaster recovery, build guide, explanation, defense`.
- PR → CI green → **Rebase and merge**.

### How to test it
- `make test` (backend `status.test.ts`: shape, missing / garbage file, database down, no leak; frontend `status.test.tsx`).
- Static: `sh -n infra/backup/*.sh scripts/backup.sh scripts/restore.sh`, `docker compose --env-file .env.example config -q`.
- On the running stack (integrator), exact steps:
  1. `make`, wait ~10 s; `ls backups/` shows `jotia-*.tar.gz` and `last-success.json` (the first backup runs at start).
  2. Create a listing with a photo and a chat message with an attachment; `make backup`: a new archive appears; note its name (`ls backups/`).
  3. `tar -tzf backups/<that archive>` shows `db.dump` and `uploads/...`.
  4. `make fclean && make` (data erased, `./backups` kept): the site is empty. The new backup container sees a recent archive and does not back up the empty site (the first backup at start-up only happens when none is younger than 24 h).
  5. `make restore` (newest archive; or `make restore FILE=<name>`; type `RESTORE`): the listing, its photos and the chat attachment are back.
  6. Open `https://localhost:8443/status`: all "Working", last backup shown. `curl -sk https://localhost:8443/api/status` returns only 4 fields.
  7. Failure test: `docker compose stop postgres`, reload `/status`: database "Not working" and the page still loads; `docker compose start postgres`.

### Defense notes
- Demo in under a minute: erase → restore (script in `docs/defense/part4-hnemmass.md`).
- Likely questions: see `docs/defense/part4-hnemmass.md`, section F17.

---

## F18 — Demo dataset: `make demo` through the services, placeholder photos until real ones exist

**Owner:** hnemmass · **Module(s):** none (it makes every other module demonstrable) · **Priority:** P3 · **Depends on:** all features

### What it does
One command, `make demo`, fills an **empty** marketplace with a month of believable activity in about 6 seconds: 9 accounts (5 users, a moderator, an admin, a banned user, a deleted user), 40 listings in all 14 categories, 5 conditions and 15 cities, texts mixed in Arabic, French and English, 66 photos, 14 conversations (a photo, a PDF, read-only chats, unread messages), friendships, a block, favorites, ratings, reports (2 open), audit entries and about 150 notifications. On a database that already holds data it refuses with a clear message.

### Choices
| Decision | Options | Chosen | Why it wins / why the others lose |
|---|---|---|---|
| How data is created | SQL dump / raw inserts / Faker / the services | The services | Every rule applies, notifications and audit lines appear by themselves, files go through the real pipeline; a dump drifts from the code and fakes the side effects. |
| When | at every start / on demand on any DB / on demand on an empty DB | On demand, empty DB only | Demo data must never mix with real data; also no clash handling. |
| Super admins | create demo ones / reuse `.env` ones | Reuse (loaded by role) | The demo never needs or prints their password. |
| Photos | commit images / generate / real only | Generate until real ones exist; real ones used in turn when present | Works today, no repository weight, same pipeline either way. |
| Dates | all "now" / fake on insert / shift afterwards | Shift afterwards with one monotonic mapping per scene | Services stamp "now"; the mapping keeps every order consistent (message after conversation, rating after sale). |
| Photo folder in Docker | copy at build / bind mount | Read-only bind mount `./infra/demo/photos:/app/demo-photos` | The team adds photos and re-runs without rebuilding. |

### How to build it (rebuild order)
1. `backend/prisma/demo/accounts.ts`: the 9 accounts + the demo password (names without admin / moderator / jotia / support / staff).
2. `listings.ts` (40 specs, scene `group` 1-4), `chats.ts` (conversation scripts).
3. `images.ts`: real photos from `DEMO_PHOTOS_DIR`, else `sharp` placeholders from a small SVG; a hand-written valid PDF.
4. `clock.ts`: `mark(daysAgo)` per scene and `applyTimeline()`.
5. `build.ts`: `assertEmptyDatabase()`, then the scenes in chronological order, only calling services (`signup`, `changeRole`, `createListing`, `addPhoto`, `startConversation`, `sendMessage`, `sendAttachment`, `sellListing`, `createRating`, `createReport`, `removeListing` (moderator), `banUser`, `deleteOwnAccount`...).
6. `backend/prisma/demo.ts` (wrapper that prints counts and accounts), `scripts/demo.sh`, the `DEMO_PHOTOS_DIR` env + read-only mount in `docker-compose.yml`, `infra/demo/photos/README.md`.
7. Test: `backend/test/demo.test.ts`.

### How to push it (team repo)
- Branch: `feat/f18-demo`
- Suggested commits: `feat(demo): demo dataset built through the services`, `feat(demo): make demo script, photo folder mount`, `test(demo): counts, statuses, search normalization, read-only chat`, `docs(demo): build guide, explanation, defense kit, README accounts`.

### How to test it
1. `make fclean && make`, then `make demo`: the counts and the account table are printed; the second `make demo` refuses ("make demo only runs on an empty database").
2. Log in as `salma` (password `demo-jotia-2026!`, email `salma@demo.ma`): Arabic interface, notifications (price drop), a conversation read-only, a purchase to rate.
3. Search `telephone` (finds "Téléphone Samsung..."), `اريكه` (finds "أريكة"), `كتاب` (finds the one with short vowels).
4. Log in as `nadia`: 2 open reports; as `hamza`: audit log; as `rachid_promo`: the "account banned" message.
5. `make test`: `backend/test/demo.test.ts` runs the whole build against the test database.

### Definition of done for F18
- [x] Through the services, empty DB only, second run refused · [x] all statuses, categories, conditions · [x] read-only chats, attachments on disk · [x] search normalization shown · [x] dates over four weeks, order kept · [x] README accounts + photo folder README · [x] explanation + defense entries

---

## F19 — Additional browsers: the E2E suite in Chrome, Firefox and Edge

**Owner:** kraoui · **Module(s):** Support for additional browsers (Minor, 1) · **Priority:** P3 · **Depends on:** all E2E specs (F01–F16)

### What it does
The same end-to-end suite runs in Chrome, Firefox and Edge. Any console error or warning fails a test in any of them. The README has a "Browser support" section with versions, how to run and the limits.

### Choices
| Decision | Options | Chosen | Why it wins / why the others lose |
|---|---|---|---|
| How to test several browsers | BrowserStack / Selenium grid / Playwright projects | Playwright projects | Same specs, same fixtures, no account, no extra service; a grid is paid or heavy to run |
| Which browsers | Chrome+Firefox+Edge / +Safari | Chrome, Firefox, Edge | Three engines' families we can run on Linux CI: Blink (Chrome, Edge) and Gecko (Firefox). WebKit would be a 4th project later |
| Default `make e2e` | all browsers / Chrome only | Chrome only; `make e2e-all` for all | Fast daily loop; all three at checkpoints and the end (design 02 §6) |
| Edge missing | fail / skip with a message | Warn clearly and run Chrome + Firefox | Edge needs root to install on Linux; the failure must not be mysterious |
| Console guard | one filter per browser / one guard | One guard, opt-in `allowedHttpErrors` | Chrome/Edge log failed fetches, Firefox does not; nothing is hidden for Firefox, so no special filter |

### How to build it (rebuild order)
1. `playwright.config.ts`: add projects `firefox` (`devices['Desktop Firefox']`) and `edge` (`devices['Desktop Edge']`, `channel: 'msedge'`).
2. `scripts/e2e.sh`: `--all` flag, Edge detection, install of the needed browsers; `Makefile`: `e2e-all`.
3. Review `e2e/fixtures.ts` and specs for Chrome-only assumptions (clipboard reads, permissions): none are needed, nothing reads the clipboard.
4. Fix the app where a browser differs: the backup-codes download revokes its Blob URL after 10 s instead of immediately (Firefox reads the Blob asynchronously).
5. CI: `npx playwright install --with-deps chromium firefox msedge`, then `make e2e-all`.
6. README "Browser support".

### How to push it (team repo)
- Branch: `feat/f19-browsers`
- Suggested commits: `test(e2e): firefox and edge projects, make e2e-all`, `fix(two-factor): release the backup-codes blob later (firefox)`, `ci: run e2e in three browsers`, `docs(browsers): README section, build guide, explanation, defense kit`.
- PR, CI green, **Rebase and merge**.

### How to test it
- `make e2e-all` (or `sh scripts/e2e.sh --project=firefox`).
- You should see every spec passing three times (chromium, firefox, edge).

### Defense notes
- Demo in under a minute: run one spec in Firefox and Edge headed (`npx playwright test e2e/auth.spec.ts --project=firefox --headed`).
- Likely questions: see `docs/defense/part3-kraoui.md#f19`.

---

## F20 — Final checks and the team-repo workflow

**Owner:** the whole team · **Module(s):** none (it proves every module works together) · **Priority:** P0 · **Depends on:** everything

### What it does
Closes the project: the README, the defense kit and this guide are complete, and one full verification run shows that a fresh clone starts with one command, passes every check and every end-to-end test.

### How to run the full verification
1. Fresh clone, then `make env` (paste the 42 credentials into `.env` if you have them) and `make`: https://localhost:8443 answers, `/status` shows "Working".
2. `make check`: gitleaks, ESLint, Prettier, TypeScript, i18n keys, hard-coded text, logical CSS, Prisma validate + migrations + drift, unit + integration tests, `docker compose build`. Must exit 0.
3. `make e2e` (Chrome, fast) then `make e2e-all` (Chrome + Firefox + Edge; install them first with `npx playwright install chromium firefox msedge`). Every test fails on any console error or warning.
4. `make fclean && make && make demo`, then walk through the demo order in `docs/defense/README.md`.
5. `make backup`, `make fclean`, `make`, `make restore`: the data comes back (see the Disaster recovery section of `README.md`).

### The team-repo workflow (every feature of this guide)
- `git switch -c feat/<id>-<name>` from an up-to-date `main`; small, meaningful commits (`feat(...)`, `test(...)`, `docs(...)`).
- Open a pull request; `.github/workflows/ci.yml` runs the same steps as `make check` plus the E2E suite; fix until green.
- Merge with **Rebase and merge** (never squash, never a direct commit on `main`): the evaluator reads the history and each member's commits must stay visible.
- Update `PROGRESS.md` (the board) and the README section of your part ("Individual Contributions") after rebuilding it.

### Before the evaluation
- Proofread `fr.json` and `ar.json` with native speakers; add real photos to `infra/demo/photos/`; register the 42 app.
- Check the module names and points in the README "Modules" table against the subject v21.2 PDF.
- Read your part's defense file (`docs/defense/part*.md`) and rehearse its demo script once.
