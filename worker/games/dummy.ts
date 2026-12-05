// The placeholder every game runs until its real module exists (docs/games/dummy.md).
import { z } from "zod";
import type { Game } from "../../shared/protocol.ts";
import { decidedByLeaving, type GameModule, type PlayerId, seatLimits } from "./types.ts";

const TARGET = 10;

export type DummyState = {
  players: PlayerId[];
  count: number;
  turn: number;
  secrets: Record<PlayerId, number>;
  winner: PlayerId | null;
};
type DummyView = {
  count: number;
  target: number;
  players: PlayerId[];
  turn: PlayerId | null;
  winner: PlayerId | null;
  secret: number | null;
};

const action = z.strictObject({ add: z.union([z.literal(1), z.literal(2)]) });

export function dummy(game: Game): GameModule<DummyState, z.infer<typeof action>, DummyView> {
  return {
    seats: (cfg) => seatLimits(game, cfg),
    action,
    init: (players, _cfg, ctx) => ({
      players,
      count: 0,
      turn: 0,
      // Six digits that mean nothing: they exist to show that hidden state stays hidden.
      secrets: Object.fromEntries(players.map((id) => [id, 100000 + Math.floor(ctx.random() * 900000)])),
      winner: null,
    }),
    apply(s, by, { add }) {
      if (s.winner !== null || !s.players.includes(by)) return { error: "illegal_action" };
      if (s.players[s.turn] !== by) return { error: "not_your_turn" };
      const count = s.count + add;
      if (count > TARGET) return { error: "illegal_action" };
      if (count < TARGET) return { state: { ...s, count, turn: (s.turn + 1) % s.players.length } };
      const scores = Object.fromEntries(s.players.map((id) => [id, id === by ? 1 : 0]));
      return { state: { ...s, count, winner: by }, finished: { winnerIds: [by], reason: "target", scores } };
    },
    onLeave(s, who) {
      const index = s.players.indexOf(who);
      if (s.winner !== null || index < 0) return { state: s };
      if (decidedByLeaving(game)) {
        // Partners sit opposite each other, so the other side has the other parity.
        const winnerIds = s.players.filter((_, i) => i % 2 !== index % 2);
        const scores = Object.fromEntries(s.players.map((id) => [id, winnerIds.includes(id) ? 1 : 0]));
        return { state: s, finished: { winnerIds, reason: "abandonment", scores } };
      }
      const players = s.players.filter((id) => id !== who);
      const secrets = Object.fromEntries(Object.entries(s.secrets).filter(([id]) => id !== who));
      if (players.length === 0) {
        return { state: { ...s, players, secrets, turn: 0 }, finished: { winnerIds: [], reason: "abandonment", scores: {} } };
      }
      // The turn stays with the same player, or passes on if it was theirs.
      const turn = (index < s.turn ? s.turn - 1 : s.turn) % players.length;
      return { state: { ...s, players, secrets, turn } };
    },
    // Built field by field, so that nothing added to the state reaches a client by default.
    viewFor: (s, viewer) => ({
      count: s.count,
      target: TARGET,
      players: s.players,
      turn: s.winner === null ? (s.players[s.turn] ?? null) : null,
      winner: s.winner,
      secret: viewer === null ? null : (s.secrets[viewer] ?? null),
    }),
  };
}
