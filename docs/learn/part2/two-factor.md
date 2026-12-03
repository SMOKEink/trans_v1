# Two-factor authentication: TOTP, the pending login, replay protection and backup codes — explained (Part 2, aachata)

> Full learning style (`docs/learn/STYLE.md`): every new word is explained when it first appears. Read it in
> order, then do the exercises at the end. Rebuild order: `docs/BUILD_GUIDE.md` → "F12". It builds on the
> accounts and sessions of Part 1 (`backend/src/modules/auth/`, `lib/sessions.ts`) and on the notifications
> of `docs/learn/part2/notifications.md`.

**What you will be able to do after this document:** explain what two-factor authentication is and why it
protects an account even when the password leaks; compute a TOTP code by hand from a secret and the clock;
explain why the secret is **encrypted** while the backup codes are only **hashed**; follow a login that has
two steps and say what the "pending session" is; explain how a stolen code cannot be reused (replay
protection) and why a database conditional update makes it safe even when two requests arrive at the same
millisecond; and change the feature yourself.

---

## 1. Why this feature exists

The subject has a **"Two-Factor Authentication (2FA)"** minor module (1 point): users must be able to
protect their account with a second proof of identity, and the login must really require it. Our product
rule (`docs/design/01-product-design.md`): TOTP for both kinds of accounts (email and 42), asked **after
every login**, 10 backup codes, turning it off needs a current code, an admin can reset it.

The problem it solves: passwords leak (a database breach on another site, a phishing page, someone looking
over your shoulder). If the password is the only protection, whoever has it is you. A second proof that
lives somewhere else (your phone) means a stolen password alone is useless.

---

## 2. Vocabulary you need first

| Word | Meaning |
|---|---|
| **Factor** | One kind of proof. Three kinds exist: something you **know** (password), something you **have** (phone), something you **are** (fingerprint). |
| **2FA / MFA** | Two-factor / multi-factor authentication: you must give proofs of two different kinds. Password + phone = 2FA. |
| **TOTP** | "Time-based One-Time Password": a 6-digit code that changes every 30 seconds, computed from a shared secret and the clock (RFC 6238). |
| **HOTP** | "HMAC-based One-Time Password" (RFC 4226): the code computed from a secret and a **counter**. TOTP is HOTP where the counter is the time. |
| **RFC** | A numbered public document that defines an internet standard. The RFC authors publish **test vectors** (inputs with the exact expected answers) so every implementation can check itself. |
| **Authenticator app** | The phone app that holds the secret and shows the code (Google Authenticator, Aegis, 1Password…). |
| **Shared secret** | A random value known by the server and the app, and nobody else. |
| **HMAC** | A function that mixes a secret key and a message into a fixed-size fingerprint. Without the key you cannot compute (or forge) it. Here: HMAC-SHA1, the hash SHA-1 inside HMAC. |
| **Time step** | The number of 30-second periods since 1 January 1970: `floor(seconds / 30)`. It is the "counter" of TOTP. |
| **Base32** | A way to write bytes using only the 32 characters `A–Z` and `2–7` (RFC 4648). Easy to read and type; this is the format authenticator apps expect for a secret. |
| **QR code** | A picture that encodes a short text. We encode the `otpauth://` link so the phone can read the secret by scanning. |
| **AES-256-GCM** | A modern way to **encrypt** data (turn it into unreadable bytes that only the key can turn back). GCM also adds a **tag**: a built-in tamper check. |
| **Hash (SHA-256)** | A one-way fingerprint: easy to compute, impossible to reverse. |
| **Pending session** | A session row that exists but is **not a login yet**: the password was right, the second factor is still missing. |
| **Replay** | Reusing a code that someone already saw (shoulder-surfing, a phishing page, a proxy) to log in a second time. |
| **Conditional update** | A database `UPDATE ... WHERE <condition>`: it changes the row only if the condition is still true at that instant. |
| **Race condition** | A bug that appears only when two requests run at the same moment. |

---

## 3. How TOTP works, step by step

