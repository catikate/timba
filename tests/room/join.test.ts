import { runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { sha256Hex } from "../../worker/codes.ts";
import { connect, HOST_KEY, newRoom } from "../support/socket.ts";

const dump = (code: string) =>
  runInDurableObject(env.ROOMS.getByName(code), (_room, state) =>
    JSON.stringify(state.storage.sql.exec("SELECT * FROM players").toArray()),
  );

describe("join", () => {
  it("welcomes the player with an identity and the room", async () => {
    const client = await connect(await newRoom("JNAAAA"));

    const welcome = await client.join("Ro", { pronouns: " elle " });

    expect(welcome.token).toMatch(/^[0-9a-f]{32}$/);
    expect(welcome.room).toEqual({
      phase: "waiting",
      settings: { players: 2, target: 15 },
      locked: false,
      hostId: null,
    });
    expect(welcome.players).toEqual([
      { id: welcome.playerId, alias: "Ro", pronouns: "elle", role: "guest", seat: 0, connected: true, muted: false },
    ]);
    expect(welcome.chat.map((line) => [line.kind, line.text])).toEqual([["system", "Ro entró a la sala"]]);
  });

  it("stores the token only as a hash", async () => {
    const code = await newRoom("JNBBBB");

    const { token } = await (await connect(code)).join("Ro");

    expect(await dump(code)).not.toContain(token);
    expect(await dump(code)).toContain(await sha256Hex(token));
  });

  it("tells the others who arrived", async () => {
    const code = await newRoom("JNCCCC", "chess");
    const first = await connect(code);
    await first.join("Ro");

    await (await connect(code)).join("Fran");

    expect((await first.until("players")).map((player) => player.alias)).toEqual(["Ro", "Fran"]);
  });

  it("gives the host role to the first join with the host key, once", async () => {
    const code = await newRoom("JNDDDD", "chess");
    const guest = await connect(code);
    await guest.join("Fran", { hostKey: "wrong" });

    const host = await (await connect(code)).join("Ro", { hostKey: HOST_KEY });
    const copycat = await (await connect(code)).join("Luli", { hostKey: HOST_KEY });

    expect(host.room.hostId).toBe(host.playerId);
    expect((await guest.until("room")).hostId).toBe(host.playerId);
    expect(copycat.players.map((player) => player.role)).toEqual(["guest", "host", "guest"]);
  });

  it.each([
    ["truco", "STTRUC", [0, 1, null]],
    ["chess", "STCHES", [0, 1, null]],
    ["sudoku", "STSUDK", [0, 1, 2, 3, null]],
  ] as const)("seats %s players in order, then spectators", async (game, name, seats) => {
    const code = await newRoom(name, game);
    let last;
    for (let i = 0; i < seats.length; i++) last = await (await connect(code)).join(`P${i}`);

    expect(last?.players.map((player) => player.seat)).toEqual(seats);
  });

  it("numbers a repeated alias", async () => {
    const code = await newRoom("JNEEEE");
    await (await connect(code)).join("Ro");

    const second = await (await connect(code)).join("ro");

    expect(second.players.map((player) => player.alias)).toEqual(["Ro", "ro 2"]);
  });

  it("gives simultaneous joins different seats and names", async () => {
    const code = await newRoom("JNFFFF", "sudoku");
    const clients = [await connect(code), await connect(code), await connect(code)];

    const welcomes = await Promise.all(clients.map((client) => client.join("Ro", { hostKey: HOST_KEY })));

    const all = welcomes.map((welcome) => welcome.players).sort((a, b) => b.length - a.length)[0] ?? [];
    expect(all.map((player) => player.seat)).toEqual([0, 1, 2]);
    expect(all.map((player) => player.alias).sort()).toEqual(["Ro", "Ro 2", "Ro 3"]);
    expect(all.filter((player) => player.role === "host")).toHaveLength(1);
  });

  it("creates one player when join is sent twice in a row", async () => {
    const client = await connect(await newRoom("JNGGGG"));

    client.send("join", { alias: "Ro" });
    client.send("join", { alias: "Fran" });
    const replies = [await client.next(), await client.next()];

    expect(replies.map((reply) => reply.t).sort()).toEqual(["error", "welcome"]);
  });
});

describe("rejected messages", () => {
  const join = JSON.stringify({ v: 1, t: "join", d: { alias: "Ro" } });

  it.each([
    ["text that is not JSON", "hello"],
    ["a missing envelope", '{"alias":"Ro"}'],
    ["an unknown type", '{"v":1,"t":"dance","d":{}}'],
    ["an unknown field", '{"v":1,"t":"join","d":{"alias":"Ro","admin":true}}'],
    ["an empty alias", '{"v":1,"t":"join","d":{"alias":"  "}}'],
    ["a forbidden character", '{"v":1,"t":"join","d":{"alias":"R\\u200bo"}}'],
    ["forbidden pronouns", '{"v":1,"t":"join","d":{"alias":"Ro","pronouns":"a\\nb"}}'],
    ["a message over 8 KB", JSON.stringify({ v: 1, t: "join", d: { alias: "Ro", token: "x".repeat(9000) } })],
    ["binary data", new Uint8Array([1, 2, 3])],
  ])("answers bad_message to %s and still allows joining", async (_case, message) => {
    const code = await newRoom("RJAAAA");
    const client = await connect(code);

    client.socket.send(message);
    expect(await client.next()).toEqual({ v: 1, t: "error", d: { code: "bad_message" } });

    client.socket.send(join);
    expect((await client.next()).t).toBe("welcome");
  });

  it("answers not_joined to anything sent before join", async () => {
    const client = await connect(await newRoom("RJBBBB"));

    client.send("leave");

    expect(await client.next()).toEqual({ v: 1, t: "error", d: { code: "not_joined" } });
  });

  it("closes with 4004 on another protocol version", async () => {
    const client = await connect(await newRoom("RJCCCC"));

    client.socket.send('{"v":2,"t":"join","d":{"alias":"Ro"}}');

    expect(await client.closed()).toBe(4004);
  });
});
