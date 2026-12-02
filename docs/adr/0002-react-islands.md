# 0002: React islands instead of Preact

Date: 2026-12-02. Status: accepted (decision 15 in `plan.md`). Not installed until phase 1.

## Context
The room is an interactive app inside an otherwise static site.

## Decision
Use React islands through `@astrojs/react`.

## Consequences
More standard than Preact but a larger bundle, so the room budget is 140 KB gzipped.
Open question for phase 1: the lobby budget is 15 KB gzipped and `frontend.md` asks for a lobby island.
React with its DOM renderer is expected to exceed that; measure and decide before building the lobby form.

## How to reverse
Switch the integration to Preact with its React compatibility layer and rerun `npm run budget`.
