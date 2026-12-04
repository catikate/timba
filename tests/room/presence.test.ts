import { evictDurableObject, runDurableObjectAlarm, runInDurableObject } from "cloudflare:test";
import { env, exports } from "cloudflare:workers";
import { describe, expect, it, vi } from "vitest";
import { roomSummary } from "../../shared/protocol.ts";
import { connect, HOST_KEY, newRoom, origin } from "../support/socket.ts";

const SECOND = 1000;
const MINUTE = 60 * SECOND;

const room = (code: string) => env.ROOMS.getByName(code);
const timers = (code: string) =>
  runInDurableObject(room(code), (_room, state) =>
    state.storage.sql.exec<{ name: string; due_at: number }>("SELECT name, due_at FROM timers").toArray(),
  );
const timer = async (code: string, prefix: string) => (await timers(code)).find((t) => t.name.startsWith(prefix));
// Moves every deadline into the past by `by`, then fires the alarm.
const elapse = async (code: string, by: number) => {
  await runInDurableObject(room(code), (_room, state) => {
    state.storage.sql.exec("UPDATE timers SET due_at = due_at - ?", by);
  });
  await runDurableObjectAlarm(room(code));
};
const count = async (code: string) =>
  roomSummary.parse(await (await exports.default.fetch(`${origin}/api/rooms/${code}`)).json()).players;
const secondsFromNow = (due: number | undefined) => Math.round(((due ?? 0) - Date.now()) / SECOND);

async function pair(code: string) {
  await newRoom(code, "chess");
  const ro = await connect(code);
  const roWelcome = await ro.join("Ro", { hostKey: HOST_KEY });
  const fran = await connect(code);
  const franWelcome = await fran.join("Fran");
  await ro.until("players");
  return { ro, fran, roId: roWelcome.playerId, franId: franWelcome.playerId };
}

describe("presence", () => {
  it("counts connected players in the lookup", async () => {
    await pair("PRAAAA");

    expect(await count("PRAAAA")).toBe(2);
  });

  it("shows a dropped player as disconnected and keeps the seat", async () => {
    const { ro, fran, franId } = await pair("PRBBBB");

    fran.socket.close(1000);

    expect(await ro.until("players")).toContainEqual(expect.objectContaining({ id: franId, seat: 1, connected: false }));
    expect(await count("PRBBBB")).toBe(1);
    expect(secondsFromNow((await timer("PRBBBB", "leave:"))?.due_at)).toBe(60);
  });

  it("removes a dropped player after 60 s, not before", async () => {
    const { ro, fran, roId } = await pair("PRCCCC");
    fran.socket.close(1000);
    await ro.until("players");

    await elapse("PRCCCC", 30 * SECOND);
    expect(ro.unread()).toBe(0);

    await elapse("PRCCCC", 30 * SECOND);
    expect((await ro.until("players")).map((player) => player.id)).toEqual([roId]);
  });

  it.each([
    ["a player", "PRGGGG", true],
    ["a connection that never joined", "PRHHHH", false],
  ])("answers the closing handshake of %s", async (_case, code, joins) => {
    const client = await connect(await newRoom(code));
    if (joins) await client.join("Ro");

    client.socket.close(1000);

    expect(await client.closed()).toBe(1000);
  });

  it("removes a player who leaves, at once, and frees the seat", async () => {
    const { ro, fran } = await pair("PRDDDD");

    fran.send("leave");

    expect(await fran.closed()).toBe(1000);
    expect((await ro.until("players")).map((player) => player.alias)).toEqual(["Ro"]);
    expect((await (await connect("PRDDDD")).join("Luli")).players.map((player) => player.seat)).toEqual([0, 1]);
  });

  it("has no host once the host is gone (handover is a later task)", async () => {
    const { ro, fran } = await pair("PREEEE");

    ro.send("leave");

    expect((await fran.until("room")).hostId).toBeNull();
  });

  it("keeps identities and seats across hibernation", async () => {
    const { ro, fran } = await pair("PRFFFF");

    await evictDurableObject(room("PRFFFF"));
    fran.send("leave");

    expect((await ro.until("players")).map((player) => player.alias)).toEqual(["Ro"]);
  });
});

describe("connections that do not join", () => {
  it("are closed after 10 s", async () => {
    const code = await newRoom("QTAAAA");
    const silent = await connect(code);
    expect(secondsFromNow((await timer(code, "join:"))?.due_at)).toBe(10);

    await elapse(code, 10 * SECOND);

    expect(await silent.closed()).toBe(1008);
  });

  it("do not include players who joined", async () => {
    const code = await newRoom("QTBBBB");
    const client = await connect(code);
    await client.join("Ro");

    expect(await timer(code, "join:")).toBeUndefined();
    await runDurableObjectAlarm(room(code));
    expect(client.isOpen()).toBe(true);
  });

  it("leave no timer behind when they disconnect", async () => {
    const code = await newRoom("QTCCCC");
    (await connect(code)).socket.close(1000);

    await vi.waitFor(async () => expect(await timer(code, "join:")).toBeUndefined());
  });
});

describe("expiry with players", () => {
  it("is cancelled when someone joins", async () => {
    const code = await newRoom("XPAAAA");

    await (await connect(code)).join("Ro");

    expect(await timer(code, "expiry")).toBeUndefined();
  });

  it("starts 30 minutes after the last player disconnects, and joining cancels it", async () => {
    const { ro, fran } = await pair("XPBBBB");
    fran.socket.close(1000);
    await ro.until("players");
    expect(await timer("XPBBBB", "expiry")).toBeUndefined();

    ro.socket.close(1000);
    await vi.waitFor(async () => expect(await timer("XPBBBB", "expiry")).toBeDefined());
    expect(secondsFromNow((await timer("XPBBBB", "expiry"))?.due_at)).toBe(30 * 60);

    await (await connect("XPBBBB")).join("Luli");
    expect(await timer("XPBBBB", "expiry")).toBeUndefined();
  });

  it("is not postponed by a connection that never joins", async () => {
    const code = await newRoom("XPCCCC");
    const before = await timer(code, "expiry");

    (await connect(code)).socket.close(1000);
    await vi.waitFor(async () => expect(await timer(code, "join:")).toBeUndefined());

    expect(await timer(code, "expiry")).toEqual(before);
  });

  it("closes open connections with 4009", async () => {
    const code = await newRoom("XPDDDD");
    const silent = await connect(code);
    await runInDurableObject(room(code), (_room, state) => {
      state.storage.sql.exec("UPDATE timers SET due_at = due_at - ? WHERE name = 'expiry'", 30 * MINUTE);
    });

    await runDurableObjectAlarm(room(code));

    expect(await silent.closed()).toBe(4009);
    expect(await count(code).catch(() => "gone")).toBe("gone");
  });
});
