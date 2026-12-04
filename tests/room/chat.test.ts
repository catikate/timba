// Room chat (docs/protocol.md, docs/architecture.md "Storage", adr/0016-chat.md).
import { evictDurableObject, runInDurableObject } from "cloudflare:test";
import { describe, expect, it, vi } from "vitest";
import { dropNoticed, elapse, room, timer } from "../support/room.ts";
import { connect, HOST_KEY, newRoom } from "../support/socket.ts";

type Client = Awaited<ReturnType<typeof connect>>;

// The next chat line written by a person, skipping system lines.
async function said(client: Client) {
  for (;;) {
    const line = await client.until("chat");
    if (line.kind === "user") return line;
  }
}

async function pair(code: string, game: "chess" | "garabato" = "chess") {
  await newRoom(code, game);
  const ro = await connect(code);
  const roWelcome = await ro.join("Ro", { hostKey: HOST_KEY });
  const fran = await connect(code);
  const franWelcome = await fran.join("Fran");
  await ro.until("players"); // the arrival line comes before it
  return { ro, fran, roWelcome, franWelcome };
}

const stored = (code: string) =>
  runInDurableObject(room(code), (_room, state) => state.storage.sql.exec("SELECT * FROM chat").toArray().length);

describe("chat", () => {
  it("reaches everyone, the sender included, in order", async () => {
    const { ro, fran, franWelcome } = await pair("CHAAAA");
    const before = Date.now();

    fran.send("chat", { text: "truco" });
    fran.send("chat", { text: "quiero" });

    const first = await said(ro);
    const second = await said(ro);
    expect(first).toMatchObject({ playerId: franWelcome.playerId, alias: "Fran", text: "truco", kind: "user" });
    expect(first.ts).toBeGreaterThanOrEqual(before);
    expect(second.text).toBe("quiero");
    expect(second.seq).toBe(first.seq + 1);
    expect(await said(fran)).toEqual(first);
  });

  it("lets a spectator talk", async () => {
    const { ro } = await pair("CHBBBB");
    const luli = await connect("CHBBBB");
    const welcome = await luli.join("Luli");
    expect(welcome.players.at(-1)?.seat).toBeNull();

    luli.send("chat", { text: "miro nomás" });

    expect((await said(ro)).alias).toBe("Luli");
  });

  it("relays the cleaned text", async () => {
    const { ro, fran } = await pair("CHCCCC");

    fran.send("chat", { text: "  ho\u200Bla\ncomo va " });

    expect((await said(ro)).text).toBe("hola como va");
  });

  it.each([
    ["an empty message", { text: "  " }],
    ["a message over 300 characters", { text: "a".repeat(301) }],
    ["a missing text", {}],
    ["an extra field", { text: "hola", alias: "Ro" }],
  ])("answers bad_message to %s and relays nothing", async (_case, d) => {
    const { ro, fran } = await pair("CHDDDD");

    fran.send("chat", d);
    expect(await fran.until("error")).toEqual({ code: "bad_message" });
    fran.send("chat", { text: "después" });

    expect((await said(ro)).text).toBe("después");
  });

  it("answers not_joined to a connection that has not joined", async () => {
    const client = await connect(await newRoom("CHEEEE"));

    client.send("chat", { text: "hola" });

    expect(await client.next()).toEqual({ v: 1, t: "error", d: { code: "not_joined" } });
  });
});

describe("history", () => {
  it("is given to whoever joins, and survives hibernation", async () => {
    const { ro, fran } = await pair("CHFFFF");
    fran.send("chat", { text: "hola" });
    await said(ro);
    await evictDurableObject(room("CHFFFF"));

    const welcome = await (await connect("CHFFFF")).join("Luli");

    expect(welcome.chat.map((line) => [line.kind, line.text])).toEqual([
      ["system", "Ro entró a la sala"],
      ["system", "Fran entró a la sala"],
      ["user", "hola"],
      ["system", "Luli entró a la sala"],
    ]);
    expect(welcome.chat.map((line) => line.seq)).toEqual([1, 2, 3, 4]);
  });

  it("keeps the last 50 lines", async () => {
    const code = await newRoom("CHGGGG", "sudoku");
    const clients: Client[] = [];
    for (let i = 0; i < 11; i++) {
      const client = await connect(code);
      await client.join(`P${i}`);
      clients.push(client);
    }
    for (const [i, client] of clients.entries()) {
      for (let n = 0; n < 5; n++) client.send("chat", { text: `${i}-${n}` });
      for (;;) if ((await said(client)).text === `${i}-4`) break;
    }

    const welcome = await (await connect(code)).join("Luli");

    expect(welcome.chat).toHaveLength(50);
    expect(welcome.chat[0]?.text).toBe("1-1");
    expect(welcome.chat.at(-1)?.text).toBe("Luli entró a la sala");
    expect(await stored(code)).toBe(50);
  });
});

