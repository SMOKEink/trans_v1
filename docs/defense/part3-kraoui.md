# Defense kit — Part 3 (kraoui)

## Module evidence map
| Module (points) | Subject requirement | Where in the code | Demo in < 1 minute |
|---|---|---|---|
| Custom design system (Minor, P3) | A set of reusable components with a consistent design: at least 10 components, color palette, typography, icons | `frontend/src/components/ui/` (Button, ButtonLink, Input, Textarea, Select, Field, Checkbox, Card, Badge, ConditionBadge, StatusBadge, PriceTag, Avatar, Dialog, Tabs, Pagination, EmptyState, Spinner, Skeleton, ListingCard) + `frontend/src/styles.css` (palette, fonts) + lucide icons | `make dev`, open `/__gallery`: every component; point at the tokens in `styles.css` |
| Mandatory part: Privacy Policy and Terms of Service | Pages reachable and with relevant content | `frontend/src/pages/LegalPage.tsx`, text in `legal.*` of `frontend/src/i18n/{en,fr,ar}.json`, footer links in `layout/Footer.tsx` | Click Privacy and Terms in the footer; switch language; show the forbidden-items list |
| Mandatory part: responsive, works on several devices | Website is responsive | `layout/` (`Navbar`, `MobileNav`), Tailwind breakpoints, `docs/screenshots/lovable/*-mobile.png` | Narrow the window to 320 px: compact navbar + bottom bar with the Sell button |
| Mandatory part: no console errors | Console clean | `e2e/fixtures.ts` console guard, `hydrateFallbackElement` in `router.tsx` | Open DevTools, browse home, legal pages, 404 |
| Advanced search with filters, sorting and pagination (Minor, 1) | Search with filters, sorting and pagination (check the exact line in the subject PDF: filters = category, city, condition, price range; sorting = newest, price up, price down; pagination = page numbers with total) | Filters + sorts: `backend/src/modules/listings/search.ts`, schema `shared/src/listings.ts` (`listListingsQuerySchema`); pagination: `service.ts` → `pageOfListings`; UI: `frontend/src/features/search/` | `/search`: type a word, pick a category, sort by price, press Back, reload |
| Support for multiple languages (Minor, 1) | "Support for multiple languages (at least 3 languages), language switcher in the UI, all UI text translated, users can set their default language" (check the exact line in the subject PDF). | 3 languages: `frontend/src/i18n/{en,fr,ar}.json`; switcher: `components/LanguageSwitcher.tsx` (navbar + footer); all text translated: `scripts/check-i18n.mjs` (same keys, every server code, notification type, category, city, condition, status, role, reason, audit action has its key) + `scripts/check-hardcoded-text.mjs` (no untranslated JSX text or `aria-label` / `title` / `alt` / `placeholder`); dates, prices, numbers: `lib/format.ts` (`Intl`); default language: browser language on a first visit (`i18n/index.ts`), saved in the browser for guests, saved in the profile (`PATCH /api/auth/me/language`) and applied after login and on reload (`layout/AppShell.tsx`) | Open the site in a French browser: French. Switch to Arabic, log in on another browser: the profile language applies. Show the three `check-*` outputs |
| Right-to-left (RTL) language support (Minor, 1) | "Support for right-to-left (RTL) languages (at least 1), complete layout mirroring, RTL-specific UI adjustments, seamless switching between LTR/RTL" (check the exact line in the subject PDF). | `dir="rtl"` + `lang` on `<html>` (`i18n/index.ts`); logical CSS only (`scripts/check-logical-css.mjs`); `rtl:rotate-180` / `rtl:-scale-x-100` on arrows, chevrons and the send icon (`Pagination.tsx`, `ThreadView.tsx`, `Composer.tsx`, unit-tested in `frontend/test/rtl-i18n.test.tsx`); menus and panels at `end-0`, toasts at the end side, own chat bubbles at the end side, price tag rounded on the start side; user content `dir="auto"`, numbers/usernames/keys `dir="ltr"`; Arabic font first (`styles.css`) | Switch to Arabic on five pages (below); no reload |
| Advanced permissions system (Major, 2), with F11 (kbarkan) | Roles with different permissions; moderators handle reports (check the exact line in the subject PDF) | `backend/src/modules/reports/`, `backend/src/modules/moderation/`, `removeListingAsModerator` in `backend/src/modules/listings/service.ts`, `frontend/src/features/{reports,moderation}/`, rank rule `backend/src/lib/rank.ts`; the Terms page (`legal.*`, forbidden-items list) is linked from the report dialog | Report a listing with user B; as admin open `/mod/reports`, remove it with a reason; show both bells and the audit log |
| Support for additional browsers (Minor, 1) | Full compatibility with at least 2 additional browsers; test and fix all features in each; document limitations; consistent UI/UX across browsers (check the exact wording in the subject PDF) | `playwright.config.ts` (projects chromium, firefox, edge), `scripts/e2e.sh --all`, `make e2e-all`, `e2e/fixtures.ts` console guard, `.github/workflows/ci.yml`, README "Browser support" | 1. `make e2e-all`. 2. Show the report: each spec three times. 3. Open the site in Firefox and Edge side by side with Chrome |

