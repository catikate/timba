# Truco argentino (1 vs 1 and 2 vs 2, no flor)

Sources: core rules and partnership play https://pagat.com/put/truco_ar.html ; signal list
https://www.sitioandino.com.ar/lifestyle/guia-definitiva-del-truco-argentino-reglamento-senas-universales-y-las-particularidades-mendoza-n5724727
House choices are listed in `docs/plan.md`.

Build the engine for N seats and two teams from the start. Ship 2 players first, then 4 (see `docs/plan.md`).
Three players ("gallo") and six players are out of scope.

## Cards
40 cards. Ids are number + suit: e espada, b basto, c copa, o oro. Strength, strongest first (same line ties):
1. 1e
2. 1b
3. 7e
4. 7o
5. 3e 3b 3c 3o
6. 2e 2b 2c 2o
7. 1c 1o
8. 12e 12b 12c 12o
9. 11e 11b 11c 11o
10. 10e 10b 10c 10o
11. 7b 7c
12. 6e 6b 6c 6o
13. 5e 5b 5c 5o
14. 4e 4b 4c 4o

## Seats and teams
- Setting `players`: 2 (default) or 4. Setting `target`: 15 or 30.
- Seats are 0..players-1. `team(seat) = seat % 2`, so partners sit opposite each other.
- Play goes to seat + 1 (modulo players). The UI places that seat on the right (anticlockwise).
- The match starts only with exactly `players` seated. Seat choice: `seat` message, see `docs/protocol.md`.
- "Active" seat = a seat that has not gone to the mazo in this hand.

## Match and hand
- With target 30, show "malas" (0-14) and "buenas" (15-30).
- First dealer random, then rotate to seat + 1. `mano` is dealer + 1 and leads trick 1. Shuffle on the server.
- 3 cards each, up to 3 tricks. A trick ends when every active seat has played.
- The match ends the moment a team reaches the target, even mid-hand.

## Tricks
- Compare the strongest card of each team. The higher team wins; equal strength is a tie (parda).
- If both partners hold the winning strength, their team wins and the one who played it first leads next.
- The player who won leads the next trick. After a tie, the same player leads again.
- If the leader has gone to the mazo, the next active seat leads.

## Hand resolution (A and B are teams; use as test fixtures)
| trick 1 | trick 2 | trick 3 | hand winner |
|---|---|---|---|
| A | A | not played | A |
| A | tie | not played | A |
| B | B | not played | B |
| B | tie | not played | B |
| tie | A | not played | A |
| tie | B | not played | B |
| A | B | A | A |
| A | B | B | B |
| A | B | tie | A |
| B | A | A | A |
| B | A | B | B |
| B | A | tie | B |
| tie | tie | A | A |
| tie | tie | B | B |
| tie | tie | tie | mano's team |

## State
```ts
type Seat = 0|1|2|3;  type Team = 0|1;
type TrucoState = {
  players: 2|4; target: 15|30; score: [number, number];   // score per team
  dealer: Seat; handNo: number;
  dealt: Card[][];                 // original 3 per seat, used for envido
  hands: Card[][];
  folded: boolean[];
  tricks: { leader: Seat; plays: {seat: Seat; card: Card}[]; winner?: Team|"tie" }[];
  turn: Seat;
  truco: { level: 0|1|2|3; holder: Team|null; pending?: {level: 1|2|3; by: Seat} };
  envido: { calls: ("E"|"R"|"F")[]; pendingBy?: Seat; done: boolean;
            result?: {winner: Team; points: number; shown: {seat: Seat; value: number|null}[]} };
  phase: "playing"|"handOver"|"matchOver";
}
```
## Actions
`play {card}`, `call {truco|retruco|vale4|envido|realEnvido|faltaEnvido}`, `answer {quiero|noQuiero}`, `fold` (al mazo).
Signals are not game actions (see below).

Implement `legalActions(state, seat)`. The view carries its result and the UI shows only those buttons.
Who acts:
- A call is pending: any active seat of the other team may answer. The first valid answer wins;
  a later one is rejected as `stale`. Nobody plays cards meanwhile.
- Otherwise: `turn` plays. Who may call is defined below.

### play
No call pending, own turn, active, card in hand.

### Truco
- Calls: `truco` at level 0; `retruco` at level 1 or `vale4` at level 2 only for the `holder` team. Nothing pending.
- When: with 2 players, on your own turn. With 4 players, any active seat at any moment of the hand.
- Answer: quiero, noQuiero, or raise (which accepts the pending level and asks for the next one).
- quiero: level = pending level, holder = answering team. `turn` does not change.
- noQuiero: the calling team gets 1 (truco), 2 (retruco) or 3 (vale cuatro). Hand ends.
- A hand won on tricks is worth 1, 2, 3 or 4 for level 0 to 3.

