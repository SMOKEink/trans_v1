# Notifications: the bell, the list, toasts and the coverage audit — explained (Part 2, aachata)

> Full learning style (`docs/learn/STYLE.md`): every new word is explained when it first appears. Read it in
> order, then do the exercises at the end. Rebuild order: `docs/BUILD_GUIDE.md` → "F10". It builds on
> `docs/learn/part2/realtime-and-friends.md` (sockets, rooms) and `docs/learn/part2/chat-and-attachments.md`
> (unread counts).

**What you will be able to do after this document:** explain the two ways jotia tells a user that something
happened (stored notifications and toasts) and why there are two; explain why a notification is stored as
*type + data + actor* and not as a sentence; explain what `notify()` does, why it runs inside the
transaction but pushes after the commit, and how grouping works; follow a notification from the database to
the red number on the bell; prove, row by row, that every create / update / delete action of the site is
covered; and change or extend the feature yourself.

---

## 1. Why this feature exists

The subject has a **"Notification system"** minor module: *notifications for all creation, update and
deletion actions*. The product (`docs/design/01-product-design.md`) reads this as: whenever somebody
creates, changes or deletes something, **every person concerned must find out**, including the person who
did it.

Think of a used-goods site. A seller lowers a price. Who must know? The people who saved the listing and
the people who chatted about it. A buyer writes to a seller who is not on the site right now. How does the
seller find out later? The site must **remember** what happened to each person while they were away, and
**tell them live** if they are there.

---

## 2. Vocabulary you need first

| Word | Meaning |
|---|---|
| **Notification** | One stored fact "this happened that concerns you", with a read / unread state. A row in the `Notification` table. |
| **Toast** | A small message that appears for a few seconds in a corner ("Listing published"), then disappears. Never stored. |
| **Recipient** | The user who receives a notification. |
| **Actor** | The user whose action caused it (the seller who changed the price). Can be nobody (system). |
| **Type** | A short fixed name for the kind of event, e.g. `LISTING_PRICE_CHANGED`. |
| **Data** | The few facts that go with a type (listing id, listing title, old and new price). Stored as JSON (a text format for objects). |
| **groupKey** | A label that says "these events are the same story", e.g. `listing:<id>`. One row per (user, groupKey). |
| **Upsert** | "update or insert": change the row if it exists, create it if not, in one safe database operation. |
| **Transaction** | Several database changes that all succeed or all fail together. |
| **Commit** | The moment a transaction becomes permanent and visible to everybody. |
| **Push** | The server sends something to the browser without being asked (here through Socket.IO). |
| **Cache** | The copy of server data that TanStack Query keeps in the browser. |
| **Badge** | The small round number on top of an icon. |
| **i18n** | "Internationalization": showing the same page in several languages (en, fr, ar). |
| **Plural forms** | Languages count differently. English has 2 forms (1 message / 2 messages); Arabic has 6 (zero, one, two, few, many, other). |

---

## 3. Two channels: stored notifications and toasts

### Why
There are two very different situations, and one tool cannot serve both well:

1. **Something happened to you, done by somebody else** (a friend request, a new message, a price change).
   You may be offline, so it must be **stored**, shown later, marked read, deleted.
2. **Something you just did yourself** ("Photo removed"). You are looking at the screen. You only need an
   instant confirmation (or an error). Storing it would fill the list with noise ("you did X").

### How in jotia
| | Stored notification | Toast |
|---|---|---|
| For | things done **to** you | your **own** actions |
| Lives | database (90 days) | memory of the page (4 s) |
| Shown in | the bell, `/notifications` | corner of the screen |
| Code | `backend/src/lib/notify.ts`, `features/notifications/` | `components/toast/`, `useToast()` |
| Live | Socket.IO event `notification:new` | immediate, same page |

Together they cover **every** create / update / delete: the person who acts gets a toast, the people
concerned get a stored notification. A rule keeps the channels separate: **you are never notified about
your own action** (`notify()` removes the actor from the recipients).

### Good practices
- Toast for the result of *my* click, notification for the consequence on *someone else*.
- An incoming notification must **not** pop up a toast (design §8): it only changes the number on the bell.
  Otherwise a busy chat would bury the screen in pop-ups.

