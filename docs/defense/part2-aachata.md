# Defense kit — Part 2 (aachata)

Full explanations to read first: `docs/learn/part2/realtime-and-friends.md`, `docs/learn/part2/chat-and-attachments.md` and `docs/learn/part2/two-factor.md`.

## Module evidence map
| Module (points) | Subject requirement | Where in the code | Demo in < 1 minute |
|---|---|---|---|
| Real-time features using WebSockets (Major, 2) | Use WebSockets (or equivalent) for real-time updates | `backend/src/lib/socket.ts` (Socket.IO server), `frontend/src/lib/socket.ts` + `socket-provider.tsx` (client) | Two browsers, two users who are friends: close one tab and watch the friend's dot turn offline without reloading |
| Real-time: connect / disconnect handled | Handle connection / disconnection gracefully | `lib/presence.ts` (count + 10 s grace), `socket.ts` `disconnect` handler, `socket-provider.tsx` (refetch after reconnect) | Press F5 on one side: the other side's dot does not blink. Stop the backend, restart it: the page refetches by itself, no console error |
| Real-time: efficient broadcasting | Efficient broadcasting to the right clients | Rooms `user:<id>` and `session:<id>`; `announce()` in `presence.ts` sends only to accepted friends | Third user who is not a friend: DevTools → Network → WS shows no `presence:update` |
| Real-time: secure connections | (our own rule) a live connection exists only with a valid session | `io.use` handshake in `socket.ts`; `checkOpenConnections()` every 5 min; `closeSessionConnections` on logout | Log out in one tab → the Network → WS connection closes; `backend/test/presence.test.ts` runs the 5-minute check |
| User interaction (Major, 2) — friends | A friends system (add / remove, status) and viewing other users' profiles | `backend/src/modules/social/{routes,service,dto}.ts`, `shared/src/social.ts`, `frontend/src/features/friends/`, `PublicProfilePage.tsx` | Profile of B → Add friend → B accepts on `/friends` → both see each other, online dot |
| User interaction — blocking | (product rule) blocking is silent and cascades | `blockUser` in `social/service.ts`, `isBlockedEitherWay` (used by chat F09) | A blocks B: friendship gone, no notification; B tries to add A → same 404 as an unknown user (`social.test.ts`) |
| User interaction — chat | Basic chat between users | `backend/src/modules/chat/{routes,service,can-send,dto}.ts`, `shared/src/chat.ts`, `frontend/src/features/chat/` | Contact a seller, exchange messages live, unread badge, read-only banner after the listing is removed |
| Real-time — live messages | Real-time updates through WebSockets | `createMessageIn` pushes `message:new` after the commit to both members (`emitToUser`); `ThreadView.tsx` / `use-unread.ts` use `useSocketEvent` | Two browsers: the message appears on the other side without reload, the badge counts up |
| File upload (Minor, 1) — chat attachments | Upload with type and size validation, secure storage, preview, deletion, access control | `chat/attachments.ts`, `lib/files.ts` (`processChatFile`: magic bytes, sharp, 5 MB, private folder), `GET /api/attachments/:id` (membership, `nosniff`, `CSP: sandbox`), `Composer.tsx` (progress), `MessageBubble.tsx` (preview, delete) | Send a PNG and a PDF (progress bar, preview). Rename a `.txt` to `.png`: refused. Open the file URL in a third account: 404. Delete the file: "File deleted" on both sides |
| Notification system (Minor, 1) | Notifications for all creation, update and deletion actions | `backend/src/lib/notify.ts` (one `notify()`, same transaction, push after commit), `backend/src/modules/notifications/`, `features/notifications/` (bell, panel, page), toasts via `useToast()`; the recipient table of design §8 audited row by row in `docs/learn/part2/notifications.md` §9 | Two browsers: B saves A's listing, A changes the price: B's bell counts up live, panel shows both prices, click opens the listing. Then show `backend/test/notifications-coverage.test.ts` (one test per row: who got what, and not the actor) |
| Two-Factor Authentication (2FA) (Minor, 1) | Implement 2FA (TOTP) as a second login factor | `backend/src/lib/totp.ts` (TOTP by hand, RFC 6238), `lib/secret-box.ts` (AES-256-GCM), `modules/two-factor/{service,routes}.ts`, login branch in `modules/auth/service.ts`, `frontend/src/features/two-factor/` | Security page → turn on, scan the QR with a phone, save the codes. Log out and log in: the password leads to `/login/2fa`, the app's code logs in. Repeat the same code: refused |

## Likely questions
### <a id="presence"></a>How do you know a user is online?
We keep, in memory, how many Socket.IO connections each user has open (`Map<userId, count>` in
`lib/presence.ts`). More than 0 is online. When the count reaches 0 a 10 s timer starts; if it fires we
send `presence:update {online:false}` to the user's friends. Initial statuses come with `GET /api/friends`,
the socket only brings changes.

