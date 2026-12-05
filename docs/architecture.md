# Architecture

## Shape
```
Browser ── static files (free, unlimited) ──> Workers Static Assets  (Astro build in dist/)
   │
   ├── /api/*  ──> Worker (stateless router) ──> Room Durable Object (one per room, SQLite)
   │                                        └──> Limiter Durable Object (room-creation limit)
   └── WebSocket /api/rooms/:code/ws  ────────> Room
```
- Astro in **static** output. No SSR and no Cloudflare adapter: pages cost no Worker CPU.
- "Stateless" means the Worker keeps nothing. Live room state is in the Room object and is deleted afterwards.
- No D1, KV, R2 or external services.

## Dependencies
astro, react, react-dom, @astrojs/react, chess.js, zod, @fontsource packages for the fonts in `frontend.md`.
Client state: a small store read with React `useSyncExternalStore`; no state library.
Dev: typescript, wrangler, vitest, fast-check, @amiceli/vitest-cucumber (Gherkin), @cloudflare/vitest-plugin
(Workers runtime tests), @playwright/test, eslint, typescript-eslint, eslint-plugin-astro, @astrojs/check,
@eslint/js, @types/node, @types/react, @types/react-dom, tsx (Node scripts). Versions: `adr/0003-toolchain-versions.md`.
Process and quality gates: see `engineering.md` and `AGENTS.md`.

## Layout
```
worker/index.ts          router: /api/*
worker/room.ts           Room: sockets, membership, chat, timers, dispatch
worker/limiter.ts
worker/games/{truco,chess,sudoku,garabato}.ts   server modules
worker/games/words.es.ts                        must never reach the client bundle
shared/protocol.ts       types + zod schemas
shared/rules/            pure functions, no platform APIs
src/pages, src/components, src/styles, src/i18n
public/_headers          CSP and security headers for static files
scripts/                 bundle budget and smoke check
tests/{unit,gherkin,contract,room}, e2e/
```

## wrangler.jsonc
```jsonc
{
  "name": "timba",
  "main": "worker/index.ts",
  "compatibility_date": "<date of first deploy>",
  "assets": { "directory": "./dist", "binding": "ASSETS",
              "run_worker_first": ["/api/*"], "not_found_handling": "404-page" },
  "durable_objects": { "bindings": [
    { "name": "ROOMS", "class_name": "Room" },
    { "name": "LIMITER", "class_name": "Limiter" } ] },
  "migrations": [ { "tag": "v1", "new_sqlite_classes": ["Room", "Limiter"] } ]
}
```
Dev: `astro dev` plus `wrangler dev`; proxy `/api` (with `ws: true`) from Vite to Wrangler.
Secret: `IP_SALT`. Variable: `ALLOWED_ORIGINS`.

## Game module contract
```ts
interface GameModule<S, A, V, Cfg> {
  seats(cfg: Cfg): { min: number; max: number };   // truco: min = max = cfg.players
  action: ZodType<A>;                              // checks `a` as it arrives
  init(players: PlayerId[], cfg: Cfg, ctx: Ctx): S;
  apply(s: S, by: PlayerId, a: A, ctx: Ctx): Outcome<S> | { error: ErrorCode };
  onTimer(s: S, name: string, ctx: Ctx): Outcome<S>;
  onLeave(s: S, who: PlayerId, ctx: Ctx): Outcome<S>;
  viewFor(s: S, viewer: PlayerId | null): V;      // null = spectator
}
type Ctx = { now(): number; random(): number };    // injected; crypto-based in production
type Outcome<S> = { state: S; timers?: TimerOp[]; events?: GameEvent[]; finished?: Result };
```

## Room lifecycle
`waiting -> playing -> finished -> (rematch) playing | (back) waiting`
- Created by `POST /api/rooms`; returns `code` and a one-time `hostKey`.
- Capacity: 12 connections; one that has not joined within 10 s is closed. Truco starts at 2 players, 15 points.
- A dropped connection keeps its player and seat for 60 s, in any phase; a player of a running truco or chess
  match keeps them until it ends.
- Players per game: truco 2 or 4 (room setting, all seats filled to start), chess 2, sudoku 1-4,
  garabato 3-8. Others spectate.
