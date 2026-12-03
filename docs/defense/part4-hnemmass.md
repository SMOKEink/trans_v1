# Defense kit — Part 4 (hnemmass)

## Module evidence map
| Module (points) | Subject requirement | Where in the code | Demo in < 1 minute |
|---|---|---|---|
| Monitoring system with Prometheus and Grafana (Major, 2, P3): Prometheus collecting metrics | Set up Prometheus to collect metrics | `infra/prometheus/prometheus.yml` (15 s scrape, 5 jobs), `docker-compose.yml` (`prometheus`, 7 d retention), `backend/src/lib/metrics.ts` + `middleware/metrics.ts` | `docker compose exec prometheus wget -qO- http://localhost:9090/api/v1/targets`: all targets `up` |
| Same: exporters / integrations | Configure exporters and integrations | `node-exporter`, `postgres-exporter`, `nginx-exporter` in `docker-compose.yml`; internal `stub_status` in `infra/nginx/nginx.conf` | Targets page: node, postgres, nginx all up; show the dashboard "Backend & machine" |
| Same: custom Grafana dashboards | Create custom dashboards in Grafana | `infra/grafana/dashboards/{overview,backend-machine,database-business}.json`, provisioning in `infra/grafana/provisioning/` | Open `/grafana/`, folder "jotia": 3 dashboards; click around the site and watch requests/s |
| Same: alerting rules | Set up alerting rules for critical issues | `infra/prometheus/alerts.yml` (7 rules), `alerts.test.yml` | Grafana → Alerting → Alert rules; stop the backend, `BackendDown` fires |
| Same: secure Grafana access | Secure access to Grafana | `grafana` service env in `docker-compose.yml`, `location /grafana/` in nginx | `curl -sk -o /dev/null -w '%{http_code}' https://localhost:8443/grafana/api/search` → 401; `/metrics` → 404 |
| Not a module: continuous integration | The same checks run automatically on every pull request | `.github/workflows/ci.yml` (same steps as `make check`, then the E2E suite in Chrome, Firefox and Edge), `scripts/check.sh`, `scripts/e2e.sh` | Open the workflow file; `make check` prints the same steps (secrets, lint, format, types, i18n, CSS, migrations, tests, docker build) |

## Likely questions
### Why is `/metrics` not public?
It describes our internals (routes, memory, error counts) and helps an attacker. The backend serves it on port 9100 on Docker's internal network only. Prometheus scrapes `backend:9100` directly; nginx has an explicit `location = /metrics` returning 404 and an E2E test checks it.

### What is label cardinality and why do you care?
Every distinct combination of label values is a new time series in memory. If we labelled by real URL or user ID, each user or listing would add series forever (memory explosion) and we would store personal data in metrics. So we use the route pattern `/api/listings/:id`, and `unmatched` for unknown paths.

### Why pull and not push?
With pull, a dead backend is detected immediately (`up == 0`) and the app does not need to know about Prometheus. A pushing app that dies simply goes quiet, which looks the same as "no traffic".

### How do you get alert notifications in production?
Add Alertmanager: Prometheus sends firing alerts to it, and it routes them to Slack, e-mail or PagerDuty with grouping and silencing. We left it out on purpose: the subject asks for alerting rules, and rules are visible in Grafana.

### How long is data kept, and what happens on `make fclean`?
7 days (`--storage.tsdb.retention.time=7d`), in the `prometheus-data` volume. `make fclean` removes volumes, so metrics history and Grafana's own data are deleted; the dashboards and data source come back from files at the next `make`.

### How are the alert rules tested?
`promtool check rules` for syntax and `promtool test rules infra/prometheus/alerts.test.yml`, which feeds fake time series and checks that `BackendDown` and `HighErrorRate` fire (and do not fire at 1% errors).

### Who can reach Grafana?
Only through nginx over HTTPS at `/grafana/`; anonymous access and self-signup are off, the admin password comes from `.env`, and Grafana makes no outside calls (telemetry, update check and news feed are disabled).

### Why do the disk panels look odd on my Mac?
On Docker Desktop the exporter sees the Linux VM, not the laptop. On a Linux host it is the real machine.

## Demo script
1. `make` (everything up), open `https://localhost:8443/grafana/`, log in with the admin from `.env`.
2. Folder "jotia" → "jotia: Overview": click through the website, requests/s and online users move.
3. "Backend & machine" (event loop, memory, disk, nginx) and "Database & business" (connections, signups per hour).
4. Alerting → Alert rules: the 7 rules, all normal.
5. `docker compose stop backend` → after about 1 minute `BackendDown` goes firing (Overview "Active alerts" = 1) → `docker compose start backend` → it clears.
6. Show `curl -sk -o /dev/null -w '%{http_code}\n' https://localhost:8443/metrics` → 404 and Grafana without login → 401.

## <a id="f06"></a>F06 — Public API (Major, 2)

