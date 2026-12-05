// Mute, unmute and kick (docs/protocol.md "moderate", adr/0017-moderation.md).
import { evictDurableObject, runInDurableObject } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { dropNoticed, elapse, room, timer } from "../support/room.ts";
import { connect, HOST_KEY, newRoom } from "../support/socket.ts";

const HOLD = 60 * 1000;
type Client = Awaited<ReturnType<typeof connect>>;

async function trio(code: string) {
  await newRoom(code, "chess");
  const ro = await connect(code);
  const roWelcome = await ro.join("Ro", { hostKey: HOST_KEY });
  const fran = await connect(code);
  const franWelcome = await fran.join("Fran");
  const luli = await connect(code);
  const luliWelcome = await luli.join("Luli");
  return { ro, fran, luli, roWelcome, franWelcome, luliWelcome };
}

// Reads player lists until one satisfies the check.
async function listWhere(client: Client, check: (list: Awaited<ReturnType<typeof listOf>>) => boolean) {
  for (;;) {
    const list = await listOf(client);
    if (check(list)) return list;
  }
}
const listOf = (client: Client) => client.until("players");

const mutedIs = (client: Client, playerId: string, muted: boolean) =>
  listWhere(client, (list) => list.some((player) => player.id === playerId && player.muted === muted));

async function said(client: Client) {
  for (;;) {
    const line = await client.until("chat");
    if (line.kind === "user") return line;
  }
}

const chatLines = (code: string) =>
  runInDurableObject(room(code), (_room, state) =>
    state.storage.sql.exec<{ text: string }>("SELECT text FROM chat ORDER BY seq").toArray().map((row) => row.text),
  );

describe("mute", () => {
  it("is shown to everyone and refuses the muted player's chat", async () => {
    const { ro, fran, luli, franWelcome } = await trio("MDAAAA");

    ro.send("moderate", { playerId: franWelcome.playerId, op: "mute" });
    await mutedIs(ro, franWelcome.playerId, true);
    await mutedIs(fran, franWelcome.playerId, true);
    await mutedIs(luli, franWelcome.playerId, true);
    fran.send("chat", { text: "no sale" });

    expect(await fran.until("error")).toEqual({ code: "muted" });
    expect(await chatLines("MDAAAA")).not.toContain("no sale");
  });

  it("posts no chat line", async () => {
    const { ro, franWelcome } = await trio("MDBBBB");
    const before = await chatLines("MDBBBB");

    ro.send("moderate", { playerId: franWelcome.playerId, op: "mute" });
    await mutedIs(ro, franWelcome.playerId, true);
    ro.send("moderate", { playerId: franWelcome.playerId, op: "unmute" });
    await mutedIs(ro, franWelcome.playerId, false);

    expect(await chatLines("MDBBBB")).toEqual(before);
  });

  it("is lifted by unmute", async () => {
    const { ro, fran, franWelcome } = await trio("MDCCCC");
    ro.send("moderate", { playerId: franWelcome.playerId, op: "mute" });
    await mutedIs(fran, franWelcome.playerId, true);

    ro.send("moderate", { playerId: franWelcome.playerId, op: "unmute" });
    await mutedIs(fran, franWelcome.playerId, false);
    fran.send("chat", { text: "volví" });

    expect((await said(ro)).text).toBe("volví");
  });

  it("counts a muted player's messages against the rate limit", async () => {
    const { ro, fran, franWelcome } = await trio("MDDDDD");
    ro.send("moderate", { playerId: franWelcome.playerId, op: "mute" });
    await mutedIs(fran, franWelcome.playerId, true);

    for (let n = 0; n < 6; n++) fran.send("chat", { text: "x" });

    for (let n = 0; n < 5; n++) expect(await fran.until("error")).toEqual({ code: "muted" });
    expect(await fran.until("error")).toEqual({ code: "rate_limited" });
  });

  it("survives a return within 60 s and hibernation", async () => {
    const { ro, fran, franWelcome } = await trio("MDEEEE");
    ro.send("moderate", { playerId: franWelcome.playerId, op: "mute" });
    await mutedIs(ro, franWelcome.playerId, true);
    fran.socket.close(1000);
    await dropNoticed("MDEEEE", franWelcome.playerId);
    await evictDurableObject(room("MDEEEE"));

    const welcome = await (await connect("MDEEEE")).join("Fran", { token: franWelcome.token });

    expect(welcome.players).toContainEqual(expect.objectContaining({ id: franWelcome.playerId, muted: true }));
  });

  it.each([
    ["leaving", "MDFFFF"],
    ["being removed after 60 s", "MDGGGG"],
  ])("survives %s and joining again with the same token, twice over", async (how, code) => {
    const { ro, fran, franWelcome } = await trio(code);
    ro.send("moderate", { playerId: franWelcome.playerId, op: "mute" });
    await mutedIs(ro, franWelcome.playerId, true);
    let client = fran;
    let welcome = franWelcome;

    for (let round = 0; round < 2; round++) {
      if (how === "leaving") {
        client.send("leave");
        await client.closed();
      } else {
        client.socket.close(1000);
        await dropNoticed(code, welcome.playerId);
        await elapse(code, HOLD);
      }
      client = await connect(code);
      const next = await client.join("Otro nombre", { token: welcome.token });

      expect(next.playerId).not.toBe(welcome.playerId);
      expect(next.token).toBe(franWelcome.token);
      expect(next.players).toContainEqual(expect.objectContaining({ id: next.playerId, muted: true }));
      welcome = next;
    }
  });
});

