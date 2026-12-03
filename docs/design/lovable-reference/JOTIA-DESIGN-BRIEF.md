# JOTIA — Design Context for Claude

Give this file to Claude (paste it, or upload it with the source ZIP) and ask for design
direction. Everything Claude needs to understand the product and the current visual system is
below.

---

## 1. What JOTIA is

- **Name:** JOTIA (Arabic: **جوطية**)
- **One-liner:** "Your favorite marketplace, with the soul of a Moroccan souk."
- **Product:** Moroccan peer-to-peer marketplace for second-hand, vintage, and brand-new items.
- **Feel:** warm, tactile, welcoming, carefully crafted — the atmosphere of a traditional souk,
  not a generic SaaS marketplace.
- **Locale:** Moroccan Dirham (`DH` / `MAD`), Moroccan cities: Casablanca, Marrakech, Rabat,
  Tangier, Fès, Agadir, Meknès, Essaouira.
- **Bilingual:** English UI with Arabic accents (the word جوطية appears in the hero).

## 2. Hard design constraints

- **Palette:** Moroccan zellige green, red, white, and black. No brown, terracotta, sand, cream,
  olive, or gold tones.
- **Imagery:** real photographs of Moroccan zellige mosaic tilework as backgrounds — not
  generated or fake substitutes.
- **Avoid:** excessive gradients, heavy shadows, generic SaaS aesthetics, overly rounded pills and
  cards. Corners stay tight (base radius `0.375rem`).
- **Typography:** `Fraunces` (display serif), `DM Sans` (UI sans), `IBM Plex Sans Arabic` (Arabic).

## 3. Design tokens (current, from `src/styles.css`)

Colors are oklch on shadcn semantic variables. Light theme:

```css
--radius: 0.375rem;
--background: oklch(1 0 0);            /* white */
--foreground: oklch(0.17 0 0);         /* near-black */
--primary:    oklch(0.43 0.115 155);   /* zellige green */
--destructive:oklch(0.52 0.19 25);     /* zellige red */
--secondary:  oklch(0.962 0.014 155);  /* faint green tint */
--muted:      oklch(0.965 0 0);
--muted-foreground: oklch(0.46 0 0);
--accent:     oklch(0.94 0.027 155);
--border:     oklch(0.88 0.006 155);
--hero-ink:   oklch(1 0 0);
--hero-muted: oklch(0.96 0 0);
--hero-scrim: linear-gradient(95deg,
  oklch(0.13 0 0 / 0.9) 0%, oklch(0.13 0 0 / 0.74) 44%, oklch(0.13 0 0 / 0.08) 100%);
```

Dark theme flips to a black ground with brighter green `oklch(0.7 0.14 155)` and red
`oklch(0.67 0.18 25)`.

## 4. Screens and flows

| Route | Purpose |
| --- | --- |
| `/` | Souk hero over a zellige photo, category strip, filterable listing grid, "souk promise" band |
| `/item/$id` | Listing detail, price negotiation, seller info, chat |
| `/sell` | Publish an item in under a minute |
| `/favorites` | Saved items |
| `/messages` | Buyer/seller conversations with offers |
| `/account` | User profile and own listings |

Navigation: logo, search ("What are you looking for today?"), city selector ("All Morocco"),
categories, favorites, messages, account, and a prominent **Sell an item** button. Mobile is
search-first with a compact menu.

## 5. Data model

- **Categories (10):** electronics, furniture, fashion, vintage, books, sports, vehicles,
  appliances, tools, kids.
- **Conditions:** Second-hand, Vintage, Brand New.
- **Listing:** id, title, priceMad, negotiable, condition, category, city, neighborhood, image,
  description, sellerName, sellerSince, postedLabel, isUserListing.
- **Conversation:** thread per item, messages with `sender: "me" | "seller"` and optional
  `offerPriceMad` — negotiation happens inside the chat.
- State currently persists in the browser (localStorage); no accounts or shared database yet.

## 6. Stack (if Claude wants to write code)

TanStack Start v1 (React 19, Vite 7, file-based routes), Tailwind CSS v4 with CSS-first theme
tokens, shadcn/ui + Radix primitives, lucide-react icons, Zod validation, TanStack Query.

---

## 7. Paste-ready ask for Claude

> Here is a Moroccan peer-to-peer marketplace called JOTIA (جوطية) — second-hand, vintage, and
> brand-new items, with the atmosphere of a traditional souk. The palette is zellige green, red,
> white, and black; backgrounds are real zellige mosaic photographs; typography is Fraunces +
> DM Sans + IBM Plex Sans Arabic; corners are tight and gradients/shadows are restrained.
>
> Review the attached brief and source, then give me bold design direction: three distinct visual
> directions with concrete layout, color usage, typography scale, and signature moments for the
> homepage, listing card, item detail, and sell flow. Tell me what to change in the CSS tokens and
> which components to redesign first.
