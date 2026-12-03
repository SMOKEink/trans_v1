# jotia — product design (final)

Status: **closed** on 2026-11-29, updated 2026-11-30. Technical choices: see `02-technical-design.md`, details in `03-design-details.md`, last decisions (override earlier text) in `04-final-decisions.md`.
Subject reference: ft_transcendence v21.2. The old correction sheet (with the mandatory Pong section) does NOT apply.
Guiding rule: 80% validate with zero errors + excellent defense, 20% credible real startup (see technical design).

## Workflow (how this project is built)
- See `04-final-decisions.md` §1 (agents build locally, an integrator merges locally; no GitHub, no PRs for the agents).
- Each part comes with explanation docs for the student who owns it (why, alternatives, why the choice is best) + the defense kit. aachata gets the full learning style (`docs/learn/STYLE.md`); the others get why + alternatives.
- The README "How AI was used" section must describe this workflow honestly.
- Language: TypeScript, kept simple.
- Team lead + repo owner: aachata. README roles (PO / PM / Tech Lead): to decide later.

## Users & accounts
- **Two separate account types, never linked:** email accounts (email + password, bcrypt) and 42 accounts (OAuth, identified by the 42 user ID, not by email).
- Unique public username. No phone numbers (contact only through chat).
- `language` stored on the profile (ar / fr / en).
- **Public profile:** username, avatar, bio, member since, rating, listings. Online status and friends list only for friends (never for guests).
- **Deleting an account = anonymize:** name, email, avatar, password, 42 link, 2FA and uploaded chat files are wiped. The row stays as "Deleted user" so other people's chats and ratings stay intact (notifications reference the actor, so they show "Deleted user" too). Active listings are removed; friends, favorites and API keys deleted; all sessions killed.
- **Ban** is separate (`bannedAt`): account blocked, nothing erased, sessions and live connections cut immediately. **Unban** exists (same rank rule, audit log).

## Login & security
- **Sessions stored in the database**, no JWT. Random ID in an `httpOnly` + `Secure` + `SameSite=Lax` cookie; only a hash stored. Ban / role change / logout everywhere are instant. Socket.IO checks the same session; each live connection is tied to its session.
- **42 OAuth:** authorization-code flow written by us, random `state`. UID/SECRET in `.env`.
- **2FA (TOTP):** both account types, after every login, 10 backup codes, disabling needs a current code, admin can reset.
- **No emails:** no verification, no "forgot password" — out of the plan; documented as a known limitation with the production plan (own Gmail sender + Mailpit locally, optional verification, one factor recovered at a time).
- Super admins created by the setup script from `.env`.
- Account details (password rules, session duration, re-confirmation of sensitive actions, 42 usernames): see `03-design-details.md` A3.

## Roles & permissions
- `SUPER_ADMIN` (4) > `ADMIN` (3) > `MODERATOR` (2) > `USER` (1) > guest.
- **One rule:** you can only act on people strictly below you, and only give roles below your own. Acting on content = acting on its owner.
- The 4 of us = super admins (not removable through the app). Super admins create admins; admins create moderators.
- Guests: browse and search only.
- Moderators: handle **reports**; remove listings with a reason (any state, including SOLD); ban / unban users; dismiss reports.
- Admins: + view / edit / delete users (profile edits notify the user), make moderators.
- Every moderator/admin action goes to the audit log. Nobody reads private chats.

## Listings
- Price: whole number in MAD + "negotiable" flag. Fixed lists stored as keys: condition, categories (one level), Moroccan cities.
- **Photos optional (0–5)**, first = cover, default image if none; separate photo endpoints shared by website and API.
- States: `AVAILABLE ⇄ RESERVED`; → `SOLD` (final); → `REMOVED` by the seller only from AVAILABLE/RESERVED (final); moderators can remove from any state. Editing only while AVAILABLE/RESERVED.
- Removing: permanent; photo files deleted; `visibleListings` hides it everywhere (404); its chats become read-only; favoriters and chatters notified; its favorites deleted (see `04-final-decisions.md`).
- Sold: the seller picks the buyer among people who chatted about the listing (or "sold outside jotia" → no buyer, no rating).

## File upload (Minor)
- **Chat attachments:** images (JPEG/PNG/WebP) + PDF, 1 file per message, max 5 MB.
- **Upload = message in one request**: checks `canSendMessage`, validates the real type, processes the file outside the transaction, then creates the message in a short transaction, pushes it live. Progress bar.
- Download `GET /attachments/:id`: only the 2 participants (others → **404**, logged out → 401). Images previewed inline, PDFs in the browser viewer. Sender can delete their file.
- Avatars and listing photos are public images.
- The shared file service is written first (Part 1); chat plugs into it (Part 2).
- **Safety exit:** if chat attachments are not working at the planned checkpoint, switch to PDFs on listings (downloadable only by the seller and users who chatted about the listing), reusing the same file service.

## Chat & social
- One conversation = buyer + seller + one listing. Unread count only.
- **One `canSendMessage` rule** → read-only if the listing is removed, the other person is deleted or banned, or one blocked the other.
- Each user can delete a conversation from their own inbox (only messages newer than that moment are shown; a new message makes it reappear).
- Friends: request → accept / decline. Online status visible to friends only.
- **Blocking** deletes the friendship and pending requests both ways, silently; new requests refused.
- Favorites: yes.
- **Seller ratings:** 1–5 stars + optional comment, only by the recorded buyer, once per listing; profile shows average + count. Priority P3.

## Notifications (Minor)
- **Two channels so every create / update / delete action is covered:** stored notifications (bell, list, live push) for things done to you by others or the system; instant toasts for your own actions.
- Full recipient table: technical design §8. Exceptions (documented): blocking never notifies the blocked person; declined friend requests are not announced.
- Stored as type + data + actor reference, never text. Grouped per conversation / per listing. Deleted after 90 days.

## Public API (Major)
- Any user: up to 3 named keys, shown once, stored hashed, revocable. 60 requests / min / key → `429`.
- Scope: public data + the key owner's own listings.
- Endpoints: `GET /listings`, `GET /listings/:id`, `GET /categories`, `GET /me/listings`, `POST /listings`, `PUT /listings/:id`, `DELETE /listings/:id` (→ `REMOVED`), photo add / delete. Swagger. HTTPS.
- One service layer shared by the website and the API.

## Translations (Minors: languages + RTL)
- Translated: all UI text, fixed data, dates and prices. Not translated: user content.
- Server sends codes; categories / cities stored as keys; notifications = type + data.
- First visit: browser language; switcher saves to profile (or browser for guests). Arabic → `dir="rtl"`.
- Check script: same keys in ar/fr/en; logical CSS classes only.

## Legal pages (mandatory)
- Privacy Policy describes exactly what is stored, why, how long (notifications 90 days, backups 7 days if built), how to delete the account; only essential cookies (session, language) → no consent banner; mentions Morocco's law 09-08.
- Terms of Service include the list of forbidden items (links to reports / moderation).

## Rules everywhere
- Race conditions: unique constraints + conditional updates + locks only where damage is real (technical design §9).
- No 500 on bad input; secret scanner in checks; credentials only in `.env`; one command at the repo root; HTTPS everywhere; SPA Back/Forward; React escaping, Zod, Prisma.
- `LIBRARIES.md`: one line per library. OAuth and 2FA flows written by us.
