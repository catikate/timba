// A match from start to result, rematch and back (docs/protocol.md, docs/games/dummy.md).
import { evictDurableObject } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { dropNoticed, room } from "../support/room.ts";
import { connect, HOST_KEY, newRoom, origin } from "../support/socket.ts";

type Client = Awaited<ReturnType<typeof connect>>;
type Game = "truco" | "chess" | "sudoku" | "garabato";

const view = z.strictObject({
  count: z.int(),
  target: z.literal(10),
  players: z.array(z.string()),
  turn: z.string().nullable(),
  winner: z.string().nullable(),
  secret: z.int().nullable(),
});

const state = async (client: Client) => {
  const { rev, view: raw } = await client.until("state");
  return { rev, view: view.parse(raw) };
};

async function seated(code: string, game: Game = "chess", names = ["Ro", "Fran"]) {
  await newRoom(code, game);
  const clients: Client[] = [];
  const welcomes = [];
  for (const [i, name] of names.entries()) {
    const client = await connect(code);
    welcomes.push(await client.join(name, i === 0 ? { hostKey: HOST_KEY } : {}));
    clients.push(client);
  }
  return { clients, welcomes, ids: welcomes.map((welcome) => welcome.playerId) };
}

// A started two player match, with a spectator.
async function started(code: string, game: Game = "chess") {
  const names = game === "sudoku" ? ["Ro", "Fran"] : ["Ro", "Fran", "Luli"];
  const { clients, welcomes, ids } = await seated(code, game, names);
  const [ro, fran, luli] = clients as [Client, Client, Client];
  ro.send("start");
  const first = await state(ro);
  await state(fran);
  if (luli) await state(luli);
  return { ro, fran, luli, welcomes, ids, rev: first.rev };
}

let moves = 0;
const act = (client: Client, add: number, rev?: number) => {
  const id = `m${++moves}`;
  client.send("action", { id, a: { add }, ...(rev === undefined ? {} : { rev }) });
  return id;
};

// Plays until Ro wins, in five moves of 2. Returns the last revision.
async function win(ro: Client, fran: Client, rev: number) {
  for (let move = 0; move < 5; move++) {
    act(move % 2 === 0 ? ro : fran, 2, rev);
    rev = (await state(ro)).rev;
    await state(fran);
  }
  return rev;
}

describe("start", () => {
  it("moves the room to playing and gives each connection its own view", async () => {
    const { clients, ids } = await seated("GMAAAA", "chess", ["Ro", "Fran", "Luli"]);
    const [ro, fran, luli] = clients as [Client, Client, Client];

    ro.send("start");

    expect((await fran.until("room")).phase).toBe("playing");
    const views = [(await state(ro)).view, (await state(fran)).view, (await state(luli)).view];
    expect(views.map((v) => [v.count, v.turn, v.players])).toEqual(Array(3).fill([0, ids[0], ids.slice(0, 2)]));
    expect(views[0]?.secret).toBeGreaterThanOrEqual(100000);
    expect(views[1]?.secret).toBeGreaterThanOrEqual(100000);
    expect(views[2]?.secret).toBeNull();
    const response = await exports.default.fetch(`${origin}/api/rooms/GMAAAA`);
    expect(await response.json()).toMatchObject({ phase: "playing" });
  });

  it.each([
    ["chess", "GMBBBB", 1],
    ["truco", "GMCCCC", 1],
    ["garabato", "GMDDDD", 2],
  ] as const)("answers not_enough_players in %s %s with %s", async (game, code, count) => {
    const { clients } = await seated(code, game, ["Ro", "Fran"].slice(0, count));
    const [ro] = clients as [Client];

    ro.send("start");

    expect(await ro.until("error")).toEqual({ code: "not_enough_players" });
  });

  it.each([
    ["sudoku", "GMEEEE", ["Ro"]],
    ["garabato", "GMFFFF", ["Ro", "Fran", "Luli"]],
  ] as const)("starts %s %s with %j", async (game, code, names) => {
    const { clients, ids } = await seated(code, game, [...names]);

    clients[0]?.send("start");

    expect((await state(clients[0] as Client)).view.players).toEqual(ids);
  });

  it("does not count a seated player who is disconnected", async () => {
    const { clients, ids } = await seated("GMGGGG");
    const [ro, fran] = clients as [Client, Client];
    fran.socket.close(1000);
    await dropNoticed("GMGGGG", ids[1] as string);

    ro.send("start");

    expect(await ro.until("error")).toEqual({ code: "not_enough_players" });
  });

  it("answers not_host to a guest and illegal_action when already playing", async () => {
    const { ro, fran } = await started("GMHHHH");

    fran.send("start");
    expect(await fran.until("error")).toEqual({ code: "not_host" });
    ro.send("start");
    expect(await ro.until("error")).toEqual({ code: "illegal_action" });
  });
});

