# jotia — design details (A3 → A6)

Continues `02-technical-design.md` and `01-product-design.md`. Overridden where `04-final-decisions.md` says so.

## A3. Account details

### Signup
- **Username:** 3–20 chars, lowercase letters, digits, `_` `.` `-`, starts with a letter. Refused if it **contains** `admin`, `moderator`, `jotia`, `support`, `staff`, or starts with `deleted-`.
- **Email:** valid, ≤ 254, stored lowercase + trimmed.
- **Password (team decision):** at least **8 characters** and at least **one special character** (anything that is not a letter or digit, any language). May contain the username. Technical maximum **72 bytes** (bcrypt ignores what comes after). Rules live in `shared/` (form warns while typing, server checks again).
- bcrypt cost 12 (native `bcrypt` package).
- Login error always "email or password incorrect". Unknown email still runs a bcrypt compare against a dummy hash (same response time). Signup says "email already used" (accepted tradeoff without email verification; in Q&A). Banned account with correct password → "account banned" + reason.
- Signup logs the user in; language taken from the current UI language.

### Sessions
- **Sliding 7 days, absolute maximum 30 days** (expiry extended together with `lastActiveAt`, at most every 5 min; the 30-day limit is computed from `createdAt`).
- New session token at every login and again when 2FA succeeds (no session fixation). Password change → all other sessions deleted, current one renewed.
- Logout deletes the session, clears the cookie, closes that session's live connections.
- Settings → Security: list of sessions (short browser text, last active), "log out" each, "log out all others".
- **Live connections:** the server checks all open connections every 5 minutes (one query) and closes those whose session is no longer valid; logout / ban / deletion close them immediately.

### Rate limits (all values are `.env` settings; tests use their own values)
- Login: 5 failures/min per **account + IP pair** (attacker blocked, real user from another IP not locked out), 30/min per account, loose per IP.
- Signup loose per IP; uploads and messages (30/min) per user; public API 60/min per key.

### Re-confirmation of sensitive actions
| Action | Email account | 42 account |
|---|---|---|
| Change password | current password | — |
| Change email | current password | — |
| Delete account | password | type username + 2FA code if 2FA is on |
| Turn off 2FA | current code or backup code | same |
| New backup codes | current 2FA code | same |
- API key creation: no re-confirmation, security notification instead.
- Accepted (Q&A): a 42 account without 2FA can be deleted by typing the username; settings recommend enabling 2FA.

### 2FA
- Setup: secret created encrypted and inactive → QR code + text key → user enters a code → active → 10 backup codes shown once (copy / download, generated in the browser). Abandoned setup is simply replaced next time.
- TOTP: 6 digits, 30 s, compatible with common authenticator apps, ±1 step tolerance.
- **Replay protection:** last accepted time step stored (`User.twoFactorLastStep`); saved with a conditional update ("only if newer"), so two simultaneous logins with the same code → one refused.
- Backup codes: 10 × 8 chars, no ambiguous characters, single use, regenerating cancels old ones, stored with SHA-256 (random secrets, not human passwords).
- Pending step: 5 min, 5 wrong attempts → login attempt cancelled. Also applies after a 42 login.
- Admin reset: secret + codes erased, user notified, audit log.

### 42 accounts
- Username at first login = 42 login if valid and free, else `login_2`, `login_3`…; changeable later.
- Default avatar (we never download the 42 picture). No email stored.
- Deleted (anonymized) 42 account → link wiped → logging in again creates a fresh account.
- Calls to 42 have a 5 s timeout; failure → translated "42 login unavailable" page, status 503.
- The 4 super admins are email accounts; their own 42 logins create separate normal accounts.

### Profiles & staff
- Username change allowed anytime if free (old `/u/name` → 404). Accepted (Q&A): a freed name can be taken; reputation is tied to the account ID, not the name.
- Email visible only to its owner.
- Staff (admin+, rank rule) can edit username, bio, remove avatar — never email, password, 2FA. Each edit notified + audit log. Roles have their own action.
- Bans: permanent until unban, reason required.
- Super-admin seed: runs at every start, creates only missing super admins, never resets an existing password; config check requires a starting password ≥ 12 chars with a special character.

