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
export const errorCode = z.enum(["bad_message", "not_joined"]);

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
      chat: z.array(z.never()),
    }),
  ),
  from("room", roomState),
  from("players", z.array(player)),
  from("error", z.strictObject({ code: errorCode })),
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
  from("leave", z.strictObject({})),
]);

export type RoomState = z.infer<typeof roomState>;
export type Player = z.infer<typeof player>;
export type ServerMessage = z.infer<typeof serverMessage>;
export type ClientMessage = z.infer<typeof clientMessage>;
