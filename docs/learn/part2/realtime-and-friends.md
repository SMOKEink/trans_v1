# Real-time, presence, friends and blocking — explained (Part 2, aachata)

> Full learning style (`docs/learn/STYLE.md`): every new word is explained when it first appears. Read it in
> order, then do the exercises at the end. Rebuild order: `docs/BUILD_GUIDE.md` → "F04".

**What you will be able to do after this document:** explain how a browser receives live information,
how jotia knows who is online, why a page reload does not make someone blink "offline", how friendships
are stored, why blocking is silent, and how a logged-out user cannot keep a live connection. You will also
be able to change the behaviour yourself.

---

## 1. Why this feature exists

The subject has a module called **"Real-time features using WebSockets"** (Major, 2 points). It asks for
live updates between users, correct handling of connect / disconnect, and efficient broadcasting. In jotia
the live parts are:

- a friend's **green dot** (online / offline) that changes without reloading the page;
- a friend request, an acceptance or a new notification that appears immediately;
- (later, other features) new chat messages.

The same feature also covers part of the **"User interaction"** module (Major, 2 points): friends
(request / accept / decline / remove), blocking, and the public profile of other members.

---

## 2. Vocabulary you need first

| Word | Meaning |
|---|---|
| **HTTP** | The "question → answer" protocol of the web. The browser asks (`GET /api/friends`), the server answers, the connection is over. The server can **never** speak first. |
| **Request / response** | One question and its answer. |
| **WebSocket** | A different protocol: after a first HTTP "handshake" (a polite hello), the connection stays **open** and both sides can send messages at any time, cheaply. |
| **Handshake** | The first exchange that opens a connection. For WebSocket it is an HTTP request saying "please upgrade this connection to a WebSocket". It carries the cookies, like any HTTP request. |
| **Event** | A named message, e.g. `presence:update` with some data `{ userId, online }`. |
| **Socket.IO** | A library on top of WebSocket (server side `socket.io`, browser side `socket.io-client`). |
| **Room** | A named group of connections inside Socket.IO. Sending "to a room" reaches everyone inside. |
| **Session** | The server-side record that says "this cookie belongs to this logged-in user" (see Part 1, accounts). |
| **Cookie, httpOnly** | A small piece of data the browser sends back automatically. `httpOnly` = JavaScript cannot read it, only the browser sends it. |
| **In memory** | Stored in the running program's variables (a `Map`), not in the database. Lost when the program restarts. |
| **Timer / `setTimeout`** | "Run this function later." |
| **Cascade** | One action that automatically causes related changes (blocking deletes the friendship). |
| **Transaction** | A group of database changes that all succeed or all fail together. |
| **Idempotent** | Doing the action twice has the same result as doing it once. |
| **Race condition** | Two things happening at the same moment with a wrong result depending on who wins. |

---

## 3. How can a server tell a browser something? Four options

### The problem
With plain HTTP the browser must ask. If Ayoub accepts your friend request, your browser will not know
until it asks again. We need the server to **push** the information.

### The options

| Option | How it works | Good | Bad |
|---|---|---|---|
| **Polling** | The browser asks "anything new?" every N seconds. | Trivial, works everywhere. | Many useless requests, delay up to N seconds, heavy for the server. |
| **Long polling** | The browser asks; the server waits to answer until something happens; the browser asks again. | Faster than polling. | Still one request per event, awkward to write by hand. |
| **SSE** (Server-Sent Events) | One long HTTP response where the server writes events. Browser → server only goes through normal requests. | Simple, built into browsers, one direction (what we need). | One direction only, a limit of connections per browser on old HTTP/1.1, no rooms / reconnection helpers, and the subject names WebSockets. |
| **WebSocket** | A permanent two-way connection. | Instant, light once open. | Needs a server that holds many open connections; you must handle reconnection yourself. |

### Chosen: WebSocket, through Socket.IO
- The subject module says WebSockets, so this is also the choice that is easiest to defend.
- **What Socket.IO adds** on top of raw WebSocket (this is what you say at the evaluation):
  1. **Automatic reconnection** — if the network drops, the browser retries with growing delays.
  2. **Fallback** — if a proxy blocks WebSocket it falls back to long polling.
  3. **Rooms** — send to "all tabs of user 42" with one line.
  4. **Named events with data**, instead of raw text.
  5. A **handshake hook** (`io.use`) where we check the session.
