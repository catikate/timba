# 0010: Which origins the API accepts

Date: 2026-12-04. Status: accepted (owner decision).

## Context
The specs require an `Origin` check on room creation and WebSocket upgrades and name an `ALLOWED_ORIGINS`
variable, but did not give the rule.

## Decision
Accept the request's own origin, plus any origin listed (comma-separated) in `ALLOWED_ORIGINS`.
A missing or different `Origin` gets 403 `forbidden_origin`.

## Consequences
The live site needs no configuration. Local development through the Astro proxy needs its origin listed.
Non-browser clients, including the smoke script, must send an `Origin`. The check stops other websites from
using the API through a visitor's browser; it does not stop scripts, which can forge the header.

## How to reverse
Remove the own-origin rule in `worker/origin.ts` and set `ALLOWED_ORIGINS` for every environment.