### Common mistakes
- Using toasts for things that happen while the user is away: they vanish and are lost forever.
- Notifying the user about their own action.

---

## 4. Store type + data + actor, never a sentence

### The problem
We could save the text "Youssef changed the price of Lamp to 250 MAD". It looks simple, but:
- Our users speak Arabic, French and English. Whose language do we store? The *recipient's* language can
  change tomorrow.
- A user can rename themselves, or **delete their account** (we anonymize it: the row stays as
  "Deleted user"). The stored text would still hold the old name: a privacy leak.
- A price must be formatted per language (`1,500 MAD` / `1 500 MAD` / Arabic digits and marks).

### How in jotia
We store the **facts**, the browser writes the sentence (`shared/src/notifications.ts`):

```ts
LISTING_PRICE_CHANGED: listingData.extend({ oldPrice: z.number().int(), newPrice: z.number().int() }),
```

One row = `type` + `data` (non-personal copies, e.g. the listing title at that moment) + `actorId` (a
reference to the user, resolved at display time). The frontend (`features/notifications/describe.ts`)
looks up `notifications.<TYPE>` in the language file and fills it in:

```json
"LISTING_PRICE_CHANGED": "{{actor}} changed the price of “{{title}}” from {{oldPrice}} to {{newPrice}}."
```

Arabic and French have their own sentences with their own word order. The actor's name is read **when
displayed**: if the account was deleted the API sends `actor.deleted = true` and `username: ''`, and the
page prints "Deleted user" (`notifications.deletedUser`). The API never sends an e-mail address.

For `NEW_MESSAGES` the sentence has a number ("3 new messages"). Plural forms differ per language, so the
file has six keys (`NEW_MESSAGES_zero … _other`) and i18next picks the right one from `count`. In Arabic
`2` is a special form ("رسالتان"), `5` another ("5 رسائل"), `11` another ("11 رسالة"). That is why en and
fr carry the same six keys: `make check` requires identical keys in the three files.

### Options and why
| Option | Why it loses / wins |
|---|---|
| Store the sentence in one language | Wrong language after a switch; stale names; privacy leak. Loses. |
| Store one sentence per language | Triples the data, still stale names. Loses. |
| **Store type + data + actor** | Translatable, always current, small, anonymization works. **Chosen.** |

### Common mistakes
- Putting a personal value (an e-mail, a full name) in `data`. `data` is a copy that never updates.
- Forgetting a language key: the user would see the raw key. The test "every notification type has a
  sentence in en, fr and ar" (`frontend/test/notifications.test.tsx`) catches it.

---

## 5. `notify()`: one function, saved in the transaction, pushed after the commit

### Why one function
If every module wrote notifications its own way, some would forget the rules. So there is a single
function, `notify()` in `backend/src/lib/notify.ts`. Every feature that does something calls it:

```ts
await notify(tx, afterCommit, {
  userIds: await listingWatcherIds(tx, id),   // who must know
  type: 'LISTING_PRICE_CHANGED',
  data: { listingId: id, listingTitle: fresh.title, oldPrice: before.price, newPrice: input.price },
  actorId,                                    // who did it (removed from userIds automatically)
  groupKey: `listing:${id}`,                  // optional: one row per user for this story
});
```

`data` is validated by the Zod schema of that type (`notificationDataSchemas`), so a typo cannot be stored.

### Rule 1: saved in the same transaction as the action
The price change and its notifications are **one transaction**. Either both are saved, or neither.
If they were separate, a crash between them would leave a changed price nobody was told about
(or a notification about a change that never happened).

### Rule 2: pushed live only after the commit
`notify()` does not send the live event itself. It calls `afterCommit(() => pushNotifications(ids))`:
the push runs only once the transaction is **committed**. Why?

- Before the commit the rows are invisible to everybody. If we pushed first, the browser could ask the
  server for its list a few milliseconds later and **not find** the notification we just announced.
- If the transaction then failed and rolled back, we would have announced something that never existed.
- The project rule: *a transaction contains only database work* (no network, no Socket.IO). A push inside
  could also hold the database lock while the network is slow.

