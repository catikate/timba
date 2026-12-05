# Dummy game (placeholder)

Stands in for all four games until their modules exist (`../adr/0011-dummy-game.md`), to exercise start, turns,
hidden state, result and rematch. Rules: `../adr/0019-dummy-rules.md`.

- Seats are those of the game it stands in for: truco 2 or 4, chess 2, sudoku 1-4, garabato 3-8.
- State: `{players, count, turn, secrets, winner}`. `players` is in seat order and the first one starts.
- Action: `{add: 1 | 2}`, only on your turn. Going past 10 is `illegal_action`.
- Whoever reaches 10 wins: result `reason: "target"`, `scores` 1 for the winner and 0 for the others.
- Each player is given a random six digit `secret` that has no effect. Only its owner may receive it.
- View: `{count, target: 10, players, turn, winner, secret}`; `secret` is null for spectators.
- Leaving (also by claim): standing in for truco or chess, the other side wins, partners sitting opposite.
  Standing in for sudoku or garabato, the player is taken out and the others go on; the turn passes if it was
  theirs. The view shows the position; who won is in the result.
- `rev` is required while it stands in for truco or chess, as it will be for them.
