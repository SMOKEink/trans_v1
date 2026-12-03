# Search — explained (Part 3, kraoui)

## 1. Why this feature exists
- A marketplace is useless if you cannot find things. Search must work for guests, in French and Arabic spelling variants, and must stay fast and safe.
- It covers the module "Advanced search with filters, sorting and pagination" (Minor, 1): text search, filters (category, city, condition, price range), three sorts, page numbers.

## 2. The choices we made
- **How to match text.** Options: PostgreSQL full-text search (`tsvector`), Elasticsearch / Meilisearch, `ILIKE` on a normalized column with a trigram index. Chosen: `contains` (SQL `LIKE '%word%'`) on `Listing.searchText` + a partial `pg_trgm` GIN index. Why it wins: one database, no extra container, no sync job between two stores, and the code is 40 lines we can explain. Full-text search needs one language dictionary per row (we have French, Arabic and English mixed) and does not match the middle of a word; Elasticsearch / Meilisearch are excellent but add a service to run, secure and keep in sync, which is too much for a few thousand listings.
- **Accents and Arabic spelling.** `normalizeSearchText` (in `shared/`) lowercases, removes combining marks (French accents and Arabic tashkeel), unifies أ / إ / آ to ا, ة to ه, removes tatweel. The SAME function runs when a listing is saved (`createListing`, `updateListing`) and when a search is typed, so both sides are always spelled the same.
- **Several words.** Every word must be found (AND), in any order. Simple and predictable; no ranking to explain.
- **Page numbers or cursor.** Search uses page numbers (`page`, `pageSize`, `total`): people jump to page 3, and the URL can hold the page. A cursor ("load more") is used for chat history, where nobody jumps. Cost of page numbers: a `COUNT` per request, fine at our size.
- **Sorting.** The client sends a NAME (`newest`, `price_asc`, `price_desc`), never a column. Every sort ends with `id` as a tie-breaker, otherwise two listings with the same price could swap places between page 1 and page 2 (one repeated, one lost).
- **Filters in the URL.** `/search?q=bike&category=sports&sort=price_asc&page=2`. Options: React state, or the URL. The URL wins: Back/Forward, reload and "share this search" work for free, and there is no second copy of the state to keep in sync. Typing uses `replace` (no history entry per keystroke); a deliberate choice (select, page) uses `push` so Back undoes it. Any filter change resets `page` to 1.
- **Debounce + cancel.** The text box waits 300 ms after the last keystroke before writing the URL, so "bike" is one request, not four. TanStack Query gives each request an `AbortSignal`; when the key changes, the old request is aborted, so a slow old answer can never overwrite a newer one. `placeholderData: keepPreviousData` keeps the old results (dimmed) while the new ones load: no flicker.
- **Phone layout.** Filters sit in a side column on wide screens and in our `Dialog` on phones, with a "Filters (2)" button showing how many are active.

## 3. How it works
1. `frontend/src/features/search/search-params.ts`: `readFilters(URLSearchParams)` and `writeFilters(filters)`. Bad values in a hand-edited URL are ignored.
2. `SearchPage.tsx` reads the filters from the URL on every render, calls `useQuery` with `fetchSearch(filters, signal)` (`search-api.ts`), and every change calls `setSearchParams`.
3. `use-debounced-field.ts`: the text box and the two price boxes. Typing is instant, the URL is written after 300 ms, and if the URL changes by itself (Back) the box follows.
4. `FiltersPanel.tsx`: selects (category, city sorted with `Intl.Collator` by `sortedCities`, condition) and price boxes validated with the SAME shared schema as the server (a wrong range shows a translated error and is not sent).
5. `GET /api/listings` → `routes.ts` validates `req.query` with `listListingsQuerySchema` (`shared/src/listings.ts`) → `service.searchListings(query)` → `search.ts`:
   - `searchWhere(query)`: `visibleListings` + the filters + one `contains` per word;
   - `searchOrder(sort)`: the whitelist of orders;
   - `pageOfListings` runs `findMany` + `count` in parallel and maps rows with `toListingCardDto`.