### Why
A fixed code (like a PIN) can be stolen. A code that changes every 30 seconds and that only the phone and
the server can compute is much harder to steal. And it works **offline**: the phone needs no network and the
server never sends anything (no SMS to intercept).

### The idea
1. At setup the server creates a random **secret** (20 bytes = 160 random bits) and shows it once: as a QR
   code and as text.
2. The phone stores it.
3. At login both sides compute `code = f(secret, time step)` and compare. The secret never travels again.

### The computation (`backend/src/lib/totp.ts`)
Worked example with the public test key of the RFC (`12345678901234567890`) at time `T = 59 seconds`:

```
1. step      = floor(59 / 30)                       = 1
2. message   = the step as 8 bytes (big-endian)     = 00 00 00 00 00 00 00 01
3. hmac      = HMAC-SHA1(key, message)              = 75a48a19d4cbe100644e8ac1397eea747a2d33ab  (20 bytes)
4. offset    = last 4 bits of the last byte (0xab)  = 0xb = 11
5. 4 bytes   = hmac[11..14]                         = c1 39 7e ea
6. drop the top bit (a signed-number safety)        = 41 39 7e ea  = 1094287082
7. 6 digits  = 1094287082 mod 10^6                  = 287082   (8 digits → 94287082, the RFC answer)
```

Step 4–6 are called **dynamic truncation**: the HMAC is 20 bytes, we need a small number, so the last
nibble picks which 4 bytes to keep. The excerpt:

```ts
const hmac = createHmac('sha1', secret).update(message).digest();
const offset = hmac[hmac.length - 1]! & 0x0f;
const binary = ((hmac[offset]! & 0x7f) << 24) | (hmac[offset + 1]! << 16) | (hmac[offset + 2]! << 8) | hmac[offset + 3]!;
return String(binary % 10 ** digits).padStart(digits, '0');
```

`padStart` matters: a code can start with zeros (`07081804`), and "7081804" would be wrong.

### The tolerance window (±1 step)
Phone and server clocks differ by a few seconds, and you may type the code at second 29. So we accept the
previous, the current and the next step (`TOTP_WINDOW = 1`). `verify()` returns **which step matched** (or
`null`), because replay protection needs it (section 7).

### Constant-time comparison
Comparing codes with `===` stops at the first different character; the time it takes leaks how many
characters were right. We compare with `timingSafeEqual` and never exit early. (For 6 digits that is
mostly good manners, but it is the habit to keep for every secret comparison.)

### Base32 and the `otpauth://` link
`base32Encode` / `base32Decode` are 25 lines written by hand: take the bytes as a stream of bits, cut it in
groups of 5 bits, each group is an index into `ABCDEFGHIJKLMNOPQRSTUVWXYZ234567`. Our 20 random bytes become
exactly 32 characters, no padding needed. The QR code contains:

```
otpauth://totp/jotia:kenza?secret=JBSWY3DP...&issuer=jotia&algorithm=SHA1&digits=6&period=30
```

All the apps understand this (the "Key URI format"). We state `SHA1`, `6`, `30` explicitly because those are
the defaults every app supports.

### Good practices / mistakes
- **Test against the RFC vectors** (`backend/test/totp.test.ts`): if your code gives `94287082` for `T=59`
  you got the dynamic truncation right. Writing crypto without test vectors is how bugs hide.
- Mistake: forgetting that the counter is 8 bytes (not 4), or reading the secret as text instead of
  decoding the base32.
- Mistake: accepting a wide window "to be nice": every extra step multiplies a guesser's chances.

---

## 4. Choices: TOTP vs the alternatives, and writing it ourselves

