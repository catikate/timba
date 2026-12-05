// One Durable Object per room (docs/architecture.md, "Room lifecycle", "Storage", "Timers", "Hibernation").
import { DurableObject } from "cloudflare:workers";
import { cleanChat } from "../shared/chat.ts";
import { cleanAlias, cleanPronouns, uniqueAlias } from "../shared/names.ts";
import {
  type ChatLine,
  type ClientMessage,
  type Game,
  type Player,
  PROTOCOL_VERSION,
  type RoomState,
  roomState,
  type RoomSummary,
  roomSummary,
  type ServerMessage,
} from "../shared/protocol.ts";
import { chat as copy } from "../src/i18n/es-AR.ts";
import { randomToken, sha256Hex } from "./codes.ts";
import { dummy, type DummyState } from "./games/dummy.ts";
import { type Ctx, decidedByLeaving, type Outcome, type Result, seatLimits, type Settings } from "./games/types.ts";
import { parseMessage } from "./messages.ts";
import { RateLimit } from "./rate.ts";
import { refuse } from "./refuse.ts";

const CAPACITY = 12;
const EXPIRY_MS = 30 * 60 * 1000;
const JOIN_MS = 10 * 1000;
const HOLD_MS = 60 * 1000;
const CHAT_KEPT = 50;
const ACTION_LIMIT = 20;

const gameCtx: Ctx = {
  now: () => Date.now(),
  random: () => (crypto.getRandomValues(new Uint32Array(1))[0] ?? 0) / 2 ** 32,
};

// Kept on each socket so that identities survive hibernation.
type Attachment = { socketId: string; playerId?: string };
// deserializeAttachment is untyped; only this class writes attachments.
const attachmentOf = (ws: WebSocket): Attachment => ws.deserializeAttachment() as Attachment;

type PlayerRow = {
  id: string;
  alias: string;
  pronouns: string;
  role: Player["role"];
  seat: number | null;
  muted: number;
};

type Join = Extract<ClientMessage, { t: "join" }>["d"];
type Moderate = Extract<ClientMessage, { t: "moderate" }>["d"];
type Action = Extract<ClientMessage, { t: "action" }>["d"];
type Limits = { chat?: RateLimit; action?: RateLimit };
// A mark on a token, which outlives the player entry (adr/0017-moderation.md).
type Sanction = "mute" | "kick";
type Outgoing = ServerMessage extends infer M ? (M extends ServerMessage ? Omit<M, "v"> : never) : never;

function send(ws: WebSocket, message: Outgoing): void {
  ws.send(JSON.stringify({ v: PROTOCOL_VERSION, ...message }));
}

