# Public API — explained (Part 4, hnemmass)

## 1. Why this feature exists
The subject asks for a public API "to interact with the database with a secured API key, rate limiting, documentation, and at least 5 endpoints". Sellers with many items (or other apps) can manage their listings from a script. We give 9 endpoints, keys the owner controls, a limit per key, and generated documentation.

## 2. The choices we made

**Credential: API key vs OAuth client credentials vs JWT.**
Chosen: an API key sent in the `X-API-Key` header. A key is one random string, checked with one database lookup, revoked with one update. OAuth client credentials need a token endpoint, expiring tokens and a refresh logic; JWTs cannot be revoked before they expire unless we add a deny-list (and then it is a database lookup again). For "my own script calls my own account" a key is enough.

**Header vs query parameter.**
Chosen: header only. A key in the URL ends up in server logs, browser history and the `Referer` header. A test checks that `?apiKey=...` is refused.

**How the key is stored.**
Chosen: SHA-256 hash (`keyHash`, unique) plus the first 12 characters (`prefix`) to recognise the key in the list. Like a password: if the database leaks, the keys do not. Unlike passwords we use a *fast* hash: the secret is 32 random bytes (256 bits), so nobody can brute-force it, and bcrypt would only slow every request down. The full key is returned once, in the answer of `POST /api/api-keys`.

**Cookies on the public API.**
Chosen: never. The router is mounted before `loadSession`, so `req.user` does not exist there. Why: a browser sends cookies automatically; if the API accepted them, any web page could make your logged-in browser call it (CSRF). With a header that scripts must set by hand, that attack does not exist.

**Rate limit per key.**
Chosen: 60 requests per minute per key (`RATE_API_KEY_PER_MIN`), using the same `RateLimiter` as the login limits. Per IP would punish people behind one shared address and miss one script using many IPs. Request 61 gets `429 RATE_LIMITED` with a `Retry-After` header (seconds until the window ends).

**One service layer.**
Chosen: the API routes call the same functions as the website (`searchListings`, `createListing`, `updateListing`, `removeListing`, `addPhoto`, ...). The API is only an HTTP skin: validate, call, answer. So "owner only", "409 on a sold listing", "5 photos max", "favorites deleted on removal" are written once.

**PUT vs PATCH.**
The website sends only the changed fields (`PATCH`). The API uses `PUT` with the full body (same schema as `POST`): that is what PUT means (replace). Both end in `updateListing`. Photos are a separate sub-resource and are not touched by PUT.

**Swagger generated from Zod vs hand-written YAML.**
Chosen: generate. `openapi.ts` registers the same Zod schemas that validate requests (`listListingsQuerySchema`, `createListingSchema`, ...). Response schemas are written once and checked by TypeScript (`satisfies z.ZodType<ListingCardDto>`): if a DTO changes and the doc does not, the build fails. A hand-written YAML is always out of date.

## 3. How it works
```
curl -H "X-API-Key: jotia_..." https://localhost:8443/api/public/v1/me/listings
  nginx  → /api/ → backend
  app.ts           app.use('/api/public', publicApiRouter)   // before originCheck + loadSession
  public-api/routes.ts   v1.use(requireApiKey); v1.use(apiKeyRateLimit)
  public-api/auth.ts     sha256(header) → ApiKey row (not revoked, owner not banned/deleted) → req.apiUser
  listings/service.ts    listMyListings(req.apiUser.id, query)
  → same JSON DTOs as the website, Cache-Control: no-store
```
- Keys: `modules/api-keys/{service,routes,dto}.ts`. Creation locks the user's row (`SELECT ... FOR UPDATE`), counts active keys, inserts, and creates an `API_KEY_CREATED` notification in the same transaction.
- Docs: `GET /api/public/v1/openapi.json` (public) and Swagger UI at `/api/public/docs/` (`public-api/docs.ts`). swagger-ui-express serves its own script files, including the small init script, so our strict CSP (`script-src 'self'`) works unchanged; a test checks there is no inline script and every asset answers 200.
- Frontend: `features/api-keys/ApiKeysPage.tsx` (list, create, revoke) and `NewKeyDialog.tsx` (the key, shown once, with a Copy button).

## 4. The rules that keep it safe and correct
- 401 `INVALID_API_KEY` for a missing, unknown or revoked key and for a banned or deleted owner (always the same answer: no hint which case).
- At most 3 active keys per user; counted under a row lock so parallel requests cannot exceed it (`409 API_KEY_LIMIT`).
- Revoke: someone else's key is `404` (never "forbidden"); revoking twice is `204` both times, one notification.
- The secret is never stored or logged; `lastUsedAt` is written at most once a minute per key (one conditional update, not one write per request).
- Every body and query is validated with the strict shared schemas (unknown fields refused): a client can never set `status` or `sellerId`. Bad input is 4xx, never 500.
- Writes touch only the key owner's listings: another user's listing is `404`; a SOLD or REMOVED listing is `409`.
- All answers carry `Cache-Control: no-store`.

## 5. How to change it
- **Add an endpoint**: write the handler in `public-api/routes.ts` (validate → service → answer) and add a `registry.registerPath({...})` in `openapi.ts`; the docs test lists the expected operations, add yours there.
- **Change the limit**: set `RATE_API_KEY_PER_MIN` in `.env` (default 60). The window is in `lib/rate-limit.ts`.
- **Allow 5 keys**: `LIMITS.apiKeysPerUser` in `shared/src/common.ts` (also changes the UI message).

## 6. Words to know
- **API key**: a long random secret that identifies a client.
- **Hash**: one-way fingerprint; we store it instead of the secret.
- **Prefix**: the first characters of the key, shown so you can tell keys apart.
- **Rate limit**: maximum requests in a time window; `429` + `Retry-After` when exceeded.
- **CSRF**: tricking a logged-in browser into sending a request; cookies make it possible, headers set by scripts do not.
- **OpenAPI / Swagger UI**: a JSON description of an API / the web page that renders it and lets you try calls.
- **Idempotent**: repeating the request gives the same result (DELETE twice = still gone).
