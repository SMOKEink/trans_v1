# Design system, layout and legal pages — explained (Part 3, kraoui)

## 1. Why this feature exists
- The subject requires a clean, responsive, consistent interface and truthful legal pages (Privacy policy, Terms of service).
- The "custom design system" Minor asks for a set of reusable components of our own. We use it everywhere so every page looks and behaves the same.

## 2. The choices we made
- **Own components, no UI library.** Options: MUI/Chakra, headless library (Radix), our own. Chosen: our own. Our rules forbid UI libraries, the Minor needs our own work, and each component is 20-60 lines the team can explain. A library would hide the accessibility work we want to show.
- **Where the look comes from.** A visual prototype was made with Lovable (another stack: TanStack Start + shadcn/ui). We kept its export read-only in `docs/design/lovable-reference/` and **ported the look, not the code** onto our own components (design `06-lovable-design.md`). Why not copy its code? It uses a UI library we may not use, it is English-only, and it keeps data in the browser; our components already have the tests, the three languages and RTL. The folder is excluded from ESLint, Prettier, tsc and the Docker build, so it can never sneak into the site.
- **Why this palette (red / green / white / black).** These are the colours of the Moroccan flag and of zellige, so the site feels Moroccan without any drawn ornament. Zellige green `#006132` is the **primary** colour (buttons, links, focus ring, the selected category): it reads as "go / OK" and it is calm enough to repeat on every page. Zellige red `#BE222A` is loud, so it is used for **one thing only: "Sell an item"** — at most one red call to action per screen, which makes selling the obvious action. Prices are ink black (green and big on the listing page). Errors use a different red (`danger`, `#B42318`), always with an icon and a word, so a colour-blind user never has to guess. Amber is only for "Reserved" and warnings. No brown, sand or gold: the brief forbids them, and that rule also decides which photos we may use.
- **Fonts: a serif for character, a sans for work.** Fraunces (a display serif) for headings and the "JOTIA" wordmark gives the crafted, souk feeling; DM Sans for everything you read or click stays clean at small sizes; IBM Plex Sans Arabic draws every Arabic letter. Fraunces has no Arabic letters, so in Arabic `styles.css` switches both font tokens to Plex Arabic (`html[lang='ar']`). All three are self-hosted with `@fontsource`: no request to Google (privacy) and the CSP can stay `'self'`.
- **Tight corners and borders instead of shadows.** Every box has 6 px corners (`rounded-md`) and a 1 px border in the `line` colour; on hover a card's border turns green — no lift, no shadow. It looks calmer and more "made by hand" than floating cards, and a border still shows in Windows' high-contrast mode where shadows disappear. Only things that float over the page (account menu, notifications, dialogs, toasts) keep one soft shadow, so you can tell they are on top.
- **Tailwind with theme tokens only.** The 13 colours live once in `frontend/src/styles.css` (`@theme`). The block starts with `--color-*: initial`, which deletes Tailwind's own palette: `bg-gray-100` is simply not a class any more. Components use names (`bg-green-700`, `text-muted`, `border-line`), never hex codes; a lighter tint is the same token with an opacity (`bg-danger/10`). `scripts/check-colors.mjs` (in `make check`) refuses any other colour class, `bg-[#…]`, or a hex/`rgb()` in the code.
- **Contrast is computed, not guessed.** `scripts/check-contrast.mjs` reads the token values from `styles.css` and computes the WCAG ratio of every pair we use: white on green 7.6:1, white on red 6.1:1, muted text on white 7.1:1, Reserved badge 5.4:1, form borders 4.4:1 (needs 3), and white text over a **white** tile under the hero scrim at its lightest point the text reaches (75 % black) 8.7:1. We kept our darker form-field border instead of the reference's light one (≈ 1.5:1), because WCAG asks 3:1 for the edge of a field. If someone changes a shade and breaks AA, the build fails.
- **Why photos only as decoration.** A photo behind text makes the text hard to read on some part of the image (a white tile under white text). So every zellige photo is either next to the text (auth panel, 404 / empty-state frame) or under a dark layer (the hero: 75 % black on phones; on wide screens a sideways gradient that is darkest behind the text and lighter on the empty side, mirrored in Arabic with `rtl:bg-linear-to-l`). The text column stops before the light part, which is what the contrast check measures. Photos have `alt=""` and `aria-hidden="true"`: they carry no information, so screen readers skip them. They are not mirrored in Arabic (a photo has no reading direction); the layouts around them use logical sides, so the auth panel moves to the left in Arabic by itself.
- **Real, licensed photos — and only in our colours.** 2 photos of real zellige from Wikimedia Commons, each with a free licence (CC BY / CC BY-SA), listed with author and licence in the README "Credits"; the hero also shows a small translated caption with the author and licence, because CC BY-SA asks for credit next to the work. No photo without a known licence, and no photo with brown, ochre or yellow tiles. That rule is why the hero is a fountain in Rabat (green and white squares, red stars) and not the Ben Youssef photo of the Lovable prototype: that one turned out to be mostly brown and orange. We stripped their EXIF data (photos can carry GPS coordinates).
- **Performance choices.** `scripts/zellige/build-photos.mjs` (sharp, already used by the backend) crops each original to its tiles and writes WebP files at 640 / 1280 / 1920 px, each ≤ 300 KB. `<img srcSet sizes>` lets the browser download only the size it needs (a phone takes 640 px, not 1920). Only the hero loads at once (`loading="eager"`, `fetchpriority="high"`: it is the largest thing on the first screen); every other photo is `loading="lazy"` and only downloads when it scrolls near. Vite puts a hash in each file name, so nginx can cache them for a long time. Same origin, so the CSP did not change.
- **Skeletons instead of spinners.** While a list loads we draw grey blocks of the same shape (`ListingGridSkeleton`, `RowsSkeleton`, `PageSkeleton`): the page does not jump when the data arrives. The spinner stays only inside a button that is working.
- **Motion.** 150 ms colour transitions; a card's photo zooms 3 % on hover. The `prefers-reduced-motion` rule in `styles.css` turns all of it off.
- **Native `<dialog>`.** The browser provides focus trap, Escape, backdrop and focus return. Our `Dialog` only connects `open`/`onClose` to React and adds a title (`aria-labelledby`) and a close button. jsdom lacks `showModal`, so tests use a tiny stand-in.
- **Logical CSS for RTL.** `ms-`, `me-`, `ps-`, `pe-`, `start-`, `end-`, `rounded-s-full`, `border-e`. They follow `dir="rtl"` automatically. Icons that point somewhere (arrows, search) get `rtl:rotate-180` or `rtl:-scale-x-100`. `scripts/check-logical-css.mjs` refuses `ml-`, `pr-`, `left-`… in `make check`.
- **No cookie banner.** We only use essential cookies (session, language), so consent is not required; the privacy page says so.
- **Legal text in i18n files.** `legal.<kind>.sections` is a list of `{ title, body[], items[] }`. `LegalPage` renders it; the same keys must exist in en/fr/ar (checked). Texts are written from what the database really stores (design §5, A3).
- **`ListingCard`** is one link (one tab stop, no nested interactive elements): a bordered box, a 4:3 photo (fixed ratio, so the grid never jumps) with the condition in its corner, then the price first (what buyers scan for), the title and "city · time". No photo → a quiet green-tint square with a camera icon. The prototype had a heart button on each card; we left it out, because a button inside a link is two controls in one, and "Save" is on the listing page.

