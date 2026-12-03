# Chat, unread counts and file attachments — explained (Part 2, aachata)

> Full learning style (`docs/learn/STYLE.md`): every new word is explained when it first appears. Read it in
> order, then do the exercises at the end. Rebuild order: `docs/BUILD_GUIDE.md` → "F09". It builds on
> `docs/learn/part2/realtime-and-friends.md` (sockets, rooms, blocking).

**What you will be able to do after this document:** explain how a conversation is stored, why one single
function decides who may write, how "load older messages" works without ever skipping or repeating a
message, how the unread number is computed (and why "delete from my inbox" does not delete anything), how a
file travels from the browser to a private folder and back, why another user gets a **404** (not a 403)
on your file, and how to change each of these behaviours yourself.

---

## 1. Why this feature exists

The subject has the **"User interaction"** module (basic chat between users) and the **"File upload"**
minor module (type and size validation, secure storage, preview, deletion, access control). The product
(`docs/design/01-product-design.md`) turns them into: *a buyer writes to a seller about one listing; both
can send text and one picture or PDF per message; the other person sees it live.*

Two other things make it more than "send text":

- **Rules.** Who may start a conversation? Who may still write when the listing is removed or someone is
  blocked? How many messages are "unread"?
- **Safety.** A file sent in a private chat must never be downloadable by a stranger, and a malicious file
  must never run in anybody's browser.

---

## 2. Vocabulary you need first

| Word | Meaning |
|---|---|
| **Conversation** | One chat thread. In jotia: exactly one buyer + one seller + one listing. |
| **Member** | A person inside a conversation. Two rows, one per person, hold what is personal to each (when they read, when they hid it). |
| **Message** | One line of the chat: sender, text and/or file, time. |
| **Attachment** | The file of a message (picture or PDF). |
| **Cursor** | A bookmark ("continue after *this* message") used instead of page numbers. |
| **Multipart** | The HTTP body format that can carry a file (`multipart/form-data`): several "parts" separated by a boundary line. |
| **MIME type** | The name of a file kind, e.g. `image/webp`, `application/pdf`. Sent in the `Content-Type` header. |
| **Magic bytes** | The first bytes of a file identify its real kind (PNG files start with `89 50 4E 47`). The file *name* and the type claimed by the browser are only text anyone can fake. |
| **sharp** | A library that decodes and re-encodes images (we use it to turn every picture into a clean WebP). |
| **Header** | A line of metadata on an HTTP answer (`Content-Type: …`). |
| **Private / public file** | Public: nginx serves it to anybody who knows the URL. Private: only our API sends it, after checking who is asking. |
| **Transaction** | Several database changes that all succeed or all fail together. |
| **Race condition** | Two things at the same moment, wrong result depending on who wins. |
| **Unique constraint** | A database rule: no two rows may have the same value(s) in these columns. |
| **DTO** | "Data transfer object": the exact shape we send to the browser (never the raw database row). |

---

## 3. The data model: conversation, members, messages, attachments

### Why
We must remember who talks to whom about what, and for each person: what did they read, did they delete it
from their inbox? The second part is the key idea: **some facts belong to the pair, some to one person.**

### The tables (`backend/prisma/schema.prisma`, built in T02)

```
Conversation  (id, listingId, buyerId, lastMessageAt, createdAt)   unique (listingId, buyerId)
ConversationMember (conversationId, userId, role BUYER|SELLER, lastReadAt, hiddenAt)   PK (conversationId, userId)
Message       (id, conversationId, senderId, body ≤ 2000 or null, createdAt)   index (conversationId, createdAt)
Attachment    (id, messageId unique, storagePath, previewPath, mimeType, sizeBytes, originalName, deletedAt)
```

- `unique (listingId, buyerId)`: one buyer can have **one** conversation per listing. The database itself
  refuses a second one, even if two requests arrive at the same millisecond.
- There is no `sellerId`: the seller is the listing's seller. The two `ConversationMember` rows say who is
  who (`BUYER` / `SELLER`) and store the personal state.
- `Message.body` is `null` for a message that is only a file. `Attachment.messageId` is unique: **one file
  per message**.

