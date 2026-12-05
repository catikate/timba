// Leaving, dropping, claiming and kicking during a match (docs/architecture.md "Room lifecycle",
// adr/0019-dummy-rules.md).
import { evictDurableObject, runInDurableObject } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { act, type Client, seated, started, state, view, win } from "../support/match.ts";
import { dropNoticed, elapse, room } from "../support/room.ts";
import { connect, HOST_KEY, newRoom } from "../support/socket.ts";

const HOLD = 60 * 1000;
const NOBODY_WINS = { winnerIds: [], scores: {} };

// Disconnects a player and waits for the room to notice.
async function drop(code: string, client: Client, playerId: string) {
  client.socket.close(1000);
  await dropNoticed(code, playerId);
}

// Disconnects a player for longer than the room holds them.
async function gone(code: string, client: Client, playerId: string) {
  await drop(code, client, playerId);
  await elapse(code, HOLD);
}

// What a newcomer is told: the quickest way to see the whole room.
const look = async (code: string) => (await connect(code)).join("Mira");
const names = (welcome: Awaited<ReturnType<typeof look>>) => welcome.players.map((player) => player.alias);
const lines = (welcome: Awaited<ReturnType<typeof look>>) => welcome.chat.map((line) => line.text);

async function phaseBecomes(client: Client, phase: string) {
  for (;;) if ((await client.until("room")).phase === phase) return;
}

describe.each([
  ["chess", "LVAAAA"],
  ["truco", "LVBBBB"],
] as const)("leaving a %s match", (game, code) => {
  it("forfeits it", async () => {
    const { ro, fran, luli, ids } = await started(code, game);

    ro.send("leave");

    await phaseBecomes(fran, "finished");
    const result = await luli.until("result");
    expect(result).toEqual({
      winnerIds: [ids[1]],
      reason: "abandonment",
      scores: { [ids[0] as string]: 0, [ids[1] as string]: 1 },
    });
  });
});

describe("a spectator", () => {
  it("can leave or be kicked without touching the match", async () => {
    const { ro, fran, luli, ids, rev } = await started("LVCCCC");
    const dani = await connect("LVCCCC");
    await dani.join("Dani");

    luli.send("leave");
    await luli.closed();
    ro.send("moderate", { playerId: (await look("LVCCCC")).players.find((p) => p.alias === "Dani")?.id, op: "kick" });
    await dani.closed();
    act(ro, 1, rev);

    expect((await state(fran)).view).toMatchObject({ count: 1, players: ids.slice(0, 2) });
  });
});

describe("a chess player who drops", () => {
  it("keeps the seat after 60 s", async () => {
    const { fran, ids } = await started("LVDDDD");

    await gone("LVDDDD", fran, ids[1] as string);

    const welcome = await look("LVDDDD");
    expect(welcome.room.phase).toBe("playing");
    expect(welcome.players).toContainEqual(expect.objectContaining({ id: ids[1], seat: 1, connected: false }));
    expect(lines(welcome)).not.toContain("Fran se fue de la sala");
  });

  it("resumes the match on returning, however late", async () => {
    const { ro, fran, welcomes, ids, rev } = await started("LVEEEE");
    act(ro, 2, rev);
    const before = await state(fran);
    await gone("LVEEEE", fran, ids[1] as string);
    await evictDurableObject(room("LVEEEE"));

    const back = await connect("LVEEEE");
    const welcome = await back.join("Fran", { token: welcomes[1]?.token });
    act(back, 2, before.rev);

    expect(welcome.playerId).toBe(ids[1]);
    expect(welcome.game).toEqual(before);
    expect((await state(back)).view.count).toBe(4);
  });
});