describe("actions", () => {
  it("raise the revision and reach everyone", async () => {
    const { ro, fran, luli, ids, rev } = await started("GMJJJJ");

    act(ro, 2, rev);

    for (const client of [ro, fran, luli]) {
      const next = await state(client);
      expect(next.rev).toBe(rev + 1);
      expect(next.view).toMatchObject({ count: 2, turn: ids[1] });
    }
  });

  it("are refused with their id when they break the rules, changing nothing", async () => {
    const { ro, fran, luli, rev } = await started("GMKKKK");

    let id = act(fran, 1, rev);
    expect(await fran.until("error")).toEqual({ code: "not_your_turn", actionId: id });
    id = act(luli, 1, rev);
    expect(await luli.until("error")).toEqual({ code: "illegal_action", actionId: id });
    id = act(ro, 3, rev);
    expect(await ro.until("error")).toEqual({ code: "bad_message", actionId: id });

    act(ro, 1, rev);
    expect((await state(ro)).view.count).toBe(1);
  });

  it.each([
    ["chess", "GMMMMM"],
    ["truco", "GMNNNN"],
  ] as const)("need the current rev in %s", async (game, code) => {
    const { ro, rev } = await started(code, game);

    let id = act(ro, 1);
    expect(await ro.until("error")).toEqual({ code: "bad_message", actionId: id });
    id = act(ro, 1, rev - 1);
    expect(await ro.until("error")).toEqual({ code: "stale", actionId: id });
  });

  it("need no rev in sudoku", async () => {
    const { ro } = await started("GMPPPP", "sudoku");

    act(ro, 1);

    expect((await state(ro)).view.count).toBe(1);
  });

  it("are illegal in the waiting room", async () => {
    const { clients } = await seated("GMQQQQ");
    const [ro] = clients as [Client];

    const id = act(ro, 1, 0);

    expect(await ro.until("error")).toEqual({ code: "illegal_action", actionId: id });
  });

  it("are limited to 20 per 5 s", async () => {
    const { fran, rev } = await started("GMRRRR");

    for (let n = 0; n < 21; n++) act(fran, 1, rev);

    for (let n = 0; n < 20; n++) expect((await fran.until("error")).code).toBe("not_your_turn");
    expect((await fran.until("error")).code).toBe("rate_limited");
  });

  it("survive hibernation", async () => {
    const { ro, fran, rev } = await started("GMSSSS");
    act(ro, 2, rev);
    const before = await state(fran);
    await evictDurableObject(room("GMSSSS"));

    act(fran, 2, before.rev);

    expect((await state(fran)).view).toMatchObject({ count: 4 });
  });
});

describe("returning during a match", () => {
  it("gives a returning player their view, with the same secret", async () => {
    const { ro, fran, welcomes, rev } = await started("GMTTTT");
    act(ro, 2, rev);
    const before = await state(fran);
    fran.socket.close(1000);
    await dropNoticed("GMTTTT", welcomes[1]?.playerId ?? "");

    const welcome = await (await connect("GMTTTT")).join("Fran", { token: welcomes[1]?.token });

    expect(welcome.game).toEqual(before);
  });

  it("gives a newcomer the spectator view", async () => {
    await started("GMUUUU");

    const welcome = await (await connect("GMUUUU")).join("Dani");

    expect(view.parse(welcome.game?.view)).toMatchObject({ count: 0, secret: null });
  });
});

describe("result", () => {
  it("is announced after the winning move, with the room finished", async () => {
    const { ro, fran, ids, rev } = await started("GMVVVV");

    await win(ro, fran, rev);

    expect((await fran.until("room")).phase).toBe("finished");
    expect(await fran.until("result")).toEqual({
      winnerIds: [ids[0]],
      reason: "target",
      scores: { [ids[0] as string]: 1, [ids[1] as string]: 0 },
    });
    const id = act(fran, 1, rev + 5);
    expect(await fran.until("error")).toEqual({ code: "illegal_action", actionId: id });
  });

  it("is given to whoever joins a finished room", async () => {
    const { ro, fran, ids, rev } = await started("GMWWWW");
    await win(ro, fran, rev);
    const dani = await connect("GMWWWW");

    const welcome = await dani.join("Dani");

    expect(welcome.room.phase).toBe("finished");
    expect(view.parse(welcome.game?.view).winner).toBe(ids[0]);
    expect((await dani.until("result")).winnerIds).toEqual([ids[0]]);
  });
});

