# 42 login (OAuth) — explained (Part 1, kbarkan)

> Short template (Part 1). Code: `backend/src/modules/oauth42/`, `shared/src/oauth42.ts`, `frontend/src/features/oauth42/`.

## 1. Why this feature exists
42 students already have a 42 account. "Log in with 42" lets them use jotia without making a password, and it covers the subject module "Remote authentication with OAuth 2.0". We are not allowed to hide it behind a library: the flow is written by hand so we can explain every step.

## 2. The choices we made
| Decision | Options → chosen | Why |
|---|---|---|
| Flow | implicit → **authorization code** | The access token travels only between our server and 42, never through the browser. Our secret never leaves the server. |
| Code | passport / library → **our own `fetch` calls** | The subject says OAuth flows are written by hand. Two HTTP calls: easy to read and to test. |
| CSRF protection | state in DB / signed cookie → **random `state` in a short cookie** | Nothing to store or clean; ties the answer to the browser that asked. |
| Matching | by email → **by 42 id** | 42 accounts have no email in jotia; matching by email would let someone take over an email account. The two account types are never linked. |
| Failure | JSON error → **503 + translated page** | Visible status for the evaluator, readable page for the user. |
| Token | keep it → **forget it** | We need the identity once, so storing a token only adds risk. |

## 3. How it works
```
Browser            jotia backend                         42
  | click "Log in with 42" (a link, not fetch)
  |--GET /api/auth/42?next&lang--->|
  |                                | state = 32 random bytes
  |<--302 + Set-Cookie jotia_oauth_state (httpOnly, Secure, Lax, 10 min)
  |------------------------------- GET /oauth/authorize?client_id&redirect_uri&response_type=code&scope=public&state ->|
  |<------------------------------- person logs in / accepts; 302 to redirect_uri?code&state ---|
  |--GET /api/auth/42/callback?code&state (cookie sent)-->|
  |                                | compare state with cookie (constant time), clear cookie
  |                                |--POST /oauth/token (code + client secret, 5 s timeout)-->|
  |                                |<-- access_token
  |                                |--GET /v2/me (Bearer token, 5 s timeout)-->|
  |                                |<-- { id, login }
  |                                | find user by fortyTwoId (not deleted) or create one
  |                                | 2FA on? pending session : new session + NEW_LOGIN
  |<--302 /login/2fa?next=...   or   302 next  (+ Set-Cookie jotia_session)
```
- Start: `routes.ts` → `service.start()`. Callback: `service.handleCallback()`, which returns an *outcome* the route turns into a redirect.
- The two calls to 42 are in `fortyTwoClient.ts`; each answer is checked with a Zod schema and only `id` and `login` are kept.
- New account: `authProvider: FORTY_TWO`, no email, no password, default avatar, language from `?lang=` (carried in the state cookie; English if absent). Username: the 42 login if it follows our rules and is free, else `login_2`, `login_3`...; a login that breaks our rules becomes `u_<login>` or `user_<id>`. A concurrent creation is resolved by retrying on the unique-constraint error.
- Last step shared with the password login: `finishLogin()` in `modules/auth/service.ts` (2FA pending session, or new session token and `NEW_LOGIN`; no alert for the account's very first login).

## 4. The rules that keep it safe and correct
- `state`: missing cookie, other browser, other value, other length → `/login?error=OAUTH_STATE_INVALID`, 42 is not even called. The cookie is cleared on every callback.
- Query strings are validated with strict Zod schemas; arrays, huge values and unknown parameters give a redirect, never a 500.
- `next` must be a path on our site (`/x`, never `//host`): no open redirect.
- 42 timeout / 5xx / broken JSON / unexpected shape → status 503 page. 42 answering 4xx (code expired or reused) → `OAUTH_STATE_INVALID` message. The user pressing Cancel → `OAUTH_DENIED`.
- Banned account → `/login?error=ACCOUNT_BANNED&reason=...` and no session. An anonymized account's 42 link is erased, so the next login creates a fresh account.
- No network call inside a database transaction (the calls to 42 happen before any database work).
- The callback query (code and state) is never logged; the secret and token are never logged or stored.
- Callback is rate limited per IP (same limiter as login).

## 5. How to change it
- **Ask for another scope**: change `scope` in `service.start()` (and read the new field in `fortyTwoMeSchema`).
- **Allow linking a 42 account to an email account**: we deliberately do not. It would need a logged-in email user to start the flow (state carrying their user id) and a check that the 42 id is unused; the risk is account takeover through a careless match, so it was left out.
- **Change the timeout**: `fortyTwoSettings.timeoutMs` in `fortyTwoClient.ts` (tests set it to 150 ms).
- **Another provider**: copy the module; only the URLs and the two Zod schemas change.

## 6. Words to know
- **OAuth 2.0**: a standard to let a site ask another site (42) who a person is, without handling their password.
- **Authorization code**: a one-time code 42 gives the browser; only our server (with the secret) can trade it for a token.
- **Access token**: a key that lets us call 42's API for this person. We use it once.
- **Redirect URI**: the address 42 sends the browser back to; it must be registered in the 42 app and match exactly.
- **State**: random value that proves the answer belongs to the login we started.
- **CSRF**: tricking a browser into doing a request it did not intend; `state` blocks the login variant.
- **Client id / secret**: the identity of our app at 42; the secret stays in `.env`.
