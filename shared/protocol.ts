// HTTP contract (docs/openapi.yaml). WebSocket messages arrive with the join task.
import { z } from "zod";

export const game = z.enum(["truco", "chess", "sudoku", "garabato"]);
export const phase = z.enum(["waiting", "playing", "finished"]);

export const createRoom = z.strictObject({ game });
export const createdRoom = z.object({ code: z.string().regex(/^[A-Z0-9]{6}$/), hostKey: z.string().min(1) });
export const roomSummary = z.object({
  game,
  phase,
  players: z.int().min(0),
  max: z.int().min(1),
  locked: z.boolean(),
});
export const errorBody = z.object({ error: z.string() });

export type Game = z.infer<typeof game>;
export type RoomSummary = z.infer<typeof roomSummary>;

export const PROTOCOL_VERSION = 1;

// WebSocket (docs/protocol.md). Types for later tasks are added with those tasks.
export const roomState = z.strictObject({
  phase,
  settings: z.strictObject({ players: z.union([z.literal(2), z.literal(4)]), target: z.union([z.literal(15), z.literal(30)]) }).or(z.strictObject({})),
  locked: z.boolean(),
  hostId: z.string().nullable(),
});
export const player = z.strictObject({
  id: z.string(),
  alias: z.string(),
  pronouns: z.string(),
  role: z.enum(["host", "guest"]),
  seat: z.int().min(0).nullable(),
  connected: z.boolean(),
  muted: z.boolean(),
});
export const chatLine = z.strictObject({
  seq: z.int().min(1),
  playerId: z.string(),
  alias: z.string(),
  text: z.string(),
  ts: z.int(),
  kind: z.enum(["user", "system"]),
});
export const errorCode = z.enum([
  "bad_message",
  "not_joined",
  "rate_limited",
  "not_host",
  "illegal_action",
  "muted",
  "not_your_turn",
  "stale",
  "not_enough_players",
]);
// `view` depends on the game and on who receives it.
export const gameView = z.strictObject({ rev: z.int().min(1), view: z.unknown() });
export const gameResult = z.strictObject({
  winnerIds: z.array(z.string()),
  reason: z.string(),
  scores: z.record(z.string(), z.number()),
});

const from = <T extends string, D extends z.ZodType>(t: T, d: D) =>
  z.strictObject({ v: z.literal(PROTOCOL_VERSION), t: z.literal(t), d });

export const serverMessage = z.discriminatedUnion("t", [
  from(
    "welcome",
    z.strictObject({
      playerId: z.string(),
      token: z.string(),
      room: roomState,
      players: z.array(player),
      chat: z.array(chatLine),
      game: gameView.optional(),
    }),
  ),
  from("room", roomState),
  from("players", z.array(player)),
  from("chat", chatLine),
  from("state", gameView),
  from("event", z.strictObject({ name: z.string(), data: z.unknown() })),
  from("result", gameResult),
  from("error", z.strictObject({ code: errorCode, actionId: z.string().optional() })),
]);

export const clientMessage = z.discriminatedUnion("t", [
  from(
    "join",
    z.strictObject({
      alias: z.string(),
      pronouns: z.string().optional(),
      token: z.string().optional(),
      hostKey: z.string().optional(),
    }),
  ),
  from("chat", z.strictObject({ text: z.string() })),
  // Game settings arrive with the game tasks.
  from("settings", z.strictObject({ locked: z.boolean() })),
  from("moderate", z.strictObject({ playerId: z.string(), op: z.enum(["mute", "unmute", "kick"]) })),
  from("start", z.strictObject({})),
  // `a` is checked by the game module.
  from("action", z.strictObject({ id: z.string().min(1).max(64), rev: z.int().optional(), a: z.unknown() })),
  from("rematch", z.strictObject({})),
  from("claim", z.strictObject({})),
  from("backToRoom", z.strictObject({})),
  from("leave", z.strictObject({})),
]);

export type RoomState = z.infer<typeof roomState>;
export type Player = z.infer<typeof player>;
export type ChatLine = z.infer<typeof chatLine>;
export type ServerMessage = z.infer<typeof serverMessage>;
export type ClientMessage = z.infer<typeof clientMessage>;
