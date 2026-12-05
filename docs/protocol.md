# Protocol (v1)

## HTTP
| Method | Path | Body | Response |
|---|---|---|---|
| POST | `/api/rooms` | `{game}` | 201 `{code, hostKey}`; 429; 503 `quota` or `unavailable` |
| GET | `/api/rooms/:code` | | 200 `{game, phase, players, max, locked}`; 404; 503 `quota` |
| GET | `/api/rooms/:code/ws` | upgrade | WebSocket |

## Envelope
`{ "v": 1, "t": "<type>", "d": { } }`. Keepalive is the plain strings `ping` / `pong`.

## Client to server
| t | d | Notes |
|---|---|---|
| join | `{alias, pronouns?, token?, hostKey?}` | must be first, within 10 s of connecting; a refused alias or pronouns get `bad_message` |
| chat | `{text}` | 1-300 characters after cleaning; any joined player; in garabato also the guess |
| settings | `{...game settings, locked?}` | host, in waiting |
| seat | `{seat: number \| null}` | waiting only; take a free seat or `null` to stand up |
| signal | `{s}` | truco with 4 players, seated, during a hand; ids in `games/truco.md` |
| start | `{}` | host |
| action | `{id, rev?, a}` | `id` 1-64 characters, echoed as `actionId` in its error; `a` is game specific; `rev` required for truco and chess |
| draw | `{ops}` | garabato drawer only; has its own rate limit |
| rematch | `{}` | all seated players must send it |
| backToRoom | `{}` | host |
| claim | `{}` | opponent gone for 60 s |
| moderate | `{playerId, op: "mute" \| "unmute" \| "kick"}` | host |
| leave | `{}` | |
Personal "hide this person" is client-side only and sends nothing.

## Server to client
| t | d |
|---|---|
| welcome | `{playerId, token, room, players, chat, game?}` |
| room | `{phase, settings, locked, hostId}` |
| players | `[{id, alias, pronouns, role, seat, connected, muted}]` |
| chat | `{seq, playerId, alias, text, ts, kind: "user" \| "system"}` |
| state | `{rev, view}` per recipient |
| event | `{name, data}` for announcements |
| signal | `{from, s}` sent to the partner only |
| draw | `{ops}` relay; `{snapshot}` on join |
| result | `{winnerIds, reason, scores}` |
| error | `{code, actionId?}` |

`role` in `players` is `"host"` or `"guest"`; a spectator is anyone with `seat: null`. `hostKey` works once.
A connection that drops keeps its player and seat, with `connected: false`, for 60 s; `leave` removes them at
once (`adr/0014-joining.md`). The exception is a player of a running truco or chess match, who stays until the
match ends (`adr/0019-dummy-rules.md`).

A `join` with the `token` of a player still in the room resumes that player: same id, seat, name and token (the
alias and pronouns sent are validated, then ignored), and any older connection of theirs closes with 4003. Any
other token joins as a new player. Returning to a full room is refused with 4002 like any other connection
(`adr/0015-reconnect-and-handover.md`).

`rev` increases on every state change, also from one match to the next. Clients ignore older revisions.

`start` (host, waiting) deals in the seated players who are connected. After each change every joined
connection gets its own `state`; after the last one also `room` and `result`. `welcome.game` is `{rev, view}`
while a match is playing or finished, and a `result` follows the `welcome` of a finished room. `rematch` (a
seated player, after a result) is announced as `event {name: "rematch", data: {playerIds}}` with those who have
asked; the next match starts when every seated player has asked and is connected. `backToRoom` (host, after a
result) returns to waiting. A message that does not fit the phase gets `illegal_action`; a spectator's action
too (`adr/0019-dummy-rules.md`).

`claim` is accepted from a player of a running truco or chess match once someone on the other side has been
gone for 60 s; otherwise `illegal_action`. Besides the dummy's own `target`, `result.reason` is `abandonment`
(a leave, a claim, or nobody left to play) or `cancelled` (the host kicked a truco or chess player mid-match);
a match nobody wins has empty `winnerIds` and `scores`.

Joining takes the first free seat. Lowering `players` turns the extra seats into spectators.
Truco settings: `{players: 2|4, target: 15|30}`. `start` with empty seats returns `not_enough_players`.

`moderate` and `settings` from anyone but the host get `not_host`. `settings` outside the waiting room gets
`illegal_action`; until the game tasks it carries only `locked`. `moderate` naming the sender or a player who is
not in the room gets `bad_message`. A muted player's `chat` gets `muted`; mute lasts for as long as their token
does, even after they leave. `kick` removes the player at once and closes their connections with 4000, as does
any later `join` with their token. A locked room closes a `join` with 4002 unless its token belongs to a player
still in the room; the lock clears when the last player is removed (`adr/0017-moderation.md`).

`chat` goes to everyone in the room, the sender included. `welcome.chat` holds the last 50 lines, oldest first.
`seq` increases with each line. A `system` line is written by the room when someone arrives, is removed or is
kicked; its `playerId` and `alias` are that person's. Text is cleaned before it is stored; empty or over 300
characters gets `bad_message`. Over the limit gets `rate_limited`; the 20th refusal within a minute closes with
4008 (`adr/0016-chat.md`).

## Error codes
`bad_message, seat_taken, not_joined, rate_limited, not_host, not_your_turn, illegal_action, stale, not_enough_players, muted, quota`

## Close codes
| Code | Meaning | Reconnect? |
|---|---|---|
| 4000 | kicked | no |
| 4001 | room not found | no |
| 4002 | room full or locked | no |
| 4003 | opened in another tab | no |
| 4004 | protocol version | reload page |
| 4008 | rate limit abuse | no |
| 4009 | room expired | no |
| 1008 | no `join` within 10 s | yes, as for network |
| other | network | yes: 1, 2, 4, 8, 15 s with jitter; ping every 30 s |
Unknown rooms are accepted and then closed with 4001, since browsers cannot read a failed upgrade status.
