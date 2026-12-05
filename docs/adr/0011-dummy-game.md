# 0011: The dummy game stands in for the four games

Date: 2026-12-04. Status: accepted (owner decision). Implemented; rules in `0019-dummy-rules.md`.

## Context
Phase 2 needs a game to test start, result and rematch, and the protocol only knows the four real games.

## Decision
Each of truco, chess, sudoku and garabato runs the dummy module until its real module is built.

## Consequences
The protocol does not change. A deploy before phase 6 would show placeholder games.

## How to reverse
Add a test-only game type to the protocol and enable it outside production.
