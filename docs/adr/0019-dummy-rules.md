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
- A match with no player left to finish it ends with no winner: the last sudoku or garabato player removed, or
  every truco or chess player gone for 60 s.

Agent defaults, to confirm:
- `start` deals in seated players who are connected.
- The first seat starts, also in a rematch (chess will swap colours with its own module).
- A move past 10 is illegal. A spectator's action gets `illegal_action`, not `not_your_turn`.
- A rematch waits while a seated player is disconnected. Nothing retries it by itself: if that player is then
  removed, someone has to ask again.
- Action ids are 1 to 64 characters. Actions refused by the rules count toward the 20 per 5 s limit.
- The contract's `onTimer` is added when something uses it.
- A host who stays seated after dropping still hands the role over at 60 s.
- When a match ends, players whose 60 s are over are removed, with the usual chat line.
- A sudoku or garabato player who is kicked is taken out and the match goes on, even garabato below 3.
- Nothing tells clients that a claim has become possible.

## Consequences
Both chess players losing their connection for a minute ends the match. A claim button needs the client to time
the opponent's absence, or a new announcement. Each action writes two rows.

## How to reverse
Rules are in `worker/games/dummy.ts`; the flow is `start`, `action`, `rematch` and `backToRoom` in
`worker/room.ts`, and leaving is `holdExpired`, `withdraw` and `claim`.
