# Listings — explained (Part 1, kbarkan)

> Short template (Part 1). Files: `backend/src/modules/listings/`, `shared/src/listings.ts`, `frontend/src/features/listings/`.

## 1. Why this feature exists
jotia is a marketplace: without listings there is nothing to buy or sell. This feature is also our "user-generated content" and "file upload" evidence: users create data (title, price, photos), edit it, change its state, and other users see it. Everything else (search, chat, ratings, moderation, the public API) hangs on a listing.

## 2. The choices we made

**How do we change a listing's state safely?**
- Options: (a) lock the row while we work, (b) a `version` column that the client sends back (optimistic locking), (c) a conditional update.
- Chosen: (c) `UPDATE … WHERE id = ? AND sellerId = ? AND status IN ('AVAILABLE','RESERVED')`.
- Why: it is one SQL statement, so the database decides atomically who wins. Two people clicking "sold" at the same instant: one statement changes 1 row, the other changes 0 rows and we answer 409. (a) needs a transaction held open while Node thinks; (b) needs a new column and every client must carry it.

**Where do we really need a lock?**
- Only for the photo count. "At most 5 photos" is a rule about a *group* of rows: six uploads can each count 0 photos and all insert. We lock the parent listing row with `SELECT … FOR UPDATE`, so uploads queue on that row and count one after the other. State changes need no lock (conditional update), favorites need none (a millisecond race is harmless and documented).

**How does the public never see a hidden listing?**
- One reusable `where`: `visibleListings` = status AVAILABLE or RESERVED and the seller is not banned or deleted. Every public read (list, detail, profile, favorites) uses it. The owner is the only exception (`getListing` adds `OR sellerId = me`), so they see SOLD / REMOVED read-only.
- A hidden listing answers **404**, not 403: 403 would confirm that it exists.

**Hard or soft delete?**
- "Remove" marks the row REMOVED (`removedAt`, `removedById`); the row stays because chats, reports and the audit log reference it (and `onDelete: Restrict` forbids deleting it). What is deleted: its favorites and its photos (rows, then files).

**Why notify before deleting favorites?**
- The favorites table *is* the list of people to tell. In one transaction: conditional update → `notify` favoriters + chatters → delete favorites → delete photo rows. After the commit: delete the files.

**Photo upload order.** File processing (sharp) can be slow, so it happens before any transaction: check type → re-encode → write files → short transaction (`FOR UPDATE`, re-check owner / state / count, insert row) → if anything fails, delete the files. A removal never waits for an upload, and an upload that arrives after a removal is refused and cleaned up.

## 3. How it works
```
browser ──POST /api/listings/:id/sell {buyerId}──▶ routes.ts   (HTTP only: validate with the shared Zod schema)
                                                 ▶ service.sellListing(id, actorId, buyerId)   (the rules)
                                                     transaction:
                                                       owner? (else 404)
                                                       buyer chatted? (else 400 INVALID_BUYER)
                                                       updateMany WHERE status IN (AVAILABLE, RESERVED) → 0 rows? 404/409
                                                       notify watchers (LISTING_SOLD) + buyer (LISTING_SOLD_TO_YOU)
                                                 ▶ dto.toListingDetailDto  (mapping function, no raw rows)
```
- `backend/src/modules/listings/routes.ts`: HTTP only. `service.ts`: all rules, no Express types, so the public API (F06) calls the same functions. `dto.ts`: mapping. `visible.ts`: `visibleListings`.
- `GET /api/listings` is the list the home page uses; F08 (search) adds filters to the same `searchListings` function.
- Frontend: `features/listings/` (form with React Hook Form + the shared schema, `PhotoManager` with `uploadWithProgress`, `OwnerActions`, `MarkSoldDialog`).

## 4. The rules that keep it safe and correct
State machine:
```
AVAILABLE ⇄ RESERVED
   │            │
   ├── sell ────┴──▶ SOLD     (final)
   └── remove ──────▶ REMOVED (final; F14: moderators may remove from any state)
```
- Editing and photo changes: only AVAILABLE / RESERVED (`409 LISTING_NOT_EDITABLE`). Wrong state for reserve / sell / remove: `409 INVALID_LISTING_STATE`.
- Not your listing: always `404` (never "forbidden").
- Strict Zod: unknown fields are refused, so nobody can send `status` or `sellerId` (mass assignment). Prices are whole numbers 0…10 000 000, keys come from the fixed lists.
- `PHOTO_LIMIT` (409) at the 6th photo; its files are deleted.
- `INVALID_BUYER` (400): the buyer must have a conversation about this listing and not be deleted.
- Favorites: idempotent; `CANNOT_FAVORITE_OWN`; `/api/me/favorites` only lists still-visible listings.
- Notifications are grouped per listing (`groupKey = listing:<id>`): one row per person, updated to the latest event.
- Tests: `backend/test/listings.test.ts`, `listings-state.test.ts` (two simultaneous sells → one 200 + one 409), `listings-photos.test.ts` (6 simultaneous uploads → exactly 5 stored; slow upload during removal).

## 5. How to change it
- **Allow 8 photos:** change `LIMITS.photosPerListing` in `shared/src/common.ts` (the service, the frontend manager and the tests read it) and the "5" in the three translation texts.
- **Add a state (e.g. `ARCHIVED`):** add it to the Prisma enum + a migration, to `LISTING_STATUSES` in `shared/src/lists.ts`, then write one function in `service.ts` that calls `changeStatus(tx, id, actorId, [from states], { status })`, one route, and the translations `statuses.ARCHIVED`. Decide if it is visible: edit `visibleListings`.
- **Add a field (e.g. `brand`):** Prisma column + migration, `listingFields` in `shared/src/listings.ts`, the DTO mapping, the form field and translations.

## 6. Words to know
- **Conditional update:** an `UPDATE` with the expected current state in its `WHERE`; it changes 0 rows if someone else moved first.
- **Optimistic locking:** a version number checked at write time; we did not need it.
- **`SELECT … FOR UPDATE`:** locks the row until the end of the transaction; others wait.
- **Mass assignment:** a client sending fields it must not set (`status`, `sellerId`); prevented by strict schemas.
- **Mapping function (DTO):** code that builds the API answer field by field from a database row.
- **Idempotent:** doing it twice has the same effect as once (favorite, unfavorite).
- **Soft delete:** keep the row, mark it as removed.
- **Grouped notification:** one row per (user, `groupKey`) that is updated instead of adding a new one.