### What happens on a page reload?
The old socket closes (count 0, timer starts), the new page connects in under a second (count 1, timer
cancelled, nothing announced). Without the grace period the dot would blink offline/online at every reload.

### Why can't the browser send events over the socket?
By design (design §4): every action is an HTTP request, so validation (Zod), permissions, rate limits, the
Origin check and tests exist once. The socket is only server → browser; `ClientToServerEvents` is empty, so
there is no handler to attack.

### How do you stop a logged-out user from keeping a live connection?
Each connection stores its session id and joins the room `session:<id>`. Logout closes that room. Ban,
delete and "log out everywhere" close all of the user's connections. As a safety net, every 5 minutes
`checkOpenConnections()` asks the database in ONE query which of all open sessions are still valid
(exists, not expired, under 30 days, user not banned or deleted, not 2FA-pending) and disconnects the rest.

### What happens with two tabs?
Two connections, count 2. Closing one → count 1, user stays online, nothing is sent. Offline only when the
last one is gone and 10 seconds passed.

### Why is blocking silent?
Telling the blocked person helps harassment and gives them nothing useful. So: no notification; a request
to someone who blocked you is answered with the very same 404 as an unknown user; the relation endpoint
says `NONE`. The cascade (block row + friendship/pending request deleted) is one transaction.

### Why a sorted pair for friendships?
One row per pair with `userLowId < userHighId` (CHECK) and the pair as primary key. A→B and B→A cannot
become two rows, and the primary key makes simultaneous requests safe: the loser gets a unique-violation
(`P2002`), re-reads, and accepts. No lock needed.

### Why is presence in memory? What about several servers?
Fast and simple; it rebuilds itself after a restart because every browser reconnects. With several backend
processes you need the Socket.IO Redis adapter and presence counters in Redis. We did not build it
(over-engineering for one server) but we can explain it.

### What if a live event is lost?
On every connection, the first one included (an event sent between the page load and the socket being ready
would otherwise be missed) and after every reconnection, the frontend calls `queryClient.invalidateQueries()`
and refetches over HTTP. The socket is a speed-up, never the source of truth.

### Why Socket.IO and not raw WebSocket, polling or SSE?
Socket.IO gives reconnection, long-polling fallback, rooms and named events for free; polling wastes
requests; SSE is one-way only and the subject module is about WebSockets. The client connects
**WebSocket-first** (`transports: ['websocket', 'polling']` in `frontend/src/lib/socket.ts`): the default
"start with polling, then upgrade" probe made Chrome log a console warning when a socket closed mid-probe.

### Who can see my friends list or my online status?
Only my accepted friends see my online status; only I and my friends can open `GET /api/friends/of/:username`
(everyone else, guests included, gets 404).

### <a id="f09"></a>How do you stop someone downloading another person's file?
Chat files live in `uploads/private/attachments/`, which nginx does not serve. `GET /api/attachments/:id`
runs one query: the attachment exists, is not deleted and the asker is a member of its conversation.
Otherwise 404 (guests: 401). The path comes from the database, never from the request, and `lib/files.ts`
refuses any path outside the private folder.

### Why 404 and not 403?
403 says "it exists but not for you", which lets an attacker probe ids. 404 is the answer for "does not
exist" and for "someone else's private resource" everywhere in the API; the test compares both bodies.

### What if the upload is slow and the listing is removed meanwhile?
`canSendMessage` runs before the file is read and again just before the short transaction. If the
conversation became read-only, the answer is 403 and the files already written are deleted
(`keepFilesUnlessFails`). The few milliseconds between that check and the commit are an accepted race
(design §9: locks only where a race does real damage).

### What happens to a chat when a user is banned, deleted or blocked?
It stays readable but read-only: `canSendMessage` returns the reason (`OTHER_USER_BANNED`,
`OTHER_USER_DELETED`, `BLOCKED`, `LISTING_REMOVED`), the server answers 403 `CANNOT_SEND` and the UI shows a
translated banner. A deleted user is displayed as "Deleted user". Starting a conversation with someone who
blocked you gives the same 404 as an unknown listing (silent block).

### How do unread counts work?
Messages from the other person newer than `max(lastReadAt, hiddenAt)` of my member row, in one SQL query.
Opening the conversation sets `lastReadAt` (and marks its grouped notification read); "delete from my inbox"
sets `hiddenAt`, so old messages never count as unread again.

### Why does "delete conversation" not delete the messages?
It only sets my `hiddenAt`. The other person keeps everything; messages older than that moment are hidden
from me; a new message makes the conversation reappear (the inbox lists conversations that have a message
newer than `hiddenAt`).

