# 0001: Static Astro frontend with a Worker and Durable Objects

Date: 2026-12-02. Status: accepted.

## Context
The project must run on the Cloudflare free plan on `*.workers.dev`. Rooms need live, server-authoritative state.

## Decision
Astro builds static files served by Workers Static Assets. Only `/api/*` runs Worker code. Each room is one
Durable Object with SQLite storage. No AWS, NestJS, Next.js, D1, KV or R2.

## Consequences
Pages cost no Worker CPU. There is no server rendering, so the room code travels in the URL hash. Free plan
limits (see `architecture.md`) cap how much can be played per day.

## How to reverse
`shared/rules` has no platform APIs, so the engine can move to another host. The room and router layers
would be rewritten.
