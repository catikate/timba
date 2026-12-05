# 0019: Dummy game rules and the flow of a match

Date: 2026-12-05. Status: accepted.

## Context
Phase 2 needs a placeholder game, and no spec said how it is played. The protocol lists the messages of a match
without saying who is dealt in, what a returning player receives or how a rematch is announced. The game specs
let an opponent claim the match after 60 s, while ADR 0014 removes a dropped player at 60 s.

## Decision
Owner decisions:
- Players take turns adding 1 or 2; reaching 10 wins. Each has a secret number that only they see.
- During a truco or chess match, a player gone for 60 s keeps their seat until the opponent claims or they
  return. This amends ADR 0014. Sudoku and garabato remove them and play on.
- A host kicking a seated truco or chess player mid-match ends it with no winner.

The last two are not built yet: they belong to the change about leaving during a match.

Agent defaults, to confirm:
- `start` deals in seated players who are connected.
- The first seat starts, also in a rematch (chess will swap colours with its own module).
- A move past 10 is illegal. A spectator's action gets `illegal_action`, not `not_your_turn`.
- A rematch waits while a seated player is disconnected. Nothing retries it by itself: if that player is then
  removed, someone has to ask again.
- Action ids are 1 to 64 characters. Actions refused by the rules count toward the 20 per 5 s limit.
- The contract's `onTimer` and `onLeave` are added when something uses them.

## Consequences
Until the next change, a player who is removed in the middle of a match stays in it: if the turn is theirs,
the match cannot end and the room cannot go back to waiting. Each action writes two rows.

## How to reverse
Rules are in `worker/games/dummy.ts`; the flow is `start`, `action`, `rematch` and `backToRoom` in
`worker/room.ts`.