- Why not write raw WebSocket (`ws` library)? We would write reconnection and rooms ourselves: more code
  for the students to explain, and no benefit for this project.
- Why not SSE? It would work for one-way pushes, but the subject module is called WebSockets, and rooms and
  reconnection come for free with Socket.IO.

### Good practices
- Treat the live connection as an **optimisation**, never as the only source of truth: if one event is
  lost, a refetch over HTTP repairs everything (see §5).
- Keep the list of events in one place (`shared/src/socket.ts`) with types.

### Common mistakes
- Sending big data over the socket instead of "something changed, refetch".
- Believing a delivered event is guaranteed: networks drop.
- Forgetting that every open connection costs memory on the server.

---

## 4. Server → browser only (and why)

In jotia the socket is used **only from the server to the browser** (design §4). Look at
`shared/src/socket.ts`:

```ts
export interface ServerToClientEvents {
  'notification:new': (notification: NotificationDto) => void;
  'presence:update': (payload: { userId: string; online: boolean }) => void;
  'friends:changed': () => void;
  ...
}
// The browser never sends application events (everything goes through HTTP).
export type ClientToServerEvents = Record<string, never>;
```

**Why?** Everything the user *does* (add a friend, send a message) is a normal HTTP request. That means:

- **One door to guard.** Validation (Zod), permission checks, rate limits, the Origin check, tests, the
  public API: all of it already exists for HTTP. If the socket accepted actions, we would write every rule
  twice and could forget one.
- **Tests are simple:** `supertest` calls a route; no socket needed to test business rules.
- **A hacker cannot invent events.** The server simply has no `socket.on('something')` for application
  events, so there is nothing to attack.

The event names look like `domain:action` (`presence:update`, `friends:changed`). The type
`ServerToClientEvents` is shared by backend and frontend, so a typo is a compile error.

### Common mistakes
- "Let the client emit `sendMessage` over the socket, it is faster." It bypasses validation and rate limits.
- Trusting data sent by the client over a socket — it is as untrusted as any request body.

---

## 5. The connection is tied to the session

### The problem
A WebSocket stays open for hours. The user may log out, be banned, or the session may expire in the
meantime. If the connection stayed open, a banned user would keep receiving live data.

### How jotia does it (`backend/src/lib/socket.ts`)

1. **At the handshake** the browser sends the session cookie automatically (same origin, `withCredentials`
   on the client). The server reads it and runs the *same* check as for HTTP (`findValidSession`):

   ```ts
   io.use(async (socket, next) => {
     const token = readCookie(socket.request, SESSION_COOKIE);
     const session = token ? await findValidSession(token) : null;
     if (!session || session.twoFactorPending) return next(new Error('UNAUTHENTICATED'));
     socket.data.userId = session.user.id;
     socket.data.sessionId = session.id;
     next();
   });
   ```
   No valid session → no connection. The cookie is `httpOnly`, so JavaScript never touches it.
2. **Each connection joins two rooms:** `user:<userId>` (every tab/device of this user) and
   `session:<sessionId>` (only the connections of this login).
3. **Closing:**
   - *Logout* → `closeSessionConnections(sessionId)` closes the room `session:<id>`.
   - *Ban / delete account / "log out everywhere"* → `closeUserConnections(userId)` or one call per session.
4. **The 5-minute check** (safety net, `checkOpenConnections`): every 5 minutes the server asks Socket.IO
   for all open connections (`io.fetchSockets()`), collects their session ids and asks the database **one
   question**: "which of these sessions are still valid?" (exists, not expired, under the 30-day absolute
   limit, user not banned/deleted, not waiting for 2FA). Every other connection is disconnected.

   ```ts
   const valid = await prisma.session.findMany({
     where: { id: { in: sessionIds }, expiresAt: { gt: now }, createdAt: { gt: oldest },
              twoFactorPending: false, user: { bannedAt: null, deletedAt: null } },
     select: { id: true },
   });
   ```

