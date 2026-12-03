# Accounts: signup, login, sessions — explained (Part 1, kbarkan)

> Short template (Part 1). Rebuild order: `docs/BUILD_GUIDE.md` → "F01".

## 1. Why this feature exists
The subject asks for a standard user management system: people create an account, log in and out, and
manage their own account. Everything else in jotia (listings, chat, favorites) needs to know *who* is
asking. F01 is the email + password way in; F04 adds "log in with 42" on top of the same sessions.

## 2. The choices we made
- **bcrypt, cost 12** (`BCRYPT_COST` in `modules/auth/service.ts`) → a password hash must be slow on
  purpose, so that guessing millions of passwords after a database leak is too expensive. A plain SHA-256
  is fast, so it is wrong for human passwords (we use it only for random tokens). Argon2 is slightly better
  but bcrypt is the well-known, native, simple choice. Tests use cost 4 to stay fast.
- **One answer for every login failure** (`INVALID_CREDENTIALS`) → "unknown email" and "wrong password"
  look identical, and an unknown email still runs one bcrypt comparison against a dummy hash, so the
  response *time* does not reveal whether the email exists. Signup does say "email already used" — an
  accepted tradeoff without email verification (it is in the Q&A notes).
- **Rate limit on failures per (email + IP) pair** (5 / minute) → an attacker guessing a password from his
  IP is blocked, while the real owner, from another IP, is not locked out. A limit per email only would let
  anybody lock any account. On top: 30 attempts / minute per account, and a loose limit per IP.
- **Sessions in the database, token in an httpOnly cookie** (`lib/sessions.ts`, built in Phase 0) → logout
  everywhere is just "delete rows". New token at each login: no session fixation.
- **Password change = other sessions deleted, current one renewed** → if the password was changed because
  someone else had it, that someone is thrown out immediately.
- **Re-type the password to change password or email** → somebody who finds your unlocked laptop cannot
  take over the account.
- **No "forgot password"** → it needs sending emails, which is outside the plan; the production plan (a
  single-use token by email, stored hashed, 30 minutes) is described in the design documents.
- **bcrypt only sees 72 bytes** → the shared password schema refuses longer passwords instead of silently
  cutting them.

## 3. How it works
Signup: `SignupPage.tsx` (React Hook Form + `signupSchema` from `shared/src/auth.ts`) →
`POST /api/auth/signup` (`modules/auth/routes.ts`: rate limit, validate) → `service.signup`: check email /
username free → bcrypt hash (outside any transaction) → `prisma.user.create` → `createSession` → the route
puts the token in the cookie (HttpOnly, Secure, SameSite=Lax) and answers 201 with a `CurrentUserDto`
(`dto.ts`, never the raw row). If two people sign up at once with the same email, the database's unique
constraint rejects the second one and we turn that into the same clean `EMAIL_TAKEN` (409).

Login: `service.login` → three limiters (`limits.ts`) → find user → one bcrypt compare → banned? (403
`ACCOUNT_BANNED` + `details.reason`) → new session → a `NEW_LOGIN` security notification created in a
transaction with `notify()` (not at signup). The `// F12:` comment marks where "2FA required" will go.

Sessions page: `GET /api/auth/sessions` lists my rows (`browser` comes from `describeBrowser()`, a ten-line
user-agent reader), `DELETE /api/auth/sessions/:id` ends one (404 if it is not mine), `POST
/api/auth/sessions/logout-others` ends all but the current one. Each also closes the live Socket.IO
connections of the ended sessions.

Frontend: `features/auth/` — `LoginPage`, `SignupPage`, `SecurityPage` are lazy-loaded (`lazy-pages.ts`).
Server field errors (`ApiError.fields`) are shown under the right input; the global ones use
`errorMessage`. After login the user's profile language is applied.

## 4. The rules that keep it safe and correct
- Every body goes through a strict Zod schema (unknown fields → 400 `UNKNOWN_FIELD`); garbage tests prove 4xx.
- Responses are built by `toCurrentUserDto` (no `passwordHash`, no 2FA secret).
- Codes: `EMAIL_TAKEN`, `USERNAME_TAKEN` (409), `INVALID_CREDENTIALS` (401), `ACCOUNT_BANNED` (403),
  `WRONG_PASSWORD` (400, on the field), `NOT_AN_EMAIL_ACCOUNT` (403), `RATE_LIMITED` (429 + `Retry-After`).
- Wrong "current password" in settings is also rate limited (5 / minute per user): a stolen session cannot
  be used to guess the password.
- bcrypt runs outside transactions; closing live connections runs after the commit.

## 5. How to change it
- *Password rules*: `shared/src/rules.ts` (`passwordSchema`) — form hints and server change together; add
  the new rule text in `auth.rules.*` in the three translation files.
- *Rate limit values*: `.env` (`RATE_LOGIN_PAIR_PER_MIN`, …), read in `lib/config.ts`.
- *Session length*: `SESSION_SLIDING_MS` / `SESSION_ABSOLUTE_MS` in `lib/sessions.ts`.
- *Another browser name in the sessions list*: `describeBrowser` in `modules/auth/dto.ts`.

## 6. Words to know
- **bcrypt**: slow password hashing with a built-in random salt; the cost is the number of rounds (2^cost).
- **Salt**: random data mixed into each hash so equal passwords give different hashes.
- **Session fixation**: forcing a victim to use a session id the attacker already knows; fixed by a new token at login.
- **Timing attack**: learning a secret from how long an answer takes.
- **Rate limit**: a maximum number of attempts in a time window.
- **Unique constraint**: a database rule that refuses two rows with the same value; the final judge in races.
- **httpOnly / Secure / SameSite=Lax**: cookie flags: no JavaScript access / HTTPS only / not sent on cross-site POSTs.
