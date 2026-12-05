// Locking a room (docs/protocol.md "settings" and "Close codes", adr/0017-moderation.md).
import { evictDurableObject, runInDurableObject } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { dropNoticed, elapse, room, timer } from "../support/room.ts";
import { connect, HOST_KEY, newRoom, origin } from "../support/socket.ts";

const HOLD = 60 * 1000;

async function pair(code: string) {
  await newRoom(code, "chess");
  const ro = await connect(code);
  const roWelcome = await ro.join("Ro", { hostKey: HOST_KEY });
  const fran = await connect(code);
  const franWelcome = await fran.join("Fran");
  return { ro, fran, roWelcome, franWelcome };
}

type Client = Awaited<ReturnType<typeof connect>>;

async function lock(host: Client, locked = true) {
  host.send("settings", { locked });
  for (;;) if ((await host.until("room")).locked === locked) return;
}

// The close code a join attempt gets.
async function refused(code: string, extra: Record<string, unknown> = {}) {
  const client = await connect(code);
  client.send("join", { alias: "Dani", ...extra });
  const closed = await client.closed();
  expect(client.unread()).toBe(0);
  return closed;
}

describe("locking", () => {
  it("is announced to everyone and shown by the room lookup", async () => {
    const { ro, fran } = await pair("LKAAAA");

    await lock(ro);

    expect((await fran.until("room")).locked).toBe(true);
    const response = await exports.default.fetch(`${origin}/api/rooms/LKAAAA`);
    expect(await response.json()).toMatchObject({ locked: true });
  });

  it("refuses a newcomer with 4002, without adding them", async () => {
    const { ro } = await pair("LKBBBB");
    await lock(ro);
    await evictDurableObject(room("LKBBBB"));

    expect(await refused("LKBBBB")).toBe(4002);
    expect(await refused("LKBBBB", { token: "0".repeat(32) })).toBe(4002);
    expect(await timer("LKBBBB", "join:")).toBeUndefined();
    const players = await runInDurableObject(room("LKBBBB"), (_room, state) =>
      state.storage.sql.exec("SELECT 1 FROM players").toArray(),
    );
    expect(players).toHaveLength(2);
  });

  it("lets a held player back with their token", async () => {
    const { ro, fran, franWelcome } = await pair("LKCCCC");
    await lock(ro);
    fran.socket.close(1000);
    await dropNoticed("LKCCCC", franWelcome.playerId);

    const welcome = await (await connect("LKCCCC")).join("Fran", { token: franWelcome.token });

    expect(welcome.playerId).toBe(franWelcome.playerId);
    expect(welcome.room.locked).toBe(true);
  });

  it("refuses someone removed after 60 s, muted or not", async () => {
    const { ro, fran, franWelcome } = await pair("LKDDDD");
    ro.send("moderate", { playerId: franWelcome.playerId, op: "mute" });
    await lock(ro);
    fran.socket.close(1000);
    await dropNoticed("LKDDDD", franWelcome.playerId);
    await elapse("LKDDDD", HOLD);

    expect(await refused("LKDDDD", { token: franWelcome.token })).toBe(4002);
  });

  it("can be undone", async () => {
    const { ro } = await pair("LKEEEE");
    await lock(ro);

    await lock(ro, false);

    const welcome = await (await connect("LKEEEE")).join("Dani");
    expect(welcome.room.locked).toBe(false);
  });

  it("clears when the last player is removed", async () => {
    const code = await newRoom("LKFFFF");
    const ro = await connect(code);
    const roWelcome = await ro.join("Ro", { hostKey: HOST_KEY });
    await lock(ro);
    ro.socket.close(1000);
    await dropNoticed(code, roWelcome.playerId);
    await elapse(code, HOLD);

    const welcome = await (await connect(code)).join("Ro");

    expect(welcome.room).toMatchObject({ locked: false, hostId: welcome.playerId });
  });

  it("stays while a held player may still return", async () => {
    const { ro, fran, franWelcome } = await pair("LKGGGG");
    await lock(ro);
    fran.socket.close(1000);
    await dropNoticed("LKGGGG", franWelcome.playerId);

    ro.send("leave");
    await ro.closed();

    expect(await refused("LKGGGG")).toBe(4002);
  });

  it("answers not_host to a guest", async () => {
    const { fran } = await pair("LKHHHH");

    fran.send("settings", { locked: true });

    expect(await fran.until("error")).toEqual({ code: "not_host" });
    expect((await (await connect("LKHHHH")).join("Dani")).room.locked).toBe(false);
  });

  it("answers illegal_action outside the waiting room", async () => {
    const { ro } = await pair("LKJJJJ");
    // No message starts a game yet, so the phase is set by hand.
    await runInDurableObject(room("LKJJJJ"), (_room, state) => {
      state.storage.sql.exec("UPDATE meta SET value = 'playing' WHERE key = 'phase'");
    });

    ro.send("settings", { locked: true });

    expect(await ro.until("error")).toEqual({ code: "illegal_action" });
  });

  it.each([
    ["no locked value", {}],
    ["a value that is not a boolean", { locked: "yes" }],
    // Game settings arrive with the game tasks.
    ["a game setting", { locked: true, players: 4 }],
  ])("answers bad_message to %s", async (_case, d) => {
    const code = `LK${"players" in d ? "KKKK" : "locked" in d ? "MMMM" : "NNNN"}`;
    const { ro } = await pair(code);

    ro.send("settings", d);

    expect(await ro.until("error")).toEqual({ code: "bad_message" });
  });
});
