# 0006: No chat on the lobby in v1

Date: 2026-12-03. Status: accepted (owner decision).

## Context
`design/lobby.html` had a sample chat block. No spec defines a global chat: chat belongs to a room.

## Decision
The lobby has no chat. The block was removed from the mockup, with a comment in its place.

## Consequences
The entry coupon takes the full width of its row. A global chat would need its own moderation design.

## How to reverse
Specify a global chat in `docs/` first (protocol, limits, moderation), then restore the block.
