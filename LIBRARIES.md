# Libraries used in jotia

The subject allows libraries, but no library may do a whole module for us. Every library has one line here:
**what it does · why it is allowed · what we wrote around it.** Versions are pinned exactly in `package.json` (`.npmrc` → `save-exact`).

## Tooling (development only)
| Library | What it does | Why it is allowed | What we wrote around it |
|---|---|---|---|
| typescript | Type checker for our JavaScript | Language tooling, not a feature | Shared strict config `tsconfig.base.json` |
| eslint, @eslint/js, typescript-eslint, globals | Finds bugs and bad patterns in the code | Code-quality tool | One flat config `eslint.config.js` for the whole monorepo |
| eslint-plugin-react-hooks, eslint-plugin-react-refresh | React-specific lint rules (hook order, fast refresh) | Code-quality tool | Enabled for `frontend/` only |
| prettier | Formats code the same way for everybody | Code-quality tool | `.prettierrc.json`, checked by `make check` |
| vitest | Test runner (unit + integration) | Test tool | Our tests, DB reset helper, garbage-input helper |
| jsdom, @testing-library/react, @testing-library/dom | Render React components in tests (fake browser) | Test tools | Frontend tests in `frontend/test/` |
| pg (root, dev) | PostgreSQL driver, used by `scripts/fresh-database.mjs` | Already used by Prisma's adapter | The empty-database step of `make check` |
| @types/node, @types/express, @types/bcrypt, @types/multer, @types/supertest, @types/swagger-ui-express, @types/react, @types/react-dom | TypeScript type declarations of the libraries below | Types only, no code at run time | Nothing: they let `tsc` check our calls |
| gitleaks (Docker image, not npm) | Finds secrets committed by mistake | Security scanner | `.gitleaks.toml`, step 1 of `make check` |

## Backend
| Library | What it does | Why it is allowed | What we wrote around it |
|---|---|---|---|
| express | HTTP server and routing | Framework (subject "use a framework" module) | Our modules, `validate()`, error handler, all business rules |
| zod | Validates data against schemas (also used by the frontend) | Validation helper, rules are ours | Every schema in `shared/`, strict mode, config check |
| tsx | Runs TypeScript directly on Node (dev and production) | Runtime tool | `backend/start.sh` |
| prisma, @prisma/client, @prisma/adapter-pg | ORM: schema, migrations, typed queries (through the `pg` driver) | ORM module | The schema, raw-SQL CHECK constraints, transaction helper, mapping functions |
| bcrypt | Password hashing (cost 12) | Crypto primitive, never write your own | Password rules, dummy-hash timing protection, seed |
| pino, pino-http (+ pino-pretty in dev) | Structured JSON logs with request IDs | Logging tool | Redaction list of secrets, request-ID from nginx (`lib/logger.ts`, `app.ts`) |
| helmet | Sets security HTTP headers | Small helper, settings are ours | HSTS only by `.env`, CSP compatible with Swagger (`app.ts`) |
| socket.io | Live connection server → browser (WebSocket with fallback) | Transport only (subject WebSockets module: we write rooms, auth, presence, events) | Session check at handshake, rooms per user/session, closing on logout/ban (`lib/socket.ts`) |
| prom-client | Exposes metrics in Prometheus format | Metrics format library | Our metrics, internal-only port (`lib/metrics.ts`) |
| sharp | Decodes, resizes and re-encodes images (to WebP) | Image-processing engine (libvips), no business logic | Magic-byte check by hand, 40 MP limit, avatar/photo sizes, EXIF stripping, write/delete order (`lib/files.ts`) |
| multer | Reads `multipart/form-data` uploads into memory | Parser only; it never decides what is accepted | `singleUpload()` middleware: 1 file, 5 MB, error mapping to our codes, per-user rate limit (`lib/upload.ts`) |
| @asteasolutions/zod-to-openapi | Turns Zod schemas into an OpenAPI 3 document | Documentation generator: it describes our schemas, it implements nothing of the API | `public-api/openapi.ts`: every path, the response schemas (checked against the DTO types), error and `Retry-After` documentation |
| swagger-ui-express (+ @types) | Serves the Swagger UI page and its files | Documentation viewer required by the Public API module; no API logic | `public-api/docs.ts`: mounted without a key, reads our generated JSON, works under our CSP (tested) |
| supertest, socket.io-client (tests only) | Call the app / socket server from tests | Test tools | Helpers in `backend/test/helpers/` |