If the push fails after the commit, **nothing is lost**: the row is stored. The user sees it at the next
page load, and after any socket reconnection the frontend refetches everything (`socket-provider.tsx`).

### Rule 3: one bulk insert, or one upsert per user
Without `groupKey`: `createManyAndReturn` inserts all recipients in **one** query (a listing with 200
favoriters is one insert, not 200).

### Grouping with `groupKey` and upsert
A chat with 30 messages must not create 30 rows. With a `groupKey` (`conversation:<id>` or
`listing:<id>`) the table has a **unique (userId, groupKey)**, and `notify()` does a Prisma `upsert`:

```ts
update: { actorId, type, data, readAt: null, updatedAt: new Date() }
```

The same row is **updated**: it goes back to **unread** (`readAt: null`) and its `updatedAt` moves to now,
so it floats back to the top of the list (the list is sorted by `updatedAt`). The live push sends the
**same id** again. The frontend must understand "same id = same row, moved up" (section 8).

Which events are grouped? The price / reserved / available / sold / removed events of a listing
(`listing:<id>`) and the new messages of a conversation (`conversation:<id>`). Friend requests, new login
etc. are one row each.

When the recipient **reads the conversation**, `markRead` in `chat/service.ts` also sets `readAt` on the
notification of that conversation (in the same transaction), so the bell does not keep counting messages
the user has already seen. Deleting a conversation from one's inbox does the same.

### Options and why
| Question | Options | Chosen | Why |
|---|---|---|---|
| One row per message or per conversation | N rows / grouped upsert | grouped | The list stays readable; one row says "3 new messages"; the count comes from the live unread count. |
| Push inside or after the transaction | inside / after commit | after commit | See Rule 2. |
| Many recipients | loop of inserts / one bulk insert | bulk | One query. |

### Common mistakes
- Calling `emitToUser` inside the transaction.
- Forgetting to remove the actor from the recipients (`notify()` does it for you).
- Inventing a new type without adding its Zod schema **and** its translations.

---

## 6. The API

All routes are in `backend/src/modules/notifications/` (`routes.ts` = HTTP, `service.ts` = rules), all
behind `requireUser`, all about **my own** notifications only:

| Route | Does | Answer |
|---|---|---|
| `GET /api/notifications?page=&pageSize=` | my notifications, newest `updatedAt` first | `Page<NotificationDto>` |
| `GET /api/notifications/unread-count` | number of unread rows | `{ count }` |
| `POST /api/notifications/:id/read` | mark one read (idempotent) | 204 |
| `POST /api/notifications/read-all` | mark all mine read | 204 |
| `DELETE /api/notifications/:id` | delete one | 204 |

A notification that is not yours gets **404**, the same as one that does not exist (nobody learns that an
id exists). The owner is part of the database filter (`where: { id, userId }`), so there is no
"check then update" gap.

`NotificationDto.count` is added for `NEW_MESSAGES`: the conversation's **current** unread count for the
recipient. It reuses the chat's SQL (`modules/chat/unread.ts`, the same one the inbox uses, so it honours
"deleted from my inbox"). `toNotificationDtos` asks for all the conversations of a page in **one query**
per recipient (no "N+1": one query per row would be slow). The live push uses the same function, so the
live DTO and the listed DTO are identical.

Pagination reuses `paginationSchema` (`page`, `pageSize` ≤ 50). Retention: the daily job
`lib/cleanup.ts` deletes notifications whose `updatedAt` is older than 90 days (one `deleteMany`, no long
transaction). We use `updatedAt`, so a grouped notification that is still alive is not deleted.

---

## 7. The bell, step by step

```
seller changes the price
  → transaction: UPDATE listing + INSERT/UPSERT notifications     (database)
  → COMMIT
  → afterCommit: pushNotifications(ids)                           (backend/src/lib/notify.ts)
  → Socket.IO: event "notification:new" to room user:<id>         (all tabs of that user)
  → useSocketEvent('notification:new')                            (frontend/src/features/notifications/use-notifications.ts)
  → applyIncoming(): patch the cache (counter + cached lists)     (notifications-api.ts)
  → the bell re-renders: "1 unread notification"
```

