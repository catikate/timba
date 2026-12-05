// The placeholder game (docs/games/dummy.md).
import { describe, expect, it } from "vitest";
import { dummy } from "../../worker/games/dummy.ts";
import type { Ctx } from "../../worker/games/types.ts";

// Returns the given numbers in turn, so a test decides every random draw.
const ctx = (...draws: number[]): Ctx => {
  let next = 0;
  return { now: () => 0, random: () => draws[next++ % draws.length] ?? 0 };
};
const game = dummy("chess");
const start = () => game.init(["a", "b"], {}, ctx(0, 0.5));

// Applies moves in turn order, failing if one is refused.
function play(...adds: (1 | 2)[]) {
  let state = start();
  let last;
  for (const [i, add] of adds.entries()) {
    last = game.apply(state, i % 2 === 0 ? "a" : "b", { add }, ctx(0));
    if ("error" in last) throw new Error(last.error);
    state = last.state;
  }
  return { state, last };
}

describe("dummy game", () => {
  it.each([
    ["truco", {}, 2, 2],
    ["truco", { players: 4 }, 4, 4],
    ["chess", {}, 2, 2],
    ["sudoku", {}, 1, 4],
    ["garabato", {}, 3, 8],
  ] as const)("takes the seat limits of %s %j", (name, settings, min, max) => {
    expect(dummy(name).seats(settings)).toEqual({ min, max });
  });

  it("draws a six digit secret for each player from the context", () => {
    expect(start().secrets).toEqual({ a: 100000, b: 550000 });
  });

  it("starts at 0 with the first player", () => {
    expect(game.viewFor(start(), "a")).toEqual({
      count: 0,
      target: 10,
      players: ["a", "b"],
      turn: "a",
      winner: null,
      secret: 100000,
    });
  });

  it("shows each viewer only their own secret, and spectators none", () => {
    const state = start();

    expect(game.viewFor(state, "b")).toMatchObject({ secret: 550000 });
    expect(game.viewFor(state, null)).toMatchObject({ secret: null });
    expect(game.viewFor(state, "stranger")).toMatchObject({ secret: null });
    expect(JSON.stringify(game.viewFor(state, "b"))).not.toContain("100000");
    expect(JSON.stringify(game.viewFor(state, null))).not.toMatch(/100000|550000/);
  });

  it("adds 1 or 2 and passes the turn", () => {
    const { state } = play(2, 1);

    expect(state.count).toBe(3);
    expect(game.viewFor(state, null)).toMatchObject({ turn: "a" });
  });

  it("does not change the state it was given", () => {
    const state = start();

    game.apply(state, "a", { add: 2 }, ctx(0));

    expect(state.count).toBe(0);
  });

  it("is won by whoever reaches 10", () => {
    const { state, last } = play(2, 2, 2, 2, 2);

    expect(last).toMatchObject({ finished: { winnerIds: ["a"], reason: "target", scores: { a: 1, b: 0 } } });
    expect(game.viewFor(state, null)).toMatchObject({ count: 10, turn: null, winner: "a" });
  });

  it("refuses a player out of turn, someone not playing, and a move past 10", () => {
    expect(game.apply(start(), "b", { add: 1 }, ctx(0))).toEqual({ error: "not_your_turn" });
    expect(game.apply(start(), "stranger", { add: 1 }, ctx(0))).toEqual({ error: "illegal_action" });
    const { state } = play(1, 2, 2, 2, 2);
    expect(game.apply(state, "b", { add: 2 }, ctx(0))).toEqual({ error: "illegal_action" });
  });

  it("refuses any move once won", () => {
    const { state } = play(2, 2, 2, 2, 2);

    expect(game.apply(state, "b", { add: 1 }, ctx(0))).toEqual({ error: "illegal_action" });
  });

  it.each([{ add: 3 }, { add: 0 }, { add: "1" }, {}, { add: 1, extra: true }, null])("does not accept %j", (a) => {
    expect(game.action.safeParse(a).success).toBe(false);
  });
});

describe("someone leaving the match", () => {
  const leave = (name: Parameters<typeof dummy>[0], players: string[], who: string, turn = 0) => {
    const module = dummy(name);
    const before = { ...module.init(players, {}, ctx(0)), turn };
    return { before, ...module.onLeave(before, who, ctx(0)) };
  };

  it.each(["chess", "truco"] as const)("forfeits %s", (name) => {
    expect(leave(name, ["a", "b"], "a").finished).toEqual({
      winnerIds: ["b"],
      reason: "abandonment",
      scores: { a: 0, b: 1 },
    });
  });

  it("forfeits truco for the whole team, partners sitting opposite", () => {
    expect(leave("truco", ["a", "b", "c", "d"], "c").finished?.winnerIds).toEqual(["b", "d"]);
  });

  it.each([
    ["someone before the turn", "a", 1, "b"],
    ["whoever has the turn", "b", 1, "c"],
    ["someone after the turn", "c", 1, "b"],
    ["the last in order, on their turn", "c", 2, "a"],
  ])("lets sudoku go on without %s", (_case, who, turn, next) => {
    const { state, finished } = leave("sudoku", ["a", "b", "c"], who, turn);

    expect(finished).toBeUndefined();
    expect(state.players).toEqual(["a", "b", "c"].filter((id) => id !== who));
    expect(state.players[state.turn]).toBe(next);
    expect(Object.keys(state.secrets)).toEqual(state.players);
  });

  it("goes on in garabato too", () => {
    expect(leave("garabato", ["a", "b", "c"], "a").finished).toBeUndefined();
  });

  it("ends sudoku with no winner when nobody is left", () => {
    expect(leave("sudoku", ["a"], "a").finished).toEqual({ winnerIds: [], reason: "abandonment", scores: {} });
  });

  it("ignores someone who is not playing, and changes nothing it was given", () => {
    const stranger = leave("chess", ["a", "b"], "z");
    expect(stranger.finished).toBeUndefined();
    expect(stranger.state).toEqual(stranger.before);

    const { before } = leave("sudoku", ["a", "b"], "a");
    expect(before.players).toEqual(["a", "b"]);
    expect(Object.keys(before.secrets)).toEqual(["a", "b"]);
  });
});
