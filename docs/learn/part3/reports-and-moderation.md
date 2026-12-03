# Reports and moderation — explained (Part 3, kraoui)

> Part 3 docs use the short template. Module: Advanced permissions system (Major, 2), together with F11.

## 1. Why this feature exists
A marketplace attracts scams, forbidden items and abusive people. Members need a way to say "this is wrong", and moderators need a queue to read those reports, act, and leave a trace. The Terms page already promises it ("Any user can report a listing or a user… Moderators never read private chats"). This feature is also the second half of the permissions system: F11 gave staff the rank rule and user bans; F14 gives moderators their daily tool.

## 2. The choices we made
| Decision | Options | Chosen | Why it wins / why the others lose |
|---|---|---|---|
| Report table | one table with two nullable targets + CHECK / two tables (`ListingReport`, `UserReport`) | one table, `num_nonnulls("listingId","targetUserId") = 1` CHECK | One queue, one list query, one set of handlers. Two tables would duplicate every route and make "all open reports" a UNION. The CHECK makes a report with two or zero targets impossible, even from buggy code. |
| Queue order | newest first / oldest first | oldest OPEN first; handled ones newest first | The longest-waiting report is the most urgent. For history you want the latest. |
| What the reporter learns | full outcome / "handled" only | `REPORT_HANDLED` with only the report id | The reporter must not learn what we did to a third person (privacy, and it avoids revenge). The moderator's note is staff-only. |
| Moderator removal | only AVAILABLE/RESERVED like the seller / any state | any state, even SOLD, reason required | A sold listing can still show a scam. The rating stays (it is the history of a real sale). |
| Related reports | leave them open / resolve them together | removal with `reportId` resolves every OPEN report on that listing in the same transaction | Five people reported the same fake: one click answers all five and the queue stays clean. |
| Automatic hiding after N reports | yes / no | no | Anyone could hide a competitor's listing with a few accounts. Humans decide. |
| Duplicate reports | unique index / look-then-insert | look-then-insert, no migration | Design 02 §9 accepts a rare double in the same millisecond; the cost is one extra line in the queue. A partial unique index would need a migration for little gain. |
| Spam protection | none / rate limit | 10 reports per 10 minutes per user (`reportLimiter`) | Cheap, in memory like the other limiters. |
| "Other" without text | allowed / comment required | comment required for OTHER | "Other" alone gives the moderator nothing to act on. |
| Banning a reported user | new endpoint / reuse F11 | reuse `POST /api/admin/users/:id/ban` | One ban rule (rank, sessions, audit) in one place. |

## 3. How it works
**Creating a report** — `POST /api/reports` (`backend/src/modules/reports/{routes,service}.ts`): login, rate limit, `createReportSchema` (`shared/src/reports.ts`: exactly one target, known reason, comment up to 500 characters, required for OTHER), then one transaction: the target must exist and be visible (`visibleListings` for a listing, `deletedAt = null` for a user, else 404), not yourself or your own listing (400 `CANNOT_REPORT_OWN`), no OPEN report of yours on it (409 `ALREADY_REPORTED`), insert, then `REPORT_CREATED` to every active MODERATOR, ADMIN and SUPER_ADMIN (not the reporter) in one bulk insert; the live push happens after the commit.

**The queue** — `GET /api/mod/reports` (`backend/src/modules/moderation/{routes,service,dto}.ts`): `requireRole('MODERATOR')`, then a paginated list with the reporter, a target summary, how many other reports are open on the same target (two grouped counts for the whole page, no N+1) and `flags` computed with the rank rule.

**Handling** — `POST /api/mod/reports/:id/dismiss|resolve`: a conditional update `where status = OPEN`; 0 rows means someone else was first (409 `REPORT_ALREADY_HANDLED`) or it does not exist (404). Same transaction: audit line (`REPORT_DISMISSED` / `REPORT_RESOLVED`) and the `REPORT_HANDLED` notification to the reporter.

**Removing a listing** — `POST /api/mod/listings/:id/remove` calls `removeListingAsModerator` (`backend/src/modules/listings/service.ts`): one conditional update (`status != REMOVED` and the seller's role is below the actor's), reason stored in `removedReason`, `LISTING_REMOVED_BY_MODERATOR` (with the reason) to the seller, `LISTING_REMOVED` to favoriters and chatters, audit `LISTING_REMOVED`, favorites and photo rows deleted; photo files are deleted after the commit. Chats become read-only by themselves because `canSendMessage` sees `REMOVED`.

**Frontend** — `features/reports/ReportDialog.tsx` (flag button + dialog on listing and profile pages), `features/moderation/ModerationPage.tsx` (tabs, filter, pagination in the URL), `ReportCard.tsx` (buttons follow `flags`), `ModerationDialogs.tsx` (remove, ban, resolve, dismiss). The listing page also gets "Remove (moderator)" for staff.

## 4. The rules that keep it safe and correct
- **Rank rule on the content's owner.** Acting on a listing is acting on its seller: a moderator cannot remove a moderator's or an admin's listing (403); an admin can remove a moderator's. The condition is inside the update, so a role change at the same moment cannot slip through.
- **Everything is audited** in the same transaction as the action (`LISTING_REMOVED`, `REPORT_RESOLVED`, `REPORT_DISMISSED`, and F11's `USER_BANNED`).
- **No access to private chats.** The queue shows the listing or the user, never conversations. The reporter's own comment is the evidence.
- **Reporter privacy.** `REPORT_HANDLED` carries only `reportId`; the staff `note` is never sent to the reporter.
- **Bad input is a 4xx.** Zod strict schemas (unknown fields refused), 404 for hidden targets, never a 500; the database CHECK is the last line of defense.
- **Transactions contain only database work.** Pushes and file deletion run after the commit.

## 5. How to change it
- **Add a reason:** add it to `REPORT_REASONS` (`shared/src/lists.ts`) and to the `ReportReason` enum in `schema.prisma` (a migration), then add `reports.reasons.<R>` and `reports.reasonHints.<R>` in en / fr / ar.
- **Change the spam limit:** `reportLimiter` in `modules/reports/routes.ts`.
- **Add "N reports: alert a moderator":** count open reports on the target in `createReport` and call `notify` again. We deliberately do not auto-hide (see the choices).
- **Let moderators hide instead of remove:** a new `HIDDEN` listing status touches the state machine, search and chat: a design change, not a quick edit.

## 6. Words to know
- **Moderation queue:** the list of reports waiting for a human.
- **CHECK constraint:** a rule PostgreSQL enforces on every row (here: exactly one target).
- **Conditional update:** `UPDATE ... WHERE status = 'OPEN'`; the number of changed rows tells who won a race.
- **Rank rule:** you may act only on people strictly below your role (`lib/rank.ts`).
- **Audit log:** the table recording who did what to whom, written with the action.
- **Flags:** booleans computed by the server saying which buttons to show.