describe("rematch", () => {
  it("starts once every seated player has asked, keeping revisions growing", async () => {
    const { ro, fran, luli, ids, rev } = await started("GMXXXX");
    const last = await win(ro, fran, rev);

    ro.send("rematch");
    expect(await fran.until("event")).toEqual({ name: "rematch", data: { playerIds: [ids[0]] } });
    ro.send("rematch");
    expect(await fran.until("event")).toEqual({ name: "rematch", data: { playerIds: [ids[0]] } });
    fran.send("rematch");

    expect((await ro.until("room")).phase).toBe("finished");
    expect((await ro.until("room")).phase).toBe("playing");
    const next = await state(ro);
    expect(next.rev).toBeGreaterThan(last);
    expect(next.view).toMatchObject({ count: 0, winner: null, turn: ids[0] });
    for (;;) if ((await state(luli)).rev === next.rev) break;
  });

  it("forgets earlier requests once the match has started", async () => {
    const { ro, fran, ids, rev } = await started("GMYYYY");
    await win(ro, fran, rev);
    ro.send("rematch");
    fran.send("rematch");
    const last = (await state(ro)).rev;
    await state(fran);
    await win(ro, fran, last);
    await ro.until("result"); // everything from the first round has now been read

    fran.send("rematch");

    expect(await ro.until("event")).toEqual({ name: "rematch", data: { playerIds: [ids[1]] } });
  });

  it("is refused from a spectator and during a match", async () => {
    const { ro, fran, luli, rev } = await started("GMZZZZ");
    ro.send("rematch");
    expect(await ro.until("error")).toEqual({ code: "illegal_action" });
    await win(ro, fran, rev);

    luli.send("rematch");

    expect(await luli.until("error")).toEqual({ code: "illegal_action" });
  });

  it("answers not_enough_players when the opponent has left", async () => {
    const { ro, fran, rev } = await started("GNAAAA");
    await win(ro, fran, rev);
    fran.send("leave");
    await fran.closed();

    ro.send("rematch");

    expect(await ro.until("error")).toEqual({ code: "not_enough_players" });
  });
});

describe("back to the room", () => {
  it("returns to waiting, from where the host can start again", async () => {
    const { ro, fran, rev } = await started("GNBBBB");
    const last = await win(ro, fran, rev);

    ro.send("backToRoom");

    for (;;) if ((await fran.until("room")).phase === "waiting") break;
    const welcome = await (await connect("GNBBBB")).join("Dani");
    expect(welcome.game).toBeUndefined();
    ro.send("start");
    expect((await state(fran)).rev).toBeGreaterThan(last);
  });

  it("is for the host, after the result", async () => {
    const { ro, fran, rev } = await started("GNCCCC");
    ro.send("backToRoom");
    expect(await ro.until("error")).toEqual({ code: "illegal_action" });
    await win(ro, fran, rev);

    fran.send("backToRoom");

    expect(await fran.until("error")).toEqual({ code: "not_host" });
  });
});

describe("hidden state", () => {
  it("never reaches anyone but its owner, in any message", async () => {
    const { clients, welcomes } = await seated("GNDDDD", "chess", ["Ro", "Fran", "Luli"]);
    const [ro, fran, luli] = clients as [Client, Client, Client];
    // Everything but chat, whose timestamps could contain any run of digits.
    const seen = clients.map((client) => {
      const messages: string[] = [];
      client.socket.addEventListener("message", (event) => {
        const text = String(event.data);
        if (!text.includes('"t":"chat"')) messages.push(text);
      });
      return messages;
    });
    ro.send("start");
    const secrets = [(await state(ro)).view.secret, (await state(fran)).view.secret];
    const { rev } = await state(luli);

    await win(ro, fran, rev);
    for (;;) if ((await luli.until("result")).reason) break;
    await ro.until("result");
    await fran.until("result");
    fran.socket.close(1000);
    await dropNoticed("GNDDDD", welcomes[1]?.playerId ?? "");
    const back = await connect("GNDDDD");
    const returned = await back.join("Fran", { token: welcomes[1]?.token });
    const newcomer = await (await connect("GNDDDD")).join("Dani");

    const [first, second] = secrets.map(String) as [string, string];
    expect(seen[0]?.join()).toContain(first);
    expect(seen[0]?.join()).not.toContain(second);
    expect(seen[1]?.join()).not.toContain(first);
    expect(seen[2]?.join()).not.toContain(first);
    expect(seen[2]?.join()).not.toContain(second);
    expect(JSON.stringify(returned.game)).toContain(second);
    expect(JSON.stringify(returned.game)).not.toContain(first);
    expect(JSON.stringify(newcomer.game)).not.toContain(first);
    expect(JSON.stringify(newcomer.game)).not.toContain(second);
  });
});