describe("kick", () => {
  it("closes the player's connection with 4000 and removes them at once", async () => {
    const { ro, fran, luli, franWelcome } = await trio("KKAAAA");

    ro.send("moderate", { playerId: franWelcome.playerId, op: "kick" });

    expect(await fran.closed()).toBe(4000);
    const gone = (list: { id: string }[]) => list.every((player) => player.id !== franWelcome.playerId);
    expect(await listWhere(ro, gone)).toHaveLength(2);
    expect(await listWhere(luli, gone)).toHaveLength(2);
    expect(await timer("KKAAAA", "leave:")).toBeUndefined();
  });

  it("says so in the chat, instead of saying they left", async () => {
    const { ro, luli, franWelcome } = await trio("KKBBBB");

    ro.send("moderate", { playerId: franWelcome.playerId, op: "kick" });

    for (;;) {
      const line = await luli.until("chat");
      if (line.playerId !== franWelcome.playerId) continue;
      expect(line).toMatchObject({ kind: "system", alias: "Fran", text: "Sacaron a Fran de la sala" });
      break;
    }
    expect(await chatLines("KKBBBB")).not.toContain("Fran se fue de la sala");
  });

  it("refuses the kicked token with 4000 from then on", async () => {
    const { ro, fran, franWelcome } = await trio("KKCCCC");
    ro.send("moderate", { playerId: franWelcome.playerId, op: "kick" });
    await fran.closed();
    await evictDurableObject(room("KKCCCC"));

    const back = await connect("KKCCCC");
    back.send("join", { alias: "Fran", token: franWelcome.token });

    expect(await back.closed()).toBe(4000);
    expect(back.unread()).toBe(0);
    expect(await timer("KKCCCC", "join:")).toBeUndefined();
    const welcome = await (await connect("KKCCCC")).join("Dani");
    expect(welcome.players.map((player) => player.alias)).toEqual(["Ro", "Luli", "Dani"]);
  });

  it("lets the same person back as a stranger without the token (a stated limit)", async () => {
    const { ro, fran, franWelcome } = await trio("KKDDDD");
    ro.send("moderate", { playerId: franWelcome.playerId, op: "kick" });
    await fran.closed();

    const welcome = await (await connect("KKDDDD")).join("Fran");

    expect(welcome.playerId).not.toBe(franWelcome.playerId);
  });

  it("works on a player who is disconnected", async () => {
    const { ro, fran, franWelcome } = await trio("KKEEEE");
    fran.socket.close(1000);
    await dropNoticed("KKEEEE", franWelcome.playerId);

    ro.send("moderate", { playerId: franWelcome.playerId, op: "kick" });
    await listWhere(ro, (list) => list.length === 2);
    const back = await connect("KKEEEE");
    back.send("join", { alias: "Fran", token: franWelcome.token });

    expect(await back.closed()).toBe(4000);
    expect(await timer("KKEEEE", "leave:")).toBeUndefined();
  });
});

