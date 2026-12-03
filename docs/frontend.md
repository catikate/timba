# Frontend

## Routes (all static)
| Path | Content |
|---|---|
| `/` | lobby; a small plain TypeScript script for create and join (no React), no chat |
| `/sala#CODE` | room app, `<RoomApp client:only="react" />` |
| `/reglas` | house rules and how to play each game |
| `/404` | not found |
The code lives in the URL hash so one static page serves every room.

## Flows
- Create: pick a game -> `POST /api/rooms` -> keep `hostKey` in sessionStorage -> `/sala#CODE`.
- Join: type code or open link -> `GET /api/rooms/:code` -> entry form (alias, pronouns, rules checkbox) -> connect.
- Alias and pronouns in localStorage; token and hostKey in sessionStorage, per room.

## Components
```
layouts/Base.astro
components/lobby/  Logo, GameCard, MiniAd, EntryCoupon, Starburst, Footer
components/room/   RoomApp, RoomHeader, EntryForm, WaitingRoom, PlayerList, HostControls,
                   Chat, Announcer, ResultOverlay, StatusScreen, ConnectionBanner, MobileTabs
components/games/truco/     Table, Seat, Card, CardBack, CallBar, SignalBar, SignalToast, Score
components/room/SeatPicker  used by truco with 4 players
components/games/chess/     Board, Piece, Promotion, MoveList, DrawPrompt
components/games/sudoku/    Grid, NumberPad, Toolbar
components/games/garabato/  Canvas, Tools, WordPicker, WordMask, Scoreboard, Timer
lib/ socket.ts, store.ts, storage.ts
```

Lobby hierarchy: GameCards are the only large, colourful blocks with a button. MiniAds are decorative classified ads, not links: one dense strip of narrow columns with 1px rules, 15px text, no buttons, visibly smaller than the games. See `design/lobby.html`.

## Client state
Signals store: `connection, me, room, players, chat, view, rev, result`.
Connection: `idle -> connecting -> joining -> joined -> reconnecting -> closed(reason)`.
The client holds no game rules beyond display helpers: it renders the server view and sends intents.
Disable a control while its action is pending; on `error`, restore it and show the message.

## Screens
| Screen | When | Mockup |
|---|---|---|
| Entry form | no token for this room | `entrada.html` |
| Waiting room | phase waiting | `sala-espera.html` (shows truco with 4) |
| Game | phase playing | `truco / truco4 / ajedrez / sudoku / garabato / garabato-dibuja.html` |
| Help panel | "¿CÓMO SE JUEGA?" in a room | `ayuda.html` |
| Rules page | `/reglas` | `reglas.html` |
| Result overlay | phase finished | `final.html` |
| Status screens | close codes, quota, 404 | `estados.html` |
| Phone layout | below 900 px | `movil.html`, `movil4.html` |

Spectators use the game screen with controls removed and a "MIRANDO" tag.

## In-game guidance
No forced tutorial. Instead:
- A status line saying what to do now ("¡TE TOCA!", "TE TOCA CONTESTAR EL ENVIDO", "ESCRIBÍ TU RESPUESTA EN EL CHAT").
- Only legal actions are shown; blocked controls look disabled and the status line says why.
- Signal buttons carry their meaning, so nothing has to be memorised.
- "¿CÓMO SE JUEGA?" opens a per-game help panel (`HelpPanel`) without leaving the room, with a link to `/reglas`.
  Closing it returns to the table; the socket stays open. On phones it is the "?" button.
- Help content lives in `src/i18n/es-AR.ts` and is shared with `/reglas`.

## Layout
- 900 px and up: table and chat side by side (about 3 : 1). Below: tabs "MESA | CHAT (unread)". The chat is titled "CHAT" on every screen.
- Boards: `min(100%, 70vh)` squares. Canvas keeps 4:3. No horizontal scroll at 360 px.
- Targets 44 px or more. Sudoku and chess cells are about 40 px at 360 px: allow edge-to-edge boards there.

## Truco with 4 players
- Waiting room: setting "DE A 2 / DE A 4" and a seat picker grouped as "PAREJA 1" and "PAREJA 2".
- Table: you at the bottom, partner on top, opponents left and right; next seat in turn order is on the right.
- Other seats show alias, card backs, and an "AL MAZO" tag when folded. Show whose turn it is with text too.
- "SEÑAS" button opens the nine signals; the partner gets a short toast. Hidden with 2 players and for spectators.
- Below 900 px, opponents and partner collapse to compact seat chips so your hand and call bar stay full size.
- Mockups: `truco4.html` (signal panel open, one signal received) and `movil4.html`.

## Design tokens
paper #e9e5da, card #fbf8ef, ink #111, red #d3121f, yellow #ffe500, blue #1668c9, pink #f25c9c,
purple #8a1c7c, lilac #c77ad6, night #140f1c, orange #f0a35a.
Fonts (self-hosted): Anton, Archivo Narrow, Racing Sans One, Rubik Distressed, Playfair Display 900,
Orbitron 900, Knewave. Load a game's font only in its room.
Verify AA contrast for every text and background pair and adjust shades where needed (`e2e/quality.spec.ts`).
Adjusted from the mockups so far: lobby footer text is card on purple (ink fails AA); input placeholders are #595959.

## Motion
Card deal and call announcements. No shine or sweep overlay on the lobby. All off with `prefers-reduced-motion`.

## Accessibility
- `aria-live="polite"` for turn changes, calls and results.
- Cards are buttons named like "Siete de oro". Boards are ARIA grids with arrow-key navigation;
  digits and Backspace work in sudoku; Enter selects and moves in chess.
- Dialogs trap focus and close with Escape.
- Drawing needs a pointer. Keyboard users can guess, and can pass their drawing turn.
- Never signal state by color alone.

## Copy (es-AR, all in `src/i18n/es-AR.ts`)
| Case | Title | Text | Button |
|---|---|---|---|
| 4001 | Esa sala no existe | Revisá el código. | IR AL LOBBY |
| 4002 | No hay lugar | La sala está llena o cerrada. | ARMAR OTRA |
| 4000 | Te sacaron | Te expulsaron de la sala. | IR AL LOBBY |
| 4003 | Abriste otra pestaña | La partida sigue allá. | USAR ESTA |
| 4004 | Hay una versión nueva | Recargá la página. | RECARGAR |
| 4008 | Demasiados mensajes | Esperá un rato antes de volver. | IR AL LOBBY |
| 4009 | La sala venció | Estuvo vacía demasiado tiempo. | ARMAR OTRA |
| reconnect | Reconectando… | Aguantá, no te vayas. | |
| quota | Por hoy cerramos | Volvé mañana. | IR AL LOBBY |
Host label is "ANFITRIONX". "VOLVER A LA SALA" shows only to the host.

## Budgets
Lobby JavaScript under 15 KB gzipped, room under 140 KB (React included). `npm run budget` fails the build above these.
It counts every script a page can reach (inline, islands, static and dynamic imports); 1 KB = 1024 bytes. Lighthouse 90+ on the lobby.