### How we use it
`startConversation` (`backend/src/modules/chat/service.ts`) creates the `Conversation` and its two members
in one transaction.

### Options
| Option | Why not |
|---|---|
| One table with `userA`, `userB` columns | Personal state (read / hidden) has no natural place; "who is the buyer" needs more columns. |
| A group-chat model (many members) | Over-engineering: the subject asks for 1-to-1 chat. The member table would allow it later. |
| Store the file inside the message row | Big blobs slow the database and its backups; files live on disk, the row stores the path. |

### Good practice / common mistakes
- Good: let the database enforce uniqueness (`unique`) instead of "check then insert" in code.
- Mistake: sending the database row to the browser. We always go through `dto.ts` (`toMessageDto`, …) so
  `storagePath` or other users' private fields can never leak.

---

## 4. Starting a conversation (the rules)

Route: `POST /api/conversations` with `{ listingId }`. From `docs/design/04-final-decisions.md` §3.3:

| Situation | Answer |
|---|---|
| Listing does not exist | 404 |
| It is **your own** listing | 400 `CANNOT_CHAT_OWN_LISTING` |
| The seller blocked you, or you blocked the seller | **404** (silent, like a friend request) |
| You already have a conversation about it | **200**, the existing one (even if the listing is now SOLD) |
| Listing is SOLD or REMOVED, and you have no conversation | 409 `LISTING_NOT_AVAILABLE` |
| Seller banned or deleted | 404 |
| Otherwise | **201**, new conversation |

### The race: two clicks at once
Two requests for the same (listing, buyer) can both look and find nothing, then both insert. The unique
constraint lets only one succeed; the other gets the database error `P2002` (unique violation). We
**catch it and return the existing conversation**:

```ts
} catch (error) {
  if (!isUniqueViolation(error)) throw error;
  const winner = await findConversation(listingId, userId);   // the one the other request created
  return { conversation: await getConversation(winner.id, userId), created: false };
}
```

The test `chat.test.ts` fires 6 simultaneous starts and expects exactly one `201`, five `200`, one row.

### Why this order of checks
Blocked is checked **before** "existing conversation": a blocked person should not learn anything. The
answer for "blocked" is exactly the answer for "listing not found" (404), so nothing reveals a block.

### Common mistakes
- "Check if it exists, then insert" without the unique constraint: two tabs → two conversations.
- Answering 403 "you are blocked": it tells the blocked person they are blocked.

---

## 5. `canSendMessage`: one rule, used everywhere

### The problem
There are many places that need to know "may this person write here?": the send-message route, the upload
route (twice), and the conversation header (to show the banner and disable the box). If each place had its
own `if`, one would be forgotten and a read-only chat would still accept messages.

### The solution (`backend/src/modules/chat/can-send.ts`)
```ts
export function decide(facts): CanSendDto {
  if (facts.listingStatus === 'REMOVED') return no('LISTING_REMOVED');
  if (facts.other.deletedAt)             return no('OTHER_USER_DELETED');
  if (facts.other.bannedAt)              return no('OTHER_USER_BANNED');
  if (facts.blocked)                     return no('BLOCKED');
  return { canSend: true };
}
```
`canSendMessage(conversationId, userId)` loads the facts and calls `decide`. The inbox loads the same facts
for 50 conversations at once (no query per conversation) and calls the **same** `decide`. So the rule exists
once.

A **SOLD** listing is deliberately *not* read-only: buyer and seller still need to agree on the handover
(`04-final-decisions.md` §3.3). Only REMOVED stops the chat.

The refusal is **403 `CANNOT_SEND`** with `details.reason`; the frontend shows the translated banner
`chat.readOnly.<reason>` and disables the composer. The *server* decides: the disabled box is comfort, not
security.

### Reading stays possible
A read-only conversation can still be read. A removed listing keeps its **title and status** for chat
members (the public page is a 404, the chat header is not): `04` §3.2.

### Exercise idea: add a reason
Add `RECIPIENT_SUSPENDED_BY_MODERATOR`: one new value in `CANNOT_SEND_REASONS` (shared), one `if` in
`decide`, one key in the three translation files. Nothing else changes: that is the point of one rule.

