import { runInDurableObject } from "cloudflare:test";
import { env, exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { createdRoom } from "../../shared/protocol.ts";
import { sha256Hex } from "../../worker/codes.ts";
import { createWithFreeCode } from "../../worker/create.ts";

const origin = "http://example.com";
const tables = (code: string) =>
  runInDurableObject(env.ROOMS.getByName(code), (_room, state) =>
    state.storage.sql
      .exec<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE '\\_%' ESCAPE '\\'")
      .toArray()
      .map((row) => row.name),
  );

describe("room storage", () => {
  it("writes nothing when an unknown code is looked up", async () => {
    await exports.default.fetch(`${origin}/api/rooms/QQQQQQ`);

    expect(await tables("QQQQQQ")).toEqual([]);
  });

  it("stores the host key only as a hash", async () => {
    const response = await exports.default.fetch(`${origin}/api/rooms`, {
      method: "POST",
      headers: { origin },
      body: '{"game":"chess"}',
    });
    const { code, hostKey } = createdRoom.parse(await response.json());

    const stored = await runInDurableObject(env.ROOMS.getByName(code), (_room, state) =>
      JSON.stringify(state.storage.sql.exec("SELECT key, value FROM meta").toArray()),
    );

    expect(stored).not.toContain(hostKey);
    expect(stored).toContain(await sha256Hex(hostKey));
  });

  it("does not overwrite a room that already exists", async () => {
    const room = env.ROOMS.getByName("AAAAAA");

    expect(await room.init("chess", "first")).toBe(true);
    expect(await room.init("truco", "second")).toBe(false);
    expect((await room.summary())?.game).toBe("chess");
  });
});

describe("code collisions", () => {
  it("retries with another code until one is free", async () => {
    const codes = ["TAKEN2", "TAKEN3", "FREE22"];

    const code = await createWithFreeCode(
      () => codes.shift() ?? "",
      async (candidate) => candidate === "FREE22",
    );

    expect(code).toBe("FREE22");
  });

  it("gives up after a few attempts instead of looping", async () => {
    let attempts = 0;

    const code = await createWithFreeCode(
      () => "TAKEN2",
      async () => (attempts++, false),
    );

    expect(code).toBeNull();
    expect(attempts).toBe(5);
  });
});
