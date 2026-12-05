# 0018: Recognising a free-plan limit

Date: 2026-12-05. Status: accepted, not confirmed against a real limit.

## Context
The specs ask for 503 `quota` when a daily limit is reached. Cloudflare says that operations over a free-plan
limit "fail with an error" but documents no message, property or code for it (Durable Objects pricing, error
handling and troubleshooting pages, read on 2026-12-05). Users report messages beginning "Exceeded allowed";
those reports were seen only as search summaries.

## Decision
Owner decisions:
- A Durable Object error whose message contains "Exceeded allowed" is a quota. Any other error fails as before.
- This covers creating a room and looking one up, not the WebSocket or messages inside a room.

## Consequences
If the real wording differs, players get a generic failure instead of "Por hoy cerramos". The tests use the
reported wording, so they cannot show that it is right. Someone connecting to or inside a room during a limit
sees a dropped or silent connection. The Worker's own daily request limit never reaches our code.

## How to reverse
The check is `orQuota` in `worker/index.ts`. When a limit is first hit, compare the logged error with it.