### Why both "close on event" and "check every 5 minutes"?
Closing on logout is immediate, but code paths can be forgotten (an admin changes something directly in
the database, a session expires by itself, a bug). The periodic check is the **safety net**: at worst a
dead session keeps a connection for 5 minutes. One query for all connections costs almost nothing; one
query *per* connection would be slow.

### Options we rejected
| Option | Why not |
|---|---|
| Check the session on every event | The server only sends events; there is nothing to check at that moment, and it would cost a query per event. |
| Check every second | Expensive for no benefit. |
| JWT in the socket handshake | A JWT cannot be cancelled before it expires; we use database sessions on purpose (Part 1). |

### Common mistakes
- Checking the user only at connection time and never again.
- Forgetting that a closed connection must also update presence (see §6): jotia's `disconnect` handler
  does it for *every* reason, so closing from the server is covered.

---

## 6. Presence: who is online?

### Why it exists
Seeing a friend online is a small thing that makes the site feel alive, and it is the best demo of
WebSockets.

### The rules (design §8)
1. **Count the open connections of each user.** A user with two tabs has 2 connections. Online = count > 0.
2. **Grace period of 10 seconds.** When the count reaches 0 we do *not* say "offline" right away.
3. **Announcements only go to the user's accepted friends.** Strangers never learn who is online.
4. **Initial statuses come over HTTP** (`GET /api/friends` contains `online`). The socket only brings
   *changes*.
5. **When two people become friends, both receive the other's status.**

### Why a grace period? (the reload problem)
When you press F5, the browser closes the page: the socket closes. About half a second later the new page
opens a new socket. Without a grace period your friends would see "offline… online" at every reload. The
dot would blink. With the grace period, the user is simply still "online" for 10 seconds, and the reconnect
cancels the timer.

Timeline of a reload (grace = 10 s):

```
t=0.0  tab open                count[A] = 1   (A announced online earlier)
t=5.0  press F5, socket closes count[A] = 0   → start 10 s timer. Friends see: still online.
t=5.6  new page, new socket    count[A] = 1   → timer cancelled. Nothing is sent. No blink.
```

Timeline of closing the tab for good:

```
t=0.0  last tab closes         count[A] = 0   → start 10 s timer
t=10.0 timer fires             → friends receive presence:update { userId: A, online: false }
```

Two tabs: closing one gives `count = 1`: still online, no timer.

### How, in code (`backend/src/lib/presence.ts`, ~100 lines)

```ts
const connections = new Map<string, number>();            // userId → open connections
const graceTimers = new Map<string, NodeJS.Timeout>();    // userId → pending "offline"

export function connectionOpened(userId: string) {
  const count = connections.get(userId) ?? 0;
  connections.set(userId, count + 1);
  const timer = graceTimers.get(userId);
  if (timer) { clearTimeout(timer); graceTimers.delete(userId); }   // reload: say nothing
  else if (count === 0) void announce(userId, true);                // really new: tell friends
}
```

`connectionOpened` / `connectionClosed` are called from the `connection` and `disconnect` handlers of
`socket.ts`. `announce()` looks up the user's accepted friendships in the database and sends
`presence:update` to each friend's `user:<id>` room.

Details worth knowing:
- `timer.unref()` — a pending timer must not keep the Node process alive (tests and shutdown).
- `isOnline(userId)` is true during the grace too, so the HTTP list and the socket agree.
- `setOnlineUsers(count)` feeds the Prometheus gauge `online_users` (Grafana, Part 4).
- `setPresenceGrace(ms)` and `resetPresence()` exist for tests.

### Why in memory and not in the database?
| Option | Good | Bad |
|---|---|---|
| **In memory (chosen)** | Instant, no database writes at every connection, simple to read. | Lost on restart (everybody reconnects automatically within seconds, so it rebuilds itself); only valid with **one** backend process. |
| In the database (a "lastSeen" column) | Survives restarts, can show "last seen 2 h ago". | A write at every connect/disconnect; stale rows when the server crashes; someone must clean it. |
| Redis (shared memory server) | Works with many backend processes. | One more service, more to explain, no benefit with one server. |

