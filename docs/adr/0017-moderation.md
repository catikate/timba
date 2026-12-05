# 0017: Mute, kick and lock

Date: 2026-12-05. Status: accepted.

## Context
The specs give the host mute, kick and lock, and say that kick rejects the token. They do not say whether a
locked room takes back a dropped player, how long a mute lasts, what happens when the role would pass to a muted
player, which actions the chat announces, or what becomes of a locked room that empties.

## Decision
Owner decisions:
- A locked room takes back players it still holds (the 60 s) and refuses everyone else with 4002.
- A mute stays with the token after leaving or removal.
- The host role skips muted players. If only muted players are connected, one takes it and is unmuted.
- Only kick posts a system line: "Sacaron a X de la sala".
- The lock clears when the last player is removed.

Agent defaults, to confirm:
- Whoever becomes host is unmuted, by any route (including arriving in an empty room).
- A muted token is reused when its owner rejoins as a new player; other departed tokens are replaced as before.
- Moderating yourself or someone not in the room gets `bad_message`.
- `settings` outside the waiting room gets `illegal_action`; mute and kick work in any phase.
- A muted player's messages count toward the rate limit, so persisting leads to 4008.
- Kick leaves the person's earlier chat lines in the history.

## Consequences
Marks are by token, so a fresh session escapes both mute and kick. A mute holds only if the client keeps its
token after leaving: the room screens must not discard it. Someone who has the link can enter a room that
unlocked itself, and becomes host if they arrive first. `moderate` and `settings` have no rate limit.
The `players.kicked` column is gone; no deployed room had it.

## How to reverse
The rules are in `join`, `settings`, `moderate`, `makeHost` and `remove` in `worker/room.ts`; the kick copy is in
`src/i18n/es-AR.ts`.