| Option | Why it loses / wins here |
|---|---|
| **SMS code** | Needs an SMS provider (cost, network), and SIM-swap attacks make it weak. Loses. |
| **Email code** | Needs a mail server (we have none, by design); an email account that leaks is the same weakness as the password. Loses. |
| **WebAuthn / passkeys** | Strongest and phishing-resistant, but a much bigger flow (browser APIs, attestation) for a 1-point module. Good "what would you do next" answer. |
| **TOTP** | Free, offline, standard, works with any app. **Chosen.** |
| **A library for TOTP** (`otplib`, `speakeasy`) | Forbidden by our own rule and the subject spirit: *no library may do a whole module*. TOTP is 60 lines; we write them. |
| **A library for the QR picture** (`qrcode`) | Allowed: it only **draws** pixels from a text (`LIBRARIES.md`). It knows nothing about secrets. |

---

## 5. Why the secret is encrypted and the backup codes are hashed

### The two kinds of secrets
- The **TOTP secret** must be *read back* by the server at every login (to compute the expected code). So
  we cannot hash it (a hash cannot be reversed). We must **encrypt** it: store unreadable bytes and decrypt
  them when needed.
- A **backup code** is only *compared*: the user types it, we compute its hash, we look the hash up. So we
  never need the original again: **hash** it. If the database leaks, the hashes are useless to an attacker.
  (SHA-256 is right because the codes are long random values, not human-chosen passwords — those need
  bcrypt. See `lib/crypto.ts`.)

### AES-256-GCM in one paragraph
You have a 32-byte **key** (`TWO_FACTOR_ENCRYPTION_KEY` in `.env`, 64 hex characters; it is *not* in the
database). Encryption takes the plain text, the key and a random **IV** (initialization vector, 12 bytes,
new each time) and gives unreadable bytes **plus an authentication tag**. Decryption with the right key and
an untouched message returns the text; if a single bit of the stored value was changed, decryption **fails**
instead of returning garbage. That is what "G**CM**" gives over older modes. Never reuse an IV with the same
key — that is why `encryptSecret` makes a new random one every call.

```ts
// backend/src/lib/secret-box.ts   stored format: "v1:<iv>:<tag>:<ciphertext>"
const iv = randomBytes(12);
const cipher = createCipheriv('aes-256-gcm', key(), iv);
```

`v1` is a **version prefix**: the day we change the algorithm or rotate the key, old rows are recognisable.
`decryptSecret` never throws: tampered, truncated or foreign values give `null`, and the callers treat `null`
as "invalid code", so a damaged row is a clean 400, never a 500.

### What this protects, honestly
A leaked **database dump** alone does not reveal the secrets (the key is elsewhere). A leaked database
**and** `.env` does. We also never return the secret after setup, and never log it (pino redacts codes).

---

## 6. The login with two steps: the pending session

### Why
After a right password the server must not say "you are logged in". But it must remember "this browser
already passed the password step", otherwise the 6-digit code would have to be sent together with the
password at every try, and the server could not count wrong attempts.

### The flow

```
Browser                                   Server
  | POST /api/auth/login {email,password}   |
  |---------------------------------------->|  password OK, user has twoFactorEnabledAt
  |                                         |  create Session { twoFactorPending: true } (5 min)
  |<-- 200 { twoFactorRequired: true } -----|  Set-Cookie: jotia_session=<pending token>
  |                                         |  (NO NEW_LOGIN notification yet)
  | (every normal route, /auth/me ...)      |
  |---------------------------------------->|  loadSession: pending → req.user stays EMPTY → 401
  |                                         |
  | POST /api/auth/two-factor {code}        |
  |---------------------------------------->|  count the attempt; check the code; replay check
  |                                         |  delete the pending session
  |<-- 200 CurrentUserDto ------------------|  create a NEW session, Set-Cookie: <new token>
  |                                         |  NEW_LOGIN notification NOW
```

Key points, each with its reason:

- **The pending session is not a login.** `loadSession` (`middleware/auth.ts`) puts only
  `req.pendingSessionId` for it and leaves `req.user` empty, so `requireUser` answers 401 on every normal
  route and `/api/auth/session` answers `{ user: null }`. The only route that looks at the pending id is
  `POST /api/auth/two-factor`.
