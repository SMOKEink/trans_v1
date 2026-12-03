# Defense kit — Part 1 (kbarkan)

## Module evidence map
| Module (points) | Subject requirement (exact line) | Where in the code | Demo in < 1 minute |
|---|---|---|---|
| Frameworks (2) | Use a framework for both the frontend and backend | `frontend/` (React), `backend/src/app.ts` (Express) | open the site, show `app.ts` and a React page |
| ORM (1) | Use an ORM for the database | `backend/prisma/schema.prisma`, `backend/src/lib/db.ts` | show the schema, `make db` → `\dt`, a typed query in a service |
| Mandatory: Docker | single command to launch | `docker-compose.yml`, `Makefile` | `make fclean && make` |
| Mandatory: HTTPS | HTTPS for the backend | `infra/nginx/nginx.conf`, `generate-cert.sh` | browser lock icon, `curl -k https://localhost:8443/api/health` |
| Mandatory: validation | validate all forms and user input (frontend and backend) | `shared/src/`, `backend/src/lib/validate.ts` | send garbage with curl → 400 with codes |
| Standard user management (2, shared with profiles) | Users can sign up, log in and log out; secure sessions | `backend/src/modules/auth/{routes,service}.ts`, `backend/src/lib/sessions.ts`, `frontend/src/features/auth/` | sign up → logout → login → Settings → Security (sessions list, log out others) |
| Standard user management: re-confirmation | Sensitive changes need the current password | `service.ts` → `changePassword`, `changeEmail` | change password with a wrong current password → field error |
| File upload (Minor, 1; shared with chat attachments F09) | Several file types accepted, validated on client and server, safely stored | `backend/src/lib/files.ts`, `backend/src/lib/upload.ts`, `frontend/src/lib/upload.ts`, `backend/test/files.test.ts` | Settings → Profile → upload an avatar (progress bar), try a `.txt` renamed `.png` → refused |
| Standard user management: profile (2, shared) | Users can update their profile, upload an avatar (default if none), see other users' profiles | `backend/src/modules/users/`, `frontend/src/features/profile/` | change bio + username, upload / remove avatar, open `/u/<name>` as a guest |
| Standard user management: user-generated content (2, shared) | Users create, edit and delete their own content; others see it | `backend/src/modules/listings/{routes,service,visible,dto}.ts`, `shared/src/listings.ts`, `frontend/src/features/listings/` | `/sell` → publish → edit the price → mark sold → `/me/listings` tabs; open someone else's listing: no owner buttons |
| File upload: listing photos (Minor, shared) | Up to 5 photos per listing, validated on client and server, safely stored | `service.ts` → `addPhoto` / `attachStoredPhoto`, `frontend/src/features/listings/PhotoManager.tsx`, `backend/test/listings-photos.test.ts` | add 5 photos with progress bars, the 6th is refused; delete one; remove the listing → files gone from `uploads/public/listings/` |
| Advanced permissions system (Major, 2) | View, edit and delete users; roles; different views and actions per role | `backend/src/lib/rank.ts`, `backend/src/modules/admin/{routes,service,dto}.ts`, `backend/src/lib/anonymize.ts`, `backend/src/lib/audit.ts`, `frontend/src/features/admin/`, `backend/test/admin*.test.ts` (rank-rule matrix) | log in as a super admin → `/admin/users` → open a user: buttons depend on role → ban with a reason → `/admin/audit` shows it; log in as a moderator: only Ban / Unban; (reports + moderators come with F14) |
| Standard user management: delete my account | Users can delete their account | `backend/src/modules/account/`, `backend/src/lib/anonymize.ts`, `frontend/src/features/account/DeleteAccountSection.tsx`, `backend/test/account-delete.test.ts` | Settings → Profile → Delete my account (password) → full page load to the home page with a goodbye toast; the profile URL is a 404; sign up again with the same email |
| Remote authentication with OAuth 2.0 (Minor, 1) | Implement remote authentication with OAuth 2.0 (42) | `backend/src/modules/oauth42/{fortyTwoClient,service,routes}.ts`, `shared/src/oauth42.ts`, `frontend/src/features/oauth42/`, `backend/test/oauth42.test.ts` (fake 42 server) | `/login` → "Log in with 42" → authorize → logged in; no credentials → disabled button and `curl -ik .../api/auth/42` → 503 |
| Seller ratings (P3, social story) | Users can rate; ratings shown on profiles | `backend/src/modules/ratings/`, `shared/src/ratings.ts`, `frontend/src/features/ratings/`, `backend/test/ratings.test.ts` | seller marks an item sold to a chatter → log in as the buyer → open the listing → rate 4 stars → open the seller's `/u/<name>`: average and comment; the seller's bell shows it |

