# Launching the jotia build (for aachata)

## 0. Check your laptop (2 minutes)
Run these; each must print a version:
```
git --version
docker --version && docker compose version
node --version      # 22 or 24
npm --version
make --version
tmux -V             # if missing: brew install tmux  /  sudo apt install tmux
claude --version
```
Docker Desktop (or the Docker service) must be **running**. Keep the laptop **plugged in**.

## 1. Put the kit in place
```
cd ~                       # or wherever you keep projects
unzip jotia-launch-kit.zip # creates the folder jotia/
cd jotia
git init -b main
git add -A
git commit -m "docs: design documents and build plan"
```

## 2. Keep the laptop awake all night
- **macOS:** open a separate terminal and run `caffeinate -dimsu` (leave it running).
- **Linux:** run `systemd-inhibit --what=idle:sleep:handle-lid-switch sleep infinity` in a separate terminal.
- Also disable automatic sleep in the system settings while plugged in.

## 3. Start Claude Code inside tmux
```
tmux new -s jotia
cd ~/jotia
claude
```
- Check the bottom of the screen shows **auto mode**. If not, press `Shift+Tab` until it does.
- Optional: `/model` and pick **Sonnet** for the lead too if you want the Pro limits to last longer (subagents already use Sonnet via `.claude/settings.json`).

## 4. Paste the kickoff prompt (section 6 below) and wait for its first answer
It should summarize the plan and start Phase 0.

## 5. Set the goal (section 7 below), then detach
- Type the `/goal ...` line.
- Detach from tmux: press `Ctrl+b`, then `d`. Claude keeps working.

## In the morning (or any time)
```
tmux attach -t jotia
```
- If you see **"Automatic continue stopped after repeated usage-limit hits"** or the goal is paused: type `continue` (or set the `/goal` again). Claude Code continues automatically after a usage limit resets, but only 3 times in a row; after that it needs you.
- Read `PROGRESS.md` to see what is done, blocked, and what needs a human.
- To check progress without disturbing it: open another terminal, `cd ~/jotia && git log --oneline | head -30`.

## Things only the team can do (any time)
- Register the 42 app (intra → Settings → API → Register a new app), redirect URI `https://localhost:8443/api/auth/42/callback`, then run `make env` once and paste the UID and SECRET into `.env`.
- Take ~30 photos of real used objects (no faces, nothing personal) and put them in `infra/demo/photos/`.
- Proofread Arabic and French texts (`frontend/src/i18n/`, legal pages).
- Look at `docs/screenshots/` after checkpoint 0/1.

## 6. Kickoff prompt (copy everything between the lines)
---
You are the **integrator** (lead session) building jotia, the reference ft_transcendence of our team. I am not available: work fully autonomously and never wait for me or ask me questions.

1. Read `CLAUDE.md`, then `docs/design/04-final-decisions.md`, `01-product-design.md`, `02-technical-design.md`, `03-design-details.md`, then `docs/PLAN.md` and `PROGRESS.md`.
2. Follow `docs/PLAN.md` in order. Build Phase 0 (T00–T07) yourself, sequentially, committing after each task. Before T01, check the current stable versions of the Docker images and main libraries and pin them.
3. From Phase 1 on, run each wave with **at most 2 subagents in parallel**, each in its own git worktree (`isolation: worktree`) on branch `feat/<id>-<name>`, using the Sonnet model. Give each subagent: its task row, the design sections it needs, the definition of done, the files it owns, and the worktree rules from `CLAUDE.md` (own `COMPOSE_PROJECT_NAME`, own `HTTPS_PORT`, own test DB).
4. After each subagent finishes: review the branch against the design, merge into `main`, run `make check`, fix anything red, update `PROGRESS.md`, commit. Do the checkpoints exactly as `docs/PLAN.md` says.
5. When something is unspecified, take the simplest choice consistent with the design and log it in `PROGRESS.md` → "Decisions taken". If a task fails 3 times, revert it, mark it blocked with the reason, and continue by priority.
6. Never push, never touch remotes, never print `.env`.

Start now with a 5-line summary of the plan, then begin T00.
---

## 7. Goal (type this line in Claude Code after its first answer)
```
/goal Every task in docs/PLAN.md is marked done in PROGRESS.md (P3 tasks may instead be marked dropped with a reason), the latest `make check` run shown in this conversation exits 0 on main, and `make e2e` passed at the last checkpoint. Or stop after 600 turns.
```
