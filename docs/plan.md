# Plan

Each phase ends with tests green, docs updated and a demo for approval.

| # | Phase | Tasks | Done when |
|---|---|---|---|
| 0 | Harness | repo, npm scripts for every gate, CI, empty test projects (unit, Gherkin, contract, room, e2e), bundle budget, smoke script, `CLAUDE.md` importing `AGENTS.md`, first ADRs | CI green on an empty app; `npm run` lists every command in `AGENTS.md` |
| 1 | Base | Astro, React, Wrangler, tokens, fonts, static lobby and /reglas, README, headers, first deploy and smoke test | lobby matches `design/lobby.html`, runs locally |
| 2 | Rooms | create/lookup, limiter, join, presence, chat, moderation, lock, reconnect, timers, expiry, waiting, status and phone screens | two browsers chat; kick, lock, reconnect, expiry tested |
| 3 | Sudoku | generator, module, UI, result, rematch | co-op game completes |
| 4 | Chess | module, board, original SVG pieces | every end reason tested |
| 5 | Garabato | strokes, canvas, turns, scoring, words | 3 browsers finish a match; word never leaks |
| 6 | Truco 1 vs 1 | N-seat engine; rules and tests first, then module, original SVG deck, UI | 2-player cases in `games/truco.md` pass; no hidden cards in traffic |
| 7 | Truco 2 vs 2 | seat picker, 4-seat table, partnership rules, signals | 4 browsers finish a match; signals reach only the partner |
| 8 | Polish | accessibility, contrast, budgets, smoke tests, deploy | checklist below |

Phase 2 includes a tiny dummy game so start, result and rematch can be tested before real games.

## Tests
Strategy and tools are in `engineering.md`. In short:
- Gherkin scenarios in `docs/games/*.feature` written before the engine; fast-check properties; bot simulations in Node.
- Contract tests for `openapi.yaml`.
- Vitest for `shared/rules` and game modules, with seeded `Ctx`.
- Room tests in the Workers runtime (check Cloudflare's current Vitest integration), including alarm and reload.
- Playwright: two contexts create, join, chat and play a short game.
- Post-deploy smoke script against the live URL.

## Launch checklist
Keyboard pass; 360 px pass; reduced motion; AA contrast; CSP; Origin check; limits re-verified;
word list absent from `dist/`; no explicit content; README explains limits and moderation gaps.

## Decisions taken by default (confirm or change)
1. Truco: 1 vs 1 or 2 vs 2, no flor, target 15 or 30 (2 and 4 players confirmed by the owner, with signal buttons).
2. Falta envido = what the leader needs to reach the target (not "wins the match en malas").
3. At most two "envido" in a chain.
4. Going to the mazo in trick 1 without envido gives no extra point.
5. Chess without clocks; draws apply automatically.
6. Sudoku shows duplicates only, never correctness; 3 hints.
7. Garabato: 80 s turns, 2 rounds.
8. Rooms expire after 30 min empty; 12 connections per room.
9. The rules checkbox also confirms "Tengo 18 años o más", given the tone of the copy.
10. Truco is called only on your turn with 2 players, at any moment with 4.
11. With 4 players, any seat that has not played yet may open envido; the first answer from a team counts.
12. A folded player is out of the hand: no calls, answers or envido.
13. If a player is gone for 60 s, the other team may claim the match.
14. The nine signals in `games/truco.md`; opponents cannot intercept them.
15. React islands instead of Preact (more standard, larger bundle; budget raised to 140 KB for the room).
    React is only in the room app; the lobby uses plain TypeScript and keeps its 15 KB budget.
16. No AWS, NestJS or Next.js: the project stays on the Cloudflare free plan with a static Astro frontend.
17. Every phase appends to `ai-log.md` and ends with a short retrospective.

## Later, not in v1
Truco with 3 players (gallo) or 6, flor, chess clocks, shared sudoku cursors, sound, English UI.