## Likely questions
### Why no UI library (MUI, Chakra…)?
Our rules forbid it and the design-system Minor asks for our own components. Ours are 20-60 lines each, styled with Tailwind tokens, so we can explain and change them live. A library would hide the accessibility work and make RTL and theming depend on someone else.

### How does RTL work?
`i18n/index.ts` sets `dir="rtl"` on `<html>` when the language is Arabic. All spacing/position classes are logical (`ms-`, `pe-`, `start-`, `rounded-s-full`), so the browser flips them. Directional icons use `rtl:rotate-180`. `scripts/check-logical-css.mjs` fails `make check` if anyone writes `ml-`, `pr-`, `left-`… Numbers and dates use `Intl` with the current language.

### How do you guarantee accessible contrast?
We compute it: `scripts/check-contrast.mjs` (in `make check`) reads the colour tokens from `styles.css` and checks every pair the UI uses — white on the green button 7.5:1, white on the red Sell button 5.8:1, muted text 5.8:1, the amber "Reserved" badge 4.7:1, form borders 3.7:1 (WCAG 1.4.11 needs 3), and white hero text over a pure white tile under the black overlay 5.2:1 (AA needs 4.5). Changing a shade that breaks AA fails the build. Errors are never colour alone: `Alert` and `Field` always show an icon and a sentence. Focus is always visible (`:focus-visible`), targets are at least 44 px, inputs have real labels, errors use `aria-invalid` + `aria-describedby`.

### Why the native `<dialog>`?
The browser gives focus trapping, Escape to close, the backdrop and focus return without code. We only bind it to React state and add a title and close button. Less code, fewer accessibility bugs than a hand-made div.

### Why no cookie banner?
We only set essential cookies: the session cookie (needed to stay logged in) and the language choice kept in the browser. Consent is required only for non-essential cookies (analytics, ads), which we do not use. The privacy page says it.

### Is the privacy policy truthful?
It lists exactly what the schema stores (design §5): account fields, hashed session tokens, encrypted 2FA secret and hashed backup codes, listings and photos (EXIF/GPS removed), private messages, friends/blocks/favorites/ratings/reports, notifications deleted after 90 days, hashed API keys, audit log, logs without secrets, backups kept 7 days if enabled. It explains anonymization on account deletion and mentions Moroccan law 09-08 (CNDP).

### What does the home page show when there are no listings?
`HomePage.tsx` fetches the 8 newest listings (`fetchLatestListings`) and passes them to `LatestListings`. While loading it shows a `ListingGridSkeleton`; with none, an `EmptyState` (a framed zellige photo next to the message); on the demo dataset it shows real cards.

### <a id="redesign"></a>Why only red, green, white and black? How do you stop someone adding another colour?
They are the flag's and zellige's colours: Moroccan without fake ornaments (design `06-lovable-design.md`). Green is the primary (calm, repeated everywhere), red is only for "Sell an item" (one red call to action per screen, so selling stands out). In `styles.css`, `--color-*: initial` deletes Tailwind's palette, so `bg-blue-500` does not even exist; `scripts/check-colors.mjs` also refuses `bg-[#…]` and any hex/`rgb()` in the code.

### <a id="lovable"></a>The design comes from Lovable: did you use its code?
No. The Lovable export is a read-only picture of the look, kept in `docs/design/lovable-reference/` and excluded from ESLint, Prettier, tsc and the Docker build. We restyled our own components to match it: tokens in `styles.css` (colours converted from its oklch values), 6 px corners, borders instead of shadows, Fraunces + DM Sans + IBM Plex Sans Arabic. Its code uses a UI library we may not use, is English-only and keeps data in the browser. Show: `06-lovable-design.md` §8 lists every place we chose differently and why (input border contrast, the hero photo, no heart button inside a card link).

