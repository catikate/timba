# 0014: Joining, dropped connections and defaults

Date: 2026-12-04. Status: accepted; the 60 s removal is amended by `0019-dummy-rules.md` for running matches.

## Context
The specs hold a seat for 60 s during a game but say nothing about the waiting room, set no deadline for a
connection that never joins, and give no default truco target.

## Decision
Owner decisions:
- A dropped player keeps their seat for 60 s in any phase, then is removed.
- A connection that has not joined within 10 s is closed.
- A new truco room is 2 players, 15 points.

Agent defaults, to confirm:
- The idle close uses the standard code 1008, so a slow client reconnects.
- `hostKey` works once; afterwards the player's own token must identify them (reconnect task).
- Empty means no joined player is connected; connections that never join do not postpone expiry.
- A refused alias or pronouns answer `bad_message` and the connection stays open.

## Consequences
Until the reconnect task, someone who returns joins as a new player. Until the handover task, a room whose host
is gone has no host. Joining and dropping repeatedly is not rate limited and costs storage writes.

## How to reverse
The durations are constants in `worker/room.ts`.