### Deliberately left out
Forced password change at first login · temporary bans · username-change cooldown · re-confirmation for API keys · user-agent parsing library · unusual-location login detection · password blocklist (team decision).

## A4. Infrastructure & startup

### Containers
- **nginx** — single entry door + serves the built React app (2-stage image: Node builds the frontend, final nginx image holds only the files). No separate frontend container.
- **backend** — `node:24-slim` (current LTS, Debian-based so `bcrypt` and `sharp` work reliably).
- **postgres** — official image, version pinned.
- prometheus, grafana, exporters — see A6.
- **All image versions pinned** (never `latest`); check current stable versions during Phase 0.

### HTTPS
- Self-signed certificate generated automatically at first nginx start if absent (valid for `localhost`), stored in a volume, **never committed**.
- **Only port 8443 (HTTPS) is published.** No HTTP port at all. (The port is configurable through `.env` so parallel worktrees can use different ports.)

### Start-up order
1. postgres → health check (ready to accept connections).
2. backend waits until postgres is healthy → validates `.env` with Zod (clear error, refuses to start) → `prisma migrate deploy` → idempotent seed (categories, cities, missing super admins) → starts → health check `GET /health` (only `ok` / `error`, DB reachable).
3. nginx waits until backend is healthy → opens 8443.
- Single backend instance → migrations at startup are safe.

### `.env`
| Variable | Role |
|---|---|
| `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB` | DB access (connection URL built once in compose) |
| `TWO_FACTOR_ENCRYPTION_KEY` | 32 random bytes, encrypts 2FA secrets |
| `FORTY_TWO_CLIENT_ID`, `FORTY_TWO_CLIENT_SECRET` | 42 app |
| `SUPER_ADMINS`, `SUPER_ADMIN_INITIAL_PASSWORD` | `email:username` list + starting password (≥ 12, special char) |
| `GRAFANA_ADMIN_USER`, `GRAFANA_ADMIN_PASSWORD` | Grafana login |
| `PUBLIC_URL`, `HTTPS_PORT` | `https://localhost:8443`, `8443` |
| `HSTS_ENABLED` | `false` on localhost |
| rate-limit values, `LOG_LEVEL` | optional, sensible defaults |
- No session secret (tokens are random and stored hashed — nothing to sign).
- `make env` creates `.env` from `.env.example` with random secrets; only the 42 credentials are pasted by hand. `make` without `.env` stops with clear instructions.

### Logs
- pino, JSON lines to stdout (`make logs`); readable format in `make dev`.
- nginx generates a **request ID**, passed to the backend; present in both logs.
- pino `redact`: passwords, cookies, tokens, API keys, 2FA codes never logged.

### nginx
- HTTP/2. Body limit 6 MB. WebSocket upgrade headers for `/socket.io`, read timeout 75 s (> Socket.IO 25 s ping).
- Passes the real client IP + Express `trust proxy` (otherwise every per-IP limit sees only nginx).
- Cache: hashed assets long-term, `index.html` never cached.
- Content Security Policy on app pages only (scripts, styles, fonts, connections from `'self'`; images also `blob:` for upload previews; `frame-ancestors 'none'`); Grafana not affected. Helmet's CSP in Express configured so the Swagger docs page still works.

### Shutdown
- Graceful: stop accepting, finish in-flight requests (≤ 10 s), close Socket.IO and DB, exit.
- `init: true` in compose (signals reach Node correctly).

### Volumes & network
- Volumes: database, uploads, certificate, Prometheus, Grafana, backups (P3).
- Only nginx publishes a port; postgres, backend, prometheus only on Docker's internal network. `make db` opens a psql console inside the container.

### Makefile
`make` (check `.env`, build, start detached, print URL) · `make env` · `make dev` · `make logs` · `make db` · `make demo` (demo dataset, empty DB only) · `make backup` / `make restore` (P3) · `make test` · `make check` · `make e2e` · `make down` · `make clean` · `make fclean` (erase data) · `make re`.

### Deliberately left out
HTTP→HTTPS redirect port · mkcert · separate migration container · Vault / secrets manager · log shipping (ELK) · multiple backend replicas + load balancer (Q&A answer for scaling).