describe("system lines", () => {
  it("announce an arrival to the others", async () => {
    const code = await newRoom("CHHHHH", "chess");
    const ro = await connect(code);
    await ro.join("Ro");

    const fran = await (await connect(code)).join("Fran");

    expect(await ro.until("chat")).toMatchObject({
      kind: "system",
      playerId: fran.playerId,
      alias: "Fran",
      text: "Fran entró a la sala",
    });
  });

  it("announce someone who leaves", async () => {
    const { ro, fran, franWelcome } = await pair("CHJJJJ");

    fran.send("leave");

    expect(await ro.until("chat")).toMatchObject({
      kind: "system",
      playerId: franWelcome.playerId,
      text: "Fran se fue de la sala",
    });
  });

  it("say nothing about a drop and return, and announce a removal after 60 s", async () => {
    const { ro, fran, franWelcome } = await pair("CHKKKK");
    fran.socket.close(1000);
    await dropNoticed("CHKKKK", franWelcome.playerId);
    const back = await connect("CHKKKK");
    const welcome = await back.join("Fran", { token: franWelcome.token });
    expect(welcome.chat).toHaveLength(2);
    expect(await stored("CHKKKK")).toBe(2);

    back.socket.close(1000);
    await dropNoticed("CHKKKK", franWelcome.playerId);
    await elapse("CHKKKK", 60 * 1000);

    expect((await ro.until("chat")).text).toBe("Fran se fue de la sala");
    expect(await stored("CHKKKK")).toBe(3);
  });
});

describe("limits", () => {
  const flood = (client: Client, times: number) => {
    for (let n = 0; n < times; n++) client.send("chat", { text: `m${n}` });
  };

  it.each([
    ["chess", "CHMMMM", 5],
    ["garabato", "CHNNNN", 10],
  ] as const)("allows %s players %s messages per 5 s", async (game, code, limit) => {
    const { fran } = await pair(code, game);

    flood(fran, limit + 1);

    expect(await fran.until("error")).toEqual({ code: "rate_limited" });
    expect(await stored(code)).toBe(2 + limit);
  });

  it("counts each connection on its own", async () => {
    const { ro, fran } = await pair("CHPPPP");
    flood(fran, 6);
    await fran.until("error");

    ro.send("chat", { text: "yo sí" });

    for (;;) if ((await said(ro)).text === "yo sí") break;
  });

  it("closes with 4008 on the 20th refused message, as a drop", async () => {
    const { ro, fran, franWelcome } = await pair("CHQQQQ");

    flood(fran, 5 + 20);

    expect(await fran.closed()).toBe(4008);
    await vi.waitFor(async () => expect(await timer("CHQQQQ", `leave:${franWelcome.playerId}`)).toBeDefined());
    expect(await ro.until("players")).toContainEqual(
      expect.objectContaining({ id: franWelcome.playerId, connected: false }),
    );
    expect(await stored("CHQQQQ")).toBe(7);
  });

  it("starts the 60 s hold without waiting for the other end to answer the close", async () => {
    const code = await newRoom("CHRRRR");
    await (await connect(code)).join("Ro");

    // Looks at the room straight after closing, before any reply from the client can be handled.
    const held = await runInDurableObject(room(code), async (instance, state) => {
      const [ws] = state.getWebSockets();
      if (!ws) throw new Error("no socket");
      for (let n = 0; n < 25; n++) await instance.webSocketMessage(ws, '{"v":1,"t":"chat","d":{"text":"a"}}');
      return state.storage.sql.exec("SELECT 1 FROM timers WHERE name LIKE 'leave:%'").toArray().length;
    });

    expect(held).toBe(1);
  });
});