- **A new token after success** (`completeTwoFactor`): we delete the pending row and create a full session.
  If we only flipped `twoFactorPending` to false, a token that someone saw during the first step would
  become a real login. Changing the token at every privilege change is called avoiding **session fixation**
  (design 03, Sessions).
- **The 5-minute limit**: `startPendingTwoFactor` sets `expiresAt` to 5 minutes, and `completeTwoFactor`
  checks `createdAt` again (a sliding refresh must not extend it).
- **5 wrong attempts cancel the login**: `failedTwoFactorAttempts` is incremented by a **conditional
  update** (`where failedTwoFactorAttempts < 5`) *before* the code is checked, so many parallel guesses
  cannot slip past the limit. At 5 the pending session is **deleted** and the answer is
  `401 TWO_FACTOR_CANCELLED`: the user must give the password again.
- **A second limit per user** (`modules/two-factor/limits.ts`, 5 wrong codes per minute → 429). Why: an
  attacker who knows the password could open many pending sessions, 5 guesses each. The per-user counter
  caps them all together. (Side effect we accept: that attacker can also temporarily block the real user's
  2FA step; they need the password for that.)
- **Generic on purpose:** `startPendingTwoFactor(userId, ctx)` and `completeTwoFactor(...)` do not know
  about passwords. The 42 login (F13) calls the same two functions.
- **The frontend** (`LoginPage.tsx`): when the login answer contains `twoFactorRequired`, it navigates to
  `/login/2fa?next=…`; that page (`TwoFactorLoginPage.tsx`) asks for the code. It cannot know whether a
  pending session exists (the cookie is httpOnly, JavaScript cannot see it), so the server's answer decides:
  `TWO_FACTOR_CANCELLED` or `UNAUTHENTICATED` → toast + back to `/login`.

### Mistakes to avoid
- Treating the pending session as logged-in somewhere (a route that checks only "has a session row").
  In jotia `findValidSession` returns the flag and `loadSession` is the single place that decides.
- Sending `NEW_LOGIN` at the password step: the user would get an alert "new login" for an attempt that
  may be an attacker who does not have the code. We send it when the login really happens.

---

## 7. Replay protection: `twoFactorLastStep` and the conditional update

### The problem
Inside its 30-90 seconds of life (30 s + the ±1 tolerance) a code can be seen by someone — over your
shoulder, in a phishing page that forwards it instantly. If we only checked "is the code right", they could
log in with it too, once more, right after you.

### The rule
Remember the **last accepted time step** in `User.twoFactorLastStep`. A code is accepted only if its step is
**strictly newer**. After you used step 57 nobody can use any code of step 57 or earlier again.

### The race
The naive version is read-then-write:

```
request A: read lastStep (56) → code step 57 is newer → OK ... write 57
request B: read lastStep (56) → code step 57 is newer → OK ... write 57   <- both succeeded!
```

If A and B arrive at the same millisecond (a replay attack is exactly this), both read the old value. The
fix: make "check" and "save" **one atomic database statement** (`acceptTotp` in `service.ts`):

```ts
const { count } = await prisma.user.updateMany({
  where: { id: userId, OR: [{ twoFactorLastStep: null }, { twoFactorLastStep: { lt: step } }] },
  data: { twoFactorLastStep: step },
});
return count === 1;
```

PostgreSQL locks the row for the first `UPDATE`; the second waits, then re-checks the `WHERE` against the new
value (`57 < 57` is false) and changes **0 rows**. `count` tells who won. This test proves it:
`backend/test/two-factor.test.ts` → "replay: two simultaneous completions with the same code → exactly one
succeeds" (two pending sessions of the same user, `Promise.all`, statuses are exactly `[200, 400]`).

The same technique protects the **backup codes**: `updateMany({ where: { userId, codeHash, usedAt: null },
data: { usedAt: now } })` — two requests with the same backup code, one gets `count = 1`.

### Good practices / mistakes
- Rule of thumb: **whenever a rule says "only once", put it in the WHERE of the UPDATE**, not in an `if`
  before it.