### Why a cursor instead of page numbers for the history?
New messages shift page numbers (duplicates/gaps). `?before=<messageId>` with the order `(createdAt, id)`
is stable; the id breaks ties when messages share a millisecond. `take: limit + 1` tells if there is more.

### How do you validate an upload?
Size: nginx (6 MB body) and multer (5 MB, 413). Type: magic bytes, never the name or `Content-Type`
(JPEG/PNG/WebP/PDF, else 415). Images are decoded and re-encoded by sharp (EXIF/GPS and hidden data gone,
`limitInputPixels` 40 MP against image bombs). Files get random UUID names; one file per message, no other
form fields accepted.

### What stops a malicious file from running in the browser?
Served with our own `Content-Type`, `X-Content-Type-Options: nosniff` and `Content-Security-Policy:
sandbox`; images were re-encoded; links open with `target="_blank" rel="noopener noreferrer"`.

### Why send messages over HTTP and not the socket?
One validated path (Zod, auth, Origin check, rate limit 30/min, tests). The socket only pushes
`message:new` / `message:updated` / `conversation:changed`; after a reconnection everything is refetched.

### Two people click "Contact" at once. What happens?
`unique (listingId, buyerId)`: one insert wins, the other catches the unique violation (`P2002`) and returns
the existing conversation. The test starts 6 at the same time.

## Demo: chat (F09)
1. Two browsers: a buyer and the seller of an available listing.
2. Buyer: listing page → **Contact the seller** → type "Salam, is it available?" → Enter.
3. Seller (on another page): the Messages icon shows a badge "1" without reloading; open it, answer.
4. Buyer: paperclip → choose a PNG (progress bar) → seller sees the preview without reload; click it to open
   the full picture. Send a PDF: the file card opens in a new tab.
5. Point out: DevTools → Network → the picture URL `/api/attachments/<id>`: response headers `nosniff`,
   `Content-Security-Policy: sandbox`; copy that URL into a third logged-in browser: 404.
6. Seller removes the listing: the buyer's chat shows the banner "This listing was removed…", the box is
   disabled, the header still shows the title with the "Removed" badge.
7. Buyer deletes the conversation: it leaves their inbox only; the seller still has it.
8. Tests to show: `backend/test/chat.test.ts`, `chat-attachments.test.ts`, `chat-socket.test.ts`.

## Demo script
1. Accounts: two demo users (any two non-friends from the demo dataset) in two different browser
   windows (or one normal + one private window).
2. Steps in order:
   1. User A opens `/u/<B>` → **Add friend** → toast "Friend request sent".
   2. User B (bell counter, `/friends` → Requests) → **Accept**.
   3. A opens `/friends`: B is there with a green dot and the word "online".
   4. B presses F5: A's dot does **not** blink (point out the 10 s grace).
   5. B closes the tab: after ~10 s A's dot becomes "offline" without any reload.
   6. A logs out in a second tab → show in DevTools → Network → WS that the first tab's connection is closed.
   7. A blocks B from `/u/<B>` (confirmation dialog) → B disappears from friends, appears in "Blocked";
      B tries to add A → generic error, no hint about the block.
3. What to point out: the WS frames contain only events and ids (no sentences); `ServerToClientEvents` in
   `shared/src/socket.ts`; the timeline of the grace period in `lib/presence.ts`; the tests
   `backend/test/presence.test.ts` and `social.test.ts`.

## <a id="f10"></a>Notifications (F10): likely questions

### How is every create / update / delete covered?
Two channels. The person who acts gets a **toast** (every page was checked: success toast, error toast or an
inline form error). The people concerned get a **stored notification** from the single `notify()` function,
created in the same transaction as the action. `docs/learn/part2/notifications.md` §9 lists every row of the
design table with recipients, code location and test; the tests perform the real action through the API and
assert exactly who received what. Every row is covered, including 2FA, roles, reports, ratings and API keys (their rows were
filled in when those features were built).

### Why no notification when someone blocks me? And for a declined request?
It would help a harasser and tell the person nothing useful. Blocking is silent everywhere (a friend request
to someone who blocked you gives the same 404 as an unknown user). Both exceptions are tested
(`exception: blocking never notifies…`, `exception: declined and cancelled requests are not announced`).

### What happens if the live push fails after the commit?
Nothing is lost: the row was committed with the action. The browser sees it on its next load of the counter
or the list, and after every socket reconnection `invalidateQueries()` refetches everything. The push only
makes it instant.

### Why can't you push inside the transaction?
Before the commit the rows are invisible: the browser could refetch and not find what we announced. A
rollback would leave an announcement of something that never happened. And the rule "a transaction holds only
database work" keeps slow network calls away from database locks. `notify()` gives the push to `afterCommit`.

### Why store the type and not the sentence?
Three languages, price formatting per language, and renamed or deleted users: the actor is resolved when
displayed, so an anonymized account shows "Deleted user" and no old name remains in the table.