- Host starts the game, edits settings, locks the room, mutes and kicks. A locked room still takes back the
  players it holds, and unlocks when it has none. The host is never muted (`adr/0017-moderation.md`).
- Host disconnected for 60 s, or leaving: the role passes to the connected player who joined first. If nobody is
  connected, the next to join or return takes it (`adr/0015-reconnect-and-handover.md`). A muted player takes
  the role only if nobody unmuted is connected.
- Disconnect during a game: seat held 60 s. Then in truco and chess the opposing side may claim the match;
  garabato skips the turn; sudoku continues. Leaving on purpose forfeits truco and chess. Kicking a truco or
  chess player mid-match leaves no winner, as does having every player of a match gone
  (`adr/0019-dummy-rules.md`).
- Until its real module exists, each game runs the phase 2 dummy module (`adr/0011-dummy-game.md`).
- Expiry: 30 min with no sockets (or 30 min after creation if nobody joins): `deleteAlarm()` then `deleteAll()`.

## Storage (SQLite in the Room)
- `meta(key, value)`: game, phase, settings, locked, hostId, rev
- `players(id, token_hash, alias, pronouns, role, seat, joined_at, left_at)`
- `sanctions(token_hash, kind)`: `mute` or `kick`; outlives the player entry
- `game(id=1, state_json)`
- `chat(seq, player_id, alias, text, ts, kind)`: keep last 50
- `strokes(seq, turn, data)`: garabato only, cleared each turn
- `timers(name, due_at)`
Create tables only in `init`. A lookup of an unknown code must write nothing.

## Timers
One alarm per object. Keep all deadlines in `timers`; set the alarm to the earliest; in `alarm()` run every due
entry and reschedule. Handlers must be idempotent. Never use setTimeout or setInterval for game time.

## Hibernation
Use `ctx.acceptWebSocket`, `serializeAttachment({playerId})` (keep it small) and
`setWebSocketAutoResponse` for ping/pong. Reload from storage in the constructor. Rate-limit counters may live in memory.

## Free plan budget (re-verify before launch)
| Limit | Value |
|---|---|
| Worker CPU per request | 10 ms |
| Durable Object CPU per request | 30 s default |
| DO requests / day | 100,000 (incoming WS messages count 20:1) |
| DO duration / day | 13,000 GB-s (about 28 h of awake object time at 128 MB) |
| Rows written / read per day | 100,000 / 5,000,000 |
| Storage | 5 GB |
Heavy work (sudoku generation) runs inside the Room, never in the Worker. Exceeding limits makes calls fail.
Creating and looking up a room then answer 503 `quota` (`adr/0018-quota.md`). Over the Worker's own daily
request limit our code does not run, so it cannot answer.

## Safety and privacy
- Codes: 6 chars from `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`, crypto random, retry on collision.
- Check `Origin` on POST and upgrade: the site's own origin or one listed in `ALLOWED_ORIGINS`
  (`adr/0010-origin-check.md`). Validate every message and HTTP body with zod. Max 8 KB.
- Alias 1-20 chars, pronouns 0-20: NFC, trimmed, no control, zero-width or bidi characters; duplicates get a suffix.
  The zero-width joiner is allowed only between two emoji (`adr/0012-emoji-in-names.md`). Length counts an
  emoji as one character; a repeated alias becomes "Ro 2" (`adr/0013-name-length-and-duplicates.md`).
- Chat text: NFC; line breaks become spaces; invisible characters are removed except those an emoji needs;
  at most 10 code points per character; 1-300 characters, an emoji counting as one (`adr/0016-chat.md`).
- Per socket: chat 5 per 5 s, 10 in garabato (300 chars), actions 20 per 5 s, stroke messages 20 per s,
  truco signals 3 per 5 s.
- Room creation: 10 per 10 min per SHA-256(IP + IP_SALT), in the Limiter; delete its data by alarm.
  Only valid requests count. Without `IP_SALT`, creation answers 503 `unavailable`.
- Tokens and the host key: random 128 bit, store only the hash. Kick rejects the token. A kicked person can still return with a
  fresh session, so the host can also lock the room. State this limit in the README.
- Render user text as text only. CSP and security headers via `public/_headers`. Never log message content.