---

## 6. Sending a message: HTTP to send, Socket.IO to push

### Why not send over the socket?
Same answer as in the realtime document: every action is an **HTTP request**, so validation (Zod), login,
rate limits, the Origin check and tests exist **once**. The socket only delivers *news* to the browser.
`ClientToServerEvents` is empty: there is no socket handler for an attacker to attack.

### The route (`POST /api/conversations/:id/messages`)
1. logged in (401 otherwise);
2. `idParamsSchema` + `sendMessageSchema` (`{ body }`, trimmed, 1–2000 characters, unknown fields refused);
3. rate limit: 30 messages / minute / user (`RATE_MESSAGE_PER_MIN`) → `429` + `Retry-After`;
4. `requireSendable`: member? else **404**; `canSendMessage`? else **403**;
5. one **transaction** (`createMessageIn`): create the message, set `Conversation.lastMessageAt`, set the
   sender's `lastReadAt` (your own messages are read), and `notify` the other person;
6. **after the commit**: `emitToUser` `message:new` to **both** members (all their tabs) and
   `countMessageSent()` (a Prometheus counter).

### Why push after the commit?
A transaction can fail and roll back. If we pushed inside it, the browser might show a message that never
existed. `transaction()` gives us `afterCommit(cb)`: callbacks run only once the data is safely saved.
(Rule from `CLAUDE.md`: a transaction contains only database work.)

### Why push to the sender too?
If you have the chat open in two tabs, the second tab must show your message. The first tab ignores the
duplicate because the frontend compares message **ids** (`insertMessage` in `chat-api.ts`).

### Race with a removal
A message sent in the same millisecond a listing is removed may still go through. The design accepts it
(`02-technical-design.md` §9: locks only where a race does *real* damage). Writing "one more message" in
a chat that becomes read-only a moment later hurts nobody; a lock would cost complexity everywhere.

---

## 7. History: cursor pagination (why not page numbers)

### The problem
A chat can have thousands of messages; we load 30 at a time and offer "Load older messages".

### Option A: page numbers (`?page=2`)
`OFFSET` pagination: "skip the first 30 and give me 30". While you read, new messages arrive at the
**end**, so what used to be page 2 shifts: you see the same message twice or miss one. It also gets slower
the deeper you go.

### Option B: cursor (what we do)
`GET /api/conversations/:id/messages?before=<messageId>&limit=30`: "give me the 30 messages **older than this
one**". It does not matter how many arrived since: the bookmark is a message, not a number.

```ts
cursor = { OR: [
  { createdAt: { lt: pivot.createdAt } },
  { createdAt: pivot.createdAt, id: { lt: pivot.id } },   // tie-break: same millisecond
] };
rows = findMany({ where: { conversationId, ...cursor }, orderBy: [{ createdAt:'desc' }, { id:'desc' }], take: limit + 1 })
```

- **Tie-break on `id`:** two messages can have exactly the same `createdAt`. Without a second sort key the
  database may order them differently on two queries and the cursor would skip or repeat one. `(createdAt,
  id)` is a total order. The test creates 60 messages in the same millisecond and walks all pages.
- **`take: limit + 1`:** one extra row tells us "there is more" without a second `COUNT` query.
- **Answer shape:** `{ items, nextBefore }`. Inside a page the messages are oldest → newest; pages are
  fetched newest-first. `nextBefore` is the id to send as `before` next time, or `null` at the start of the
  conversation.
- The existing index `(conversationId, createdAt)` makes it fast.

### In the frontend
`useInfiniteQuery` stores a list of pages (`pages[0]` = newest). We show `pages` reversed, flattened
(`flattenMessages`). A pushed message is added to the end of `pages[0]`.

### When page numbers are fine
Search results (F08) use page numbers: people jump to "page 3" and the list does not move under them.
Chat is a feed that grows at one end: cursor.

### Common mistakes
- Using `createdAt` alone as the cursor.
- Trusting the cursor: we verify that the message exists **in this conversation** (otherwise 400). A
  cursor from another conversation must not leak anything.