## 3. How it works
- `frontend/src/components/ui/*.tsx`: the components; import from `components/ui` (`index.ts`).
- `Field` gives its child `{ id, aria-describedby, aria-invalid }` through a render prop, so label, hint and error are always wired for screen readers.
- `lib/format.ts`: `formatPrice` (`Intl.NumberFormat`, MAD, no decimals), `timeAgo` (`Intl.RelativeTimeFormat`), `formatDate`, `sortedCities` (`Intl.Collator`, "Other" last).
- `layout/AppShell.tsx`: skip link, `Navbar`, `<main>` with an `ErrorBoundary` keyed by the URL and a `Suspense` fallback, `Footer`, `MobileNav`.
- `layout/Navbar.tsx` reads `useCurrentUser()`: `null` or `undefined` = guest view (no crash while loading). `UserMenu` logs out with `logout()`, invalidates `CURRENT_USER_KEY`, shows a toast and goes to `/`.
- `pages/HomePage.tsx`: full-width page (`AppShell` drops its centred column when the path is `/`): the zellige hero ("Explore finds" is a plain `<a href="#listings">` that jumps down the page; "Sell an item" is the see-through `heroOutline` button), the category strip (`home/CategoryNav.tsx`, links to `/?category=<key>`), the listing feed (`home/ListingFeed.tsx`) and the "souk promise" band. Category, city and condition are read from the URL, so Back and shared links work.
- `home/ListingFeed.tsx`: `useInfiniteQuery` asks `GET /api/listings` 24 at a time; an `IntersectionObserver` watches an invisible line under the grid and loads the next page before the visitor reaches the end; a "Show more" button does the same for keyboards.
- `components/Logo.tsx`: the wordmark — `t('app.name')` shown in capitals by CSS (screen readers still read "jotia") + جوطية.
- `components/ZelligePhoto.tsx`: `ZelligePhoto` (one `<img>` with srcset, lazy unless `priority`), `ZelligeFrame` (bordered frame for empty states). The photo list is `assets/zellige/photos.ts`, generated by the script — never edit it by hand.
- `features/auth/AuthCard.tsx`: a two-column grid on desktop (form, then the photo with `lg:order-last`), one column on phones with a 120 px photo strip on top.
- Pages are lazy: `lazy: page(() => import('./pages/HomePage'))` in `router.tsx`.