## Likely questions
### <a id="foundation"></a>Why sessions in the database and not JWT?
A session row can be deleted: logout, "log out everywhere", ban and role changes take effect at the next
request. A JWT stays valid until it expires unless you add a blocklist — which is a session table again.
Cost: one indexed lookup per request, negligible here. The cookie holds a random token; the DB only its
SHA-256 hash, so a database leak does not give working cookies.

### What happens if the `.env` is wrong?
`backend/src/lib/config.ts` validates it with Zod at start-up; the container stops with the list of bad
variables (names only, never values). Better to refuse to start than to crash in the middle of a request.

### How do you guarantee bad input never gives a 500?
Every route validates with strict Zod schemas (`validate()`), body-parser and known Prisma errors are mapped
to 4xx in the central error handler, and every route has a "garbage input" test
(`backend/test/helpers/garbage.ts`) asserting 4xx on ~16 kinds of bad bodies.

### What is in a transaction, and what is not?
Only database work. Files are processed before, Socket.IO pushes happen after the commit (`afterCommit`).
A transaction is limited to 5 s; PostgreSQL kills one that stays idle for 10 s; on a deadlock it is retried
once, then 503.

### Why nginx in front of Express?
One origin (no CORS), TLS termination, receiving slow uploads completely before the backend sees them,
serving static files, request IDs. Express alone could do HTTPS, but not all of this as simply.

### How would you scale to a million users?
Several backend instances behind a load balancer; move in-memory state (rate limits, presence) to Redis and
use the Socket.IO Redis adapter; files to S3 (`lib/files` is the only module to change); read replicas for
search. Not needed for the evaluation, so not built (over-engineering).

### <a id="f01"></a>Why bcrypt and not SHA-256 (or Argon2)?
A password hash must be slow on purpose: after a database leak, an attacker can only test a few guesses per
second per core instead of billions. SHA-256 is fast, so it is only right for random secrets (our session
tokens). bcrypt has a built-in salt and a cost setting (12 = about 250 ms). Argon2 is a bit stronger against
GPUs but bcrypt is the simple, well-known choice. `BCRYPT_COST` in `modules/auth/service.ts`.

### Why "email or password incorrect" and not "unknown email"?
So the login form cannot be used to find out which emails have an account. For the same reason an unknown
email still runs one bcrypt comparison against a dummy hash: the response time is the same. Signup does
say "email already used": without email verification we cannot hide it (accepted tradeoff, written down).

### Why rate limit per account + IP pair, not just per IP or per account?
Per account only: anyone could lock a victim out by failing 5 times. Per IP only: an attacker with many IPs
tries each account freely. The pair (email + IP) blocks the attacker's IP on that account, and the real owner
from another IP still logs in (tested). We also keep 30 attempts / minute per account and a loose per-IP
limit. Only failures count against the pair. Counters are in memory (one backend instance); with several
instances they would move to Redis.

### How does "log out everywhere" work?
Sessions are rows. "Log out all others" deletes every row of the user except the current one, and closes the
live Socket.IO connections tied to those sessions. A password change does the same and also gives the
current session a new token. Ban or deletion also stop sessions at the next request.

### Why is there no "forgot password"?
It needs sending emails (a single-use token, stored hashed, valid 30 minutes). Email sending is outside the
plan, so we did not ship a half feature. The design notes say how it would be added (one table, one migration).

### What if two people sign up with the same email at the same instant?
The code checks first (for a friendly message), but the real guard is the database's unique constraint. The
loser gets a Prisma "unique violation", which we turn into the same clean 409 `EMAIL_TAKEN`. There is a
concurrency test: two simultaneous signups → exactly one 201 and one 409.