**What changes with several servers?** Two backend processes would each know only *their own*
connections. The standard solution: the Socket.IO **Redis adapter** (so rooms and broadcasts work across
processes) and presence counters stored in Redis. We explain it but do not build it (over-engineering for
the evaluation).

### Common mistakes
- Announcing offline immediately → blinking dots.
- Forgetting multiple tabs (a simple "online/offline boolean" breaks when one of two tabs closes).
- Sending presence to *everybody* (a privacy leak and a lot of traffic).
- Timers that are never cancelled → memory leak.

---

## 7. Friends: the data model

### The problem
A friendship is **symmetric**: if A is a friend of B, B is a friend of A. A naive table with a row
"(A, B)" and a row "(B, A)" can get out of step (one exists, the other not), and two people who send a
request at the same moment would create two rows.

### The solution: ONE row per pair, stored sorted
`Friendship (userLowId, userHighId, requesterId, status, createdAt, respondedAt)`:

- `userLowId < userHighId` always (a database CHECK enforces it). The pair (A, B) and (B, A) become the
  same key.
- `(userLowId, userHighId)` is the **primary key**: the database itself refuses a second row for the pair.
- `requesterId` says who asked (so we know who may accept).
- `status` is `PENDING` or `ACCEPTED`.

```ts
// modules/social/service.ts
function pairOf(a: string, b: string) {
  return a < b ? { userLowId: a, userHighId: b } : { userLowId: b, userHighId: a };
}
```

Ids are lower-case UUIDs, so comparing the strings gives the same order as PostgreSQL's uuid comparison.
(The Zod schema lower-cases ids it receives, in `shared/src/social.ts`.)

### The flows

| Action | Route | Rule |
|---|---|---|
| Send a request | `POST /api/friends/requests` `{userId}` | not yourself (400), target must exist and not be banned/deleted (404), not blocked either way (404), not already friends (409), not already sent (409). |
| They already asked me | same route | The request **becomes an acceptance** (we want the same result either way). |
| Accept | `POST /api/friends/requests/:userId/accept` | only the receiver; a *conditional update* `PENDING → ACCEPTED`. |
| Decline | `POST …/decline` | receiver; deletes the row; **no notification** (design exception). |
| Cancel | `DELETE /api/friends/requests/:userId` | requester; deletes the row. |
| Remove friend | `DELETE /api/friends/:userId` | deletes the row, notifies the removed person. |
| List | `GET /api/friends` | friends (with `online`), incoming, outgoing. |
| Relation | `GET /api/friends/relation/:userId` | one of `SELF NONE FRIENDS REQUEST_SENT REQUEST_RECEIVED BLOCKED`. |
| Friends of a member | `GET /api/friends/of/:username` | only that member and their friends, otherwise 404. |

### Race conditions (two things at the same moment)
1. **A→B and B→A at once.** Both transactions read "no row" and both try to `INSERT`. The primary key lets
   exactly one win; the other gets the error `P2002` (unique violation). `sendRequest` catches it **outside**
   the transaction (inside, PostgreSQL has already cancelled it) and simply runs again. The second run sees
   "they asked me" and accepts. Result: one row, friends. Test: `social.test.ts` "A→B and B→A at the same
   moment".
2. **Two clicks on Accept.** The accept is `updateMany where status = PENDING`. The first changes one row;
   the second changes **zero** rows and answers 404. One winner, one notification.

Rule of the project: *a conditional update beats "read then write"*.

### Why `GET /api/friends/of/:username` and not `/api/users/:username/friends`?
The users router belongs to another feature; putting the route in the social router means one module owns
its routes and nothing collides with the `/:username` route of users.

### Notifications for friends
`FRIEND_REQUEST_RECEIVED`, `FRIEND_REQUEST_ACCEPTED`, `FRIEND_REMOVED` use the shared `notify()` function:
saved **inside** the transaction (same commit as the action), pushed live **after** the commit. Declines,
cancellations and blocks create none (design exceptions).

---

## 8. Blocking is silent