## A5. Starting data

### Categories (14, one level) — Arabic and French to be proofread by the team
| Key | English | Français | العربية |
|---|---|---|---|
| `phones` | Phones & tablets | Téléphones & tablettes | هواتف ولوحات إلكترونية |
| `computers` | Computers & accessories | Informatique & accessoires | حواسيب وإكسسوارات |
| `electronics` | TV, audio & cameras | TV, son & photo | تلفاز وصوت وكاميرات |
| `gaming` | Video games & consoles | Jeux vidéo & consoles | ألعاب الفيديو وأجهزة الألعاب |
| `appliances` | Home appliances | Électroménager | أجهزة منزلية |
| `furniture` | Furniture & decoration | Meubles & décoration | أثاث وديكور |
| `clothing` | Clothing & shoes | Vêtements & chaussures | ملابس وأحذية |
| `kids` | Baby & kids | Bébé & enfants | مستلزمات الأطفال والرضع |
| `sports` | Sports & leisure | Sports & loisirs | رياضة وترفيه |
| `books` | Books, music & films | Livres, musique & films | كتب وموسيقى وأفلام |
| `vehicles` | Vehicles & bikes | Véhicules & vélos | مركبات ودراجات |
| `tools` | DIY & garden | Bricolage & jardin | أدوات وحديقة |
| `collectibles` | Antiques & collectibles | Antiquités & objets de collection | تحف ومقتنيات |
| `other` | Other | Autres | أخرى |

### Cities (40 + other) — keys; names in EN (= FR unless shown) / AR; sorted alphabetically in the current language (Intl.Collator)
| Key | EN / FR | العربية |
|---|---|---|
| `agadir` | Agadir | أكادير |
| `al_hoceima` | Al Hoceima / Al Hoceïma | الحسيمة |
| `benguerir` | Benguerir | ابن جرير |
| `beni_mellal` | Beni Mellal / Béni Mellal | بني ملال |
| `berkane` | Berkane | بركان |
| `berrechid` | Berrechid | برشيد |
| `casablanca` | Casablanca | الدار البيضاء |
| `chefchaouen` | Chefchaouen | شفشاون |
| `dakhla` | Dakhla | الداخلة |
| `el_jadida` | El Jadida | الجديدة |
| `errachidia` | Errachidia | الرشيدية |
| `essaouira` | Essaouira | الصويرة |
| `fes` | Fez / Fès | فاس |
| `guelmim` | Guelmim | كلميم |
| `ifrane` | Ifrane | إفران |
| `inezgane` | Inezgane | إنزكان |
| `kenitra` | Kenitra / Kénitra | القنيطرة |
| `khemisset` | Khemisset / Khémisset | الخميسات |
| `khouribga` | Khouribga | خريبكة |
| `ksar_el_kebir` | Ksar El Kebir / Ksar El Kébir | القصر الكبير |
| `laayoune` | Laayoune / Laâyoune | العيون |
| `larache` | Larache | العرائش |
| `marrakech` | Marrakech | مراكش |
| `meknes` | Meknes / Meknès | مكناس |
| `mohammedia` | Mohammedia | المحمدية |
| `nador` | Nador | الناظور |
| `ouarzazate` | Ouarzazate | ورزازات |
| `oujda` | Oujda | وجدة |
| `rabat` | Rabat | الرباط |
| `safi` | Safi | آسفي |
| `sale` | Sale / Salé | سلا |
| `settat` | Settat | سطات |
| `sidi_kacem` | Sidi Kacem | سيدي قاسم |
| `sidi_slimane` | Sidi Slimane | سيدي سليمان |
| `tanger` | Tangier / Tanger | طنجة |
| `taroudant` | Taroudant | تارودانت |
| `taza` | Taza | تازة |
| `temara` | Temara / Témara | تمارة |
| `tetouan` | Tetouan / Tétouan | تطوان |
| `tiznit` | Tiznit | تيزنيت |
| `other` | Other / Autre | أخرى |

