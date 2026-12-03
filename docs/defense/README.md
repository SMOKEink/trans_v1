# Defense kit — index

One file per part (template: `docs/templates/defense.md`). Each has: the module evidence map (subject line →
code → 1-minute demo), likely questions with short correct answers, and the demo script.

| Part | Student | File | Features |
|---|---|---|---|
| Part 1 | kbarkan | [part1-kbarkan.md](part1-kbarkan.md) | foundation, accounts + sessions, 42 OAuth, profiles + files, listings, roles + admin, ratings |
| Part 2 | aachata | [part2-aachata.md](part2-aachata.md) | Socket.IO + presence, friends + block, chat + attachments, notifications, 2FA |
| Part 3 | kraoui | [part3-kraoui.md](part3-kraoui.md) | design system, legal pages, i18n + RTL, search, reports + moderation, browsers |
| Part 4 | hnemmass | [part4-hnemmass.md](part4-hnemmass.md) | public API, monitoring, backups + status, demo data, CI |

## Modules claimed
Minimum required: 14 points. Claimed: **25 points** (14 Major + 11 Minor). The team must check each module name and its points against the subject v21.2 PDF before the evaluation. Status of every row: done (code, tests, docs).

| Module | Type | Points | Part | Status | Evidence |
|---|---|---|---|---|---|
| Use a framework for both frontend and backend | Major | 2 | Part 1 | done | [part1-kbarkan.md](part1-kbarkan.md#module-evidence-map) |
| Standard user management and authentication | Major | 2 | Part 1 (+ Part 2 friends) | done | [part1-kbarkan.md](part1-kbarkan.md#module-evidence-map) |
| User interaction (chat, profile, friends) | Major | 2 | Part 2 | done | [part2-aachata.md](part2-aachata.md#module-evidence-map) |
| Real-time features using WebSockets | Major | 2 | Part 2 | done | [part2-aachata.md](part2-aachata.md#module-evidence-map) |
| Public API with secured API key, rate limiting, documentation | Major | 2 | Part 4 | done | [part4-hnemmass.md](part4-hnemmass.md#f06) |
| Advanced permissions system (roles, admin, moderation) | Major | 2 | Part 1 (roles, admin) + Part 3 (reports, moderation) | done | [part1-kbarkan.md](part1-kbarkan.md#module-evidence-map), [part3-kraoui.md](part3-kraoui.md#module-evidence-map) |
| Monitoring system with Prometheus and Grafana | Major | 2 | Part 4 | done | [part4-hnemmass.md](part4-hnemmass.md#module-evidence-map) |
| Use an ORM for the database | Minor | 1 | Part 1 | done | [part1-kbarkan.md](part1-kbarkan.md#module-evidence-map) |
| File upload and management | Minor | 1 | Part 1 (avatars, photos) + Part 2 (chat attachments) | done | [part1-kbarkan.md](part1-kbarkan.md#module-evidence-map), [part2-aachata.md](part2-aachata.md#module-evidence-map) |
| Notification system | Minor | 1 | Part 2 | done | [part2-aachata.md](part2-aachata.md#module-evidence-map) |
| Advanced search (filters, sorting, pagination) | Minor | 1 | Part 3 | done (check the wording) | [part3-kraoui.md](part3-kraoui.md#module-evidence-map) |
| Remote authentication with OAuth 2.0 (42) | Minor | 1 | Part 1 | done (needs the team's 42 credentials to demo) | [part1-kbarkan.md](part1-kbarkan.md#f13) |
| Two-Factor Authentication (2FA) | Minor | 1 | Part 2 | done | [part2-aachata.md](part2-aachata.md#f12) |
| Support for multiple languages (en, fr, ar) | Minor | 1 | Part 3 | done (needs native proofreading) | [part3-kraoui.md](part3-kraoui.md#f15) |
| Right-to-left (RTL) language support | Minor | 1 | Part 3 | done | [part3-kraoui.md](part3-kraoui.md#f15) |
| Custom design system | Minor | 1 | Part 3 | done | [part3-kraoui.md](part3-kraoui.md#module-evidence-map) |
| Support for additional browsers (Firefox, Edge) | Minor | 1 | Part 3 | done (Chrome + Firefox verified locally, Edge in CI) | [part3-kraoui.md](part3-kraoui.md#f19) |
| Health check, status page, automated backups and disaster recovery | Minor | 1 | Part 4 | done | [part4-hnemmass.md](part4-hnemmass.md#f17) |

Not a module but needed to demo everything: the demo dataset (`make demo`, Part 4), the Privacy and Terms pages (Part 3).

## Demo order (whole team)
Password of every demo account: `demo-jotia-2026!`, email `<username>@demo.ma` (table in the README "Demo accounts").
1. **Start (Part 4):** `make fclean && make` (one command, HTTPS), then `make demo` (counts in about 6 s; running it again is refused). Show `/status` and `make backup`.
2. **Part 1 (kbarkan), accounts and listings:** sign up a fresh account live; log in as `karim` (listings, edit, reserve / sell to a chatter); `salma` rates the sold iPhone seller; public profile with the average; log in as `rachid_promo`: banned message with the reason; 42 login.
3. **Part 2 (aachata), live and social:** two browsers, `karim` and `salma`: online status, a chat message arriving live, notification bell; the PDF in the `youssef` / `omar` chat; friend requests (`karim` has a pending one from `omar`); `imane` has blocked `omar`; enable 2FA live on the fresh account (not pre-loaded).
4. **Part 3 (kraoui), interface and moderation:** switch `salma` to Arabic (RTL) and back; search `telephone`, `اريكه`, `كتاب` (accents and Arabic variants); `nadia`: 2 open reports, remove a listing with a reason; read-only chat of `salma` with `imane` (listing removed).
5. **Part 4 (hnemmass), operations:** `hamza`: users, roles, audit log (ROLE_CHANGED, USER_BANNED, LISTING_REMOVED); a deleted account shows as "Deleted user" (chat of `youssef`, rating of `karim`); API key + `curl` of the public API; Grafana dashboards, stop the backend to see `BackendDown`; erase and restore with `make restore`.