### Envido
- Only in trick 1, once per hand, never after truco was accepted. You cannot open it after playing your first card.
- When: with 2 players, on your turn or in answer to a pending truco. With 4 players, any active seat that has
  not played yet, at any moment of trick 1, while no call is pending; while a truco
  is pending only the answering team may open it.
- "El envido está primero": a pending truco stays pending and is answered after the envido.
- Answer: quiero, noQuiero, or a legal raise by the other team: envido (at most 2, not after real or falta),
  real envido (once, not after falta), falta envido (once; then only quiero or noQuiero).
  With 4 players the answering team may answer even if its members already played their first card.

| calls | points if accepted | points to the last caller's team if refused |
|---|---|---|
| envido | 2 | 1 |
| real envido | 3 | 1 |
| falta envido | falta | 1 |
| envido, envido | 4 | 2 |
| envido, real envido | 5 | 2 |
| envido, falta envido | falta | 2 |
| real envido, falta envido | falta | 3 |
| envido, envido, real envido | 7 | 4 |
| envido, envido, falta envido | falta | 4 |
| envido, real envido, falta envido | falta | 5 |
| envido, envido, real envido, falta envido | falta | 7 |

- `falta` = target minus the leading team's score.
- Value: two cards of one suit = 20 + both (10, 11, 12 count 0); with three of a suit use the best two;
  otherwise the highest card.
- Winner: the highest value among active seats; ties go to the earliest seat in order from mano.
- Declaring (automatic): go through active seats in order from mano. A value is shown if it is strictly higher
  than every value shown before. Otherwise show "son buenas" if the best so far belongs to the other team,
  and nothing if it belongs to the partner.
- Points are added at once. At the end of the hand, reveal the winner's scoring cards.

| hand | envido |
|---|---|
| 7e 6e 1b | 33 |
| 12o 11o 4c | 20 |
| 5c 10c 7o | 25 |
| 7b 6b 5b | 33 |
| 12e 11b 10o | 0 |
| 4e 6o 3b | 6 |

| values in order from mano (teams A B A B) | shown | winner |
|---|---|---|
| 27 25 33 30 | 27, son buenas, 33, son buenas | A |
| 27 27 20 5 | 27, son buenas, nothing, son buenas | A |
| 20 31 25 31 | 20, 31, son buenas, nothing | B |

### fold (al mazo)
- Allowed on your own turn, or while your team is answering a truco call. Not while an envido is pending.
- A folded seat is out of the hand: it plays no more cards, makes no calls or answers and does not count for envido.
- The hand ends when both seats of a team (the only seat, with 2 players) have folded. The other team gets the
  refused value if a truco is pending, otherwise the current hand value.

## Signals (4 players only)
| id | seña | meaning |
|---|---|---|
| cejas | levantar las cejas | 1 de espada |
| guino | guiñar un ojo | 1 de basto |
| boca_der | boca a la derecha | 7 de espada |
| boca_izq | boca a la izquierda | 7 de oro |
| labio | morderse el labio | un 3 |
| beso | tirar un beso | un 2 |
| boca_abierta | abrir la boca | 1 de copa u oro |
| ojos_cerrados | cerrar los ojos | nada |
| nariz | fruncir la nariz | tantos para el envido |

- Buttons visible to seated players during a hand. Any signal may be sent, true or false: the server does not
  check it against the hand.
- Delivered only to the partner. Opponents and spectators receive nothing, so it cannot be intercepted.
- Not stored, not logged, not replayed on reconnect. Does not change `rev` and does not broadcast `state`
  (either would leak that a signal happened or make pending actions stale).
- Limit: 3 per 5 s. The partner sees it for 3 s; it is also announced through `aria-live`.
- Use original artwork or text for the buttons.

## Disconnect and leave
Seat held 60 s. Then any connected player of the other team may claim the match.
Leaving on purpose forfeits the match for the team.

## After the hand
`handOver` lasts 4 s (timer `nextHand`), then deal again.

## View per player
Own cards, card count of every other seat (partner included), tricks, score, whose action, pending call,
folded seats, legal actions, last announcements. Never another seat's unplayed cards (except the envido reveal)
and never the deck. Spectators see no hands. `result.winnerIds` holds every player of the winning team.

## Tests
Every row of the tables above, every legal and illegal call by state for 2 and 4 players, partners tying and
opponents tying, folding one and both partners, two answers to the same call, match end mid-hand, a check that no
serialized view contains hidden cards, and a check that signals reach only the partner.