### Forbidden items (Terms of Service, "forbidden item" report reason)
Weapons · drugs and medicines · alcohol and tobacco · counterfeit goods · stolen goods · live animals · adult content · official documents (ID cards, diplomas, passports) · dangerous products.

### Demo dataset (`make demo`)
- Only on an **empty database** (otherwise refuses with a clear message).
- Created **through the services** (same functions as the website): all rules apply, notifications appear naturally, photos go through the real upload pipeline.
- Content: ~8 accounts with a known demo password (5 users with different profiles, 1 moderator, 1 admin; super admins from `.env`), 1 banned user, 1 deleted (anonymized) user, ~40 listings across all categories / many cities / all conditions / all statuses (available, reserved, sold with rating, removed by a moderator), texts mixed in Arabic, French and English (to demo search normalization), conversations with messages + a photo + a PDF + one read-only chat, friendships (accepted, pending) + one block, favorites, notifications, 2 open reports, audit log entries, dates spread over the last weeks.
- 2FA not pre-loaded (shown live on a fresh account).
- **Photos:** ~30 real used objects photographed by the team (no faces, nothing personal), stored resized in `infra/demo/photos/` (~6 MB); GPS metadata removed by the pipeline. Until the team adds them, the demo uses simple generated placeholder images and the loader works with whatever photos are present.

### Other content
- Default avatar + default listing image (simple SVG, red/green/white).
- Legal pages written from what we actually store, **in all 3 languages**, proofread by the team.
- 404 page and empty states with the zellige pattern.

### Deliberately left out
Admin page for categories / cities · neighborhoods, maps, geolocation · fake-data generator (Faker) · multiple currencies.

## A6. Monitoring + backups/health — owner: Part 4

### Pieces
- **Prometheus** scrapes every 15 s, keeps **7 days**.
- **Backend** exposes metrics with **prom-client** on a **separate internal port** (never forwarded by nginx; test: `https://localhost:8443/metrics` → 404).
- **node-exporter** (CPU, memory, disk), **postgres-exporter** (connections, size, activity), **nginx-exporter** (reads nginx's internal status page).
- **Grafana** behind nginx at `/grafana` over HTTPS.

### Backend metrics
- HTTP requests by method, **route pattern** (`/api/listings/:id`, never the real URL), status; response-time histogram.
- Open live connections, online users.
- Business: signups, listings published, messages sent, failed logins.
- Node: memory, CPU, event-loop lag.
- **Never** label by user ID or real URL (cardinality explosion + privacy).

### Dashboards (files in `infra/grafana/dashboards/`, provisioned automatically with the Prometheus data source)
1. **jotia: Overview** — requests/s, error rate, p95 response time, online users, live connections, active alerts.
2. **Backend & machine** — event-loop lag, Node memory, CPU, disk, nginx connections.
3. **Database & business** — PostgreSQL connections and size, signups / listings / messages per hour, failed logins.

### Alerting rules (Prometheus rules file, visible in Grafana's alert page)
`BackendDown` (1 min) · `DatabaseDown` (1 min) · `HighErrorRate` (> 5% 5xx for 5 min) · `SlowResponses` (p95 > 1 s for 5 min) · `EventLoopBlocked` (> 200 ms for 2 min) · `DiskAlmostFull` (< 10%) · `LoginAttack` (abnormal jump in failed logins).
Demo: stop the backend → `BackendDown` red in ~1 min → restart → clears.

### Grafana security
Only through nginx over HTTPS; admin credentials from `.env`; anonymous access and self-signup disabled; Prometheus and exporters never exposed.

### Backups + status page (P3, "health check + backups" Minor)
- Nightly backup of the database (`pg_dump`) **and** the uploads (one archive) into the backups volume, keep the last 7; small container with a simple loop.
- `make backup` / `make restore`.
- `/status` page in the app: backend, database, live connections, time of the last successful backup.
- Disaster-recovery procedure step by step in the README. Demo: erase data → `make restore` → everything back, photos included.

### Deliberately left out
Alertmanager + notification channels (Q&A: "Alertmanager → Slack in production") · cAdvisor · Loki / ELK · tracing (OpenTelemetry, Jaeger) · Grafana SSO with jotia accounts · off-site backups (Q&A answer).