### Why is the hero photo not the one in the prototype?
The prototype credits a Ben Youssef photo, but that photo is mostly brown, orange and cream tiles, and our rule is green / red / white / black only. We picked a real Commons photo that fits (a zellige fountain in Rabat, CC BY-SA 4.0), cropped out its brass spout, and credit the author in the README and in a small caption on the hero, as the licence asks.

### Why are the zellige photos never behind text?
On a busy photo, some part of the text always lands on a light tile and becomes unreadable. So photos sit next to text (auth panel, empty-state frame), between sections (bands) or under a solid layer (hero gradient; the search bar on a white panel). They are decorative: `alt=""` + `aria-hidden`.

### Where do the photos come from? Are you allowed to use them?
Wikimedia Commons, each with a free licence (CC BY 2.0/3.0, CC BY-SA 3.0/4.0). Each file is credited (author, licence, link) in the README "Credits" section, as those licences require. We removed their EXIF metadata (one had GPS coordinates).

### Don't big photos make the site slow?
`scripts/zellige/build-photos.mjs` makes WebP files at 640/1280/1920 px, each ≤ 300 KB. `srcset` + `sizes` let a phone download the 640 px file only. Only the hero loads eagerly with `fetchpriority="high"`; all others are `loading="lazy"`. File names contain a content hash (Vite), so they cache well.

### Why skeletons instead of spinners?
A skeleton has the shape of the content, so the page does not jump when data arrives and the user already sees where things will be. The spinner stays only inside a button that is working.

### <a id="search"></a>Why not Elasticsearch (or Meilisearch)?
We have one database and a few thousand listings. `contains` on a normalized column with a trigram index answers in milliseconds and adds nothing to run, secure or keep in sync. Elasticsearch would be a second store with its own container, a sync job and failure modes. We keep the door open: `searchListings` is one function, so a different engine could replace `search.ts` without touching routes or UI.

### How are French accents and Arabic variants matched?
`normalizeSearchText` (in `shared/`) lowercases, removes combining marks (French accents and Arabic tashkeel), maps أ / إ / آ to ا, ة to ه and removes tatweel. It runs on the listing when it is saved (`searchText` column) and on the query when it is searched, so `telephone` finds `Téléphone` and `احمد` finds `أحمد`. Tests: `backend/test/search.test.ts`.