### The problem
If A blocks B and B is told "A blocked you", it creates conflict and gives the blocked person information
they can use (to harass, or to create a new account). Most platforms block *silently*.

### The rules
- Block = a `Block (blockerId, blockedId)` row.
- **Cascade, in ONE transaction:** the block row is created and the friendship / pending request between
  the two (either direction) is deleted. Nobody is notified.
- While a block exists in either direction, a friend request is refused with **the same `404` as for an
  unknown user**. B cannot tell "this user blocked me" from "this user does not exist".
- `GET /api/friends/relation/:id` answers `NONE` to the person who was blocked.
- Unblocking does **not** bring the friendship back (the two must become friends again on purpose).
- Chat: while blocked, a conversation becomes read-only (that is `canSendMessage` in F09, which will call
  `isBlockedEitherWay(a, b)` exported from `modules/social/service.ts`).

```ts
await transaction(async (tx, afterCommit) => {
  await tx.block.createMany({ data: [{ blockerId: me, blockedId: targetId }], skipDuplicates: true });
  const removed = await tx.friendship.deleteMany({ where: pairOf(me, targetId) });
  if (removed.count > 0) afterCommit(() => friendsChanged(me, targetId));
});
```

`skipDuplicates` makes blocking twice (or two clicks at once) harmless: it is **idempotent**.
Note: the live event `friends:changed` only tells the browser "refetch your list"; the friend simply
disappears from B's list, exactly as for any removal, but no notification (no text, no bell) is created.

### Common mistakes
- Different error codes for "blocked" and "unknown": the difference leaks the block.
- Deleting the friendship and creating the block in two separate steps: a crash between them leaves a
  half-blocked state. One transaction fixes it.

---

## 9. The browser side

Files: `frontend/src/lib/socket.ts`, `socket-context.ts`, `socket-provider.tsx`,
`frontend/src/features/friends/`.

1. **`createSocket()`** — `io({ path: '/socket.io', withCredentials: true, autoConnect: false })`. Same
   origin, so the cookie is sent. `socket.io-client` prints nothing to the console, and we never log, so a
   stopped backend does not create console errors.
2. **`<SocketProvider>`** (mounted in `main.tsx`) — reads the current user (`useCurrentUser()`):
   - logged in → connect; guest or logout → disconnect (the cleanup of the effect);
   - after a **re**-connect it calls `queryClient.invalidateQueries()` → every cached server answer is
     refetched, because events may have been missed while offline ("refetch on reconnect").
   - It connects in a `setTimeout(…, 0)`, so React's development double-mount never opens a useless socket.
3. **`useSocketEvent(event, handler)`** — the hook features use. It subscribes with `socket.on` and
   unsubscribes in the cleanup (`socket.off`), always calling the latest handler. Example:
   `useSocketEvent('friends:changed', () => queryClient.invalidateQueries(...))`.
4. **`<FriendsLive />`** — renders nothing; it listens to `presence:update` and patches the cached friends
   list directly (`setQueryData`, no HTTP request), and to `friends:changed` to refetch.
5. **Pages:** `/friends` (tabs Friends / Requests / Blocked; the tabs component works in right-to-left),
   and on `/u/:username` the buttons **Add friend / Cancel request / Accept / Decline / Remove friend /
   Block / Unblock**, the online dot and a "Friends" section — shown **only** to logged-in visitors, and the
   friends section only to the member and their friends.
6. All texts come from `friends.*` keys (en, fr, ar). The online state is written ("online" / "offline"),
   not only coloured, for screen readers and colour-blind users.

**TanStack Query keys** all start with `['friends', …]`, so one `invalidateQueries({ queryKey: ['friends'] })`
refreshes the list, the relation of every profile, the blocked list and friends-of lists.

---

## 10. The choices, in one table

