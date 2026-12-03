# 06 — The "Lovable" visual design

Status: adopted 2026-12-02. **This document overrides the visual parts of
[`05-visual-redesign.md`](05-visual-redesign.md)** (palette values, fonts, corners, shadows, home
layout, photos). Everything else — routes, data model, rules, i18n (en/fr/ar), RTL, accessibility
checks — is unchanged. `04-final-decisions.md` still wins on anything that is not visual.

## 1. Where the look comes from

A visual prototype of jotia was made with Lovable (TanStack Start + shadcn/ui, English only,
data in localStorage). Its export is kept **read-only** in
[`lovable-reference/`](lovable-reference/) — the brief is
[`lovable-reference/JOTIA-DESIGN-BRIEF.md`](lovable-reference/JOTIA-DESIGN-BRIEF.md).

- We port **the look, not the code**: our own design-system components (`frontend/src/components/ui/`)
  and pages are restyled to match it. Nothing is imported from the reference.
- The folder is excluded from ESLint (`eslint.config.js`), Prettier (`.prettierignore`), the Docker
  build context (`.dockerignore`), tsc (each `tsconfig.json` only includes its own folders), Vitest
  (per workspace) and the colour/contrast checks (they only read `frontend/src/`).
- Its `AGENTS.md`/`README.md` are Lovable's instructions for *their* project: they do not apply here.

## 2. The idea in one line

"Your favorite marketplace, with the soul of a Moroccan souk": a calm, modern marketplace — white
pages, thin borders, tight corners — with the souk's warmth carried by a serif display font, real
zellige photographs, and the green / red / white / black palette only.

## 3. Design system

