# TIMBA

A portfolio project: a queer-focused web app with online games (Argentine Truco, chess, co-op sudoku and a
draw-and-guess game) and room chat. No money, no betting, no accounts. The UI is in Rioplatense Spanish.

It is also an example of building software with AI agents: behaviour is specified in `docs/`, rules for
agents are in `AGENTS.md`, and `docs/ai-log.md` records what the agents got wrong.

## Status
| Done | Not built yet |
|---|---|
| Quality gates and CI; static lobby; rules page; security headers | Rooms, chat, moderation and all four games |

The lobby buttons and the entry form do nothing yet. Phases are listed in `docs/plan.md`.

## Stack
Astro (static), React for the room app only, TypeScript, one Cloudflare Worker with Durable Objects, all on
the Cloudflare free plan.

## Run it
Needs the Node version in `.nvmrc`.

```sh
nvm use
npm ci
npm run build && npx wrangler dev    # the site as deployed, on http://localhost:8787
```

For hot reload, run `npx wrangler dev` and `npm run dev` side by side. Vite proxies `/api` to Wrangler.

## Check it
```sh
npm run typecheck
npm run lint
npm test                      # unit, Gherkin, contract and room tests
npm run build
npm run budget                # JavaScript size limits
npx playwright install chromium   # once
npm run e2e                   # needs a build
npm run smoke -- <url>        # after a deploy
```

Changes reach `main` through pull requests with a green CI run.

## Operations
First deployed on 2026-12-03 to a `*.workers.dev` address (lobby and rules page). Deploys are manual.

- **Room expiry:** a room is deleted 30 minutes after it is created if nobody joins, or 30 minutes after the
  last player disconnects. The server accepts joins; the website has no screens for it yet.
- **Secret:** `IP_SALT`, a long random value. Set it once with `npx wrangler secret put IP_SALT`; for local
  development put `IP_SALT=<any value>` in `.dev.vars` (ignored by git). Without it no room can be created.
- **Creation limit:** 10 rooms per 10 minutes per IP address. People behind the same address share it. Only a
  salted hash of the address is used, and its record is deleted after the 10 minutes.
- **Deploy:** `npm run build`, then `npx wrangler deploy`, then `npm run smoke -- <url>`. Deploy only
  from an up-to-date `main`.
- **Roll back:** `npx wrangler rollback`, or deploy the previous commit again.
- **Quotas (free plan):** the figures are in `docs/architecture.md` and must be re-verified before launch.
  When a daily limit is reached, calls fail until it resets at 00:00 UTC. For Durable Object limits, creating
  and looking up a room answer 503 `quota`, recognised by an undocumented error message
  (`docs/adr/0018-quota.md`); anything already inside a room just fails. Over the Worker request limit,
  Cloudflare answers instead of the site's code.

## Moderation and its gaps (planned for rooms)
The server lets the host mute, kick and lock the room; the website has no screens for it yet, nor the planned
option to hide a person on your own screen. There are no accounts, so **a kicked or muted person can come back
unmarked with a new session**. Locking the room is the way to stop that. A locked room unlocks if everyone in it
has been gone for over a minute. There is no central moderation team.
