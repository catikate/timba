# 0007: The "Travos campeones" ad stays

Date: 2026-12-03. Status: accepted (owner decision).

## Context
An agent flagged that "travo" can read as a slur depending on who says it, against the "cero odio" rule.
"Travas campeonas" and "Chongos campeones" were the alternatives.

## Decision
Keep the headline "Travos campeones" as in `design/lobby.html`.

## Consequences
Some visitors may read it as offensive. It is public in the repository and, once deployed, on the lobby.

## How to reverse
Change the string in `src/i18n/es-AR.ts` and in `design/lobby.html`.
