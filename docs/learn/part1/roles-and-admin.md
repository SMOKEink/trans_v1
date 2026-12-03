# Roles, admin users, audit log and account deletion — explained (Part 1, kbarkan)

> Short template (Part 1). Rebuild order: `docs/BUILD_GUIDE.md` → "F11".

## 1. Why this feature exists
A marketplace needs people who can keep it clean: moderators who ban abusers, admins who manage accounts, and a trace of everything they do. The subject asks for an advanced permissions system (view / edit / delete users, roles, different views per role). The law (Morocco 09-08, like GDPR) also gives every user the right to have their personal data erased: that is account deletion.

## 2. The choices we made
**Permissions: one rule on ranks, or a table of permissions per role, or an ACL?**
- Chosen: ranks (`USER` 1, `MODERATOR` 2, `ADMIN` 3, `SUPER_ADMIN` 4) and one rule: *you act only on people strictly below you, and give only roles strictly below yours* (`backend/src/lib/rank.ts`).
- Why: two numbers and one comparison cover every present and future feature. A permission table needs a new line for each action and each role; an ACL (a list per object) is far too heavy for four roles. Consequence: nobody can act on an equal or on a super admin, for free.

**Where the rule is enforced**
- Chosen: inside the conditional update (`where id = ? and role in (roles below mine)`), then, if 0 rows changed, we look again to answer 404 (unknown / deleted), 403 (rank too low) or 409 (state).
- Why: "read the role, check, then write" leaves a gap in which another admin can change that role. Inside the update there is no gap, and no lock is needed.

**Delete: hard delete, soft delete, or anonymize?**
- Chosen: anonymize (`backend/src/lib/anonymize.ts`), one function used by self-deletion and by the admin action.
- Why: a hard delete would also delete other people's chats, ratings and notifications (they point to the user) or break their foreign keys. A soft delete (only a flag) keeps the personal data, which defeats the right to erasure. Anonymize wipes the personal fields and keeps an empty row shown as "Deleted user".

**Ban separate from delete**
- A ban (`bannedAt` + required reason) is reversible, erases nothing, cuts sessions and live connections at once. Moderators may ban; only admins may delete. The more destructive, the higher the role.

**Audit log in the same transaction**
- `audit(tx, …)` is called inside the transaction of the action. Committed action = log line exists; rolled back = no line. Only non-secret facts are stored.

**The UI shows what the server says is allowed**
- `GET /api/admin/users/:id` returns `flags` (`canBan`, `canEdit`, `allowedRoles`…) computed with the rank rule. The page shows only those buttons. Hidden buttons are comfort; the server re-checks every call.

## 3. How it works
- `backend/src/modules/admin/routes.ts`: `requireRole('MODERATOR')` for list / view / ban / unban, `requireRole('ADMIN')` for edit / role / delete / audit; each handler validates with a strict schema from `shared/src/admin.ts`, then calls `service.ts`.
- `service.ts` ban: conditional update (not banned, alive, role below mine) → delete all sessions → `audit` → after commit `closeUserConnections` (open tabs close, presence follows).
- Role change: both halves of the rule checked first (`canActOn`, `canGrantRole`), then an update that only applies if the role is still the one we checked; `notify(ROLE_CHANGED)` + audit in the same transaction. Sessions read the role from the database at each request, so a live session has the new role at its next call.
- Edit: username / bio / remove avatar only (never email, password, 2FA); username unique (409 from the unique constraint); `PROFILE_EDITED_BY_STAFF` notification; the avatar file is deleted after the commit.
- Delete: `anonymizeUser` locks the row, removes active listings with `removeListingInTransaction` (watchers notified), marks sent chat files deleted, deletes sessions / backup codes / API keys / friendships / blocks / favorites / own notifications, wipes the user row; after the commit it deletes the avatar, listing photos and chat files, and closes connections.
- Self-deletion (`DELETE /api/account`, `backend/src/modules/account/`): password for email accounts (wrong → 400 `WRONG_PASSWORD`, 5 failures per minute then 429), typed username (+ 2FA code, F12) for 42 accounts; super admins get 403; on success 204 and the cookie is cleared.
- Frontend: `frontend/src/features/admin/` (users list with URL filters and a debounced search, user page + four dialogs, audit page) and `features/account/DeleteAccountSection.tsx` (in Settings → Profile).

## 4. The rules that keep it safe and correct
Rank matrix (✔ = allowed, ✘ = 403). The target must also be alive (404 otherwise).

| Actor ↓ / Target → | USER | MODERATOR | ADMIN | SUPER_ADMIN |
|---|---|---|---|---|
| USER | ✘ | ✘ | ✘ | ✘ |
| MODERATOR (ban, unban) | ✔ | ✘ | ✘ | ✘ |
| ADMIN (+ edit, role, delete) | ✔ | ✔ | ✘ | ✘ |
| SUPER_ADMIN | ✔ | ✔ | ✔ | ✘ |

Roles that can be given: ADMIN gives USER / MODERATOR; SUPER_ADMIN gives USER / MODERATOR / ADMIN; nobody gives SUPER_ADMIN (they come from `.env`).
Other rules: moderators see no emails; error codes `ALREADY_BANNED`, `NOT_BANNED`, `ROLE_UNCHANGED` (409), `CANNOT_DELETE_SUPER_ADMIN` (403); every input uses a strict schema (unknown fields → 400); deleting an already deleted user is a 404.

## 5. How to change it
- **Add a role between MODERATOR and ADMIN:** add it in `shared/src/lists.ts` (`ROLES`, in rank order) and in the Prisma enum (migration); the rank rule, flags and role dropdown follow by themselves. Add `admin.roles.<ROLE>` in the three language files and decide its `requireRole` on the routes.
- **Let moderators edit bios:** in `admin/routes.ts` change `PATCH /users/:id` from `admin` to `moderator` (the rank rule in `service.editUser` still applies) and, in `dto.ts` `computeFlags`, set `canEdit: below` instead of `isAdmin && below`.
- **Make bans temporary:** add a `bannedUntil` column, test it in `findValidSession` / login (design left it out on purpose).

## 6. Words to know
- **Rank rule:** compare numbers; strictly greater may act.
- **Anonymize:** wipe personal data but keep the row so references stay valid.
- **Conditional update:** `UPDATE … WHERE <state we expect>`; 0 rows changed = someone changed it first.
- **Audit log:** an append-only list of who did what to whom, written with the action.
- **Flags:** booleans the server computes for the viewer so the UI shows only allowed actions.
- **Right to erasure:** the legal right (law 09-08, GDPR) to have personal data deleted.
