# 0005: The lobby uses plain TypeScript, React is only for the room

Date: 2026-12-03. Status: accepted (owner decision). Narrows 0002.

## Context
The lobby budget is 15 KB gzipped. React with its DOM renderer does not fit in it.

## Decision
Create and join on the lobby are plain TypeScript. React islands are used only for the room app.

## Consequences
The lobby form handles its own DOM state. Validation schemas imported by that script count against the
15 KB, so check the size when it is written (phase 2).

## How to reverse
Raise the lobby budget in `frontend.md` and `scripts/budget.ts`, then write the form as an island.
