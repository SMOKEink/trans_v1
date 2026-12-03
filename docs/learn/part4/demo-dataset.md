# The demo dataset (`make demo`) — explained (Part 4, hnemmass)

## 1. Why this feature exists
An evaluation lasts minutes. A new marketplace is empty: no chats to open, no reports to handle, no ratings to read, nothing to search. `make demo` fills it in one command and in about 6 seconds with a believable month of activity, so every module can be shown immediately (search in three languages, a read-only chat, the moderation queue, the audit log, notifications...). The design (03 A5) asks for it, and it is also the quickest way to test the whole application by hand.

## 2. The choices we made
- **How the data is created** → options: a SQL dump / `INSERT`s in a seed script / a fake-data generator (Faker) / call the application's services → chosen: the services (`signup`, `createListing`, `sendMessage`, `banUser`...). A dump or raw inserts skip the business rules, so they drift from the code (a new column breaks the dump) and the notifications, audit entries and "read-only" states would have to be faked by hand. Through the services, every rule applies, notifications and audit lines appear naturally, and files really go through the upload pipeline. Faker gives random nonsense; the design also deliberately leaves it out, because we want handwritten Arabic, French and English texts that demonstrate search normalization.
- **When it runs** → options: always at start / on demand on any database / on demand on an empty database only → chosen: on demand, empty database only (exit 1 with a clear message otherwise). Demo data mixed into real data would be a disaster, and "empty" also makes the script simple (no need to handle existing usernames).
- **Where the super admins come from** → options: create demo super admins / reuse the ones from `.env` → chosen: reuse. The script loads one super admin from the database by role to give `nadia` the moderator role and `hamza` the admin role; it never needs or prints their password.
- **Photos** → options: commit generated pictures / commit real photos only / generate placeholders until the team adds real ones → chosen: generate until real ones exist. Placeholders are made by `sharp` from a tiny SVG (colored shapes, no text, so no font is needed), cost no repository space and keep the demo working today. Whatever is in `infra/demo/photos/` is used instead, in turn; the loader works with any number of photos. Both kinds go through the real pipeline (resize, WebP, metadata removed).
- **Dates** → options: let everything be "now" / write fake dates on insert / shift timestamps afterwards → chosen: shift afterwards (one table-wide mapping, see below). Services always stamp "now", so after the build we move the timestamps into the past. It is the only direct database write of the loader (apart from deleting its own login sessions), and it only changes timestamps.
- **Password** → options: random and printed / one known password → chosen: one known password (`demo-jotia-2026!`) written in the README: it only exists in a throw-away demo database, and a known password is what lets the team log in as anyone during the defense.

## 3. How it works
1. `make demo` → `scripts/demo.sh` checks the backend container is running, then `docker compose exec -T backend node --import tsx prisma/demo.ts`.
2. `backend/prisma/demo.ts` (the command-line wrapper) calls `buildDemo()` from `backend/prisma/demo/build.ts` and prints the counts and the accounts. `buildDemo()` is exported so the test can run it too.
3. `buildDemo()` first calls `assertEmptyDatabase()`: any listing, or any user who is not a super admin, throws `DemoNotEmptyError` ("make demo only runs on an empty database: run `make fclean && make` first").
4. It then tells a story in scenes, in the order things would really happen, so notifications are natural: signups + roles + avatars, friendships, the first listings, favorites and chats, more listings, sales and reservations, ratings, moderation (reports, removals, a ban), an account deleted, newest listings and the two reports left open, chats with unread messages, price drops (after the favorites, so the favoriters are notified), pending friend requests.
5. Data lives in small files: `accounts.ts` (the 9 accounts and the password), `listings.ts` (40 listings with texts in ar/fr/en), `chats.ts` (14 conversations), `images.ts` (placeholders, real photos, a hand-written valid PDF), `clock.ts` (dates).
6. **Dates.** Before each scene the script calls `clock.mark(daysAgo)`. At the end, `applyTimeline()` runs one `UPDATE` per timestamp column: a row stamped in real second *s* of scene *i* is moved to the matching moment of the scene's "virtual" period (a straight line from the scene's start to the next scene's start). Because it is a single increasing mapping, order is preserved everywhere: a message stays after its conversation, a sale after its listing, a rating after the sale.
7. At the end the script prints the counts per table and the demo accounts, and the super admins line: "see SUPER_ADMIN_INITIAL_PASSWORD in your .env".

## 4. The rules that keep it safe and correct
- It cannot run on a database holding real data (checked before anything is written); running twice is refused.
- It never reads or prints `.env` or the super admins' password.
- Usernames respect the real signup rules: no `admin`, `moderator`, `jotia`, `support` or `staff` inside a username (so staff are `nadia` and `hamza`, with their role given by a super admin).
- The logins created while building are deleted at the end (nobody knows their tokens).
- Files: pictures only enter through `lib/files.ts`, so GPS and other metadata of real photos are removed.
- Raw SQL in `clock.ts` only uses table and column names from a constant list, never input.

## 5. How to change it
- **Add a listing:** add an entry to `LISTINGS` in `backend/prisma/demo/listings.ts` (choose its `group`, the scene in which it is published, 1 = oldest, 4 = newest). To make it sold, reserved or removed, add the call in the right scene of `build.ts` (`sell('slug', 'buyer')`, `reserveListing`...).
- **Add an account:** add it to `ACCOUNTS` in `accounts.ts` (username without the forbidden words), then use its name in the scenes. Update the table in the README.
- **Use real photos:** copy them to `infra/demo/photos/` (see the README there), then `make fclean && make && make demo`.
- **Add a conversation:** add a `ChatScript` in `chats.ts` (who writes, the text, an optional attachment) and it is played in its scene.

## 6. Words to know
- **Seed:** a script that fills a database with starting data. The seed that runs at every start only creates the fixed lists and the super admins; the demo is separate and on demand.
- **Service layer:** the functions holding the business rules, used by the website routes and the public API; the demo uses them too.
- **Idempotent:** running twice gives the same result. The demo is the opposite on purpose: the second run refuses.
- **Anonymized account:** a deleted account whose personal data is wiped; shown as "Deleted user".
- **Placeholder:** a stand-in picture generated by code until real photos exist.
- **Monotonic mapping:** a function that never reverses order, which is why all dates stay consistent.
