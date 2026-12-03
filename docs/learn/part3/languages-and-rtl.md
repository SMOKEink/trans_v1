# Languages and right-to-left — explained (Part 3, kraoui)

> Part 3 docs use the short template. Modules: Multiple languages (Minor) and Right-to-left support (Minor).

## 1. Why this feature exists
Jotia is for Morocco, where people read English, French and Arabic, and Arabic is written from right to left. The subject asks for at least three languages with a switcher, all UI text translated, a saved default language, and a layout that really mirrors in RTL. Translating is easy once; keeping it true while ten features keep adding text is the hard part. That is why this feature is mostly **checks**.

## 2. The choices we made
| Decision | Options | Chosen | Why it wins / why the others lose |
|---|---|---|---|
| Where text lives | i18next + JSON files / ICU MessageFormat / sentences from the server | i18next + `en.json`, `fr.json`, `ar.json` | One `t('key')` call in React, plurals built in (Arabic has 6 forms), files readable by a translator. ICU is more powerful but harder to read; server sentences would tie the API to one language. |
| Server messages | sentences / codes | codes only (`errors.EMAIL_TAKEN`, `validation.TOO_SHORT:8`, notification type + data) | The UI translates. The same API serves any language, and a French user never sees English. |
| Fixed data | stored as text / stored as keys | keys (`categories.phones`, `cities.rabat`) | Rename or translate without a migration; sorting uses the current language's alphabet. |
| Mirroring | `[dir=rtl]` overrides / a second RTL stylesheet / logical CSS | logical classes (`ms-`, `pe-`, `start-`, `rounded-s-`) | The browser flips them from `dir="rtl"`. One stylesheet, nothing to keep in sync. Only direction icons need `rtl:rotate-180`. |
| User content | translate / leave alone | never translated; `dir="auto"` | We do not own those words. `dir="auto"` lets the browser align each text by its first strong letter. |
| Dates, prices, numbers | hand formatting / `Intl` | `Intl` in `lib/format.ts` | The browser knows month names, separators and units. One file means one place to change a locale. |
| Locales | `en`/`en-US`, `fr-FR`/`fr-MA`, `ar`/`ar-MA`/`ar-EG` | `en-GB`, `fr-FR`, `ar-MA` | `en-GB` puts the day first like fr and ar. `fr-FR` uses a space as thousands separator (`fr-MA` prints `1.500`, which looks like a decimal). `ar-MA` keeps Western digits and Moroccan month names (`ar-EG` would print ١٢٣). |
| Proof it is complete | review / scripts | three scripts in `make check` | They never forget. |

## 3. How it works
**Choosing the language** (`frontend/src/i18n/index.ts`): the choice saved in the browser (`localStorage`, key `jotia.language`) wins; on a first visit we read `navigator.languages` and take the first one we support; otherwise English. For a logged-in user the language saved in the profile wins: `applyLoggedInUser` (after login or signup) and `AppShell` (once per account, when the session is already open or after 42) apply it.

**Switching** (`components/LanguageSwitcher.tsx`): `changeLanguage` saves in the browser and i18next re-renders everything. Logged in, it also calls `PATCH /api/auth/me/language`. A `languageChanged` listener sets `<html lang>` and `<html dir>` (`rtl` for Arabic). No reload: `useTranslation()` re-renders components, and `lib/format.ts` helpers take the language as an argument, so dates, prices and numbers change at once. `usePageTitle` translates the tab title.

**Formatting** (`lib/format.ts`): `formatPrice`, `formatNumber`, `formatDate`, `formatDay`, `formatDateTime`, `timeAgo`, `formatMessageTime`, `formatFileSize`, all through `Intl`. Nobody writes `toLocaleString`, `MAD` or `MB` by hand.

**Server values** (`lib/errors.ts`): `t('errors.' + code)` with a fallback to `errors.INTERNAL_ERROR`; field codes `TOO_SHORT:8` become `validation.TOO_SHORT` with `{ limit: 8 }`. Notifications (`features/notifications/describe.ts`) build the sentence from `type + data`. Even the 42 "unavailable" HTML page sent by the server has no words (`42 → jotia`), it redirects to a translated React page.