- Mistake: storing the *code* instead of the *step*. The step is smaller and also blocks the ±1 neighbours.
- Consequence to remember: after enabling 2FA the same code cannot be used for the first login; the app
  shows a new code 30 s later. (Our E2E test waits for the next step for this reason.)

---

## 8. Setup, backup codes, disable, regenerate, admin reset

### Setup (two calls, so a typo cannot lock you out)
1. `POST /api/two-factor/setup` creates a **new inactive** secret (encrypted; `twoFactorEnabledAt` stays
   empty) and returns `{ otpauthUrl, secret, qrDataUrl }`. An abandoned setup is simply replaced by the next
   one. Refused with `409 TWO_FACTOR_ALREADY_ENABLED` if 2FA is on.
2. `POST /api/two-factor/enable { code }` checks the code against that secret. Only then 2FA becomes active:
   `twoFactorEnabledAt` is set, the step is saved (so that code cannot be replayed), 10 backup codes are
   created, a `TWO_FACTOR_ENABLED` notification is saved (same transaction), and the codes are returned
   **once**. If the user could not read the QR code and typed a wrong key, step 2 fails and nothing changed:
   they are never locked out by a half-finished setup.

The QR is drawn **on the server** (`QRCode.toString(url, { type: 'svg' })`) and sent as a
`data:image/svg+xml;base64,...` string for `<img src>` (the CSP allows `img-src data:`). Why on the server:
the secret does not need to be handled by a second piece of browser code, and the frontend stays small.

### Backup codes
10 codes of 8 characters from `ABCDEFGHJKMNPQRSTUVWXYZ23456789` (no `0 O 1 I L`: easy to confuse on paper).
They are generated with `crypto.randomInt` (unbiased; `Math.random()` is **not** secure and `random % 31`
favours some letters). The design says "generated in the browser"; we read it as: **the browser offers
Copy and Download** (a `.txt` built client-side with a `Blob` and `URL.createObjectURL`, released with
`revokeObjectURL`), while the codes themselves are generated by the server, because only the server can
store their **hashes** and later check them. They are shown once; the page keeps them only in React state.
Typing is forgiving (`aaaa-2222` → `AAAA2222`).

### Disable / regenerate (re-confirmation)
`POST /api/two-factor/disable { code | backupCode }` and `POST /api/two-factor/backup-codes { code }` follow
the re-confirmation table (design 03): disabling accepts a current code **or** a backup code (the phone may
be lost: this is exactly when you need the backup code); new backup codes need a current TOTP code. Wrong
code → `400 INVALID_TWO_FACTOR_CODE`; the 6th wrong code within a minute → `429` (same limiter as the login
step). Disable wipes secret, step and codes, and notifies `TWO_FACTOR_DISABLED`. Regenerating deletes **all**
old codes (used or not) in the same transaction that creates the new ones.

### Admin reset (the lost phone *and* lost backup codes case)
`POST /api/admin/users/:id/two-factor/reset` (ADMIN and above): the rank rule `canActOn` (strictly above
the target; otherwise 403), unknown id 404. In **one transaction**: wipe the 2FA data, notify the user
(`TWO_FACTOR_RESET_BY_ADMIN`), write the audit log (`TWO_FACTOR_RESET`) — a "security-reducing" action must
leave a trace. Any pending login of that user is cancelled automatically (`completeTwoFactor` sees 2FA is
off).

### `verifyTwoFactorCode(userId, code)`
Other features that need "the current 2FA code" (deleting an account) call
`verifyTwoFactorCode` from `modules/two-factor/service.ts`: it accepts a TOTP code or a backup code, consumes
it, applies the same limits, returns a boolean. One implementation, one place to fix.

---

## 9. Where everything is

