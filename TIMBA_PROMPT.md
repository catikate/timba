# TIMBA: build brief for a coding agent

TIMBA is a portfolio project: a queer-focused web app with four online games and room chat.

## Read first, in this order
0. `AGENTS.md`             rules, loop, gates, when to stop and ask (you must follow it)
1. `docs/architecture.md`  platform, rooms, persistence, limits, safety
2. `docs/protocol.md`      HTTP and WebSocket contract
3. `docs/games/*.md`       rules and state machines
4. `docs/frontend.md`      routes, screens, components, accessibility
5. `docs/plan.md`          phases, tasks, tests, open decisions
5b. `docs/engineering.md`  spec-driven and test-first workflow, review checklist, CI
5c. `docs/openapi.yaml`    REST contract; `docs/ai-log.md` is the work log you fill in
6. `design/*.html`         visual reference

If documents conflict: `docs/` wins over `design/`. Tell me about the conflict.

## How to work
- First reply: a short plan for phase 0 and your questions. Wait for approval.
- Work test-first, in small tasks, following the loop in `AGENTS.md`. Log each task in `docs/ai-log.md`.
- One phase at a time, starting at phase 0. After each: run checks, summarize, stop.
- Check current official docs before installing anything; APIs change.
- Ask before deploying or adding a dependency not listed in `docs/architecture.md`.
- Keep `docs/` in sync with the code. Create `CLAUDE.md` (it only imports `AGENTS.md`) in phase 0 and `README.md` in phase 1.

## Product constraints
- Games: Argentine Truco (1 vs 1 and 2 vs 2 with signals, no flor), Chess, Sudoku (co-op), Garabato (draw and guess). Plus room chat.
- UI copy in Rioplatense Spanish (voseo). Code, comments and docs in English.
- No money, no betting, no accounts. Alias plus optional pronouns.
- Hosting: Cloudflare **free** plan, `*.workers.dev`, no custom domain.
- No explicit imagery or explicit sexual text. No real brands or scanned magazine material.