| Decision | Options | Chosen | Why it wins / why the others lose |
|---|---|---|---|
| Push technology | Polling / SSE / WebSocket | Socket.IO (WebSocket) | Subject module; rooms + reconnection + fallback for free. |
| Direction | Two-way / server → browser only | Server → browser only | One validated door (HTTP); nothing to attack. |
| Presence storage | Memory / DB / Redis | Memory | Simple and instant; one server; rebuilds after a restart. |
| Offline timing | Immediate / grace | 10 s grace | No blink on reload. |
| Presence audience | Everyone / friends | Friends only | Privacy; less traffic. |
| Friendship rows | Two rows / one sorted pair | One sorted pair | Cannot disagree; the PK makes races safe. |
| Race on request | Lock / catch unique error | Catch `P2002`, re-run | No lock; the database is the judge. |
| Block silence | Tell / silent | Silent, same 404 as unknown | No information for the blocked person. |
| Dead sessions | Only on logout / also periodic | Both | Safety net, one query for all. |
| Reconnect | Trust events / refetch | Refetch everything | A lost event can never leave stale data. |

---

## 11. Change it yourself (exercises)

**Exercise 1 — Make the grace period 30 seconds.**
Hint: look for `DEFAULT_GRACE_MS` in `backend/src/lib/presence.ts`. Then think: what does the evaluator see
if they close a tab and wait? Which test uses a short value, and how (`setPresenceGrace`)? Update the e2e
timeout in `e2e/friends.spec.ts` as well.

**Exercise 2 — Show "last seen" for an offline friend.**
Hint: you need a value that survives the offline moment. Option A: a `lastSeenAt` column on `User`
(migration) updated when the grace timer fires. Option B (no migration): keep a `Map<userId, Date>` in
`presence.ts` — what is the downside? Add `lastSeen` to `FriendDto` in `shared/src/social.ts`, return it in
`listFriends`, and show it next to the "offline" text with `formatDate`. Add the i18n key in all 3 languages.

**Exercise 3 — Show the number of incoming friend requests next to "Friends" in the navbar.**
Hint: the data is already there — `GET /api/friends` returns `incoming`, and the server pushes
`friends:changed` to the receiver when a request arrives or is cancelled. Read the friends query in the
navbar (same query key as the `/friends` page, so both share one cache entry), show a small badge with
`incoming.length` when it is > 0 (design-system `Badge`, logical classes only), and make sure the
`friends:changed` handler invalidates that query so the badge updates live. Check: two browsers, send a
request from one, the badge appears in the other without reloading; accept it, the badge disappears.
Add the badge's accessible text ("3 friend requests") in en/fr/ar.

---

## 12. Questions an evaluator may ask (short answers)

**How do you know a user is online?** We count their open Socket.IO connections in memory. More than 0 =
online. When it falls to 0 we wait 10 seconds before telling their friends "offline".

**What happens on a page reload?** The old socket closes, the grace timer starts, the new page reconnects
within a second and cancels the timer. Nobody sees a change.

**Why can't the browser send events over the socket?** By design: all actions are HTTP requests so there is
one place with validation, permissions and rate limits. The socket is only a loudspeaker.

**How do you stop a logged-out user from keeping a live connection?** Each connection stores its session.
Logout closes that session's room immediately; ban / delete close all the user's connections; and every 5
minutes one SQL query lists the sessions still valid and everything else is disconnected.

**What happens with two tabs?** Count = 2. Closing one makes it 1: still online, no announcement.

**Why is blocking silent?** Telling someone they are blocked helps harassment and gives no benefit. They
get the same 404 as for a user who does not exist.

**What if two users send a request to each other at the same time?** The primary key lets one insert win;
the other catches the unique error, re-reads and accepts. Always one row, friends.

**What if an event is lost?** After any reconnect the frontend refetches everything over HTTP; the socket
is only a speed-up, never the source of truth.

**How would you scale it?** Several backend processes + the Socket.IO Redis adapter + presence counters in
Redis. Not built because one process is enough here.

**Who sees whom online?** Only accepted friends: the announcements are sent to the friends found in the
`Friendship` table, and the friends list endpoint is only for the logged-in user.

---

## 13. Words to know (recap)
HTTP, WebSocket, handshake, Socket.IO, event, room, session, httpOnly cookie, polling, SSE, grace period,
presence, in-memory state, sorted pair, primary key, unique violation (`P2002`), conditional update,
idempotent, race condition, cascade, refetch.