---

## 8. Unread counts: `lastReadAt` and `hiddenAt`

### The two timestamps (per member)
- `lastReadAt`: the last moment I looked at this conversation.
- `hiddenAt`: the moment I chose "Delete conversation" (from *my* inbox).

### The rule (04 §3.4)
> **unread** = messages from the **other** person, newer than `max(lastReadAt, hiddenAt)`.

```sql
WHERE m."senderId" <> me
  AND m."createdAt" > COALESCE(GREATEST(cm."lastReadAt", cm."hiddenAt"), '-infinity')
```
(`GREATEST` ignores `NULL`; `COALESCE` handles "both null" = everything is unread.)

### A timeline
```
10:00  Ayoub: "Hi"                        unread for me: 1
10:01  Ayoub: "Still there?"              unread: 2
10:05  I open the chat  → lastReadAt=10:05  unread: 0
10:10  Ayoub: "OK?"                       unread: 1
10:20  I click "Delete conversation" → hiddenAt=10:20   unread: 0, gone from my inbox
10:30  Ayoub: "Hello??"                   unread: 1 (only messages after 10:20), conversation REAPPEARS
        my history shows only "Hello??"  (messages ≤ hiddenAt are hidden from ME)
```
Without `hiddenAt` in the rule the three old messages would come back as "unread" the moment Ayoub wrote
again. That was a bug in the first design; `04 §3.4` fixes it and the test "unread ignores messages older
than hiddenAt" protects it.

### Why "delete from my inbox" deletes nothing
Deleting rows would also erase the other person's conversation. Instead we only store *when I stopped
caring*. Their view is unchanged, our data is complete (moderation, abuse reports), and "a new message
makes it reappear" is automatic: the inbox query lists a conversation if it contains a message newer than my
`hiddenAt`.

### Where reading happens
`POST /api/conversations/:id/read` sets `lastReadAt = now` and marks the grouped notification
`conversation:<id>` as read (the bell and the badge agree). The thread page calls it when it opens with
unread messages, and whenever a message from the other person arrives while it is open.

`GET /api/conversations/unread-count` gives the total for the navbar badge. The badge refetches on
`message:new` and on `conversation:changed` (sent to *my other tabs* when I read or delete).

### Common mistakes
- Counting my own messages as unread.
- Storing a counter column (`unreadCount += 1`): it drifts when two things happen together. A timestamp
  comparison is always right.

---

## 9. Notifications: grouped per conversation

Ten messages from Ayoub must not make ten bell entries. `createMessageIn` calls
`notify(..., { type: 'NEW_MESSAGES', groupKey: 'conversation:<id>' })`. The table has
`unique (userId, groupKey)`, so `notify` does an **upsert**: one row per (user, conversation); each new
message sets it back to **unread** (`readAt = null`) and bumps `updatedAt`. Reading the conversation marks
it read. The row stores only ids and the listing title: the sentence is built in the user's language by the
frontend (the server never sends sentences).

Deleting a file sends `CHAT_FILE_DELETED` (not grouped) to the other person.

---

## 10. Attachments: "upload = message" in one request

### What the user does
Click the paperclip, choose a picture or PDF (max 5 MB), watch the progress bar; the other person sees the
message appear. There is no draft state: **one request creates the file and the message.**

### Why one request?
Option A: upload the file first, get an id, then send a message that references it. Two requests mean
"orphan" files (uploaded, never attached) that need a cleanup job, and a state to manage in the UI. Option
B (ours): one multipart request; if anything fails, nothing exists.

### Step by step (`backend/src/modules/chat/attachments.ts`, route in `routes.ts`)

