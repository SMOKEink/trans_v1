# jotia — final decisions (2026-12-01)

These decisions are the most recent. **When they disagree with 01/02/03, this file wins.**

## 1. How the reference version is built (agents)
- The agents build the complete, robust ft_transcendence **locally**. No GitHub, no pull requests, no remote CI for the agents.
- One **lead session = the integrator**. It builds Phase 0 itself, then delegates features to **subagents**, each working in **its own git worktree** on a local branch `feat/<name>`. The integrator merges each finished branch into local `main`, runs `make check`, and records progress in `PROGRESS.md`.
- Each worktree uses its own Docker Compose project name (`COMPOSE_PROJECT_NAME=jotia_<feature>`) and its own `HTTPS_PORT` and test database, so parallel work never collides.
- Subagents run **unit + integration tests** locally. The **full stack and E2E** run only in the integrator's checkout.
- At most **2 subagents in parallel** (Claude Pro usage limits). Subagents use the **Sonnet** model.
- The repo still contains `.github/workflows/ci.yml` running the same steps as `make check`, ready for the team's own repo.

## 2. How the team rebuilds it later (their own repo)
- Order and details: `docs/BUILD_GUIDE.md` (one section per feature, written as features are built).
- **One short branch per feature → PR → CI green → "Rebase and merge"** into `main`. Not squash: the evaluator reads the history, and every member's meaningful commits must stay visible.
- Never commit directly to `main`; no long-lived personal branches.

## 3. Five product fixes
1. Removing a listing **deletes its favorites** in the same transaction (after the notifications are created).
2. Chat members still see a removed listing's **title and status ("removed")** in the chat header; only the public listing page returns 404.
3. A conversation can only be **started** on an `AVAILABLE` or `RESERVED` listing, never on your own listing. Existing conversations continue after a sale.
4. The unread count ignores messages older than the member's `hiddenAt`.
5. Helmet's CSP is configured so the Swagger docs page works.

## 4. Frontend
- **Visual identity:** [`05-visual-redesign.md`](05-visual-redesign.md) (2026-12-02) replaces the visual identity of `02-technical-design.md` §7.
- **The design system is built first** (no separate mockup). Screenshots of the main pages are saved in `docs/screenshots/` at the first checkpoint for the team to review.

## 5. Documentation templates
- Every feature gets a section in `docs/BUILD_GUIDE.md` (template: `docs/templates/build-guide-section.md`) and an explanation doc in `docs/learn/<part>/<feature>.md` (template: `docs/templates/explanation.md`).
- **Part 2 (aachata)** explanation docs follow the full learning style in `docs/learn/STYLE.md`. Other parts: the short template (why, options, choice, how it works, how to change it).
- The defense kit lives in `docs/defense/` (template: `docs/templates/defense.md`).

## 6. Ownership (who rebuilds and defends each feature)
| Part | Student | Features |
|---|---|---|
| Part 1 | kbarkan | Foundation (Phase 0) explanation, email/password signup + login + sessions, 42 OAuth, profile + avatar, shared file service, listings + photos + states + favorites, roles + admin users + audit log, seller ratings (P3) |
| Part 2 | aachata | Socket.IO + presence, friends + block, chat + attachments (uses the file service), notifications (both channels), 2FA |
| Part 3 | kraoui | Design system + layout + home, legal pages, i18n (ar/fr/en) + RTL, search, reports + moderation pages, additional browsers (P3) |
| Part 4 | hnemmass | Public API + API keys + Swagger, monitoring (Prometheus, Grafana, alerts), backups + `/status` (P3), demo dataset, `ci.yml` |
- README team roles (PO / PM / Tech Lead): to decide later by the team.

## 7. Definition of done (every feature)
- Code following the design docs; strict Zod validation front + back; no raw DB objects returned.
- Tests: normal case, garbage input (4xx, never 500), 401, 403/404 + rank rule, concurrency where relevant.
- All user-facing text in `en`, `fr`, `ar`; only logical CSS classes.
- No console error or warning.
- `docs/BUILD_GUIDE.md` section + explanation doc + defense-kit entries + `LIBRARIES.md` line for any new library.
- `make check` green after the merge into `main`.
