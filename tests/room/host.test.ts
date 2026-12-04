// Host handover (docs/architecture.md "Room lifecycle").
import { describe, expect, it } from "vitest";
import { dropNoticed, elapse } from "../support/room.ts";
import { connect, HOST_KEY, newRoom } from "../support/socket.ts";

const SECOND = 1000;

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

describe("host handover", () => {
  it("keeps the role for a host who returns within 60 s", async () => {
    const { ro, roWelcome } = await trio("HSAAAA");
    ro.socket.close(1000);
    await dropNoticed("HSAAAA", roWelcome.playerId);
    await elapse("HSAAAA", 30 * SECOND);

    const welcome = await (await connect("HSAAAA")).join("Ro", { token: roWelcome.token });

    expect(welcome.room.hostId).toBe(roWelcome.playerId);
    expect(welcome.players.map((player) => player.role)).toEqual(["host", "guest", "guest"]);
  });

  it("passes after 60 s to the earliest joiner who is online, even one who reconnected", async () => {
    const { ro, fran, luli, roWelcome, franWelcome } = await trio("HSBBBB");
    fran.socket.close(1000);
    await dropNoticed("HSBBBB", franWelcome.playerId);
    const franAgain = await connect("HSBBBB");
    await franAgain.join("Fran", { token: franWelcome.token });
    ro.socket.close(1000);
    await dropNoticed("HSBBBB", roWelcome.playerId);

    await elapse("HSBBBB", 60 * SECOND);

    expect((await luli.until("room")).hostId).toBe(franWelcome.playerId);
    expect((await franAgain.until("room")).hostId).toBe(franWelcome.playerId);
    const welcome = await (await connect("HSBBBB")).join("Dani");
    expect(welcome.players.map((player) => [player.alias, player.role])).toEqual([
      ["Fran", "host"],
      ["Luli", "guest"],
      ["Dani", "guest"],
    ]);
  });

  it("skips an earlier joiner who is disconnected at that moment", async () => {
    const { ro, fran, luli, roWelcome, franWelcome, luliWelcome } = await trio("HSCCCC");
    ro.socket.close(1000);
    await dropNoticed("HSCCCC", roWelcome.playerId);
    await elapse("HSCCCC", 30 * SECOND);
    fran.socket.close(1000);
    await dropNoticed("HSCCCC", franWelcome.playerId);

    await elapse("HSCCCC", 30 * SECOND);

    expect((await luli.until("room")).hostId).toBe(luliWelcome.playerId);
  });

  it("passes at once when the host leaves", async () => {
    const { ro, fran, franWelcome } = await trio("HSDDDD");

    ro.send("leave");

    expect((await fran.until("room")).hostId).toBe(franWelcome.playerId);
  });

  it("goes to the next to join when nobody was online", async () => {
    const code = await newRoom("HSEEEE");
    const ro = await connect(code);
    const { playerId } = await ro.join("Ro", { hostKey: HOST_KEY });
    ro.socket.close(1000);
    await dropNoticed(code, playerId);
    await elapse(code, 60 * SECOND);

    const welcome = await (await connect(code)).join("Fran");

    expect(welcome.room.hostId).toBe(welcome.playerId);
    expect(welcome.players).toEqual([expect.objectContaining({ alias: "Fran", role: "host" })]);
  });

  it("goes to the next to return when nobody was online", async () => {
    const { ro, fran, luli, roWelcome, franWelcome } = await trio("HSFFFF");
    luli.send("leave");
    await luli.closed();
    ro.socket.close(1000);
    await dropNoticed("HSFFFF", roWelcome.playerId);
    await elapse("HSFFFF", 30 * SECOND);
    fran.socket.close(1000);
    await dropNoticed("HSFFFF", franWelcome.playerId);
    await elapse("HSFFFF", 30 * SECOND);

    const welcome = await (await connect("HSFFFF")).join("Fran", { token: franWelcome.token });

    expect(welcome.room.hostId).toBe(franWelcome.playerId);
    expect(welcome.players).toEqual([expect.objectContaining({ id: franWelcome.playerId, role: "host" })]);
  });

  it("is not given away before the creator has taken it", async () => {
    const code = await newRoom("HSGGGG");
    const guest = await connect(code);
    const first = await guest.join("Fran");

    const creator = await (await connect(code)).join("Ro", { hostKey: HOST_KEY });

    expect(first.room.hostId).toBeNull();
    expect(creator.room.hostId).toBe(creator.playerId);
  });
});
