# Seller ratings — explained (Part 1, kbarkan)

> Short template (Part 1). Files: `backend/src/modules/ratings/`, `shared/src/ratings.ts`, `frontend/src/features/ratings/`, `frontend/src/components/ui/StarRating.tsx`.

## 1. Why this feature exists
A marketplace between strangers needs trust. After a sale the buyer can say how it went, and the next buyer sees the seller's average before writing to them. It reuses what the listings feature already records: the buyer chosen when the seller marks the item sold.

## 2. The choices we made

**Who may rate?**
- Options: (a) any logged-in user, (b) anyone who chatted, (c) only the recorded buyer.
- Chosen: (c) `Listing.buyerId`.
- Why: it is the only option where a rating always corresponds to a sale the seller confirmed. With (a) or (b) a competitor or a friend could pump or sink the average. "Sold outside jotia" has no buyer, so there is nothing to rate: that is intended.

**How do we make it "once per sale"?**
- Options: check in code only / unique index only / both.
- Chosen: both. A friendly check gives the normal 409; the unique index on `Rating.listingId` is the real guard. Two requests at the same instant: one insert wins, the other raises Prisma's `P2002`, which we catch (outside the transaction, since a failed statement aborts it) and turn into the same 409 `ALREADY_RATED`.

**Does the listing's status matter?**
- Options: must be SOLD now / only the sale facts (`soldAt`, `buyerId`).
- Chosen: the sale facts. A moderator can remove a sold listing (design §9); the rating is about the sale, so the buyer keeps the right and an existing rating stays. Rating and removal at the same moment both succeed because they touch different rows and we do not lock.
- Side effect: the buyer can open the SOLD listing page (a small extra `OR` in `getListing`); strangers still get 404. If the listing was removed, the page is a 404 for the buyer, but the API still accepts the rating.

**Average: computed on read or stored counter?**
- Chosen: computed on read with one aggregate (`_avg`, `_count`) filtered by `sellerId` (indexed), rounded to one decimal.
- Why: nothing can drift; no counter to update when ratings, accounts or listings change. A counter pays off only when the aggregate becomes slow (hundreds of thousands of ratings per seller) or when we sort sellers by rating; then we would store `ratingSum` + `ratingCount` on `User` and update them in the same transaction as the insert.

**Which errors?**
- 404 when you cannot even see the listing (never confirm that it exists), 409 `CANNOT_RATE` (not sold / sold outside jotia), 403 `NOT_THE_BUYER` (you can see it, but you are not the buyer, e.g. the seller), 409 `ALREADY_RATED`. The server sends codes; the frontend translates them.

**Edit / delete?** Not in this version: a rating is history and editing needs extra rules. Documented in section 5.

## 3. How it works
1. The seller marks the item sold to Sara (`POST /api/listings/:id/sell`): `buyerId` and `soldAt` are stored and Sara gets LISTING_SOLD_TO_YOU (click → the listing).
2. Sara opens `/listings/:id`. `getListing` lets the recorded buyer see a SOLD listing and adds `canRate: true`, `myRating: null` (`ratingStateFor`). `RateSeller` shows the star radio group and the comment box (React Hook Form + a Zod schema, same limits as the server).
3. `POST /api/listings/:id/rating` → `validate(createRatingSchema)` → `createRating`: one transaction reads the listing, checks the rules in order, inserts the row and calls `notify` (RATING_RECEIVED to the seller). The Socket.IO push happens after the commit.
4. The page refetches: `myRating` is set, so "Your rating" is shown read-only.
5. `GET /api/users/:username` includes `rating: { average, count }` (`ratingSummary`); `GET /api/users/:username/ratings?page=` lists them newest first (same 404 as the profile for banned or deleted users). A deleted rater appears as "Deleted user"; the rating stays.

## 4. The rules that keep it safe and correct
- Strict Zod schema: `stars` must be an integer 1–5 (the string `"5"` or `2.5` is refused), `comment` ≤ 500 characters trimmed, unknown fields refused (`raterId`, `sellerId` can never be sent). The database also has a CHECK on stars.
- `raterId` always comes from the session, `sellerId` from the listing: the client chooses neither.
- Mapping functions: the API never returns raw rows (no `raterId` / `sellerId`; a deleted rater has no name or avatar).
- Comments are shown with `dir="auto"` and escaped by React.
- Banned seller → their ratings list is a 404 like their profile.

## 5. How to change it
- **Allow editing within 7 days:** add `PATCH /api/listings/:id/rating`; in the service, load the rating by `listingId`, check `raterId = me` and `createdAt > now - 7 days` (else 409), update `stars` / `comment`. In the frontend, pre-fill the form from `myRating`.
- **Show the average on listing cards:** add the rating to the seller part of the card query (one `groupBy sellerId` for the whole page, never one query per card) and render `<StarRating>` in `ListingCard`.
- **Let moderators delete an abusive comment:** a `DELETE /api/mod/ratings/:id` route with the rank rule and an audit row, like listing removal.

## 6. Words to know
- **Aggregate query:** one SQL statement that computes a value over many rows (`AVG`, `COUNT`).
- **Unique index:** the database refuses two rows with the same value; our protection against double submission.
- **P2002:** Prisma's error code for a unique-constraint violation.
- **Mapping function:** the function that turns a database row into the object the API sends.
- **Radio group:** a set of `<input type="radio">` with the same name; the browser gives the arrow-key behaviour and a group name to screen readers.
- **Plural forms:** Arabic has six (zero, one, two, few, many, other); i18next picks the right key (`ratings.summary_few`…) from `count`.