```
POST /api/conversations/:id/attachments   (multipart, field "file")
  1. logged in?                     → 401
  2. member? canSendMessage?        → 404 / 403   ← BEFORE the body is read or the file processed
  3. rate limits (uploads + messages) → 429
  4. multer reads the file into memory (≤ 5 MB → else 413; 1 file, no other field)
  5. processChatFile: magic bytes → JPEG/PNG/WebP/PDF else 415
        images: sharp → WebP ≤ 1600 px + 400 px preview; EXIF/GPS removed
        PDF: stored as is
        both written to uploads/private/attachments/<random uuid>…        NO transaction open
  6. keepFilesUnlessFails( …
        6a. canSendMessage AGAIN (the upload took time: the listing may have been removed)
        6b. SHORT transaction: Message + Attachment row + lastMessageAt + notification )
     → if 6a or 6b fails, the files from step 5 are deleted
  7. after commit: push message:new to both members → 201 MessageDto
```

**Why check before processing (step 2)?** Image decoding costs CPU. A person who may not write should not
be able to make the server work. Test: the upload to a read-only conversation leaves **no file on disk**.

**Why process outside the transaction?** A transaction holds database resources (and locks). Decoding a
large image can take hundreds of milliseconds. `CLAUDE.md` rule: a transaction contains only database work.
The price: if the database step fails we must remove the files ourselves: that is `keepFilesUnlessFails`
(`lib/files.ts`). Test: we make `prisma.$transaction` fail once and check the folder is empty.

**Why check the real type (magic bytes)?** The name `holiday.png` and the header `Content-Type: image/png`
are written by the client. `detectFileType` reads the first bytes. A script renamed `.png` is refused 415.
Images are then *decoded and re-encoded* by sharp: whatever was hidden in the file (a script, GPS
coordinates, trailing data) does not survive. A 6000×6000 "image bomb" is refused by `limitInputPixels`
(40 MP).

**Why is the file name stored but never used as a path?** Files are named with a random UUID. The original
name is only shown to people (sanitised: no path separators, no control characters, ≤ 255). Because the path
comes from the database and `lib/files.ts` checks it stays inside the private folder, a path-traversal
attack (`../../etc/passwd`) has nowhere to go.

**The file name encoding trap:** the multipart parser reads names as Latin-1, browsers send UTF-8, so "é"
arrives as "Ã©". `sanitizeFileName` re-reads the bytes as UTF-8 (`fixEncoding`). A test uploads `Mon été.jpg`.

### Progress bar
`fetch` cannot report upload progress; `XMLHttpRequest` can (`upload.onprogress`). `lib/upload.ts`
(`uploadWithProgress`, written for the avatar in F03) wraps it. `Composer.tsx` shows a `role="progressbar"`
with `aria-valuenow` (screen readers announce it) and a cancel button (`AbortController`). The browser also
checks type and size first (comfort; the server checks again).

### Slow upload + listing removed meanwhile
Step 6a: the conversation is re-checked after processing. If the listing was removed during the upload the
answer is `403 CANNOT_SEND` and the files are deleted. A removal in the few milliseconds *between* 6a and
6b is the accepted race (§6).

---

## 11. Downloading a file: private files, 404, and the hardening headers

### Public vs private
Listing photos and avatars are **public**: nginx serves `uploads/public/…` to anybody (a listing is meant
to be seen). Chat files live in `uploads/private/attachments/`, a folder **nginx does not know**. The only
way to get one is `GET /api/attachments/:id`, handled by our code.

### The checks
```ts
prisma.attachment.findFirst({ where: { id, deletedAt: null,
   message: { conversation: { members: { some: { userId } } } } } })
```
One query: the attachment exists, is not deleted, **and** the asker is a member of its conversation.
Otherwise `notFound()`. Guests: 401 (the router requires a login first).

### Why 404 and not 403?
403 says "it exists, but not for you". That confirms that this file (and this conversation) exist, which
lets an attacker probe ids. 404 is the same answer as "never existed": no information. The rule of the whole
API (`02` §4): *404 = not found **or** someone else's private resource*. The test compares the body for a
third user with the body for an unknown id: identical.