Files in `frontend/src/features/notifications/`:

| File | Role |
|---|---|
| `notifications-api.ts` | one function per route, query keys, `applyIncoming`, `applyAllRead` |
| `use-notifications.ts` | `useNotificationCount()`: counter query + live event |
| `use-notification-actions.ts` | mark read / mark all read / delete (+ toasts) |
| `describe.ts` | `notificationText()` (the sentence) and `notificationTarget()` (where a click goes) |
| `NotificationItem.tsx` | one row: avatar or icon, sentence, time ago, "mark read", "delete" |
| `NotificationBell.tsx` | the bell + the small panel (latest 8, "See all") |
| `NotificationsPage.tsx` | `/notifications`: list, paging, "Mark all as read", empty state |

### The bell is a button with a panel
- Accessible name: "3 unread notifications" (`notifications.bellLabel`, six plural forms); more than 99 →
  "More than 99 unread notifications" and the badge shows `99+`.
- `aria-expanded` tells screen readers it is open. **Escape** closes the panel and puts the focus back on
  the bell (otherwise a keyboard user would be lost). A click outside closes it. A navigation closes it.
- On a phone the panel is `fixed` across the screen width; from `md` up it hangs under the bell.

### Where a click goes (`notificationTarget`)
Listing events → `/listings/:id`; messages → `/messages/:id`; friend request → `/friends`; accepted →
the friend's profile; security alerts → `/settings/security` or `/settings/api-keys`; reports →
`/mod/reports`. Two exceptions go nowhere (the click only marks read): a listing removed by its seller
(it is a 404 for everybody else) and "your report was handled" (no details by design).

The sentence is a **link** (`<a>`), not a clickable `<div>`: it can be opened in a new tab, reached with
the keyboard and announced as a link. "Mark as read" and "Delete" are separate buttons **next to** the
link, not inside it (a button inside a link is invalid HTML).

---

## 8. Live updates and duplicate ids

The socket can deliver the **same id** more than once, because a grouped row is updated, not created.
`applyIncoming()` handles three situations:

1. **New id**: prepend to the cached page-1 lists, `total + 1`. The counter is refetched from the server
   (we cannot be sure whether it already counted it).
2. **Same id, was unread**: remove the old copy, put the new one on top. **Counter unchanged** (it was
   already counted). No duplicate row.
3. **Same id, was read** (the user read it, then a new price change came): move to the top and **counter
   + 1** (the server put it back to unread).

The test `the same id arriving again moves to the top and counts once` and
`a notification that was READ and arrives again unread adds one` in `frontend/test/notifications.test.tsx`
prove this.

### Polling or push?
| Option | Good | Bad | Verdict |
|---|---|---|---|
| Polling (ask every N seconds) | trivial | delay, constant useless traffic | no |
| **Socket push + refetch on reconnect** | instant, no waste | a lost event must be repaired | **chosen**: repaired by the refetch |

After a reconnection `SocketProvider` calls `invalidateQueries()`: the counter and lists are refetched.

---

## 9. The coverage audit (design §8 table)

"Every creation, update and deletion is covered." Here is the proof, **row by row**. Each test performs the
real action through the HTTP API and checks exactly who received what (and that the actor did not).
Tests are in `backend/test/notifications-coverage.test.ts` (shortened names).