describe("who may moderate", () => {
  it.each(["mute", "unmute", "kick"])("answers not_host to a guest sending %s", async (op) => {
    const code = `WM${op === "mute" ? "AAAA" : op === "kick" ? "BBBB" : "CCCC"}`;
    const { fran, luli, luliWelcome } = await trio(code);

    fran.send("moderate", { playerId: luliWelcome.playerId, op });

    expect(await fran.until("error")).toEqual({ code: "not_host" });
    expect(luli.isOpen()).toBe(true);
    const welcome = await (await connect(code)).join("Dani");
    expect(welcome.players).toHaveLength(4);
    expect(welcome.players.map((player) => player.muted)).toEqual([false, false, false, false]);
  });

  it("answers bad_message to a host moderating themselves or nobody, or an unknown op", async () => {
    const { ro, roWelcome, franWelcome } = await trio("WMDDDD");

    for (const d of [
      { playerId: roWelcome.playerId, op: "kick" },
      { playerId: roWelcome.playerId, op: "mute" },
      { playerId: "nobody", op: "kick" },
      { playerId: franWelcome.playerId, op: "ban" },
    ]) {
      ro.send("moderate", d);
      expect(await ro.until("error")).toEqual({ code: "bad_message" });
    }
    expect(ro.isOpen()).toBe(true);
  });

  it("answers not_joined before join", async () => {
    const client = await connect(await newRoom("WMEEEE"));

    client.send("moderate", { playerId: "x", op: "kick" });

    expect(await client.next()).toEqual({ v: 1, t: "error", d: { code: "not_joined" } });
  });
});

describe("a muted player and the host role", () => {
  it("is passed over when someone unmuted is online", async () => {
    const { ro, fran, luli, franWelcome, luliWelcome } = await trio("MHAAAA");
    ro.send("moderate", { playerId: franWelcome.playerId, op: "mute" });
    await mutedIs(ro, franWelcome.playerId, true);

    ro.send("leave");

    expect((await luli.until("room")).hostId).toBe(luliWelcome.playerId);
    await mutedIs(fran, franWelcome.playerId, true);
  });

  it("takes it, unmuted, when only muted players are online", async () => {
    const { ro, fran, luli, franWelcome } = await trio("MHBBBB");
    luli.send("leave");
    await luli.closed();
    ro.send("moderate", { playerId: franWelcome.playerId, op: "mute" });
    await mutedIs(fran, franWelcome.playerId, true);

    ro.send("leave");

    expect((await fran.until("room")).hostId).toBe(franWelcome.playerId);
    await mutedIs(fran, franWelcome.playerId, false);
    fran.send("chat", { text: "mando yo" });
    expect((await said(fran)).text).toBe("mando yo");
  });

  it("is unmuted on taking over an empty room", async () => {
    const { ro, fran, luli, roWelcome, franWelcome } = await trio("MHCCCC");
    luli.send("leave");
    await luli.closed();
    ro.send("moderate", { playerId: franWelcome.playerId, op: "mute" });
    await mutedIs(ro, franWelcome.playerId, true);
    fran.send("leave");
    await fran.closed();
    ro.socket.close(1000);
    await dropNoticed("MHCCCC", roWelcome.playerId);
    await elapse("MHCCCC", HOLD);

    const welcome = await (await connect("MHCCCC")).join("Fran", { token: franWelcome.token });

    expect(welcome.room.hostId).toBe(welcome.playerId);
    expect(welcome.players).toEqual([expect.objectContaining({ id: welcome.playerId, muted: false })]);
  });
});