export class Room extends DurableObject<Env> {
  // Message limits by socket. Losing them in hibernation only resets the count.
  private readonly limits = new Map<string, Limits>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }

  // Returns false if the code is taken. Tables are created here and nowhere else.
  async init(game: Game, hostKeyHash: string): Promise<boolean> {
    if (this.exists()) return false;
    const { sql } = this.ctx.storage;
    sql.exec("CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)");
    const settings = JSON.stringify(game === "truco" ? { players: 2, target: 15 } : {});
    const meta = { game, phase: "waiting", locked: "0", hostId: "", settings, rev: "0", hostKeyHash };
    for (const [key, value] of Object.entries(meta)) this.setMeta(key, value);
    sql.exec(`CREATE TABLE players (
      id TEXT PRIMARY KEY, token_hash TEXT NOT NULL, alias TEXT NOT NULL, pronouns TEXT NOT NULL,
      role TEXT NOT NULL, seat INTEGER, joined_at INTEGER NOT NULL, left_at INTEGER)`);
    sql.exec("CREATE TABLE sanctions (token_hash TEXT NOT NULL, kind TEXT NOT NULL, PRIMARY KEY (token_hash, kind))");
    sql.exec(`CREATE TABLE chat (
      seq INTEGER PRIMARY KEY, player_id TEXT NOT NULL, alias TEXT NOT NULL, text TEXT NOT NULL,
      ts INTEGER NOT NULL, kind TEXT NOT NULL)`);
    sql.exec("CREATE TABLE game (id INTEGER PRIMARY KEY CHECK (id = 1), state_json TEXT NOT NULL)");
    // Every deadline lives in `timers`; the single alarm is set to the earliest.
    sql.exec("CREATE TABLE timers (name TEXT PRIMARY KEY, due_at INTEGER NOT NULL)");
    this.setTimer("expiry", EXPIRY_MS);
    await this.scheduleAlarm();
    return true;
  }

  // Read only: looking up an unknown code must write nothing.
  summary(): RoomSummary | null {
    if (!this.exists()) return null;
    const meta = this.meta();
    return roomSummary.parse({
      game: meta.get("game"),
      phase: meta.get("phase"),
      players: this.players().filter((player) => player.connected).length,
      max: CAPACITY,
      locked: meta.get("locked") === "1",
    });
  }

  // WebSocket upgrade; the Worker has already checked the Origin.
  override async fetch(): Promise<Response> {
    if (!this.exists()) return refuse(4001);
    if (this.openSockets().length >= CAPACITY) return refuse(4002);

    const { 0: client, 1: server } = new WebSocketPair();
    const socketId = randomToken();
    this.ctx.acceptWebSocket(server, [socketId]);
    server.serializeAttachment({ socketId } satisfies Attachment);
    this.setTimer(`join:${socketId}`, JOIN_MS);
    await this.scheduleAlarm();
    return new Response(null, { status: 101, webSocket: client });
  }

  override async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    // A socket the room has closed (replaced, left) may still deliver messages; they cannot be answered.
    if (!this.exists() || ws.readyState !== WebSocket.OPEN) return;
    const message = parseMessage(raw);
    if (message === "bad_version") return ws.close(4004);
    if (message === "bad_message") return send(ws, { t: "error", d: { code: "bad_message" } });
    if (message.t === "join") return this.join(ws, message.d);
    if (!attachmentOf(ws).playerId) return send(ws, { t: "error", d: { code: "not_joined" } });
    switch (message.t) {
      case "chat":
        return this.chat(ws, message.d.text);
      case "settings":
        return this.settings(ws, message.d.locked);
      case "moderate":
        return this.moderate(ws, message.d);
      case "start":
        return this.start(ws);
      case "action":
        return this.action(ws, message.d);
      case "rematch":
        return this.rematch(ws);
      case "backToRoom":
        return this.backToRoom(ws);
      case "claim":
        return this.claim(ws);
      case "leave":
        return this.leave(ws);
    }
  }

  override async webSocketClose(ws: WebSocket): Promise<void> {
    // Answer the closing handshake, or the client waits and reports an abnormal closure. Closing a socket
    // that the room already closed does nothing.
    ws.close(1000);
    await this.dropped(ws);
  }

  override async webSocketError(ws: WebSocket): Promise<void> {
    await this.dropped(ws);
  }

  // Runs every due timer. Safe to run early, twice, or after the room is gone.
  override async alarm(): Promise<void> {
    if (!this.exists()) return;
    const { sql } = this.ctx.storage;
    const due = sql
      .exec<{ name: string }>("SELECT name FROM timers WHERE due_at <= ?", Date.now())
      .toArray()
      .map((row) => row.name);

    if (due.includes("expiry")) {
      for (const ws of this.openSockets()) ws.close(4009);
      await this.ctx.storage.deleteAlarm();
      await this.ctx.storage.deleteAll();
      return;
    }
    for (const name of due) {
      this.clearTimer(name);
      const [kind, id = ""] = name.split(":");
      if (kind === "join") {
        for (const ws of this.ctx.getWebSockets(id)) if (!attachmentOf(ws).playerId) ws.close(1008);
      } else if (kind === "leave" && !this.players().some((player) => player.id === id && player.connected)) {
        this.holdExpired(id);
      }
    }
    await this.scheduleAlarm();
  }

  private async join(ws: WebSocket, data: Join): Promise<void> {
    const alias = cleanAlias(data.alias);
    const pronouns = cleanPronouns(data.pronouns ?? "");
    if (alias === null || pronouns === null) return send(ws, { t: "error", d: { code: "bad_message" } });

    const returningHash = data.token ? await sha256Hex(data.token) : null;
    const freshToken = randomToken();
    const freshHash = await sha256Hex(freshToken);
    const offeredHostHash = data.hostKey ? await sha256Hex(data.hostKey) : null;

    // No await from here to the last write: other messages are handled while hashing, so check again.
    if (!this.exists() || ws.readyState !== WebSocket.OPEN) return;
    const { socketId, playerId: joined } = attachmentOf(ws);
    if (joined) return send(ws, { t: "error", d: { code: "bad_message" } });

    if (returningHash !== null && this.sanctioned(returningHash, "kick")) return this.turnAway(ws, 4000);
    const known = returningHash === null ? undefined : this.playerByToken(returningHash);
    // A locked room only takes back the players it still holds.
    if (!known && this.meta().get("locked") === "1") return this.turnAway(ws, 4002);
    // A muted token is kept, or leaving and joining again would lift the mute.
    const keptHash = known || (returningHash !== null && this.sanctioned(returningHash, "mute")) ? returningHash : null;
    // A returning player keeps the stored name and seat.
    const playerId = known ?? this.addPlayer(alias, pronouns, keptHash ?? freshHash);
    const token = keptHash && data.token ? data.token : freshToken;
    if (known) this.takeOver(known);

    const meta = this.meta();
    const claimsKey = offeredHostHash !== null && offeredHostHash === meta.get("hostKeyHash");
    // Once the creator has had the role, a room without a host gives it to whoever arrives.
    const orphaned = !meta.has("hostKeyHash") && !meta.get("hostId");
    const becomesHost = claimsKey || orphaned;
    if (becomesHost) {
      this.makeHost(playerId);
      // The host key works once.
      this.ctx.storage.sql.exec("DELETE FROM meta WHERE key = 'hostKeyHash'");
    }
    ws.serializeAttachment({ socketId, playerId } satisfies Attachment);
    this.clearTimer(`join:${socketId}`);
    this.clearTimer("expiry");

    const room = this.state();
    const players = this.players();
    const me = players.find((player) => player.id === playerId);
    // The newcomer reads their own arrival in the history.
    if (!known && me) this.say("system", playerId, me.alias, copy.arrived(me.alias), ws);
    const game = this.viewFor(playerId);
    send(ws, { t: "welcome", d: { playerId, token, room, players, chat: this.history(), ...(game && { game }) } });
    if (room.phase === "finished") send(ws, { t: "result", d: this.result() });
    if (becomesHost) this.broadcast({ t: "room", d: room }, ws);
    this.broadcast({ t: "players", d: players }, ws);
    await this.scheduleAlarm();
  }

  private async chat(ws: WebSocket, raw: string): Promise<void> {
    const { playerId } = attachmentOf(ws);
    const verdict = this.count(ws, "chat", this.meta().get("game") === "garabato" ? 10 : 5);
    if (verdict !== "ok") return this.tooMany(ws, verdict);
    const text = cleanChat(raw);
    if (text === null) return send(ws, { t: "error", d: { code: "bad_message" } });
    const author = this.players().find((player) => player.id === playerId);
    if (author?.muted) return send(ws, { t: "error", d: { code: "muted" } });
    if (author) this.say("user", author.id, author.alias, text);
  }

  private count(ws: WebSocket, kind: keyof Limits, max: number): ReturnType<RateLimit["take"]> {
    const { socketId } = attachmentOf(ws);
    const limits = this.limits.get(socketId) ?? {};
    this.limits.set(socketId, limits);
    return (limits[kind] ??= new RateLimit(max)).take(Date.now());
  }

  private async tooMany(ws: WebSocket, verdict: "refused" | "abuse", actionId?: string): Promise<void> {
    if (verdict === "refused") return send(ws, { t: "error", d: { code: "rate_limited", actionId } });
    ws.close(4008);
    // Do not wait for the other end to answer: it may never do so.
    await this.dropped(ws);
  }

  private start(ws: WebSocket): void {
    const meta = this.meta();
    if (meta.get("hostId") !== attachmentOf(ws).playerId) return send(ws, { t: "error", d: { code: "not_host" } });
    if (meta.get("phase") !== "waiting") return send(ws, { t: "error", d: { code: "illegal_action" } });
    if (!this.deal()) send(ws, { t: "error", d: { code: "not_enough_players" } });
  }

  // Starts a match for the seated players who are connected. Returns false if they are too few.
  private deal(): boolean {
    const module = this.module();
    const settings = this.gameSettings();
    const players = this.players()
      .flatMap(({ id, seat, connected }) => (seat !== null && connected ? [{ id, seat }] : []))
      .sort((a, b) => a.seat - b.seat)
      .map(({ id }) => id);
    const { min, max } = module.seats(settings);
    if (players.length < min || players.length > max) return false;

    this.ctx.storage.sql.exec("DELETE FROM meta WHERE key IN ('result', 'rematch')");
    this.setMeta("phase", "playing");
    this.setMeta("match", JSON.stringify(players));
    this.save(module.init(players, settings, gameCtx));
    this.broadcast({ t: "room", d: this.state() });
    this.sendViews();
    return true;
  }

  private async action(ws: WebSocket, { id, rev, a }: Action): Promise<void> {
    const verdict = this.count(ws, "action", ACTION_LIMIT);
    if (verdict !== "ok") return this.tooMany(ws, verdict, id);
    const refused = (code: "bad_message" | "illegal_action" | "not_your_turn" | "stale") =>
      send(ws, { t: "error", d: { code, actionId: id } });

    const meta = this.meta();
    const state = this.gameState();
    if (meta.get("phase") !== "playing" || !state) return refused("illegal_action");
    const module = this.module();
    const parsed = module.action.safeParse(a);
    if (!parsed.success) return refused("bad_message");
    // Turn based games refuse a move made on an old position.
    if (meta.get("game") === "truco" || meta.get("game") === "chess") {
      if (rev === undefined) return refused("bad_message");
      if (rev !== Number(meta.get("rev"))) return refused("stale");
    }
    const outcome = module.apply(state, attachmentOf(ws).playerId ?? "", parsed.data, gameCtx);
    if ("error" in outcome) return refused(outcome.error);
    this.advance(outcome);
  }

  // Stores what a change did to the match and tells the room.
  private advance({ state, finished }: Outcome<DummyState>): void {
    this.save(state);
    if (finished) {
      this.setMeta("phase", "finished");
      this.setMeta("result", JSON.stringify(finished));
    }
    this.sendViews();
    if (finished) {
      this.broadcast({ t: "room", d: this.state() });
      this.broadcast({ t: "result", d: finished });
      // Seats that were kept only for the match are freed.
      for (const id of this.goneIds()) this.remove(id);
    }
  }

  // Ends the match without a winner.
  private abandon(reason: "abandonment" | "cancelled"): void {
    const state = this.gameState();
    if (state) this.advance({ state, finished: { winnerIds: [], reason, scores: {} } });
  }

  // The 60 s a dropped player is held are over.
  private holdExpired(playerId: string): void {
    if (!this.keepsSeat(playerId)) {
      this.remove(playerId);
      return this.withdraw(playerId);
    }
    if (this.meta().get("hostId") === playerId) {
      this.handOver();
      this.broadcast({ t: "players", d: this.players() });
    }
    // With every player of the match gone, nobody could claim it.
    const gone = this.goneIds();
    if (this.matchIds().every((id) => gone.has(id))) this.abandon("abandonment");
  }

  // A dropped player of a running truco or chess match stays until it ends (adr/0019-dummy-rules.md).
  private keepsSeat(playerId: string): boolean {
    return this.meta().get("phase") === "playing" && decidedByLeaving(this.game()) && this.matchIds().includes(playerId);
  }

  // Takes a player who has been removed from the room out of the match too.
  private withdraw(playerId: string, kicked = false): void {
    const state = this.gameState();
    if (this.meta().get("phase") !== "playing" || !state || !this.matchIds().includes(playerId)) return;
    // The host may be the opponent of whoever they kick, so that wins nothing.
    if (kicked && decidedByLeaving(this.game())) return this.abandon("cancelled");
    this.advance(this.module().onLeave(state, playerId, gameCtx));
  }

  private claim(ws: WebSocket): void {
    const match = this.matchIds();
    const mine = match.indexOf(attachmentOf(ws).playerId ?? "");
    const gone = this.goneIds();
    const rival = mine < 0 ? undefined : match.find((id, i) => i % 2 !== mine % 2 && gone.has(id));
    const state = this.gameState();
    if (!rival || !state || !this.keepsSeat(rival)) return send(ws, { t: "error", d: { code: "illegal_action" } });
    this.advance(this.module().onLeave(state, rival, gameCtx));
  }

  // The players dealt into the current match, in seat order.
  private matchIds(): string[] {
    // Written only by `deal`.
    return JSON.parse(this.meta().get("match") ?? "[]") as string[];
  }

  // Dropped players whose 60 s are over.
  private goneIds(): Set<string> {
    const rows = this.ctx.storage.sql.exec<{ id: string }>(
      `SELECT id FROM players WHERE left_at IS NOT NULL
        AND NOT EXISTS (SELECT 1 FROM timers WHERE name = 'leave:' || players.id)`,
    );
    return new Set(rows.toArray().map((row) => row.id));
  }

  // The next match starts once every seated player has asked for it.
  private rematch(ws: WebSocket): void {
    const meta = this.meta();
    const seated = this.players().filter((player) => player.seat !== null);
    const me = seated.find((player) => player.id === attachmentOf(ws).playerId);
    if (meta.get("phase") !== "finished" || !me) return send(ws, { t: "error", d: { code: "illegal_action" } });

    // Written only by this method.
    const asked = new Set(JSON.parse(meta.get("rematch") ?? "[]") as string[]).add(me.id);
    const playerIds = seated.filter((player) => asked.has(player.id)).map((player) => player.id);
    this.setMeta("rematch", JSON.stringify(playerIds));
    this.broadcast({ t: "event", d: { name: "rematch", data: { playerIds } } });
    const ready = seated.every((player) => player.connected && asked.has(player.id));
    if (ready && !this.deal()) send(ws, { t: "error", d: { code: "not_enough_players" } });
  }

  private backToRoom(ws: WebSocket): void {
    const meta = this.meta();
    if (meta.get("hostId") !== attachmentOf(ws).playerId) return send(ws, { t: "error", d: { code: "not_host" } });
    if (meta.get("phase") !== "finished") return send(ws, { t: "error", d: { code: "illegal_action" } });
    this.ctx.storage.sql.exec("DELETE FROM game");
    this.ctx.storage.sql.exec("DELETE FROM meta WHERE key IN ('result', 'rematch', 'match')");
    this.setMeta("phase", "waiting");
    this.broadcast({ t: "room", d: this.state() });
  }

  // Every game runs the dummy until its real module exists (adr/0011-dummy-game.md).
  private module() {
    return dummy(this.game());
  }

  private game(): Game {
    return this.meta().get("game") as Game; // written by init from a validated value
  }

  private gameSettings(): Settings {
    return JSON.parse(this.meta().get("settings") ?? "{}") as Settings;
  }

  private gameState(): DummyState | undefined {
    const row = this.ctx.storage.sql.exec<{ state_json: string }>("SELECT state_json FROM game").toArray()[0];
    // Written only by `save`.
    return row && (JSON.parse(row.state_json) as DummyState);
  }

  // Stores the state of the match and counts the change.
  private save(state: DummyState): void {
    this.ctx.storage.sql.exec("INSERT OR REPLACE INTO game (id, state_json) VALUES (1, ?)", JSON.stringify(state));
    this.setMeta("rev", String(Number(this.meta().get("rev")) + 1));
  }

  // What one player may see of the match, if there is one.
  private viewFor(playerId: string): { rev: number; view: unknown } | undefined {
    const state = this.gameState();
    return state && { rev: Number(this.meta().get("rev")), view: this.module().viewFor(state, playerId) };
  }

  // Views differ by player, so they are never broadcast.
  private sendViews(): void {
    for (const ws of this.openSockets()) {
      const { playerId } = attachmentOf(ws);
      const game = playerId === undefined ? undefined : this.viewFor(playerId);
      if (game) send(ws, { t: "state", d: game });
    }
  }

  private result(): Result {
    // Written only when a match finishes.
    return JSON.parse(this.meta().get("result") ?? "null") as Result;
  }

  private settings(ws: WebSocket, locked: boolean): void {
    const meta = this.meta();
    if (meta.get("hostId") !== attachmentOf(ws).playerId) return send(ws, { t: "error", d: { code: "not_host" } });
    if (meta.get("phase") !== "waiting") return send(ws, { t: "error", d: { code: "illegal_action" } });
    this.setMeta("locked", locked ? "1" : "0");
    this.broadcast({ t: "room", d: this.state() });
  }

  private async moderate(ws: WebSocket, { playerId, op }: Moderate): Promise<void> {
    const { playerId: by } = attachmentOf(ws);
    if (this.meta().get("hostId") !== by) return send(ws, { t: "error", d: { code: "not_host" } });
    const tokenHash = playerId === by ? undefined : this.tokenHashOf(playerId);
    if (tokenHash === undefined) return send(ws, { t: "error", d: { code: "bad_message" } });

    if (op === "kick") {
      this.sanction(tokenHash, "kick");
      this.disconnect(playerId, 4000);
      this.remove(playerId, undefined, copy.kicked);
      this.withdraw(playerId, true);
      return this.scheduleAlarm();
    }
    if (op === "mute") this.sanction(tokenHash, "mute");
    else this.unmute(tokenHash);
    this.broadcast({ t: "players", d: this.players() });
  }

  // Refuses a join: the socket was accepted before the room could know who was asking.
  private async turnAway(ws: WebSocket, code: 4000 | 4002): Promise<void> {
    this.clearTimer(`join:${attachmentOf(ws).socketId}`);
    ws.close(code);
    await this.scheduleAlarm();
  }

  // Closes every connection of a player. The player is forgotten first, so that closing is not a drop.
  private disconnect(playerId: string, code: 4000 | 4003): void {
    for (const ws of this.ctx.getWebSockets()) {
      const { socketId, playerId: owner } = attachmentOf(ws);
      if (owner !== playerId) continue;
      ws.serializeAttachment({ socketId } satisfies Attachment);
      this.limits.delete(socketId);
      if (ws.readyState === WebSocket.OPEN) ws.close(code);
    }
  }

  private sanction(tokenHash: string, kind: Sanction): void {
    this.ctx.storage.sql.exec("INSERT OR IGNORE INTO sanctions (token_hash, kind) VALUES (?, ?)", tokenHash, kind);
  }

  private sanctioned(tokenHash: string, kind: Sanction): boolean {
    const { sql } = this.ctx.storage;
    return sql.exec("SELECT 1 FROM sanctions WHERE token_hash = ? AND kind = ?", tokenHash, kind).toArray().length > 0;
  }

  private unmute(tokenHash: string): void {
    this.ctx.storage.sql.exec("DELETE FROM sanctions WHERE token_hash = ? AND kind = 'mute'", tokenHash);
  }

  private tokenHashOf(playerId: string): string | undefined {
    return this.ctx.storage.sql
      .exec<{ token_hash: string }>("SELECT token_hash FROM players WHERE id = ?", playerId)
      .toArray()[0]?.token_hash;
  }

  // Stores a line, drops the oldest ones and tells the room. Message text is never logged.
  private say(kind: ChatLine["kind"], playerId: string, alias: string, text: string, except?: WebSocket): void {
    const ts = Date.now();
    const { sql } = this.ctx.storage;
    const { seq } = sql
      .exec<{ seq: number }>(
        "INSERT INTO chat (player_id, alias, text, ts, kind) VALUES (?, ?, ?, ?, ?) RETURNING seq",
        playerId,
        alias,
        text,
        ts,
        kind,
      )
      .one();
    sql.exec("DELETE FROM chat WHERE seq <= ?", seq - CHAT_KEPT);
    this.broadcast({ t: "chat", d: { seq, playerId, alias, text, ts, kind } }, except);
  }

  private history(): ChatLine[] {
    return this.ctx.storage.sql
      .exec<ChatLine>("SELECT seq, player_id AS playerId, alias, text, ts, kind FROM chat ORDER BY seq")
      .toArray();
  }

  private playerByToken(tokenHash: string): string | undefined {
    return this.ctx.storage.sql.exec<{ id: string }>("SELECT id FROM players WHERE token_hash = ?", tokenHash).toArray()[0]
      ?.id;
  }

  // Takes the first free seat.
  private addPlayer(alias: string, pronouns: string, tokenHash: string): string {
    const meta = this.meta();
    const others = this.players();
    const game = meta.get("game") as Game; // written by init from a validated value
    const seats = seatLimits(game, this.gameSettings()).max;
    const seat = Array.from({ length: seats }, (_, i) => i).find((i) => others.every((other) => other.seat !== i));
    const playerId = randomToken();
    this.ctx.storage.sql.exec(
      "INSERT INTO players (id, token_hash, alias, pronouns, role, seat, joined_at) VALUES (?, ?, ?, ?, 'guest', ?, ?)",
      playerId,
      tokenHash,
      uniqueAlias(alias, others.map((other) => other.alias)),
      pronouns,
      seat ?? null,
      Date.now(),
    );
    return playerId;
  }

  // The player has a new connection: close any older one and cancel their removal.
  private takeOver(playerId: string): void {
    this.disconnect(playerId, 4003);
    this.ctx.storage.sql.exec("UPDATE players SET left_at = NULL WHERE id = ?", playerId);
    this.clearTimer(`leave:${playerId}`);
  }

  // The host is never muted: they could lift it themselves anyway.
  private makeHost(playerId: string): void {
    const tokenHash = this.tokenHashOf(playerId);
    if (tokenHash !== undefined) this.unmute(tokenHash);
    this.ctx.storage.sql.exec("UPDATE players SET role = 'host' WHERE id = ?", playerId);
    this.setMeta("hostId", playerId);
  }

  // Leaving on purpose removes the player at once.
  private async leave(ws: WebSocket): Promise<void> {
    const { socketId, playerId = "" } = attachmentOf(ws);
    ws.serializeAttachment({ socketId } satisfies Attachment);
    this.limits.delete(socketId);
    ws.close(1000);
    this.remove(playerId, ws);
    this.withdraw(playerId);
    this.expireIfEmpty(ws);
    await this.scheduleAlarm();
  }

  // A lost connection keeps the player and the seat for a while.
  private async dropped(ws: WebSocket): Promise<void> {
    if (!this.exists()) return;
    const { socketId, playerId } = attachmentOf(ws);
    // Handled once: a socket the room closed itself also reports its closing later.
    ws.serializeAttachment({ socketId } satisfies Attachment);
    this.limits.delete(socketId);
    if (!playerId) {
      this.clearTimer(`join:${socketId}`);
    } else {
      this.ctx.storage.sql.exec("UPDATE players SET left_at = ? WHERE id = ?", Date.now(), playerId);
      this.setTimer(`leave:${playerId}`, HOLD_MS);
      this.broadcast({ t: "players", d: this.players(ws) }, ws);
      this.expireIfEmpty(ws);
    }
    await this.scheduleAlarm();
  }

  private remove(playerId: string, leaving?: WebSocket, farewell: (alias: string) => string = copy.left): void {
    const gone = this.players(leaving).find((player) => player.id === playerId);
    this.ctx.storage.sql.exec("DELETE FROM players WHERE id = ?", playerId);
    this.clearTimer(`leave:${playerId}`);
    if (gone) this.say("system", playerId, gone.alias, farewell(gone.alias), leaving);
    if (this.meta().get("hostId") === playerId) this.handOver(leaving);
    const left = this.players(leaving);
    // Nobody could ever enter a locked room with no players.
    if (left.length === 0) this.setMeta("locked", "0");
    this.broadcast({ t: "players", d: left }, leaving);
  }

  // The role passes to the earliest joiner who is connected, preferring one who is not muted.
  private handOver(leaving?: WebSocket): void {
    // A host who dropped mid-match is still in the room.
    this.ctx.storage.sql.exec("UPDATE players SET role = 'guest' WHERE role = 'host'");
    const online = this.players(leaving).filter((player) => player.connected);
    const next = online.find((player) => !player.muted) ?? online[0];
    if (next) this.makeHost(next.id);
    else this.setMeta("hostId", "");
    this.broadcast({ t: "room", d: this.state() }, leaving);
  }

  private expireIfEmpty(leaving: WebSocket): void {
    if (!this.players(leaving).some((player) => player.connected)) this.setTimer("expiry", EXPIRY_MS);
  }

  private state(): RoomState {
    const meta = this.meta();
    return roomState.parse({
      phase: meta.get("phase"),
      settings: JSON.parse(meta.get("settings") ?? "{}") as unknown,
      locked: meta.get("locked") === "1",
      hostId: meta.get("hostId") || null,
    });
  }

  // `leaving` is a socket that is closing and no longer counts as a connection.
  private players(leaving?: WebSocket): Player[] {
    const connected = new Set(this.openSockets().filter((ws) => ws !== leaving).map((ws) => attachmentOf(ws).playerId));
    return this.ctx.storage.sql
      .exec<PlayerRow>(
        `SELECT id, alias, pronouns, role, seat, EXISTS (
          SELECT 1 FROM sanctions WHERE sanctions.token_hash = players.token_hash AND kind = 'mute') AS muted
        FROM players ORDER BY joined_at, rowid`,
      )
      .toArray()
      .map((row) => ({ ...row, connected: connected.has(row.id), muted: row.muted === 1 }));
  }

  private openSockets(): WebSocket[] {
    return this.ctx.getWebSockets().filter((ws) => ws.readyState === WebSocket.OPEN);
  }

  // Only joined players receive room messages.
  private broadcast(message: Outgoing, except?: WebSocket): void {
    for (const ws of this.openSockets()) if (ws !== except && attachmentOf(ws).playerId) send(ws, message);
  }

  private meta(): Map<string, string> {
    const rows = this.ctx.storage.sql.exec<{ key: string; value: string }>("SELECT key, value FROM meta").toArray();
    return new Map(rows.map((row) => [row.key, row.value]));
  }

  private setMeta(key: string, value: string): void {
    this.ctx.storage.sql.exec("INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)", key, value);
  }

  private setTimer(name: string, delay: number): void {
    this.ctx.storage.sql.exec("INSERT OR REPLACE INTO timers (name, due_at) VALUES (?, ?)", name, Date.now() + delay);
  }

  private clearTimer(name: string): void {
    this.ctx.storage.sql.exec("DELETE FROM timers WHERE name = ?", name);
  }

  private async scheduleAlarm(): Promise<void> {
    const { next } = this.ctx.storage.sql.exec<{ next: number | null }>("SELECT min(due_at) AS next FROM timers").one();
    if (next === null) await this.ctx.storage.deleteAlarm();
    else await this.ctx.storage.setAlarm(next);
  }

  private exists(): boolean {
    return (
      this.ctx.storage.sql.exec("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'meta'").toArray().length >
      0
    );
  }
}