| What | File |
|---|---|
| TOTP, HOTP, base32, otpauth link | `backend/src/lib/totp.ts` |
| AES-256-GCM box | `backend/src/lib/secret-box.ts` |
| Rules (setup, enable, login step, replay, backup codes, disable, reset) | `backend/src/modules/two-factor/service.ts` |
| Routes | `backend/src/modules/two-factor/routes.ts`; login branch in `modules/auth/service.ts` `login()`; `POST /api/auth/two-factor` in `modules/auth/routes.ts` |
| Schemas, error codes | `shared/src/two-factor.ts`, `shared/src/errors.ts` |
| Login step page | `frontend/src/features/two-factor/TwoFactorLoginPage.tsx` |
| Security page section, backup codes, code input | `TwoFactorSection.tsx`, `BackupCodesPanel.tsx`, `CodeEntry.tsx`, `backup-codes.ts` |
| Tests | `backend/test/totp.test.ts`, `backend/test/two-factor.test.ts`, `frontend/test/two-factor.test.tsx`, `e2e/two-factor.spec.ts` |

Tests worth reading first: the RFC vectors (`totp.test.ts`), then "replay" and "5 wrong codes" in
`two-factor.test.ts`.

---

## 10. Exercises (modify the feature yourself)

1. **Accept ±2 steps.** Change one constant and one test. *Hint:* `TOTP_WINDOW` in `lib/totp.ts`; the test
   "accepts the previous, current and next step" in `totp.test.ts` must now accept 2 steps away and refuse
   3. Then discuss: what did the guessing chances of an attacker become (5 steps instead of 3)?
2. **Warn when 2 backup codes or fewer are left.** Show a warning box on the security page. *Hint:*
   `status.backupCodesLeft` is already loaded in `TwoFactorSection.tsx`; add a translated key in the three
   language files under `twoFactor.status` (the key checker `node scripts/check-i18n.mjs` fails if one
   language misses it), and a frontend test.
3. **"Remember this browser for 30 days".** Skip the code at login when a signed cookie says this browser
   was verified. *Hint:* you need a second cookie holding a random token whose **hash** is stored in a new
   table (user, hash, expiry); check it in `login()` before `startPendingTwoFactor`. Then **write down the
   risk**: a stolen laptop or a stolen cookie now bypasses the second factor for 30 days, and
   "log out everywhere" / password change / admin reset must delete those tokens too. Why is this a product
   decision, not only a code change?

---

## 11. Questions an evaluator may ask

**What is 2FA and which factors do you use?** Knowledge (the password) plus possession (the phone that holds
the TOTP secret).

**How does TOTP work?** Server and app share a secret. Both compute HMAC-SHA1 of the current 30-second step,
truncate it to 6 digits and compare; we accept the previous and next step for clock drift. We wrote it
ourselves and test it against the RFC 6238 vectors.

**Why did you not use a TOTP library?** The rule of the project: no library may do a whole module. The only
library here (`qrcode`) draws the picture.

**Why encrypt the secret but hash the backup codes?** The server must read the secret back at every login
(so: reversible encryption, AES-256-GCM, key outside the database); backup codes are only compared (so a
one-way SHA-256 hash is enough and a leak gives nothing usable).

**What stops a stolen code from being reused?** We store the last accepted time step and only accept a newer
one. A code is therefore single-use, also within its 30 seconds.

**What if two people log in with the same code at the same second?** The check and the save are one
conditional `UPDATE ... WHERE lastStep < step`; the database serialises them; exactly one changes the row.
There is an automated test for it.

**Why a new session token after 2FA?** To avoid session fixation: whoever saw the pending token must not
get a real login from it. The pending row is deleted and a new one is created.

**What if the user loses the phone?** A backup code (single use, 10 given at setup, regenerating cancels the
old ones). If those are lost too, an admin can reset 2FA; it is notified and written in the audit log.

**What stops someone who has the password from guessing the code?** 5 wrong attempts cancel the pending
login, 5 minutes maximum, and a per-user limit of 5 wrong codes per minute (429).

**Is the secret ever sent back or logged?** Only once, in the setup answer, so the user can type it. Never
again, never in logs; the status endpoint returns only `enabled`, `enabledAt`, `backupCodesLeft`.

**Why is `/api/auth/session` fine with a pending session?** It returns `{ user: null }`: the pending session
is not a login, so for the website the visitor is still a guest.