| Row (design §8) | Recipients | Where in the code | Test | Status |
|---|---|---|---|---|
| Listing created | seller's friends | `listings/service.ts` `createListing` | `listing created → the seller friends only` | covered |
| Price changed | favoriters + chatters, grouped `listing:<id>` | `updateListing` (only if the price really changed) | `price changed → …`, `a change that does not touch the price notifies nobody` | covered |
| Reserved | favoriters + chatters | `reserveListing` | `reserved → favoriters + chatters` | covered |
| Available again | favoriters + chatters | `makeListingAvailable` | `available again → …` | covered |
| Sold | favoriters + chatters except the buyer | `sellListing` | `sold to a buyer → …`, `sold outside jotia …` | covered |
| Sold to you | the buyer (`LISTING_SOLD_TO_YOU`) | `sellListing` | `sold to a buyer → buyer gets SOLD_TO_YOU…` | covered |
| Removed by the seller | favoriters + chatters (created **before** favorites are deleted) | `removeListing` | `removed by the seller → …` | covered |
| Removed by a moderator | seller + favoriters + chatters | `listings/service.ts` `removeListingAsModerator` (`LISTING_REMOVED_BY_MODERATOR`) | `backend/test/moderation.test.ts` | covered (F14) |
| New message or file | other participant, one per conversation, with the unread count | `chat/service.ts` `createMessageIn` (texts and files) | `new message → …`, `new file → …`, `the NEW_MESSAGES count ignores …` | covered |
| File deleted in chat | other participant | `chat/attachments.ts` `deleteAttachment` | `file deleted in chat → …` | covered |
| Friend request received | receiver | `social/service.ts` `sendRequest` | `friend request received → the receiver only` | covered |
| Friend request accepted | sender | `acceptIn` (also when "they already asked me") | `friend request accepted → the sender only` | covered |
| Removed as friend | the removed person | `removeFriend` | `removed as friend → …` | covered |
| Rating received | seller | `ratings/service.ts` `createRating` (`RATING_RECEIVED`) | `backend/test/ratings.test.ts` | covered (F16) |
| Report created / handled | moderators+ / reporter | `reports/service.ts` (`REPORT_CREATED`), `moderation/service.ts` (`REPORT_HANDLED`) | `backend/test/reports.test.ts`, `moderation.test.ts` | covered (F14) |
| Role changed, profile edited by staff | the user | `admin/service.ts` (`ROLE_CHANGED`, `PROFILE_EDITED_BY_STAFF`) | `backend/test/admin.test.ts` | covered (F11) |
| 2FA on / off / reset by admin | the user | `two-factor/service.ts` (`TWO_FACTOR_ENABLED`, `TWO_FACTOR_DISABLED`, `TWO_FACTOR_RESET_BY_ADMIN`) | `backend/test/two-factor.test.ts` | covered (F12) |
| API key created / revoked | the user | `api-keys/service.ts` (`API_KEY_CREATED`, `API_KEY_REVOKED`) | `backend/test/api-keys.test.ts` | covered (F06) |
| New login (not the first after signup) | the user | `auth/service.ts` `login` (signup does not call it) | `new login → NEW_LOGIN …; signup does not` | covered |
| **Exception:** blocking | nobody | `blockUser` has no `notify` | `exception: blocking never notifies …` | covered (by design) |
| **Exception:** declined / cancelled requests | nobody | `declineRequest`, `cancelRequest` | `exception: declined and cancelled requests are not announced` | covered (by design) |
| **Rule:** own actions | never the actor | `notify()` filters `actorId` | every test above asserts the actor got nothing | covered |

Also tested: the grouped upsert goes back to unread and bumps `updatedAt` (`a grouped notification goes
back to unread…`), reading a conversation marks its notification read, and the 90-day cleanup keeps a row
bumped 80 days ago and deletes one untouched for 91.

**Gaps found by the audit: none** (the 13 rows built at the time of F10 behave as the table says; the rows marked F06, F11, F12, F14 and F16 were filled in when those features were built, each with its own test).
One refactoring was needed: the unread SQL moved from `chat/service.ts` to `chat/unread.ts` so that
`lib/notify.ts` can compute `count` without a circular import.

### The toast audit (your own actions)
Every create / update / delete the user does must end in a translated success toast, or an error message
(a toast, or an inline message when it belongs to a form field). Checked page by page:

| Area | Success | Failure |
|---|---|---|
| Signup / login / logout | toast | inline (form) / toast (logout) |
| Change password / e-mail | toast | inline field errors |
| End one / other sessions | toast | toast |
| Profile edit, avatar upload / remove | toast | inline |
| Listing create / edit | toast | inline in the form |
| Reserve / available / sold / remove | toast | toast / inline in the sold dialog |
| Favorite add / remove | toast | toast |
| Photo **upload** | **toast added in F10** (`listings.photos.added`) | inline on the photo tile |
| Photo remove | toast | toast |
| Friends: request, accept, decline, cancel, remove, block, unblock | toast (`use-social-action.ts`) | toast |
| Chat: send, upload | the message appears | toast |
| Chat: delete file, hide conversation | toast | toast |
| Notifications: mark all read, delete | toast (F10) | toast |
| Language switch (logged in) | the page changes | **toast added in F10** (was silent) |

---

## 10. Choices recap
| Decision | Chosen | Why |
|---|---|---|
| Two channels | stored + toast | offline users vs. instant feedback |
| What is stored | type + data + actor | translation, anonymization, formats |
| Creation | one `notify()` | rules in one place |
| Transaction | notify inside, push after commit | consistent state, no phantom push |
| Chat rows | grouped upsert | readable list |
| Counter | server count + live patches | exact after any event order |
| UI | bell + panel + page | quick look vs. full history |

---

## 11. Exercises (modify the feature yourself)

**1. Add a new notification type end to end: `LISTING_PHOTOS_CHANGED`** (the seller added photos).
Hints: (a) add the schema in `shared/src/notifications.ts`; (b) call `notify()` in
`listings/service.ts` where a photo is saved (which recipients? which `groupKey`?); (c) add the sentence
`notifications.LISTING_PHOTOS_CHANGED` in en, fr **and** ar; (d) add its link in `notificationTarget` (TypeScript will refuse a missing
entry: the `Record<NotificationType, …>` is exhaustive); (e) write one coverage test; (f) run
`node scripts/check-i18n.mjs`.

**2. "Mute this conversation".** A user can mute a chat so `NEW_MESSAGES` is not created for them.
Hints: where do personal facts of a conversation live (`ConversationMember`)? Add a `mutedAt` column (a
migration!). Where does the recipient list get decided (`createMessageIn`)? Filter there, **not** in
`notify()`: `notify()` must stay generic. Add a route + a toggle in the thread header + a toast.

**3. Why we do not ask for browser (desktop) notification permission.** Browsers can show system
notifications through the Notification API after the user clicks "Allow". Try to sketch what it would
take (a permission prompt, a Service Worker for when the tab is closed, and Web Push). Then write down why
we did not do it: it asks a permission prompt on first visit (bad), needs HTTPS push services outside our
control, adds a second channel that duplicates the bell, and is not part of the subject. Being able to say
this is the exercise.

---

## 12. Questions an evaluator may ask

**How is every create / update / delete covered?** Two channels: the person who acts gets a toast
(checked page by page), the persons concerned get a stored notification created by `notify()` in the same
transaction. The table of section 9 maps every action to its recipients and to a test.

**Why no notification when someone blocks me?** It would tell the blocked person, which helps harassment.
Blocking is silent everywhere (also: a request to someone who blocked you gets the same 404 as an unknown
user). Declined requests are not announced for the same reason (spare feelings, nothing useful to say).

**What if the live push fails after the commit?** Nothing is lost: the row is already stored. The user sees
it when they next load the list or the counter, and after any socket reconnection every query is
refetched. The push is only a "hurry up" for the browser.

**Why can't you push inside the transaction?** (1) Rows are invisible before the commit, so the browser
could refetch and not find it. (2) A rollback would leave an announcement of something that never happened.
(3) The rule "a transaction holds only database work": a slow network call would keep database locks open.
`notify()` therefore registers the push with `afterCommit`.

**Why store the type and not the text?** Languages, formats, renamed and deleted users (section 4).

**What stops two sellers' updates from creating two rows?** The unique `(userId, groupKey)` and the upsert.

**Can I read someone else's notification?** No: every query has `userId` in its filter; another user's id
gives 404, same as an unknown id (`notifications.test.ts`).

**How long are notifications kept?** 90 days after their last update (daily cleanup), as the privacy page
says.

**Does the counter stay exact with several tabs?** Every tab has its own socket in the user's room and
receives the same events; marking read in one tab invalidates queries there; the other tab refreshes at the
next event or reconnect. (Known limitation: no live "read" event between tabs.)
