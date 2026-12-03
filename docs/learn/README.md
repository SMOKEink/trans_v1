# Explanation docs — index

One document per feature, written for the student who rebuilds and defends it. Each explains why the feature exists, the choices (options → chosen → why the others lose), how it works with real file paths, the rules that keep it safe, how to change it, and the words to know. Template: `docs/templates/explanation.md`. The build order is in `docs/BUILD_GUIDE.md`; the questions an evaluator may ask are in `docs/defense/`.

## Part 1 — kbarkan (short template)
| Document | What it explains |
|---|---|
| [foundation.md](part1/foundation.md) | Phase 0: monorepo, Docker + nginx + HTTPS, Prisma schema, `shared/`, backend and frontend skeletons, tests and `make check` |
| [accounts.md](part1/accounts.md) | Signup, login, database sessions, logout everywhere, rate limits, timing protection |
| [files-and-profiles.md](part1/files-and-profiles.md) | The shared file service (magic bytes, sharp, WebP), avatar upload, public profile |
| [listings.md](part1/listings.md) | Listings, photos, states, conditional updates, favorites, `visibleListings` |
| [roles-and-admin.md](part1/roles-and-admin.md) | The rank rule, admin users, ban / unban, audit log, account deletion (anonymize) |
| [oauth42.md](part1/oauth42.md) | The 42 OAuth authorization-code flow written by hand |
| [ratings.md](part1/ratings.md) | Seller ratings by the recorded buyer, once per sale |

## Part 2 — aachata (full learning style, see [STYLE.md](STYLE.md))
| Document | What it explains |
|---|---|
| [realtime-and-friends.md](part2/realtime-and-friends.md) | Socket.IO, session-bound connections, presence with a grace period, friends, silent blocking |
| [chat-and-attachments.md](part2/chat-and-attachments.md) | Conversations, `canSendMessage`, unread counts, cursor history, secure file attachments |
| [notifications.md](part2/notifications.md) | `notify()`, grouping, the bell, toasts, the row-by-row coverage audit |
| [two-factor.md](part2/two-factor.md) | TOTP by hand (RFC 6238), encrypted secret, pending login, replay protection, backup codes |

## Part 3 — kraoui (short template)
| Document | What it explains |
|---|---|
| [design-system.md](part3/design-system.md) | The "Zellige" tokens, our components, layout, legal pages |
| [languages-and-rtl.md](part3/languages-and-rtl.md) | i18next, the three checks, `Intl`, right-to-left, user content direction |
| [search.md](part3/search.md) | Normalized text, filters, sorts, pagination, URL state, debounce and cancel |
| [reports-and-moderation.md](part3/reports-and-moderation.md) | Reports, the moderation queue, moderator removal, audit |
| [browser-support.md](part3/browser-support.md) | One Playwright suite in Chrome, Firefox and Edge, known differences |

## Part 4 — hnemmass (short template)
| Document | What it explains |
|---|---|
| [public-api.md](part4/public-api.md) | API keys, `X-API-Key`, rate limit, Swagger generated from Zod |
| [monitoring.md](part4/monitoring.md) | Prometheus, exporters, Grafana dashboards, alert rules |
| [backups-and-status.md](part4/backups-and-status.md) | Backups, restore, `/status`, disaster recovery |
| [demo-dataset.md](part4/demo-dataset.md) | `make demo`: building a believable marketplace through the services |