## Frontend
| Library | What it does | Why it is allowed | What we wrote around it |
|---|---|---|---|
| react, react-dom | UI components and rendering | Framework (subject "use a framework" module) | Every page and our own design-system components |
| vite, @vitejs/plugin-react | Dev server with hot reload + production build | Build tool | `vite.config.ts` |
| sharp (dev script, same package as the backend) | Crops and resizes the zellige photos to WebP 640/1280/1920 px | Image-processing engine, run once by hand; the app ships only the result | `scripts/zellige/build-photos.mjs`: the crop of each photo, the 300 KB budget (quality lowered step by step), the generated `photos.ts` with the srcset |
| tailwindcss, @tailwindcss/vite | Utility CSS classes | Styling tool, not a component library | Our 13 colour tokens only (`styles.css`, `--color-*: initial`; checked by `scripts/check-colors.mjs`), our own components, logical classes only |
| react-router | Page routing (URLs, Back/Forward) | Framework helper | Every route of design §7 (`router.tsx`), guards for comfort only |
| socket.io-client | Browser side of the live connection (reconnection, WebSocket + fallback) | Transport only (subject WebSockets module): we decide when to connect, what to listen to, and what each event does | `lib/socket.ts`, `lib/socket-provider.tsx` (connect only when logged in, refetch after reconnect, `useSocketEvent`), `features/friends/FriendsLive.tsx` |
| @tanstack/react-query | Server data cache (loading, refetch, cancel) | Data-fetching helper | Our `api()` wrapper, retry rules, Socket.IO events update the cache |
| i18next, react-i18next | Translation lookup | Translation engine; all texts and the language logic are ours | `en/fr/ar.json`, language choice + `dir="rtl"` (`i18n/index.ts`) |
| react-hook-form, @hookform/resolvers | Form state + validation with our Zod schemas | Form helper | Same Zod schemas as the server (`shared/`) |
| lucide-react | SVG icons | Icon set only (no components) | Used inside our own design-system components |
| @fontsource/fraunces, @fontsource/dm-sans, @fontsource/ibm-plex-sans-arabic | Font files to self-host: Fraunces (headings, wordmark), DM Sans (interface), IBM Plex Sans Arabic (Arabic) — design `06-lovable-design.md` §3 | Only font files (no code); self-hosted, so no request to Google and the CSP stays `'self'`; SIL Open Font License 1.1 | We import only the weights we use (Fraunces 600/700 latin, DM Sans 400–700 latin, Plex Arabic 400–700 arabic) in `styles.css` and choose the fonts per language there (`html[lang='ar']`) |

## End-to-end tests
| Library | What it does | Why it is allowed | What we wrote around it |
|---|---|---|---|
| @playwright/test | Drives real browsers for end-to-end tests | Test tool | Config that fails on console errors/warnings, our E2E scenarios |

## Monitoring (F07)
| Image | What it does | Why it is allowed | What we wrote around it |
|---|---|---|---|
| prom/prometheus (Docker image) | Collects and stores metrics, evaluates alert rules | Required tool of the monitoring module, used as a service, no code of ours inside | `infra/prometheus/prometheus.yml`, `alerts.yml` (7 rules) and `alerts.test.yml` |
| grafana/grafana (Docker image) | Dashboards and alert page | Required tool of the monitoring module, used as a service | Provisioning + 3 dashboards in `infra/grafana/`, security settings in `docker-compose.yml` |
| prom/node-exporter, prometheuscommunity/postgres-exporter, nginx/nginx-prometheus-exporter (Docker images) | Turn machine / PostgreSQL / nginx statistics into metrics | Official exporters of the Prometheus ecosystem (service images) | Compose services, internal nginx `stub_status` server, dashboard queries |

## Two-factor authentication (F12)
| Library | What it does | Why it is allowed | What we wrote around it |
|---|---|---|---|
| qrcode (npm) + @types/qrcode (dev) | Draws a QR code (an SVG picture) from a text | It only DRAWS pixels; it knows nothing about 2FA, secrets or codes | Everything else, by hand: base32, HOTP/TOTP (`backend/src/lib/totp.ts`), AES-256-GCM secret box (`lib/secret-box.ts`), setup / enable / pending login / replay protection / backup codes / admin reset (`modules/two-factor/`) |

## Docker images (services, no code of ours inside)
| Image | What it does | Why it is allowed | What we wrote around it |
|---|---|---|---|
| node (`node:24.17.0-slim`) | Runs the backend and builds the frontend | The runtime of our language | `backend/Dockerfile`, `infra/nginx/Dockerfile` (build stage), `infra/dev/Dockerfile` (`make dev`) |
| postgres (`postgres:18.7-trixie`) | The database; the `backup` service also reuses it for `pg_dump` | The database engine the subject's ORM module talks to | Schema and migrations (`backend/prisma/`), `infra/backup/*.sh`, health checks in `docker-compose.yml` |
| nginx (`nginx:1.30.8-alpine`) | The single HTTPS entry door, serves the built frontend and public uploads | Web server / reverse proxy | `infra/nginx/nginx.conf`, `generate-cert.sh` (self-signed certificate), body limits, WebSocket and request-ID settings |
| ghcr.io/gitleaks/gitleaks | Secret scanner (see Tooling) | Security scanner | `.gitleaks.toml` |