### 30 messages in a chat: 30 rows?
No: one row per conversation (`groupKey = conversation:<id>`, unique with the user). Each message upserts it:
back to unread, `updatedAt` bumped, same id. The sentence says "3 new messages" using the conversation's
current unread count. Reading the conversation marks that row read.

### The same id arrives twice through the socket. What does the frontend do?
`applyIncoming()` removes the old copy and puts the new one on top (never a duplicate). The counter changes
only if the row had been read before (unread → counted already). Tested in `notifications.test.tsx`.

### Can I read, mark or delete someone else's notification?
No: `userId` is in every query filter, someone else's id gives 404 (same as unknown), tested in
`notifications.test.ts`.

### How long are they kept?
90 days after the last update; the daily cleanup deletes them (tested with a 91-day-old and an 80-day-old row).

### Why no browser (desktop) notifications?
They need a permission prompt, a Service Worker and a push service outside our control, they duplicate the
bell, and the subject does not ask for them.

## Demo: notifications (F10)
1. Two browsers: A (seller of an available listing) and B (logged in on the home page).
2. B opens A's listing and presses **Save** (toast "Added to your favorites").
3. A edits the listing and changes the price. B (no reload): the bell shows **1**, with **no pop-up**.
4. B opens the bell: "A changed the price of … from 300 MAD to 250 MAD". Click: the listing opens, the
   counter disappears.
5. A changes the price again: the counter is back to 1, and on `/notifications` there is still **one** row
   (grouped) with the new prices.
6. B switches to Arabic: the sentence and the plural forms change, the panel flips to right-to-left.
7. Point out: `backend/src/lib/notify.ts` (`afterCommit`), the `unique (userId, groupKey)` in the schema,
   `notificationDataSchemas` in `shared/src/notifications.ts`, the audit test file
   `backend/test/notifications-coverage.test.ts`.

## <a id="f12"></a>Two-factor authentication (F12): likely questions

### What if the user loses the phone?
They use a **backup code** (10 given at setup, single use, only hashes stored). The same codes can turn 2FA
off. If those are lost too, an admin resets 2FA (`POST /api/admin/users/:id/two-factor/reset`, rank rule,
notification to the user, line in the audit log).

### Why do you encrypt the 2FA secret?
The server must read it at every login to compute the expected code, so it cannot be hashed. It is stored
with AES-256-GCM (`lib/secret-box.ts`: random IV, authentication tag, `v1:` prefix); the key is in `.env`,
not in the database, so a database dump alone is not enough. A tampered value fails to decrypt and counts
as an invalid code (400), never a 500. Backup codes, which are only compared, are hashed (SHA-256).

### What stops a stolen code from being reused?
`User.twoFactorLastStep` stores the last accepted 30-second step; a code is accepted only if its step is
newer. A code seen over a shoulder or on a phishing page is dead once the owner used it.

### What if two people log in with the same code at the same second?
The check and the save are ONE statement: `updateMany where lastStep is null or lastStep < step`. PostgreSQL
serialises the two updates; the second finds 0 rows and is refused. `two-factor.test.ts` fires two requests
with `Promise.all` and expects exactly one 200. Backup codes use the same trick with `usedAt: null`.

### Why a new session token after 2FA?
The password step gives a pending session (a cookie that is not a login). On success we delete it and create
a new session with a new token: nobody who saw the first token can use it (session fixation). The
`NEW_LOGIN` alert is also sent only at that point.

### What can an attacker do with the password only?
Open a pending session, which allows nothing but `POST /api/auth/two-factor`. 5 wrong codes cancel it, it
lives 5 minutes, and a per-user limit of 5 wrong codes per minute answers 429.

### Did you use a library for 2FA?
No. TOTP, base32 and the encryption are ours (`node:crypto` HMAC / AES only) and are tested with the RFC
vectors. The only library, `qrcode`, draws the QR picture from a text (`LIBRARIES.md`).

### Demo: two-factor authentication (F12)
1. Log in as a normal user, Settings → Security → "Turn on two-factor authentication".
2. Scan the QR code with an authenticator app (or type the text key), enter the code, download the backup codes (`jotia-backup-codes.txt`), click "I saved them".
3. Log out. Log in with the password: you land on `/login/2fa` (point out in DevTools that `GET /api/auth/session` still answers `{ user: null }` meanwhile: a pending session is not a login). Type a wrong code: "4 attempts left". Type the right one: logged in, bell shows a "new login" alert.
4. Log out, log in again, "Use a backup code instead", type one: it works once; the security page shows 9 codes left.
5. Turn 2FA off with a fresh code (confirmation dialog), notification "turned off". Show `backend/test/two-factor.test.ts` (replay and 5-attempts tests) and `totp.test.ts` (RFC vectors).
