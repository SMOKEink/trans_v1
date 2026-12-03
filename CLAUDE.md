# jotia — rules for every Claude session in this repo

jotia is a used-goods marketplace (Morocco) built for 42's ft_transcendence (subject v21.2). This repo is the **reference version**: complete, robust, error-free, and fully explained so the 4 students can rebuild and defend it.

## Read before working
1. `docs/design/04-final-decisions.md` (wins over everything else)
2. `docs/design/01-product-design.md`, `02-technical-design.md`, `03-design-details.md`, `06-lovable-design.md` (visual identity; overrides the visual parts of `05-visual-redesign.md`). `docs/design/lovable-reference/` is a read-only reference: never import from it.
3. `docs/PLAN.md` (tasks, waves, priorities) and `PROGRESS.md` (current state)
Do not redesign. If something is truly unspecified, choose the simplest option consistent with the design, and record it in `PROGRESS.md` → "Decisions taken".

## Stack
TypeScript (strict, kept simple) · React + Vite + Tailwind + TanStack Query + React Hook Form + i18next · Express + Prisma + PostgreSQL + Socket.IO · Zod in `shared/` · Vitest + Supertest + Playwright · Docker Compose + nginx.

## Non-negotiable rules
- **Never** `git push`, never touch remotes, never read or print `.env` contents, never commit secrets, certificates or `.env`.
- Every input validated with the strict Zod schemas from `shared/` (frontend AND backend). Unknown fields refused.
- Never return raw Prisma objects: use mapping functions.
- Bad input must give a 4xx, **never a 500**.
- Business rules live in `service.ts`, used by both the website routes and the public API.
- A database transaction contains only database work (no file processing, no network calls, no Socket.IO emits). Pushes happen after commit.
- All user-facing text goes through i18next with keys in `en`, `fr` and `ar` (same keys). The server returns error **codes**, never sentences.
- CSS: Tailwind **logical** classes only (`ms-`, `me-`, `ps-`, `pe-`, `start-`, `end-`); never `ml-`, `mr-`, `pl-`, `pr-`, `left-`, `right-`.
- No console errors or warnings in the browser.
- Use our own design-system components; no UI component library.
- Adding a library requires one line in `LIBRARIES.md` (what it does, why it is allowed, what we wrote around it). No library may do a whole module for us (OAuth and 2FA flows are written by hand).
- Keep code simple and readable: students must explain it and modify it live at the evaluation.

## Commands
`make env` (create `.env`) · `make` (build + start) · `make dev` · `make test` (unit + integration) · `make check` (everything except E2E) · `make e2e` · `make logs` · `make db` · `make fclean`.

## Parallel work (subagents)
- Each subagent works in its own git worktree on branch `feat/<task-id>-<name>`.
- In a worktree, set `COMPOSE_PROJECT_NAME=jotia_<task-id>` and a unique `HTTPS_PORT`, and use your own test database. Never stop or remove containers that belong to another project name.
- A subagent runs `make test` (unit + integration) and the lint/type checks for its area; the full stack and E2E are run by the integrator only.
- A subagent only edits files of its feature plus the shared files the task names. Shared files (`schema.prisma`, `shared/`, translation files, router) get **small, additive** changes only; the integrator resolves conflicts.
- When done, a subagent commits on its branch with clear messages and reports: what was built, files touched, tests added, anything not done.

## Integrator (lead session) loop
1. Read `PROGRESS.md`, find the next wave in `docs/PLAN.md`.
2. Start at most **2 subagents in parallel** (Sonnet model), each with: the task row from PLAN.md, the design sections it needs, the definition of done, and the files it owns.
3. When a subagent reports, review its branch against the design docs, merge it into `main`, run `make check`, fix anything red before starting the next wave.
4. Update `PROGRESS.md` (task status, decisions taken, problems) and commit.
5. At each checkpoint in PLAN.md: run `make` + `make e2e`, save screenshots to `docs/screenshots/`, tag `checkpoint-N`.
6. Never wait for a human. If a task fails three times, revert it, mark it "blocked" with the reason in `PROGRESS.md`, and continue by priority (P0 > P1 > P2 > P3).

## Definition of done (every feature)
See `docs/design/04-final-decisions.md` §7: code per design, the 5 kinds of tests, en/fr/ar, logical CSS, no console errors, a `docs/BUILD_GUIDE.md` section (template `docs/templates/build-guide-section.md`), an explanation doc in `docs/learn/<part>/` (template `docs/templates/explanation.md`; Part 2 = full style from `docs/learn/STYLE.md`), defense-kit entries in `docs/defense/` (template `docs/templates/defense.md`), `LIBRARIES.md` updated, `make check` green after merge.

## Commits
Clear conventional messages: `feat(listings): add photo upload endpoint`, `fix(chat): ...`, `test(...)`, `docs(...)`. Small, meaningful commits — they show the build order the students will follow.