describe("claim", () => {
  it("wins the match once the opponent has been gone for 60 s", async () => {
    const { ro, fran, welcomes, ids } = await started("LVFFFF");
    await gone("LVFFFF", fran, ids[1] as string);
    await evictDurableObject(room("LVFFFF"));

    ro.send("claim");

    await phaseBecomes(ro, "finished");
    expect(await ro.until("result")).toMatchObject({ winnerIds: [ids[0]], reason: "abandonment" });
    const welcome = await look("LVFFFF");
    expect(names(welcome)).toEqual(["Ro", "Luli", "Mira"]);
    expect(lines(welcome)).toContain("Fran se fue de la sala");
    const back = await connect("LVFFFF");
    expect((await back.join("Fran", { token: welcomes[1]?.token })).playerId).not.toBe(ids[1]);
  });

  it("is refused before the 60 s are over, and after the opponent returns", async () => {
    const { ro, fran, welcomes, ids } = await started("LVGGGG");
    ro.send("claim");
    expect(await ro.until("error")).toEqual({ code: "illegal_action" });
    await drop("LVGGGG", fran, ids[1] as string);
    await elapse("LVGGGG", HOLD - 10_000);
    ro.send("claim");
    expect(await ro.until("error")).toEqual({ code: "illegal_action" });

    await elapse("LVGGGG", 10_000);
    await (await connect("LVGGGG")).join("Fran", { token: welcomes[1]?.token });
    ro.send("claim");

    expect(await ro.until("error")).toEqual({ code: "illegal_action" });
  });

  it("is refused from a spectator", async () => {
    const { fran, luli, ids } = await started("LVHHHH");
    await gone("LVHHHH", fran, ids[1] as string);

    luli.send("claim");

    expect(await luli.until("error")).toEqual({ code: "illegal_action" });
  });

  it.each([
    ["sudoku", "LVJJJJ"],
    ["chess", "LVKKKK"],
  ] as const)("is refused in the %s waiting room", async (game, code) => {
    const { clients } = await seated(code, game);

    clients[0]?.send("claim");

    expect(await clients[0]?.until("error")).toEqual({ code: "illegal_action" });
  });
});

describe("claim with four at truco", () => {
  it("is only against the other team", async () => {
    const code = await newRoom("LWAAAA", "truco");
    // No message changes this setting yet, so it is set by hand.
    await runInDurableObject(room(code), (_room, storage) => {
      storage.storage.sql.exec(`UPDATE meta SET value = '{"players":4,"target":15}' WHERE key = 'settings'`);
    });
    const clients: Client[] = [];
    const ids: string[] = [];
    for (const [i, name] of ["Ro", "Fran", "Luli", "Dani"].entries()) {
      const client = await connect(code);
      ids.push((await client.join(name, i === 0 ? { hostKey: HOST_KEY } : {})).playerId);
      clients.push(client);
    }
    const [ro, , luli, dani] = clients as [Client, Client, Client, Client];
    ro.send("start");
    await state(ro);
    await gone(code, luli, ids[2] as string); // Ro's partner

    ro.send("claim");
    expect(await ro.until("error")).toEqual({ code: "illegal_action" });
    dani.send("claim");

    expect((await ro.until("result")).winnerIds).toEqual([ids[1], ids[3]]);
  });
});

describe("a match nobody can finish", () => {
  it("ends with no winner once every player has been gone for 60 s", async () => {
    const { ro, fran, luli, ids } = await started("LVMMMM");
    await drop("LVMMMM", ro, ids[0] as string);
    await elapse("LVMMMM", HOLD / 2);
    await drop("LVMMMM", fran, ids[1] as string);
    await elapse("LVMMMM", HOLD / 2);
    expect((await look("LVMMMM")).room.phase).toBe("playing");

    await elapse("LVMMMM", HOLD / 2);

    await phaseBecomes(luli, "finished");
    expect(await luli.until("result")).toEqual({ ...NOBODY_WINS, reason: "abandonment" });
    expect(names(await look("LVMMMM"))).toEqual(["Luli", "Mira", "Mira 2"]);
  });
});

describe("a gone player when the match ends another way", () => {
  it("is removed after the winning move", async () => {
    const { ro, fran, ids, rev } = await started("LVNNNN");
    let current = rev;
    for (const [i, add] of [2, 2, 2, 2].entries()) {
      act(i % 2 === 0 ? ro : fran, add, current);
      current = (await state(ro)).rev;
      await state(fran);
    }
    await gone("LVNNNN", fran, ids[1] as string);

    act(ro, 2, current);

    expect((await ro.until("result")).winnerIds).toEqual([ids[0]]);
    expect(names(await look("LVNNNN"))).toEqual(["Ro", "Luli", "Mira"]);
  });

  it("wins, and is removed, if the other player leaves", async () => {
    const { ro, fran, luli, ids } = await started("LVPPPP");
    await gone("LVPPPP", fran, ids[1] as string);

    ro.send("leave");

    expect((await luli.until("result")).winnerIds).toEqual([ids[1]]);
    expect(names(await look("LVPPPP"))).toEqual(["Luli", "Mira"]);
  });
});