6. `searchListings` has no Express in it, so the public API (F06) calls the same function.

Check the index is used on real data (in `make db`):
```sql
EXPLAIN ANALYZE SELECT id FROM "Listing"
 WHERE "searchText" LIKE '%samsung%' AND status IN ('AVAILABLE','RESERVED');
```
With a few rows PostgreSQL prefers a sequential scan (cheaper), which is correct. With thousands of rows you should see `Bitmap Index Scan on "Listing_searchText_trgm_idx"`. A trigram index needs words of 3+ letters to help; shorter ones fall back to a scan, still correct.

## 4. The rules that keep it safe and correct
- **Validation.** `listListingsQuerySchema` is strict: unknown keys, repeated parameters (`?q=a&q=b`), arrays and objects (`q[a]=b`) all give 400, never 500. Prices are digits only (so `1e9`, `-1`, `1.5` and `""` are refused), 0 to 10 000 000; `minPrice` > `maxPrice` gives the field error `PRICE_RANGE`; `q` is at most 100 characters and may not contain the NUL character (PostgreSQL cannot store it, it would be a 500).
- **No SQL injection.** Prisma sends the text as a bound parameter, never glued into the SQL. Sorting uses a whitelist, never a column name from the client.
- **`%`, `_` and `\` are literal.** In `LIKE`, `%` means "anything" and `_` "any one character". Prisma's `contains` does NOT escape them (we tested: `%` would match every listing), so `escapeLike` in `search.ts` puts a backslash before them. The test with the listing `100% cotton_shirt` proves `%`, `_`, `100%` match literally and `pl_in` does not match `plain`.
- **Visibility.** `visibleListings` is always in the `where`: only AVAILABLE and RESERVED listings of sellers who are neither banned nor deleted. SOLD and REMOVED never appear.
- **Mapping.** The result is `ListingCardDto` (no `searchText`, no `sellerId`).
- **Accessibility.** Every control has a label; the count sits in an `aria-live="polite"` region so screen readers hear "23 results"; the results are dimmed and `aria-busy` while updating.
- **Plurals.** The count uses i18next plurals. Arabic needs six forms (zero, one, two, few = 3-10, many = 11-99, other = 100+). Our check script wants identical keys in all languages, so en and fr also contain the six keys (same text for the unused forms).

## 5. How to change it
- **Add a filter** (for example "negotiable only"): 1) `listListingsQuerySchema` in `shared/src/listings.ts`: `negotiable: z.enum(['true']).optional()`; 2) `searchWhere` in `search.ts`: `...(query.negotiable ? { negotiable: true } : {})`; 3) frontend: add the key to `SearchFilters` / `readFilters` / `writeFilters` in `search-params.ts` and a `Checkbox` in `FiltersPanel.tsx`; 4) `search.*` translations in the three languages; 5) a test in `backend/test/search.test.ts`.
- **Add a sort**: add its name to `LISTING_SORTS` (shared), one line in `ORDERS` (`search.ts`, ending with `id`), one translation `search.sorts.<name>`, and a test that pages through equal values.
- **Search the seller name too**: add `OR` on `seller.username` in `searchWhere` (and think about the index: usernames are not in `searchText`).

## 6. Words to know
- **Normalization**: turning different spellings of the same word into one form (`Téléphone` and `telephone`).
- **Trigram**: a group of 3 letters; `pg_trgm` indexes them so `LIKE '%abc%'` does not need to read every row.
- **GIN index**: an index type that maps many small keys (here trigrams) to rows.
- **Partial index**: an index with a `WHERE`; ours only covers AVAILABLE and RESERVED rows, so it stays small.
- **Tie-breaker**: a second sort key (`id`) that makes the order total, so paging is stable.
- **Debounce**: wait until the user stops typing before acting.
- **AbortSignal**: the browser's way to cancel a `fetch`.
- **Plural forms**: the language-specific word forms for a count (CLDR categories zero / one / two / few / many / other).