### The headers we set
| Header | Why |
|---|---|
| `Content-Type: image/webp` / `application/pdf` | We decide the type, from what *we* stored. |
| `X-Content-Type-Options: nosniff` | Forbids the browser from "guessing" a different type from the content (a classic trick to run a file as a page). |
| `Content-Security-Policy: sandbox` | Even if the file were opened as a page, it runs in a sandbox: no scripts, no cookies, no forms. A PDF viewer still works. |
| `Content-Disposition: inline; filename="ascii"; filename*=UTF-8''…` | `inline` = show in the browser (pictures, PDF viewer) instead of forcing a download; the name is escaped (quotes removed, non-ASCII percent-encoded) so a hostile file name cannot inject headers. |
| `Cache-Control: private, max-age=300` | `private`: shared caches (company proxies) must not store it; 5 minutes in the user's own browser. |

The frontend opens files with `target="_blank" rel="noopener noreferrer"`.

### Preview
`?preview=1` returns the 400-px WebP (for the thumbnail in the message). A PDF has no preview: 404.

### Deleting a file
`DELETE /api/attachments/:id`: only the **sender** (everyone else: 404). Order: (1) transaction: set
`deletedAt` (conditional update: two simultaneous deletes → one 204, one 404) and `notify` the other person
`CHAT_FILE_DELETED`; (2) **after** that, remove the files from disk. If the server dies between the two, we
are left with an unused file (harmless, invisible) instead of a message pointing to a missing file. The
other order would be the dangerous one. A push `message:updated` makes both screens show "File deleted".
The sender may delete even in a read-only conversation (it is their data).

