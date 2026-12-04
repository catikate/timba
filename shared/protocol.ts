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
