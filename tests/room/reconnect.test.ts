// Returning with the saved token (docs/protocol.md "Client to server" and "Close codes").
import { evictDurableObject, runInDurableObject } from "cloudflare:test";
import { describe, expect, it, vi } from "vitest";
import { dropNoticed, elapse, room, timer } from "../support/room.ts";
import { connect, HOST_KEY, newRoom } from "../support/socket.ts";

const HOLD = 60 * 1000;

async function pair(code: string) {
  await newRoom(code, "chess");
  const ro = await connect(code);
  const roWelcome = await ro.join("Ro", { hostKey: HOST_KEY });
  const fran = await connect(code);
  const franWelcome = await fran.join("Fran", { pronouns: "elle" });
  await ro.until("players");
  return { ro, fran, roWelcome, franWelcome };
}

describe("returning with a token", () => {
  it("resumes the same player and seat, keeping the stored name", async () => {
    const { ro, fran, franWelcome } = await pair("RCAAAA");
    const { playerId, token } = franWelcome;
    fran.socket.close(1000);
    await ro.until("players");

    const welcome = await (await connect("RCAAAA")).join("Someone else", { token });

    expect(welcome.playerId).toBe(playerId);
    expect(welcome.token).toBe(token);
    const expected = { id: playerId, alias: "Fran", pronouns: "elle", seat: 1, connected: true };
    expect(welcome.players).toHaveLength(2);
    expect(welcome.players).toContainEqual(expect.objectContaining(expected));
    expect(await ro.until("players")).toContainEqual(expect.objectContaining(expected));
    expect(await timer("RCAAAA", "leave:")).toBeUndefined();
  });

  it("joins as a new player once the 60 s hold is over", async () => {
    const { ro, fran, franWelcome } = await pair("RCBBBB");
    fran.socket.close(1000);
    await ro.until("players");
    await elapse("RCBBBB", HOLD);

    const welcome = await (await connect("RCBBBB")).join("Fran", { token: franWelcome.token });

    expect(welcome.playerId).not.toBe(franWelcome.playerId);
    expect(welcome.token).not.toBe(franWelcome.token);
  });

  it("joins as a new player with a token the room does not know", async () => {
    await pair("RCCCCC");

    const welcome = await (await connect("RCCCCC")).join("Luli", { token: "0".repeat(32) });

    expect(welcome.players.map((player) => player.alias)).toEqual(["Ro", "Fran", "Luli"]);
    expect(welcome.token).not.toBe("0".repeat(32));
  });

  it("closes the older connection with 4003, without the player ever dropping", async () => {
    const { ro, fran, franWelcome } = await pair("RCDDDD");

    const welcome = await (await connect("RCDDDD")).join("Fran", { token: franWelcome.token });

    expect(await fran.closed()).toBe(4003);
    expect(welcome.playerId).toBe(franWelcome.playerId);
    expect(welcome.players.map((player) => player.connected)).toEqual([true, true]);
    expect((await ro.until("players")).map((player) => player.connected)).toEqual([true, true]);
    expect(await timer("RCDDDD", "leave:")).toBeUndefined();
    expect(ro.unread()).toBe(0);
  });

  it("ignores anything still arriving from the replaced connection", async () => {
    const code = await newRoom("RCEEEE");
    await (await connect(code)).join("Ro");

    const attempt = runInDurableObject(room(code), async (instance, state) => {
      const [ws] = state.getWebSockets();
      if (!ws) throw new Error("no socket");
      ws.serializeAttachment({ socketId: "replaced" });
      ws.close(4003);
      await instance.webSocketMessage(ws, '{"v":1,"t":"leave","d":{}}');
    });

    await expect(attempt).resolves.toBeUndefined();
  });

  it("leaves one live connection when two return at once", async () => {
    const { fran, franWelcome } = await pair("RCFFFF");
    const clients = [await connect("RCFFFF"), await connect("RCFFFF")];

    const welcomes = await Promise.all(clients.map((client) => client.join("Fran", { token: franWelcome.token })));

    expect(await fran.closed()).toBe(4003);
    expect(welcomes.map((welcome) => welcome.playerId)).toEqual([franWelcome.playerId, franWelcome.playerId]);
    await vi.waitFor(() => expect(clients.filter((client) => client.isOpen())).toHaveLength(1));
  });

  it("works after hibernation", async () => {
    const { franWelcome, fran } = await pair("RCGGGG");
    await evictDurableObject(room("RCGGGG"));

    const welcome = await (await connect("RCGGGG")).join("Fran", { token: franWelcome.token });

    expect(await fran.closed()).toBe(4003);
    expect(welcome.playerId).toBe(franWelcome.playerId);
  });

  it("cancels the expiry of an empty room", async () => {
    const code = await newRoom("RCHHHH");
    const ro = await connect(code);
    const { playerId, token } = await ro.join("Ro");
    ro.socket.close(1000);
    await dropNoticed(code, playerId);

    await (await connect(code)).join("Ro", { token });

    expect(await timer(code, "expiry")).toBeUndefined();
  });

  it("is refused with 4002 when others filled the room meanwhile", async () => {
    const code = await newRoom("RCJJJJ", "sudoku");
    const ro = await connect(code);
    const { playerId } = await ro.join("Ro");
    ro.socket.close(1000);
    await dropNoticed(code, playerId);
    for (let i = 0; i < 12; i++) await connect(code);

    expect(await (await connect(code)).closed()).toBe(4002);
  });
});