### Common mistakes
- Putting private files in the public folder "just for now".
- `res.sendFile(req.query.path)`: the client chooses the path. Ours comes from the database only.
- Forgetting `dotfiles: 'allow'` when the install path contains a folder starting with a dot (our test
  folder lives in `.claude/worktrees/…`; Express' `send` refuses such paths by default and answers 404).

---

## 12. The frontend in one page (`frontend/src/features/chat/`)

| File | Job |
|---|---|
| `chat-api.ts` | One function per route, query keys, `insertMessage` / `patchMessage` (cache updates). |
| `ChatPage.tsx` | `/messages` and `/messages/:id`; two columns on wide screens, one on phones; handles `/messages?listing=<id>` (the "Contact the seller" link): starts the conversation then redirects. |
| `InboxList.tsx` | List with listing cover, status badge, other user ("Deleted user" translated), preview, time ago, unread badge. |
| `ThreadView.tsx` | Header, read-only banner, messages, "Load older", live events, scroll, mark read, delete conversation. |
| `MessageBubble.tsx` | A bubble. Mine: `justify-end` (END side: right in English, left in Arabic: **logical CSS**). Text is plain text (`whitespace-pre-wrap`), never HTML. Image preview or PDF card; delete my file with a confirmation. |
| `Composer.tsx` | Textarea (Enter sends, Shift+Enter = new line, counter, 2000), attach button, progress bar. |
| `UnreadBadge.tsx`, `use-unread.ts` | The number on the Messages link; accessible label "Messages, 3 unread". |

**Live updates:** `useSocketEvent('message:new', …)` writes the message into the TanStack Query cache; the
page re-renders by itself. We never "refetch everything" for each message. After a reconnection the
provider invalidates every query (events may have been missed): the socket is a speed-up, **never the
source of truth**.

**Why "Contact the seller" is a link to `/messages?listing=<id>`** and not a button that calls the API: a
link works for guests too (login, then continue: `?next=`), survives a reload, and needs no code in the
listing page. The chat page does the start and the redirect.

**Security of user text:** React escapes everything it inserts; there is no `dangerouslySetInnerHTML`
anywhere. A message `<script>alert(1)</script>` is shown literally.

---

## 13. Decisions and their alternatives (summary)

| Decision | Options | Chosen | Why |
|---|---|---|---|
| Send path | over the socket / HTTP | HTTP | One validation path, rate limit, tests. |
| History | page numbers / cursor | cursor `(createdAt, id)` | Feed grows at the end; no skips or repeats. |
| Unread | counter column / timestamps | `lastReadAt` + `hiddenAt` | Always correct, no drift. |
| Delete from inbox | delete rows / `hiddenAt` | `hiddenAt` | The other person keeps everything. |
| Read-only rule | `if` per route / one function | `decide` + `canSendMessage` | One place to change. |
| Upload | 2 requests / 1 request | 1 request = message | No orphans, simpler UI. |
| File storage | public folder / private + API | private + API | Access control. |
| Foreign file | 403 / 404 | 404 | Reveals nothing. |
| Inbox size | pagination / limit 50 | limit 50, no pagination | A student marketplace inbox is small; a "load more" can be added the same way as for messages. |
| Empty conversations | show / hide until first message | hide | A "Contact" click without a message should not clutter the seller's inbox. |

---

## 14. Exercises (hints, not solutions)

1. **Allow GIF attachments.** *Hints:* `detectFileType` in `lib/files.ts` (a GIF starts with `GIF87a` or
   `GIF89a`); `processChatFile` re-encodes images with sharp (an animated GIF would become a still WebP:
   decide whether that is acceptable, or store it as is like the PDF); the frontend `ACCEPTED_TYPES`; the
   `mimeType` column holds 50 characters; add a test next to the PDF one.
2. **Add "seen" receipts** (a small "seen" under my last message). *Hints:* you already have the other
   member's `lastReadAt`. Return it in the conversation DTO (`otherLastReadAt`), compare it with each
   message's `createdAt` in `MessageBubble`; remember to push `conversation:changed` to the *sender* when the
   other person reads (today it only goes to the reader's own tabs).
3. **Limit attachments to 10 per day per user.** *Hints:* count `Attachment` rows joined to `Message.senderId`
   created in the last 24 h inside `sendAttachment` *before* `processChatFile`; refuse with a new error code
   (add it to `shared/src/errors.ts`, the three translation files, and a test); think about whether the
   count and the insert need a lock (design `02` §9: is a race harmful here?).
4. *(Bonus)* Show the **date separators** ("Today", "Yesterday") between messages: group by day in
   `ThreadView` using `Intl.DateTimeFormat` (never hard-code month names).

---

## 15. Questions an evaluator may ask

**How do you stop someone downloading another person's file?** Files are in a private folder that nginx
does not serve. `GET /api/attachments/:id` runs one query that requires the asker to be a member of the
message's conversation; otherwise 404, guests get 401. Paths come from the database, never from the request.

**Why 404 and not 403?** 403 confirms the resource exists. 404 is identical to "never existed".

**What if the upload is slow and the listing is removed meanwhile?** `canSendMessage` is checked before the
file is processed, and again just before the short transaction. If it now says read-only, the answer is
403 and the already-written files are deleted.

**What happens to a chat when a user is banned, deleted or blocked?** It stays readable but read-only
(`canSendMessage` → reason shown in a banner). A deleted user appears as "Deleted user"; their uploaded
chat files are wiped by the account anonymization (F11). A removed listing keeps its title and "Removed"
badge in the header.

**How do unread counts work?** Other person's messages newer than `max(lastReadAt, hiddenAt)`. Reading sets
`lastReadAt`; deleting from the inbox sets `hiddenAt`.

**Why does "delete conversation" not delete anything?** Per-member `hiddenAt`: only hides it for me; a new
message makes it reappear; the other person is unaffected.

**Why a cursor and not page numbers?** New messages shift pages; the cursor is a message id plus a
`(createdAt, id)` total order, so no gaps or duplicates.

**Why do you check the file's magic bytes?** The name and `Content-Type` are chosen by the client.

**What stops a malicious PDF or image from attacking users?** Images are re-encoded (nothing but pixels
survive); PDFs are served `nosniff` + `Content-Security-Policy: sandbox`, with a type we set, and opened in
a new tab with `noopener`. Size is limited (5 MB) in nginx and Express.

**Why do you push to the sender as well?** Their other tabs must show the message; duplicates are ignored
by id.

**What if a live message is lost?** The socket only speeds things up. After reconnect everything is
refetched, and opening a conversation always refetches its history.

**Can two people start two conversations at the same time on a listing?** No: `unique (listingId, buyerId)`;
the loser catches the unique violation and returns the existing conversation.

**How is the message rate limited?** 30 per minute per user (in memory, fixed window), 429 with
`Retry-After`; uploads have their own per-user limit.
