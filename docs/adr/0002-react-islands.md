# 0002: React islands instead of Preact

Date: 2026-12-02. Status: accepted (decision 15 in `plan.md`). Not installed until phase 1.

## Context
The room is an interactive app inside an otherwise static site.

## Decision
Use React islands through `@astrojs/react`.

## Consequences
More standard than Preact but a larger bundle, so the room budget is 140 KB gzipped.
The lobby does not use React (`0005-lobby-without-react.md`).

## How to reverse
Switch the integration to Preact with its React compatibility layer and rerun `npm run budget`.