## 4. The rules that keep it safe and correct
- No inline `<style>` or `style=""` (CSP `style-src 'self'`).
- React escapes all text; the legal text is plain strings, never HTML.
- No console warnings: unique keys, no `<a>` in `<button>`, a `hydrateFallbackElement` for the first lazy load.
- Keyboard: visible focus ring (`:focus-visible`), tabs with arrow keys (reversed in RTL), Escape closes dialogs and the account menu, buttons at least 40 px high (the bottom bar's items 56 px).

## 5. How to change it
- **Change a colour:** edit its `--color-…` value in `styles.css`, then run `node scripts/check-contrast.mjs`: every pair must still pass.
- **Add a Button variant:** add a line in `variants` in `components/ui/button-classes.ts`, e.g. `outlineDanger: 'border border-danger text-danger hover:bg-danger/10'`; the type updates itself.
- **Add or replace a zellige photo:** put the JPEG in `frontend/src/assets/zellige/originals/`, add a line `{ file, crop }` in `PHOTOS` in `scripts/zellige/build-photos.mjs`, run `node scripts/zellige/build-photos.mjs`, and add the author + licence to the README "Credits". Then use it: `<ZelligePhoto name="myName" />`.
- **Add a category:** add the key in `shared/src/lists.ts`, the three translations in `categories`, and an icon in `pages/home/CategoryNav.tsx`.
- **Change the legal text:** edit `legal.*` in the three i18n files (same number of paragraphs/items) and update `LEGAL_UPDATED` in `pages/LegalPage.tsx`.

## 6. Words to know
- **Design token:** a named value (color, font) defined once.
- **Logical class:** a CSS class that talks about "start/end" instead of "left/right", so it flips in RTL.
- **RTL:** right-to-left writing (Arabic).
- **WCAG AA:** accessibility level; normal text needs a contrast ratio of at least 4.5:1.
- **ARIA:** attributes that describe elements to screen readers (`aria-invalid`, `aria-describedby`).
- **Render prop:** a child given as a function, so the parent can pass it values.
- **Data URI:** a file written directly inside a URL (`data:image/svg+xml,...`).
- **CSP:** Content Security Policy, the browser rule list of what the page may load.
- **Law 09-08 / CNDP:** Moroccan personal-data law and its supervising commission.
- **srcset / sizes:** the list of files of one image with their widths, and how wide the image will be shown; the browser picks the file.
- **Lazy loading:** an image downloads only when it comes near the screen.
- **Skeleton:** grey placeholder blocks with the shape of the content that is loading.
- **Display font / serif:** a font made for big titles; a serif has small strokes at the ends of the letters (Fraunces), a sans has none (DM Sans).
- **Scrim:** a dark see-through layer between a photo and the text on it.
- **IntersectionObserver:** a browser tool that tells the page when an element comes near the screen.
- **CC BY / CC BY-SA:** free licences: you may reuse the work if you credit the author (BY) and, for SA, share your changed versions under the same licence.
