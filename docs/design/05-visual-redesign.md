# jotia — visual redesign (2026-12-02)

> **Visual parts overridden by [`06-lovable-design.md`](06-lovable-design.md) (2026-12-02):** palette values, fonts, corners, shadows, home layout and photos. The rules below about tokens only, contrast checks and photos as decoration still apply.

**Replaces the "Clay & zellige" identity in `02-technical-design.md` §7** (terracotta / brown / cream are dropped). Everything else in §7 stays (own components, logical CSS classes, RTL, accessibility, clean console).

## 1. Direction
Modern, clean marketplace (2025–2026 style): white space, bold type, rounded cards, soft shadows, smooth transitions. Moroccan identity comes from **two things only**: the **red / green / white / black** palette and **real zellige photographs**. No brown, no beige, no fake ornaments.

## 2. Palette (Tailwind theme tokens — the only colors allowed)
| Token | Hex | Use |
|---|---|---|
| `green-700` (primary) | `#006233` | Primary buttons, links, focus ring, active tab, success |
| `green-600` | `#0A7A45` | Primary hover |
| `green-50` | `#E8F3EC` | Selected chips, light highlights, success backgrounds |
| `red-600` (brand) | `#C1272D` | Logo, price tag, the "Sell" button, small brand accents. **Max one red call-to-action per screen** |
| `red-700` | `#A11F25` | Red hover |
| `danger` | `#B42318` | Errors and destructive actions — **always with an icon + text**, never color alone |
| `ink` | `#0B0B0C` | Headings, dark sections (hero overlay, footer) |
| `text` | `#1F2328` | Body text |
| `muted` | `#5F6670` | Secondary text |
| `line` | `#E4E6E8` | Borders, dividers |
| `surface` | `#F6F7F6` | Page background behind white cards |
| `white` | `#FFFFFF` | Cards, inputs, navbar |
| `amber` | `#B54708` | Only for "Reserved" and warnings |
- Contrast: white on `#006233` and on `#C1272D` passes WCAG AA for text and buttons; keep it that way for any shade change.
- Condition badges: new / like new → green tones; good / fair → neutral gray; for parts → outlined gray. Status badges: Reserved → amber, Sold → ink, Removed → danger outline.

## 3. Typography
- Keep **IBM Plex Sans + IBM Plex Sans Arabic** (self-hosted).
- Larger modern scale: hero 40–56 px (mobile 32), page titles 28–32, section titles 20–22, body 16, small 14. Headings weight 600–700, tight line-height for headings (1.15), 1.6 for body.

## 4. Shape, depth, motion
- Radius: cards 16 px, buttons / inputs 12 px, chips full-round.
- Shadows: soft (`0 1px 2px rgb(0 0 0 / 6%)`, hover `0 8px 24px rgb(0 0 0 / 10%)`).
- Navbar: white, sticky, slight blur (`backdrop-blur`) with a thin bottom line.
- Motion: 150–200 ms transitions; listing cards lift slightly on hover; skeleton loaders instead of spinners. Everything disabled under `prefers-reduced-motion`.

## 5. Real zellige photographs — where and how
**Photos are decoration, never behind text or forms without a solid layer.**
| Place | Treatment |
|---|---|
| **Home banner** | (Marketplace home, 2026-12-02) a short rounded zellige banner above the feed, uniform `ink/65` layer, white headline + a white "Sell an item" button; shown only when no category/city is chosen |
| **Login / signup / 2FA** | Split layout on desktop: form on a white card on one side, zellige photo panel on the other side; on mobile a 120 px zellige strip at the top |
| **Section dividers** | Thin zellige band (40–48 px tall, `object-fit: cover`) on top of the footer (the home no longer has sections between bands) |
| **Footer** | Black footer with a zellige band on its top edge |
| **404 + empty states** | Zellige photo in a rounded frame next to the message |
- Use 3–5 different photos (green zellige, red/green zellige, a mixed one) so pages don't repeat the same image.
- Files: originals in `frontend/src/assets/zellige/originals/`; a script (sharp) generates **WebP at 640 / 1280 / 1920 px**, each ≤ 300 KB, used with `srcset` + `sizes`.
- The hero image loads eagerly (`fetchpriority="high"`); all other zellige images `loading="lazy"`.
- Decorative: empty `alt=""` + `aria-hidden="true"`.
- RTL: photos are not mirrored; overlays and split layouts follow logical sides.
- **Licensing:** only photos the team took, or images whose license allows free use; every photo listed with source and license in the README "Credits" section. No photo without a known license.

## 6. Pages to restyle (all)
Home, search, listing page, sell / edit, my listings, favorites, public profile, messages (inbox + conversation), notifications, friends, settings (profile, security, API keys), auth pages, staff pages, legal pages, status, 404. The design-system components are updated first; pages then use only those components.

## 7. Done when
- Only the tokens above are used (no hard-coded colors), logical CSS classes only.
- Screenshots of every page in **en and ar**, desktop (1440 px) and mobile (390 px), saved in `docs/screenshots/redesign/`.
- Contrast AA checked on buttons, links, badges, text over photos.
- No console errors/warnings; `make check` and `make e2e` green.
- `docs/BUILD_GUIDE.md` design-system section and Part 3 explanation doc updated (why this palette, why photos only as decoration, performance choices).

---

## 8. Implementation notes (how the reference version applies this document)
- **Tokens:** `frontend/src/styles.css` `@theme` starts with `--color-*: initial` (Tailwind's own palette is removed), then defines exactly the 13 tokens of §2. Tints are opacity modifiers of a token (`bg-danger/10`, `bg-ink/60`), not new colours. Type scale tokens: `text-hero` (56 px), `text-title` (32 px), `text-section` (22 px).
- **Checks in `make check`:** `scripts/check-colors.mjs` refuses any non-token colour class, arbitrary colour (`bg-[#…]`) or hex/`rgb()` in `.ts/.tsx`; `scripts/check-contrast.mjs` computes the WCAG ratio of every pair the UI uses (buttons, links, badges, error box, footer, form borders, and white text over a white tile under the hero overlay).
- **Hero overlay:** `from-ink/75 via-ink/60 (at 60 %) to-ink/30` — slightly darker than "≈ 70 → 30" at the top so the paragraph keeps 4.5:1 even over a pure white tile.
- **Photos:** 5 photos from Wikimedia Commons (CC BY 2.0 / 3.0, CC BY-SA 3.0 / 4.0), listed in README → Credits. Originals are stored auto-rotated, without EXIF (one had GPS data) and downscaled to 2560 px. `scripts/zellige/build-photos.mjs` crops each to its tiles, writes the WebP sizes and a generated `photos.ts` (imports + srcset). A size wider than the crop is skipped (never upscaled): `green` has 640/1280, `redGreen` (framed, small) only 640.
- **Which photo where:** home banner `hero`; auth panel `green`; footer band `band`; empty states `redGreen` (default), `mixed` (404, messages), `band` (notifications), `green` (friends).
- **One red CTA:** the navbar "Sell" (desktop) and the bottom-bar "Sell" (phones; the navbar one is hidden there). The home "Sell an item" banner button is white.
- **Skeletons:** `ListingGridSkeleton`, `RowsSkeleton`, `PageSkeleton` replace the content spinners; `Spinner` stays only inside a working button.
- **Errors:** `Alert` (icon + text) and `Field` errors (icon + text).
- **2FA login page:** uses the same `AuthCard` as login/sign-up; not in the screenshot set because it needs a pending 2FA session.