### Evidence map
| Module (points) | Subject requirement | Where in the code | Demo in < 1 minute |
|---|---|---|---|
| Public API (Major, 2, P1): secured API key | Public API to interact with the database with a secured API key | `modules/api-keys/{service,routes}.ts` (create / list / revoke, hash, 3 max), `modules/public-api/auth.ts` (`X-API-Key` → SHA-256 → active key, owner not banned) | `/settings/api-keys` → create → copy once; `curl -sk -H "X-API-Key: $KEY" https://localhost:8443/api/public/v1/me/listings` → 200; without the header → 401 |
| Same: rate limiting | Rate limiting | `public-api/auth.ts` (`apiKeyLimiter`, 60/min/key, `RATE_API_KEY_PER_MIN`), error handler adds `Retry-After` | `for i in $(seq 61); do curl -sk -o /dev/null -w '%{http_code}\n' -H "X-API-Key: $KEY" .../categories; done \| tail -2` → 200, 429; `-i` shows `Retry-After` |
| Same: documentation | Documentation | `public-api/openapi.ts` (generated from Zod), `docs.ts` (Swagger UI) | Open `https://localhost:8443/api/public/docs`, Authorize with the key, run `GET /listings` |
| Same: at least 5 endpoints | At least 5 endpoints | `public-api/routes.ts`: 9 operations on GET/POST/PUT/DELETE: `GET /listings`, `GET /listings/:id`, `GET /categories`, `GET /me/listings`, `POST /listings`, `PUT /listings/:id`, `DELETE /listings/:id`, `POST /listings/:id/photos`, `DELETE /listings/:id/photos/:photoId` | Demo script below |

### Likely questions
#### Why is the key hashed?
Same reason as passwords: a database leak or a backup must not hand out working keys. We store SHA-256 of the key and show the full secret only once at creation. We use a fast hash (not bcrypt) because the key is 256 random bits: it cannot be guessed, and a slow hash would cost CPU on every API call.

#### Why not accept the session cookie on the API?
Browsers attach cookies automatically, so a cookie-authenticated API can be driven by any website the user visits (CSRF). The API reads only the `X-API-Key` header, and the router is mounted before the cookie middleware, so `req.user` does not even exist there. A test sends a valid cookie without a key and gets 401; with cookie + key it acts as the key's owner.

#### What happens at request 61?
The 61st request within the minute gets `429` with `{ error: { code: "RATE_LIMITED" } }` and a `Retry-After` header with the seconds to wait. The counter is per key, so another key is not affected. In-memory counter: fine for one backend instance; with several we would use Redis.

#### How do you stop a key from editing someone else's listing?
The key identifies its owner (`req.apiUser`). `updateListing`, `removeListing`, `addPhoto` take the owner id and check `listing.sellerId === actorId`; otherwise `404` (we do not reveal that it exists). Unknown fields such as `sellerId` or `status` are refused by the strict schema.

#### Why the same service as the website?
So a rule exists once: "5 photos max" (with a row lock), "no edit once sold", "favorites deleted on removal", notifications. Two implementations would drift and bugs would appear on only one side. The API route file contains no business rule.

#### Why PUT here and PATCH on the website?
PUT = full replacement (every field required, same schema as creation); the website form sends only changed fields with PATCH. Both call `updateListing`.

#### Can two requests create more than 3 keys?
No: the user row is locked `FOR UPDATE` before counting, so parallel creations queue. Test: 5 parallel creations → exactly 3 succeed.

#### What if the key leaks?
Revoke it in the settings: it stops working immediately (the next request is 401). The owner also gets a security notification when a key is created or revoked, so an attacker cannot silently create keys.

#### Does Swagger UI work with your CSP?
Yes, unchanged: swagger-ui-express serves its scripts as files (including the init script), the CSP forbids inline scripts, and a test checks the page has none and every asset returns 200.

### Demo script
1. Log in as a demo user, `/settings/api-keys`, create "demo" and copy the key (point out: shown once, only the prefix afterwards).
2. `export KEY=jotia_...`; `curl -sk https://localhost:8443/api/public/v1/listings` → 401; with `-H "X-API-Key: $KEY"` → 200.
3. Create: `curl -sk -X POST -H "X-API-Key: $KEY" -H 'Content-Type: application/json' -d '{"title":"Bike","description":"Good","price":300,"negotiable":false,"condition":"GOOD","categoryKey":"sports","cityKey":"rabat"}' https://localhost:8443/api/public/v1/listings` → 201; the listing shows on the website.
4. Replace: same body with `-X PUT .../listings/<id>`; photo: `curl -sk -H "X-API-Key: $KEY" -F photo=@pic.jpg .../listings/<id>/photos`; remove: `-X DELETE` → 204, listing gone from the site.
5. Run the 61-request loop → 429 and `Retry-After`.
6. Revoke the key on the settings page → the same curl gives 401. Open `/api/public/docs`.

