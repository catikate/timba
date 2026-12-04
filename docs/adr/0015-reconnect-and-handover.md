# 0015: Returning players and host handover

Date: 2026-12-04. Status: accepted.

## Context
The specs name a "longest-connected player" without defining it, say nothing about a room with nobody to hand
the role to, and do not say whether a held player counts toward the 12 connections.

## Decision
Owner decisions:
- The role passes to the connected player who joined the room first, so a short drop does not cost their place.
- With nobody connected, the next to join or return becomes host, once the creator has used the host key.
- The limit stays at 12 live connections. A held player returning to a full room gets 4002.

Agent defaults, to confirm:
- A returning player keeps the stored alias, pronouns and token; the token is not rotated.
- A host who leaves on purpose hands the role over at once.
- A token the room does not know (for example after the 60 s) joins as a new player.

## Consequences
Whoever holds a token can take over that player's connection. If the creator leaves and comes back they are a
guest. In a full room someone can lose their place during a short drop.

## How to reverse
Successor and orphan rules are in `remove` and `join` in `worker/room.ts`.
