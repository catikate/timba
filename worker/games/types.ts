// The game module contract (docs/architecture.md). Modules are pure: time and chance come from Ctx.
import type { z } from "zod";
import type { Game } from "../../shared/protocol.ts";

export type PlayerId = string;
export type Settings = { players?: number };
export type Seats = { min: number; max: number };
export type Ctx = { now(): number; random(): number };
export type Result = { winnerIds: PlayerId[]; reason: string; scores: Record<PlayerId, number> };
export type Outcome<S> = { state: S; finished?: Result };
export type Refusal = { error: "not_your_turn" | "illegal_action" };

export interface GameModule<S, A, V> {
  seats(cfg: Settings): Seats;
  // Checks an action as it arrives from a client.
  action: z.ZodType<A>;
  init(players: PlayerId[], cfg: Settings, ctx: Ctx): S;
  apply(s: S, by: PlayerId, a: A, ctx: Ctx): Outcome<S> | Refusal;
  // A player of the match is out of it for good.
  onLeave(s: S, who: PlayerId, ctx: Ctx): Outcome<S>;
  // `viewer` is null or someone not playing for a spectator.
  viewFor(s: S, viewer: PlayerId | null): V;
}

// In these games one side cannot play on alone: leaving loses, and a dropped player keeps the seat.
export const decidedByLeaving = (game: Game): boolean => game === "truco" || game === "chess";

export function seatLimits(game: Game, cfg: Settings): Seats {
  if (game === "truco") return { min: cfg.players ?? 2, max: cfg.players ?? 2 };
  if (game === "chess") return { min: 2, max: 2 };
  return game === "sudoku" ? { min: 1, max: 4 } : { min: 3, max: 8 };
}