### How do you avoid SQL injection and `%` wildcards?
Prisma sends values as bound parameters, so text is never part of the SQL. Sorts are a whitelist of names mapped to fixed orders, never a column from the client. `%`, `_` and `\` are LIKE wildcards that Prisma does not escape, so `escapeLike` escapes them: searching `%` finds only the listing that contains a percent sign (test with `100% cotton_shirt`).

### What if two listings have the same price?
Every sort ends with `id` as a tie-breaker, so the order is total and stable. Without it PostgreSQL may return equal rows in a different order on page 1 and page 2, repeating one listing and losing another. The test pages through 7 identical listings with `pageSize=2` for every sort and checks no duplicates and no gaps.

### Why debounce and cancel?
Debounce: one request 300 ms after the last keystroke instead of one per letter. Cancel: TanStack Query passes an `AbortSignal` to the request; when the filters change the old request is aborted, so a slow old answer cannot replace a newer one. `keepPreviousData` keeps the old results on screen meanwhile.

### Why are the filters in the URL?
One source of truth: Back/Forward, reload and shared links restore the exact search. Typing replaces the history entry, a deliberate choice adds one; any filter change resets the page to 1.

### What does a hand-edited URL do?
The page ignores invalid values (`readFilters`). If someone calls the API directly with garbage (`sort=; DROP TABLE`, `minPrice=-1`, `q` of 101 characters, `?q=a&q=b`) the strict schema answers 400 with field codes, never 500.

## Demo script
1. No account needed. Open `/` on desktop, then at 390 px (bottom bar + Sell button).
2. Switch to Arabic in the footer: everything mirrors. Open `/privacy` and `/terms`.
3. Open `/does-not-exist` for the 404.
4. In `make dev`, open `/__gallery` and tab through the components with the keyboard.
5. Point out: tokens in `styles.css`, `components/ui/index.ts`, `check-logical-css.mjs`.

### Demo: search (F08)
1. Open `/search` as a guest. Type `telephone`: a listing titled `Téléphone` appears, the URL gets `?q=telephone`.
2. Pick a category, then sort by price; press Back twice: filters are undone step by step. Reload: same search.
3. Try `%` in the box: only a listing with a percent sign matches.
4. `curl -sk 'https://localhost:8443/api/listings?sort=;DROP'` gives 400 with codes.
5. Narrow to 390 px: the "Filters (n)" button opens the dialog. Switch to Arabic: layout mirrors and the count uses Arabic plural forms.

## F14 — Reports and moderation

### Evidence
The rows are in the module evidence map at the top of this file.

### Likely questions
### Can a moderator remove an admin's listing? <a id="f14-rank"></a>
No: 403. Acting on a listing is acting on its seller, so the rank rule applies to the seller's role. It is inside the conditional update (`seller.role in roles below mine`), so a promotion at the same moment cannot slip through. Test: `moderation.test.ts` "rank rule on the seller". An admin can remove a moderator's listing.

### Why does the reporter not see the outcome?
`REPORT_HANDLED` carries only the report id. Telling the reporter "we banned X" leaks a decision about a third person and invites revenge; the moderator's note is for staff. The reporter still learns that someone looked at it.

### What happens to a SOLD listing removed by a moderator?
It becomes REMOVED (any state is allowed). The photos and favorites go, the seller is told with the reason, favoriters and chatters are told, chats become read-only (`canSendMessage` → `LISTING_REMOVED`). The rating stays: it records a real sale.

### Can moderators read private chats?
No. The queue shows the listing or the user and the reporter's comment. There is no moderator route on conversations at all; the Terms say so.

### How is every action traced?
`audit()` is called in the same transaction as the action: `LISTING_REMOVED` (with the reason), `REPORT_RESOLVED`, `REPORT_DISMISSED`, and F11's `USER_BANNED`. If the action rolls back, so does its line. Admins read them in `/admin/audit`.

### Two moderators handle the same report at once?
The update is `where status = 'OPEN'`. One gets 204, the other 409 `REPORT_ALREADY_HANDLED`; only one audit line and one notification exist. Test: "two moderators at once".

### Why one table for both kinds of report?
One queue, one set of routes; a CHECK (`num_nonnulls(listingId, targetUserId) = 1`) forbids two or zero targets even if the code is wrong. The Zod schema has the same rule for a clean 400.

### Why no automatic hiding after N reports?
It would let a few fake accounts hide any listing. Humans decide; the queue shows "N other open reports on this" to help them.

### Can I spam reports?
10 per 10 minutes per user (429), one open report per target (409), and you cannot report yourself or your own listing (400).

### Demo: reports and moderation (F14)
1. Two browser profiles: seller A (with a listing), reporter B. Admin account ready.
2. B opens A's listing, clicks "Report this listing", chooses "Forbidden item" (point at the link to the Terms list), writes a comment, sends. Try again: "You already reported this".
3. Admin: the bell shows a new report; open `/mod/reports`: oldest first, comment, "other open reports" hint.
4. Click "Remove the listing", reason prefilled, confirm. Show the toast, the Resolved tab.
5. A's bell: removed by a moderator, with the reason. B's bell: "handled", no details. A guest opening the listing gets the 404 page.
6. `/admin/audit`: the `LISTING_REMOVED` and `REPORT_RESOLVED` lines. Log in as a moderator and show that an admin's listing has no remove button (rank rule, `flags`).

## F15 — Languages and RTL <a id="f15"></a>

### Evidence
The rows are in the module evidence map at the top of this file.

### Likely questions
### How do you guarantee nothing is untranslated?
Three scripts in `make check` (and CI). `check-i18n` compares the three JSON files key by key, verifies every literal `t('…')`, and verifies the keys built at runtime: for each entry of `ERROR_CODES`, each notification type, category, city, condition, status, role, report reason, validation code, read-only reason and audit action, the key exists in all three languages. `check-hardcoded-text` parses the `.tsx` with the TypeScript parser and fails on any JSX text or visible attribute that is not a `t()` call. `check-logical-css` forbids `left/right` classes. The tests of those scripts are in `frontend/test/rtl-i18n.test.tsx`.

### What is not translated, and why?
User content: listing titles and descriptions, usernames, bios, chat messages, report comments, ban reasons, file names. They belong to the user, and we cannot know their language. We only display them correctly in both directions.

### How does an Arabic title on an English page (or a French message in an Arabic chat) display?
Each user text element has `dir="auto"`: the browser looks at the first strong letter and aligns and orders that element by it. Inside a translated sentence the text is wrapped by `isolate()` (Unicode isolate characters), so the quotes and the full stop around it stay where the sentence needs them. Usernames, emails, codes and API keys are `dir="ltr"`. Test: `rtl-i18n.test.tsx` ("user content is not translated and aligns by itself").

### Why do you show the price differently in Arabic?
We do not format it: `Intl.NumberFormat('ar-MA', { style: 'currency', currency: 'MAD' })` does (`1.500 د.م.`). The browser also decides the position of the symbol and the direction marks. We keep Western digits (`ar-MA`) like the rest of the site; `ar-EG` would give ١٥٠٠.

### How does a server error become a sentence?
The server sends `{ error: { code: 'EMAIL_TAKEN' } }`. `lib/errors.ts` looks up `errors.EMAIL_TAKEN` in the current language. Field errors are codes with a limit (`TOO_SHORT:8`). The `message` field is for developers only. Even the 503 page for 42 has no words.

### How do you add a language?
Six steps, listed in `docs/learn/part3/languages-and-rtl.md` section 5: a JSON file, `SUPPORTED_LANGUAGES` and `resources`, a locale in `format.ts`, the `language.*` names, the Prisma/shared `Language` enum, and plural forms. The checks tell you what you forgot.

### Why isn't search flipped but the send icon is?
Direction means something for the paper plane, arrows and chevrons ("forward" must point the reading direction). A magnifier, heart, bell, upload or trash can has no direction. We follow that rule icon by icon.

### Do you handle plurals in Arabic?
Yes: i18next picks `_zero`, `_one`, `_two`, `_few`, `_many` or `_other` from `Intl.PluralRules` (6 forms in Arabic). Examples: `search.results`, `notifications.bellLabel`, `NEW_MESSAGES`. Other counts are phrased as "Requests (3)" to avoid grammar problems.

### What still needs a human?
Native proofreading of `fr.json` and `ar.json` (tone, legal pages). The scripts check that text exists, not that it is good.

### Demo: Arabic on five pages in under a minute
1. Home: switch with the footer or navbar selector. Everything flips: logo and search to the right, bottom bar order on a phone, category grid starts at the right.
2. `/search`: filters at the right, pagination arrows point toward the reading direction, price tags have their hole at the start side, result count in Arabic.
3. A listing page: title and description aligned by their own language (create one with an Arabic title while the site is in English).
4. `/messages`: your bubbles at the left (end side), the send plane points left.
5. Bell panel: opens toward the inside; the price notification shows `1.500 د.م.`.
Then show `make check` printing the three checks.

## F19 — Additional browsers <a id="f19"></a>

### Evidence
The rows are in the module evidence map at the top of this file.

### Likely questions
#### Which differences did you hit?
Chrome and Edge print a console line for a failed request (401 on a wrong password); Firefox does not. Firefox needs the Blob URL of the backup-codes download to live a few seconds, so we release it after 10 s. We avoid clipboard reads in tests because permissions differ. The certificate warning page differs per browser.

#### How do you know every feature works in each browser?
The whole E2E suite (signup, 2FA, listings with photos, live chat, search, Arabic RTL, admin, API) runs in Chrome, Firefox and Edge, and a test fails on any console error or warning. CI runs it in all three.

#### Why Playwright projects and not BrowserStack?
Same specs and fixtures, free, runs in CI and on a laptop. A grid would add an account, a network dependency and a second setup.

#### What about Safari?
Not tested; it is a documented limitation. Adding it is one project (`devices['Desktop Safari']`) and `npx playwright install webkit`.

#### What if Edge is not installed?
`make e2e-all` says so and runs Chrome and Firefox; the install command is printed. Honest status: Chrome and Firefox were run locally (28/28 each); Edge could not be installed on the build machine without `sudo`, so the Edge column is verified by CI (which installs it) and must be run once by the team (`sudo npx playwright install --with-deps msedge`, then `make e2e-all`) before the evaluation.

### Demo script
1. Run `npx playwright test e2e/auth.spec.ts --project=firefox --headed`, then `--project=edge --headed`.
2. Point out: the console guard, the three projects in `playwright.config.ts`, the README section with versions and limits.
