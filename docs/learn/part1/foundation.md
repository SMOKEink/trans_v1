# Foundation (Phase 0) — explained (Part 1, kbarkan)

> Short template (Part 1). Rebuild order: `docs/BUILD_GUIDE.md` → "T00–T07".

## 1. Why this feature exists
The subject requires one command to start everything (Docker), HTTPS, validated input on both sides, a
clean browser console, and a framework on both frontend and backend. Every later feature needs the same
things: a database, sessions, error handling, translations, tests. Building them once, first, means each
feature only writes its own business rules.

## 2. The choices we made
- **Monorepo with npm workspaces** (`frontend/`, `backend/`, `shared/`) → `shared/` holds the Zod schemas,
  error codes and fixed lists used by both sides, so the form and the server can never disagree.
  Separate repositories would need a published package; Nx/Turborepo would add tooling for no gain.
- **nginx as the only door** → one origin `https://localhost:8443` (no CORS), HTTPS, 6 MB body limit,
  WebSocket upgrade, request ID, cache rules, CSP. Exposing the backend directly would mean two origins and
  a second certificate.
- **Self-signed certificate created at the first nginx start** (`infra/nginx/generate-cert.sh`) → works on
  any machine without installing anything, stored in a volume, never committed.
- **Prisma 7** with the `pg` adapter → typed queries + migrations. What Prisma cannot express (CHECK
  constraints, partial trigram index) is plain SQL in the second migration.
- **Database sessions** (not JWT) → the cookie holds a random token, the database only its SHA-256 hash.
  Deleting the row logs the person out instantly (ban, logout everywhere). With JWT, a stolen or outdated
  token stays valid until it expires.
- **Error codes, never sentences** → `shared/src/zod.ts` makes every Zod problem a code (`TOO_SHORT:8`);
  the frontend translates it into en/fr/ar.
- **`tsx` runs TypeScript directly** (dev and production) and `tsc --noEmit` checks types → no `dist/`
  build step. Production alternative: bundle with esbuild (faster start), not needed here.

## 3. How it works
Request path: browser → **nginx** (`infra/nginx/nginx.conf`: TLS, `/api` → backend, `/` → built React app,
`/uploads/public` → files) → **Express** (`backend/src/app.ts`):

1. `helmet` security headers, `pino-http` log line with nginx's request ID;
2. `express.json({ limit: '100kb' })`;
3. `originCheck` (`middleware/origin.ts`): a cookie-authenticated write must come from our site;
4. `loadSession` (`middleware/auth.ts`): reads the `jotia_session` cookie, finds the session
   (`lib/sessions.ts`), fills `req.user`;
5. the feature router (`routes.ts`) → `validate(schema, req.body)` → `service.ts` → Prisma;
6. any thrown error → `errorHandler` (`middleware/error-handler.ts`) → `{ error: { code, message, fields? } }`.

Container start (`backend/start.sh`): check `.env` with Zod → `prisma migrate deploy` → idempotent seed →
`node --import tsx src/server.ts` (one process, so `docker stop` triggers the graceful shutdown).

Writes that change several rows use `transaction()` (`lib/transaction.ts`):
```ts
await transaction(async (tx, afterCommit) => {
  const listing = await tx.listing.update({ ... });
  await notify(tx, afterCommit, { userIds, type: 'LISTING_SOLD', data, actorId });
  return listing;
}); // the live push happens only after COMMIT
```

## 4. The rules that keep it safe and correct
- **Validation:** strict Zod objects (`z.strictObject`) → unknown fields refused; codes per field.
- **Bad input never gives a 500:** body-parser errors, Zod errors and known Prisma errors all map to 4xx;
  tested by `backend/test/helpers/garbage.ts`.
- **CSRF:** `SameSite=Lax` cookie + `Origin` check on writes.
- **Transactions:** database work only; 5 s limit; retried once on deadlock; PostgreSQL kills an idle
  transaction after 10 s (`lib/db.ts`) — tested in `backend/test/lib.test.ts`.
- **Data rules in the database too:** CHECK constraints (`prisma/migrations/*_checks_and_search_index`).
- **Secrets:** only in `.env` (created by `make env`), redacted from logs, gitleaks in `make check`.

## 5. How to change it
- **Add an environment setting:** add it to `.env.example` and to the Zod schema in
  `backend/src/lib/config.ts` (with a default if optional).
- **Add a table or column:** edit `backend/prisma/schema.prisma`, run
  `cd backend && DATABASE_URL=$(sh ../scripts/test-db.sh) npx prisma migrate dev --name <what>`, commit the
  new migration folder. `make check` fails if the schema and migrations differ.
- **Add a translated text:** add the key to `frontend/src/i18n/en.json`, `fr.json` and `ar.json`
  (`make check` refuses missing keys), use it with `t('area.key')`.

## 6. Words to know
- **Monorepo / workspace:** one git repository containing several npm packages that can import each other.
- **Reverse proxy (nginx):** a server that receives every request first and forwards it to the right place.
- **ORM:** a library that maps database tables to typed code (here Prisma).
- **Migration:** a versioned SQL file that changes the database structure; applied in order.
- **Transaction:** a group of database changes that succeed or fail together.
- **CSP (Content Security Policy):** a header telling the browser which sources of scripts/styles are allowed.
- **CSRF:** another website making your browser send a request with your cookie; blocked by SameSite + Origin.
- **Idempotent:** running it twice gives the same result as running it once (our seed).