## <a id="f17"></a>F17 — Health check, status page, automated backups and disaster recovery (Minor)
### Evidence
| Module (points) | Subject requirement | Where in the code | Demo in < 1 minute |
|---|---|---|---|
| Health check + backups (Minor, 1, P3) | A health check / status page, and automated backups with a recovery procedure (as written in the design: health check + backups) | `/api/health` + `/api/status` (`backend/src/modules/status/`), `frontend/src/features/status/StatusPage.tsx`, `infra/backup/*.sh`, `backup` service in `docker-compose.yml`, `scripts/backup.sh`, `scripts/restore.sh`, README "Disaster recovery" | See the script below |

### Demo script (erase, then restore)
1. Open `/status`: backend and database "Working", last backup time.
2. Show a listing with photos; `make backup`; `ls backups/`.
3. `make fclean && make`: the site is empty (backups survive: `ls backups/`).
4. `make restore FILE=<your archive>`, type `RESTORE`.
5. Reload: the listing and its photos are back; log in works. `/status` is green.

### Likely questions
#### What is in a backup?
One `.tar.gz`: `db.dump` (all tables, `pg_dump` custom format) and `uploads/` (photos, avatars, chat attachments). Not in it: `.env` secrets, the TLS certificate, Prometheus/Grafana data.

#### How long does a restore take?
Seconds to minutes for our size (one `pg_restore` in a transaction plus a file extract): RTO of minutes. Data loss at worst the time since the last backup (RPO up to 24 h).

#### What if the backup itself is corrupted?
That is why we keep 7, and why `restore.sh` checks the archive contains `db.dump` and loads it in one transaction (nothing half-applied). A backup must be tested by restoring it regularly; `last-success.json` is only written after a complete run.

#### Why not on another machine?
Known limitation: the archives are on the same host as the data. Copy `./backups` off-site (rsync, S3), ideally encrypted. We documented it in the README rather than add a cloud dependency.

#### Is it safe to keep the data in backups?
Archives contain password hashes and encrypted 2FA secrets: mode 600, owned by the host user, git-ignored, encrypt before copying. Deleted data leaves backups within 7 days, as the privacy policy says.

#### Why `pg_dump` and not copying the data folder or WAL?
Copying the files of a running database can be inconsistent; `pg_dump` takes a consistent snapshot without stopping the service. WAL archiving allows point-in-time recovery but is much heavier.

#### What does `/status` show and who can see it?
Anyone: backend ok, database ok (a `SELECT 1`), the number of live connections, last backup time and size (warning after 2 days). No file name, path or version. Rate limited (60 requests / minute / IP).

## F18 — Demo dataset (`make demo`)
### Evidence
| Module (points) | Subject requirement | Where in the code | Demo in < 1 minute |
|---|---|---|---|
| None (supports the whole defense) | A project that can be shown quickly and fully | `backend/prisma/demo.ts`, `backend/prisma/demo/{build,accounts,listings,chats,images,clock}.ts`, `scripts/demo.sh`, `infra/demo/photos/` | `make fclean && make && make demo`: counts printed in about 6 s; run it again: refused |

### Demo script
1. Run `make demo`; show the counts and the accounts list. Run it again: "make demo only runs on an empty database".
2. Explain the point: nothing was inserted with SQL, everything went through the same services as the website.
3. Log in as `salma` to show the Arabic interface and the notifications created naturally (price drop on a favorite).

### Likely questions
#### Why not a SQL dump?
A dump skips the business rules (it can hold states the application forbids), breaks as soon as a column changes, and does not produce notifications, audit lines or processed files. Going through the services proves the rules and keeps the dataset valid by construction.

#### Why only on an empty database?
Demo accounts and listings must never mix with real users, and the script does not have to handle clashes. It refuses before writing anything.

#### How do the dates look like a month of activity if everything is created in 6 seconds?
Services stamp "now". The script marks each scene with a number of days ago and, at the end, rewrites every timestamp with one increasing mapping per scene. Order is preserved, so a message is never before its conversation. It is the only direct write (plus deleting the build's own login sessions).

#### Where is the super admin's password?
Not used and never printed: the script loads a super admin by role only to grant the moderator and admin roles. Its password stays in `.env` (`SUPER_ADMIN_INITIAL_PASSWORD`).

#### Is the demo password a secret?
No: `demo-jotia-2026!` is written in the README and only exists in a throw-away demo database. Real accounts are never created with it.

#### What about the photos?
Generated placeholders (colored shapes from `sharp`) until the team adds real ones to `infra/demo/photos/`; both go through the real upload pipeline (resize, WebP, metadata removed).

#### How do I show the "Deleted user" and the read-only chat?
`ex_client` was created, chatted, rated and then deleted its account through the real service: its name appears as "Deleted user" in a conversation and in a rating. `salma` and `imane` have a conversation about a listing a moderator removed: the message box is read-only with the reason.