### Why does the session cookie have HttpOnly, Secure and SameSite=Lax?
HttpOnly: JavaScript (so an XSS bug) cannot read it. Secure: only sent over HTTPS. SameSite=Lax: not sent with
cross-site POSTs, which with the `Origin` check blocks CSRF. Tested in `backend/test/auth.test.ts`.

### <a id="f03"></a>How do you stop a fake image, a PHP file named .jpg, or an image bomb?
Three layers in `lib/files.ts`. (1) We ignore the file name and `Content-Type` and read the first bytes
(magic bytes: JPEG `FF D8 FF`, PNG `89 50 4E 47…`, WebP `RIFF….WEBP`, PDF `%PDF-`); anything else is `415`.
(2) Pictures are decoded and re-encoded to WebP by sharp: a file that only *starts* like a JPEG but is not
decodable fails there, and the stored file is a brand new WebP, so nothing hidden survives. (3) sharp has
`limitInputPixels` = 40 MP: a 100-byte PNG declaring 10000x10000 pixels is refused from its header, before
any memory is used (`415`). Tests: `files.test.ts` (fake image, bomb, text renamed .png). The stored name is a
random UUID with our extension, and nginx only serves that folder, so a script can never be executed.

### Why re-encode to WebP?
It removes EXIF (the GPS position of a seller's home), makes sizes uniform (avatar 256x256, photos max 1600 px
+ thumbnail), and files are smaller than JPEG/PNG. `.rotate()` is applied first so phone photos are not sideways.

### Why files on disk and not in the database?
Backups and queries stay light, nginx can serve images directly and cache them, and the database keeps only a
path. For several servers we would move to S3; only `lib/files.ts` would change.

### What if the database write fails after the file is written?
Order (design §2): process + write the file with no transaction open, then a short DB write. If it fails,
`keepFilesUnlessFails` deletes the file (tested: `files.test.ts`). The opposite (delete): the DB row first, then
the file; if the file delete fails we only log it, a leftover file is harmless while a row pointing to a
missing file would be a broken page.

### How are avatars served, and private files?
Public files (avatars, listing photos) live in `uploads/public/`: nginx serves them read-only from the shared
volume, no Node involved. Chat attachments live in `uploads/private/`, which nginx does not know: they can only
be fetched through the API after a session and membership check (F09).

### What does the public profile show, and what if the user is deleted or banned?
Only id, username, avatar, bio, member-since, rating and listings (a mapping function with a whitelist: no
email, no role, no online status). Unknown, deleted (anonymized) or banned users all answer the same `404`.
After a username change the old `/u/oldname` is a 404 (reputation is tied to the account id, not the name).

### <a id="f05"></a>What if two buyers click "sold" at the same time?
Both requests run `UPDATE Listing SET status='SOLD' … WHERE id = ? AND sellerId = ? AND status IN ('AVAILABLE','RESERVED')`.
PostgreSQL applies the first one (1 row changed) and the second finds the status already `SOLD` (0 rows) → we look
the listing up again and answer `409 INVALID_LISTING_STATE`. Test: `listings-state.test.ts` fires two sells at once
and expects exactly one 200 and one 409 (and only the winner gets "sold to you"). Only the **seller** can sell; a
"buyer" cannot click anything, the seller chooses the buyer.