**User content**: `dir="auto"` on titles, descriptions, bios, chat messages, report comments, ban reasons and on every `Textarea`. When user text is put *inside* a translated sentence, `isolate()` wraps it in invisible Unicode isolate characters so it keeps together (`«دراجة»` inside a French sentence). Usernames, emails, codes and keys are `dir="ltr"` or `<bdi>`.

**Mirroring**: spacing and positions are logical. Arrows, chevrons and the paper plane use `rtl:rotate-180` / `rtl:-scale-x-100`; search, heart, bell, upload and the like are not directional and are not flipped. Menus and the bell panel are anchored with `end-0`, toasts with `end-4`, own chat bubbles go to the end side, the price tag is rounded on the start side. A unit test reads the source and fails if a directional icon has no `rtl:` class.

## 4. The checks that keep it true
Run by `make check` and CI (`scripts/check.sh` step 3):
- **`scripts/check-i18n.mjs`**: en, fr, ar have exactly the same keys and no empty value; every literal `t('a.b')` exists; **and** every value the server or a fixed list can produce has its key: each `ERROR_CODES` entry (`errors.*`), each notification type, category, city, condition, status, role, report reason, validation code, chat read-only reason, audit action (found by reading `action: '…'` in the backend). It reads the `.ts` lists as text (`scripts/lib/i18n-checks.mjs`), so it needs no build.
- **`scripts/check-hardcoded-text.mjs`**: parses every `.tsx` with the TypeScript parser and fails on JSX text, `{'string'}` children, and `aria-label`, `title`, `alt`, `placeholder`, `label` that are not translations. Real exceptions carry a comment `i18n-ignore: reason`. The development-only gallery page is skipped.
- **`scripts/check-logical-css.mjs`**: refuses `ml-`, `mr-`, `pl-`, `pr-`, `left-`, `right-`, `text-left`, `border-l`, `rounded-l`…

What we do **not** check: that a French sentence is good French. Native speakers must proofread `fr.json` and `ar.json`.

## 5. How to change it
- **Add a key:** add it to `en.json`, `fr.json`, `ar.json` (same path), use `t('path')`. `make check` tells you if you forgot a file.
- **Add a language (e.g. Tamazight or Darija):**
  1. Copy `en.json` to `frontend/src/i18n/<code>.json` and translate every value.
  2. In `frontend/src/i18n/index.ts` import it, add it to `resources` and to `SUPPORTED_LANGUAGES`; if it is written right-to-left, extend the `dir` rule in `applyToDocument`.
  3. In `frontend/src/lib/format.ts` add its locale to `LOCALES`.
  4. Add `language.<code>` (its own name) in every file; add it to `languages` in `scripts/check-i18n.mjs`.
  5. The `Language` enum in `schema.prisma` and `shared/` (a migration) so it can be saved in the profile.
  6. Add its plural forms (i18next uses `_one`, `_other`… per language).
- **Change a locale** (e.g. Arabic with Arabic-Indic digits): `LOCALES` in `lib/format.ts`, one line.

## 6. Words to know
- **i18n / l10n:** internationalization (making the code able to be translated) / localization (the translation and formats for one place).
- **Locale:** a language plus region, like `ar-MA`: it decides month names, separators, digits.
- **RTL / LTR:** right-to-left / left-to-right writing direction. `dir="rtl"` on `<html>` sets it.
- **Bidi:** bidirectional text: Arabic and Latin in the same line. The browser orders it with the Unicode bidirectional algorithm; `dir="auto"`, `<bdi>` and isolates tell it where a piece starts and ends.
- **Logical CSS:** `start` / `end` instead of `left` / `right`, resolved by the direction.
- **Plural rules:** each language has its own count categories: English 2 (one, other), French 2 in practice, Arabic 6 (zero, one, two, few, many, other).
- **Isolate (FSI / PDI):** invisible characters that wrap a piece of text so its direction does not leak into the sentence around it.