**Colours** (the 13 tokens of `styles.css`, values converted from the reference's oklch):

| Token | Hex | Reference variable | Use |
|---|---|---|---|
| `green-700` | `#006132` | `--primary` | Primary buttons, links, focus ring, selected chips, big price |
| `green-600` | `#1a7146` | primary at 90 % | Primary hover |
| `green-50` | `#def1e3` | `--accent` | Hover of quiet buttons, light badges |
| `red-600` / `red-700` | `#be222a` / `#a9131f` | `--destructive` | "Sell an item" only (one red call to action per screen) |
| `danger` | `#b42318` | — | Errors and destructive actions (icon + word) |
| `ink` / `text` | `#0f0f0f` / `#1a1a1a` | `--foreground` | Headings, prices / body text |
| `muted` | `#585858` | `--muted-foreground` | Secondary text |
| `line` | `#d4d9d6` | `--border` | Every border and divider |
| `surface` | `#ecf5ee` | `--secondary` ("sand") | Footer, promise band, quiet panels |
| `white` | `#ffffff` | `--background` | Page background, cards, inputs, navbar |
| `amber` | `#b54708` | — | "Reserved" and warnings only |

**Type:** Fraunces (display serif) for `h1`–`h3` and the wordmark; DM Sans for the interface;
IBM Plex Sans Arabic for every Arabic letter (in Arabic pages it is also the heading font: Fraunces
has no Arabic). All self-hosted with `@fontsource` (no request to Google). Hero headline 72 / 60 /
40 px, page titles 32 px, card titles 14 px DM Sans.

**Corners:** 6 px (`rounded-md`, the reference's `--radius: 0.375rem`) on cards, buttons, inputs,
badges and chips. Only avatars, online dots, counters and progress bars are round.

**Borders instead of shadows:** cards are a white box with a 1 px `line` border; on hover the
border turns green (`hover:border-green-700/45`) — no lift, no shadow. Only floating layers
(account menu, notifications panel, dialogs, toasts) keep one soft shadow (`--shadow-float`).

**Components** (what changed):
- `Button`: 40 px high, `font-medium`, new `heroOutline` (see-through, white border) for the hero;
  `secondary` is now white + grey border with ink text.
- `Badge`: tight corners + border. Condition: New = solid green, Like new = light green, Good/Fair =
  neutral tint, For parts = outlined. Status Reserved = amber on white (readable on any photo).
- `PriceTag`: ink, bold (cards); `size="lg"` = 30 px green (listing page). "Negotiable" is a green word.
- `ListingCard`: bordered box, 4:3 photo, condition at the photo's bottom-start corner, status at
  the top-end, then price, title (DM Sans 14 px), and city with a pin + time.
- `Logo`: the wordmark "JOTIA" (Fraunces bold, green, `uppercase` on `t('app.name')`) + جوطية in
  grey. The old star mark is gone from the interface (the favicon keeps it).
- Navbar 64 px, white, bottom border; search box = one bordered box with a green focus ring and a
  small green "go" button; red "Sell an item" with a plus. Footer: light `surface` tint.

## 4. Photos

Rule: **real zellige photographs, only green / red / white / black tiles** — no photo with brown,
ochre or yellow tiles (the brief: "no brown, terracotta, sand, cream, olive or gold").

- The reference's hero credits *Mosaïc in the Ben Youssef Madrasa, Morocco (2)* by M0tty
  (CC BY-SA 3.0). **We do not use it:** the actual photo is mostly brown, orange, ochre and cream
  tiles (the reference's alt text "green, red, black, and white" does not match it), so it breaks
  the rule above.
- Instead: *Jardins d'Essais Botaniques, Rabat – zellij fountain* by **Aemazy**, CC BY-SA 4.0
  ([source](https://commons.wikimedia.org/wiki/File:Jardins_d%27Essais_Botaniques,_Rabat_-_zellij_fountain.jpg)):
  green + white checkerboard, red stars, black lines. Two crops: `hero` (the lower half: no brass
  spout, no golden inscription) and `detail` (a corner with the diamond border: empty states, 404).
- Kept: `green` (Fès, all-green tiles) for the auth panels and the friends page.
- Removed: `hero` (Fès royal palace: yellow + blue), `redGreen` (an ochre tile), `mixed` (Ben Youssef
  by إيان: brown/orange), `band` (an ochre tile). The thin zellige bands are gone with them.
- Credits: README → Credits, and a small translated caption in the hero's end corner
  ("Zellige photo: fountain in the Jardins d'Essais, Rabat · Aemazy · CC BY-SA 4.0") on its own dark
  pill, as the licence asks.
- Build: `node scripts/zellige/build-photos.mjs` (WebP 640/1280/1920, ≤ 300 KB, never upscaled).

## 5. Pages

**Home** (`/`), top to bottom:
1. Hero: the full-width photo under a scrim — uniform 75 % black on phones/tablets; from `lg` a
   sideways gradient darkest behind the text (90 % → 75 % at 55 % → 20 %), mirrored in Arabic.
   Eyebrow "Morocco's modern souk · جوطية", headline "Treasures waiting for a second life.", text,
   "Explore finds" (green, jumps to the listings) and "Sell an item" (`heroOutline`, not red: the
   navbar keeps the one red button).
2. Category strip: "All categories" + our 14 categories, one row that scrolls sideways, current one
   solid green. Links to `/?category=…` (the other filters are kept).
3. Listings: title ("Fresh finds", "Fresh finds in Rabat", "Phones & tablets in Rabat"), the count,
   the city select ("All Morocco") + "More filters" (→ `/search` with the same filters), condition
   chips (active = solid ink). The grid loads 24 more listings when the visitor nears the end.
4. Promise band on the `surface` tint: three short reasons (buy near you, negotiate in the chat,
   give objects a second life).

**Other pages** keep their structure and get the system above: bordered panels, Fraunces titles,
tight corners, no shadows. The listing page uses the reference's 7/5 columns and the big green price.

## 6. New copy (en / fr / ar)

`app.tagline`, `app.nameArabic`, `layout.searchPlaceholder` ("What are you looking for today?"),
`layout.sellItem` ("Sell an item"), `home.allMorocco` ("All Morocco"), `home.explore`
("Explore finds"), `home.eyebrow`, `home.heroTitle`, `home.heroText`, `home.photoCredit`,
`home.photoPlace`, `home.feedTitle`, `home.feedTitleIn`, `home.categoryIn`, `home.allConditions`,
`home.conditionFilter`, `home.promiseTitle`, `home.promise1–3Title/Text`. Same keys in the three
files (`check-i18n.mjs`).

## 7. Checks and screenshots

- `check-colors.mjs` (tokens only) and `check-contrast.mjs` (every pair, incl. white text over a
  white tile under the hero scrim at its lightest point the text reaches, 75 %) run in `make check`.
- `make screenshots` → `docs/screenshots/lovable/`: every page, en + ar, 1440 px and 390 px; it fails
  on any console error or warning. `docs/screenshots/redesign/` shows the previous look.

## 8. Where we differ from the reference (on purpose)

| Reference | Ours | Why |
|---|---|---|
| Input border `#cbcfcc` (≈ 1.5:1) | `muted/80` border (≈ 4.3:1) | WCAG 1.4.11 asks 3:1 for form field borders |
| Ben Youssef hero photo | Rabat fountain photo | Palette rule (§4) |
| 1 card per row on phones | 2 per row | A marketplace shows more items per screen (the earlier "like Avito" request) |
| Heart button on each card | The whole card is one link; "Save" on the listing page | No nested interactive elements; one tab stop per card |
| City picker inside the navbar search | City select above the listings | One place for the city, kept in the URL |
| 10 categories, 3 conditions | Our 14 categories, 5 conditions | Data model unchanged |
| Dark theme | Not built | Not in our design; would double the contrast checks |
| Mobile menu in a side sheet | Our bottom bar (Home · Favorites · Sell · Messages · Account) | Already built, keeps Sell always visible |