### Why a conditional update and not a lock or a version column?
A lock needs a transaction held open around read-then-write; a version column needs the client to send and
increment it. The conditional update is one atomic statement that already contains the rule ("only if still
available"), no extra column, nothing held. We use a real lock (`FOR UPDATE`) in exactly one place, photo
counting, because "at most 5" is a rule about several rows and cannot be expressed as a `WHERE` on one row.

### What happens to photos and favorites when a listing is removed?
One transaction: conditional update to `REMOVED` → notifications to favoriters and chatters → favorites deleted →
photo rows deleted. After the commit the photo files are deleted from disk (row first, then file; a leftover file
is only logged). The listing row stays (chats, reports and the audit log point at it). Notifications are created
**before** the favorites are deleted, because the favorites are how we know who to tell (decision 04 §3.1).

### Why does a removed listing give 404 and not 403?
403 says "it exists but you may not see it". 404 says nothing, so nobody can probe which ids exist. The same rule
covers SOLD listings, listings of banned sellers and someone else's listing in any edit route. The owner still sees
their own SOLD / REMOVED listings (read-only) through `/api/me/listings` and their own detail page.

### How do you stop someone editing another user's listing?
Every write route does three things: `requireUser`, the strict Zod schema (no `sellerId`, no `status` accepted),
and the service puts `sellerId = actor` **inside the SQL condition** of the update. A different user changes 0 rows
and gets `404`. There is no "check then update" gap to exploit. Tests: someone else's id → 404 and the row is unchanged.

### What if someone uploads a photo while the seller removes the listing?
The upload first writes its files (no transaction), then its short transaction locks the listing row and
re-checks the state. If the removal committed first, the state is `REMOVED` → `409`, and `keepFilesUnlessFails`
deletes the files. The removal itself never waits for the upload (test `listings-photos.test.ts`: removal answers
in under a second while an upload is "in flight", the file is gone afterwards).

### Why `FOR UPDATE` for the photo count, and what if 6 uploads arrive together?
Without the lock all six read "0 photos" and all insert. With `SELECT … FOR UPDATE` on the listing row they queue,
count one after the other, and exactly 5 are stored; the sixth gets `409 PHOTO_LIMIT` and its files are deleted
(tested with 6 simultaneous uploads).

### What is `visibleListings`?
One reusable Prisma `where`: status `AVAILABLE` or `RESERVED` and a seller who is not banned or deleted. Every public
read uses it, so banning a seller hides all their listings at once, and nobody can forget the rule in one route.

### <a id="f11"></a>Why can't an admin ban another admin (or edit, or delete)?
One rule everywhere (`backend/src/lib/rank.ts`): you can only act on people **strictly below** your rank (USER 1 < MODERATOR 2 < ADMIN 3 < SUPER_ADMIN 4) and only give roles strictly below yours. So equal rank is refused (403), and nobody can touch a super admin through the app. A table of permissions per role would need a new line for every feature; two numbers and one comparison cover all of them. The test `admin.test.ts` runs the whole matrix (4 actions x 4 actor roles x 4 target roles).

### Where exactly is the rank rule checked, and what about two staff members acting at the same time?
Inside the conditional update itself (`where id = ? and role in (roles below mine)`), not in a check before it. If an admin promotes a user to moderator at the very moment a moderator bans them, the ban either wins before the promotion or fails with 403: never a moderator banned by a moderator. The role change uses the same trick (`where role = the role I checked`), so two role changes at once give one 200 and one 409.

### What exactly is wiped when an account is deleted, and why does the row stay?
`backend/src/lib/anonymize.ts`, one function used by both self-deletion and the admin action. Wiped: username (becomes `deleted-<12 random hex>`), email, password hash, 42 link, bio, avatar, 2FA secret and codes, ban reason, plus the files they sent in chats (marked deleted, file removed after the commit). Deleted rows: sessions, API keys, friendships, blocks, favorites, their own notifications. Active listings are removed with the normal removal logic (watchers are told, photos deleted); sold listings stay as history. The row stays because other people's chats, ratings and notifications point to it: deleting it would erase *their* data, so it becomes "Deleted user". Hard delete would break those foreign keys; soft delete alone would keep the personal data.

### Law 09-08 (Morocco) / GDPR: do you really erase my data?
The personal data (name, email, password, 42 id, photo, bio, 2FA, uploaded chat files) is erased at once, in one transaction; what remains cannot identify the person (a random `deleted-...` name, no email). Messages they wrote stay for the other participant (the other person's conversation history); this and the 90-day notification retention are written in the privacy policy. The audit log never stores the old username or email of a deleted account.

### What happens to the open tabs of a banned user?
In the same request: all their sessions are deleted (so the next HTTP call is a 401) and, after the commit, `closeUserConnections` disconnects every Socket.IO connection of that user; presence goes offline by itself because the connection counter drops. A 5-minute safety check also closes any connection whose session is invalid.

### Why is "ban" separate from "delete"?
A ban is reversible and erases nothing (the user can be unbanned, with an audit line). Delete is irreversible. Moderators may ban, only admins may delete: the more destructive the action, the higher the role.

### How is every staff action traced?
`audit(tx, {...})` (`backend/src/lib/audit.ts`) is called inside the **same transaction** as the action: if the action rolls back, so does its log line, and a committed action always has its line. Only non-secret facts are stored (reason, old and new role, edited fields). The `/admin/audit` page (admins and above) is paginated and filterable; the user page shows the last 10 entries about that user.

### Why do moderators not see emails?
Data minimisation: a moderator needs a username to ban someone, not an address. Admins see emails (they edit and delete accounts). The server decides, the frontend only displays what it receives.

### Why does the server compute `canBan` / `canEdit` flags?
So the UI shows only allowed buttons without duplicating the rank rule in the browser. The server still re-checks on every call (a hidden button is comfort, not security).

## Demo script
1. Account: a super admin from `.env` (`SUPER_ADMINS`), password `SUPER_ADMIN_INITIAL_PASSWORD`.
2. Steps: `make fclean && make` → open https://localhost:8443 → `/api/health` → `make check`.
3. Point out: only port 8443 is published (`docker compose ps`), certificate generated at start, logs with
   the same request ID in nginx and backend (`make logs`).

### Demo: accounts (F01)
1. Open `/signup`, type a weak password and show the live rules; sign up with a good one.
2. Log out, log in with a wrong password (translated error), then correctly.
3. Open `/settings/security`: sessions list; log in from a second browser, "log out all others".
4. `curl` with garbage on `/api/auth/login` → 400 with codes, never 500.

### Demo: profile and files (F03)
1. Log in → Settings → Profile: change the bio, save (toast).
2. Upload a photo: preview and progress bar, the navbar avatar changes; remove it → default avatar.
3. Upload a text file renamed `photo.png` → "This file type is not supported" (`415`).
4. Open `/u/<name>` in a private window (guest): avatar, bio, member since; no email.
5. `curl` an upload with the wrong field name or two files → 400 with a code, never 500.

### Demo: listings (F05)
1. Log in → `/sell`: submit the empty form (translated messages), then fill it and continue.
2. Add photos with progress bars; try a 6th (refused); open the listing page, switch thumbnails with the keyboard.
3. Edit the price; "Mark as reserved" (badge), "Make available again".
4. In a private window (guest): the listing is on the home page; log in as a second user and save it.
5. Seller → "Mark as sold": the dialog offers people who wrote to the seller, or "sold outside jotia".
6. Seller removes another listing; the guest's page for it is the 404 page; the favorite disappeared.
7. `curl` with `{"status":"SOLD"}` on `POST /api/listings` → 400 `UNKNOWN_FIELD`, never 500.

### Demo: roles and admin (F11)
1. Log in as a super admin (`.env`), open `/admin/users`: search by username prefix, filter by role / status.
2. Open a plain user: Ban (reason required) → badge "Banned", the user's open tab is logged out at once; Unban.
3. Edit the user's bio (the user gets a notification), change the role to Moderator (notification too).
4. Open `/admin/audit`: all of it is listed, newest first. Log in as that moderator: only Ban / Unban on plain users; another moderator or an admin shows no buttons (rank rule).
5. As a normal user: Settings → Profile → "Delete my account" with the password → logged out; `/u/<name>` is a 404; chats of the others show "Deleted user" and are read-only (the demo account `ex_client` is already in that state).
6. `curl -X POST .../api/admin/users/<id>/ban -d '{}'` → 400 `REQUIRED`; as a user → 403, never 500.

### Demo: 42 login (F13)
1. Register the 42 app once (intra → Settings → API → Register a new app), redirect URI `https://localhost:8443/api/auth/42/callback`; `make env`, paste UID and SECRET into `.env` (never show the file), `make`.
2. Open `/login`: click "Log in with 42" → 42's page → authorize → back on jotia, logged in; Settings → Security shows no password or email part.
3. Log out, repeat: same account (username from your 42 login), a "new login" notification appears.
4. Without credentials (empty `.env` values): the button is disabled with an explanation; `curl -ik https://localhost:8443/api/auth/42` → `503`.
5. Show the CSRF protection: open `https://localhost:8443/api/auth/42/callback?code=x&state=y` → back to `/login` with "could not be verified", no session.
6. Show the tests: `make test`, then read `backend/test/oauth42.test.ts` (a fake 42 server; timeout, 500, bad JSON, bad state).

### <a id="f13"></a>What is `state` for?
It is a random value we create, keep in a cookie of THIS browser, and send to 42, which returns it unchanged. If an attacker tricks a victim into opening a callback link with the attacker's code, the victim's browser has no matching cookie, so we refuse it (otherwise the victim would be logged into the attacker's account: login CSRF). Compared with `timingSafeEqual`; the cookie is cleared on every callback, so it works once.

### Why do we not link a 42 account to an email account?
Matching by email would let anyone who controls an email (or a 42 profile that claims it) take over an existing account. 42 gives us a stable numeric id; we match only on that (`User.fortyTwoId`). The two account types are separate by design (written in `04-final-decisions.md`); our own super admins logging in with 42 get a separate normal account.

### What happens if 42 is down?
Each of the two calls has a 5 second timeout (`AbortSignal.timeout`). Timeout, network error, 5xx, broken JSON or an unexpected shape → the backend answers `503` with a tiny HTML page that redirects to the translated page `/login/42-unavailable` (retry button, link to email login). Nothing is created. Email login is not affected.

### Where is the client secret?
Only in `.env` (`FORTY_TWO_CLIENT_SECRET`), read once by `config.ts`, used only in the server-to-server token call. It never goes to the browser, is never logged (pino redacts `*.secret`) and is not in git. Empty = the feature is off.

### What happens to the 42 access token?
Nothing: it lives in a local variable for one request, used once for `/v2/me`, then dropped. We store only the 42 numeric id and the login-derived username. We never download the 42 photo or read the 42 email.

### What if the 42 login is already taken by someone?
The username becomes `login_2`, `login_3`... (shortened so the suffix fits in 20 characters). If the login breaks our rules (digit first, reserved word like `admin`), a valid base is derived (`u_3dprinter`, `user_<42 id>`). A concurrent signup is handled by retrying on the database unique error, not by a check-then-insert.

### <a id="f16"></a>Who can rate a seller, and why?
Only the buyer the seller recorded when marking the listing sold (`Listing.buyerId`), once per listing. A rating therefore always matches a sale the seller confirmed. "Sold outside jotia" has no buyer, so it cannot be rated. A stranger gets 404, the seller 403 `NOT_THE_BUYER`, an unsold listing 409 `CANNOT_RATE`.

### How do you stop fake ratings?
No account can rate without a sale: the seller must pick that account as the buyer, and the account must have chatted about the item first. One rating per sale (unique index on `listingId`); the rater and the seller come from the session and the listing, never from the request body; `stars` is validated as an integer 1–5 in Zod and by a CHECK in the database. A seller could still "sell" to their own second account: that is a trust limit shared with every marketplace, and moderators can see and remove such accounts.

### What happens to ratings when the buyer deletes their account?
Deleting is anonymizing: the row stays, shown as "Deleted user" (no name, no picture), and the rating and the average do not change. The `onDelete: Restrict` relations also forbid a hard delete.

### What if a moderator removes the sold listing?
Existing ratings stay (they are about the sale). If the buyer has not rated yet, the API still accepts the rating (it only needs `soldAt` and `buyerId`), although the page itself is no longer reachable for them. A rating and a removal at the same moment both succeed: different rows, no lock needed (tested).

### Two requests at the same time?
Both pass the friendly check, both try to insert; the unique index lets one in and raises P2002 for the other, which we catch outside the transaction and answer with 409 `ALREADY_RATED`. Tested: one 201 and one 409, one row, one notification.

### Why compute the average on read?
One indexed aggregate (`AVG`, `COUNT` on `sellerId`) is always correct and cheap at our size; a stored counter has to be kept in sync on every insert and anonymization. We would switch to `ratingSum` + `ratingCount` on the user only if the aggregate became slow or we needed to sort sellers by rating.

### Why can users not edit a rating?
Scope: a rating is history, and editing needs a time window, an "edited" mark and a new notification. It is a documented small extension (`docs/learn/part1/ratings.md`, section 5).