describe("a host who drops mid-match", () => {
  it("loses the role after 60 s but keeps the seat", async () => {
    const { ro, fran, welcomes, ids } = await started("LVQQQQ");

    await gone("LVQQQQ", ro, ids[0] as string);

    for (;;) if ((await fran.until("room")).hostId === ids[1]) break;
    const back = await connect("LVQQQQ");
    const welcome = await back.join("Ro", { token: welcomes[0]?.token });
    expect(welcome.room.hostId).toBe(ids[1]);
    expect(welcome.players.map((p) => [p.alias, p.role, p.seat])).toEqual([
      ["Ro", "guest", 0],
      ["Fran", "host", 1],
      ["Luli", "guest", null],
    ]);
  });

  it("leaves it for the next to return if nobody is there to take it", async () => {
    const { clients, welcomes, ids } = await seated("LVRRRR");
    const [ro, fran] = clients as [Client, Client];
    ro.send("start");
    await state(fran);
    await drop("LVRRRR", ro, ids[0] as string);
    await elapse("LVRRRR", HOLD / 2);
    await drop("LVRRRR", fran, ids[1] as string);
    await elapse("LVRRRR", HOLD / 2); // Ro's hold is over, Fran's is not: the match is still on.

    const welcome = await (await connect("LVRRRR")).join("Fran", { token: welcomes[1]?.token });

    expect(welcome.room).toMatchObject({ phase: "playing", hostId: ids[1] });
    expect(welcome.players.map((p) => [p.alias, p.role])).toEqual([
      ["Ro", "guest"],
      ["Fran", "host"],
    ]);
  });
});

describe("kicking a player mid-match", () => {
  it.each([
    ["connected", "LVSSSS"],
    ["gone", "LVTTTT"],
  ])("ends a chess match with no winner when they are %s", async (how, code) => {
    const { ro, fran, luli, ids } = await started(code);
    if (how === "gone") await gone(code, fran, ids[1] as string);

    ro.send("moderate", { playerId: ids[1], op: "kick" });

    await phaseBecomes(luli, "finished");
    expect(await luli.until("result")).toEqual({ ...NOBODY_WINS, reason: "cancelled" });
    const welcome = await look(code);
    expect(names(welcome)).toEqual(["Ro", "Luli", "Mira"]);
    expect(lines(welcome)).toContain("Sacaron a Fran de la sala");
    expect(lines(welcome)).not.toContain("Fran se fue de la sala");
  });

  it("lets a sudoku match go on", async () => {
    const { ro, ids, rev } = await started("LVUUUU", "sudoku");

    ro.send("moderate", { playerId: ids[1], op: "kick" });
    const next = await state(ro);
    act(ro, 1);

    expect(next.rev).toBeGreaterThan(rev);
    expect(next.view.players).toEqual([ids[0]]);
    expect((await state(ro)).view.count).toBe(1);
  });
});

describe("sudoku and garabato players", () => {
  it.each([
    ["dropping for 60 s", "LVVVVV"],
    ["leaving", "LVWWWW"],
  ])("are taken out of the match on %s, and it goes on", async (how, code) => {
    const { ro, fran, ids, rev } = await started(code, "sudoku");
    act(ro, 1);
    await state(ro); // Fran's turn now

    if (how === "leaving") fran.send("leave");
    else await gone(code, fran, ids[1] as string);

    const next = await state(ro);
    expect(next.rev).toBeGreaterThan(rev + 1);
    expect(next.view).toMatchObject({ count: 1, players: [ids[0]], turn: ids[0] });
    expect((await look(code)).room.phase).toBe("playing");
  });

  it("end it with no winner when the last one goes", async () => {
    const { clients } = await seated("LVXXXX", "sudoku", ["Ro"]);
    const [ro] = clients as [Client];
    ro.send("start");
    await state(ro);
    const luli = await connect("LVXXXX");
    await luli.join("Luli");

    ro.send("leave");

    await phaseBecomes(luli, "finished");
    expect(await luli.until("result")).toEqual({ ...NOBODY_WINS, reason: "abandonment" });
    const welcome = await look("LVXXXX");
    expect(view.parse(welcome.game?.view).players).toEqual([]);
  });
});

describe("after the result", () => {
  it("removes a chess player gone for 60 s, as in the waiting room", async () => {
    const { fran, ro, ids, rev } = await started("LVYYYY");
    await win(ro, fran, rev);

    await gone("LVYYYY", fran, ids[1] as string);

    expect(names(await look("LVYYYY"))).toEqual(["Ro", "Luli", "Mira"]);
  });
});
