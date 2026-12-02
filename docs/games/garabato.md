# Garabato (draw and guess, 3-8)

## Flow
`choosing (15 s) -> drawing (80 s) -> reveal (5 s) -> next drawer`
- Settings: rounds 2 (default) or 3. Each player draws once per round, in join order.
- Drawer picks 1 of 3 words; on timeout take the first. No word repeats in a match.
- Turn ends on timeout or when every guesser has guessed. Reveal shows the word to everyone.
- Late joiners guess at once and enter the drawing order next round. Fewer than 3 players ends the match.
- Drawer gone for 15 s: skip the turn.

## Actions
`choose {index}` and `pass` (drawer only; `pass` ends the turn). Strokes use the `draw` message, not `action`.

## Scoring
Guesser: 50 + floor(100 * secondsLeft / 80). Drawer: 25 per correct guesser. Highest total wins; ties are shared.

## Guessing and chat
- Normalize: lowercase, strip accents but keep ñ, collapse spaces, trim punctuation.
- A message containing the word as a whole word counts as a guess and is never relayed; post a system line instead.
- One edit away: tell only the sender "¡Casi!".
- During drawing the drawer cannot chat. Messages from those who already guessed go only to them and the drawer.

## Strokes
- Logical canvas 1000 x 750, integer coordinates. Palette index and size 0 or 1.
- Ops: `begin {id, color, size, x, y}`, `points {id, xy[]}`, `end {id}`, `undo`, `clear`. Drawer only.
- Send point batches every 80 ms. Relay at once; persist one row per finished stroke.
- Limits: 2000 points per stroke, 500 strokes per turn. Join or reconnect gets a snapshot.

## State and view
`{order, drawerIdx, round, phase, word, options, guessed: {playerId: points}, scores, endsAt}`
Only the drawer receives `options` and `word` before reveal; others get the letter count and spaces.

## Words
`worker/games/words.es.ts`: about 300 drawable nouns in Rioplatense Spanish. No slurs, nothing explicit.
Add a build check that the list is absent from `dist/`.
