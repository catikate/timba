import { runDurableObjectAlarm, runInDurableObject } from "cloudflare:test";
import { env, exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { sha256Hex } from "../../worker/codes.ts";

const WINDOW = 10 * 60 * 1000;

const stored = (name: string) =>
  runInDurableObject(env.LIMITER.getByName(name), (_limiter, state) => {
    const found = state.storage.sql.exec("SELECT 1 FROM sqlite_master WHERE name = 'hits'").toArray().length;
    return found ? state.storage.sql.exec<{ at: number }>("SELECT at FROM hits ORDER BY at").toArray() : null;
  });
const age = (name: string, by: number) =>
  runInDurableObject(env.LIMITER.getByName(name), (_limiter, state) => {
    state.storage.sql.exec("UPDATE hits SET at = at - ?", by);
  });
const take = async (name: string, times: number) => {
  const results: boolean[] = [];
  for (let i = 0; i < times; i++) results.push(await env.LIMITER.getByName(name).take());
  return results;
};

describe("limiter", () => {
  it("is keyed by the salted hash of the IP and stores only times", async () => {
    const ip = "198.51.100.7";
    await exports.default.fetch("http://example.com/api/rooms", {
      method: "POST",
      headers: { origin: "http://example.com", "cf-connecting-ip": ip },
      body: '{"game":"chess"}',
    });

    const name = await sha256Hex(ip + env.IP_SALT);
    const rows = await runInDurableObject(env.LIMITER.getByName(name), (_limiter, state) =>
      state.storage.sql.exec("SELECT * FROM hits").toArray(),
    );

    expect(rows).toEqual([{ at: expect.any(Number) as number }]);
  });

  it("writes nothing for refused attempts", async () => {
    expect(await take("refused", 13)).toEqual([...Array(10).fill(true), false, false, false]);
    expect(await stored("refused")).toHaveLength(10);
  });

  it("allows again once the attempts are older than 10 minutes", async () => {
    await take("sliding", 10);
    await age("sliding", WINDOW);

    expect(await take("sliding", 1)).toEqual([true]);
    expect(await stored("sliding")).toHaveLength(1);
  });

  it("sets its alarm for when the newest attempt expires", async () => {
    await take("alarm", 2);

    const alarm = await runInDurableObject(env.LIMITER.getByName("alarm"), (_limiter, state) =>
      state.storage.getAlarm(),
    );

    expect(alarm).toBe(((await stored("alarm"))?.at(-1)?.at ?? 0) + WINDOW);
  });

  it("deletes everything when the alarm fires after the window", async () => {
    await take("expired", 3);
    await age("expired", WINDOW);

    expect(await runDurableObjectAlarm(env.LIMITER.getByName("expired"))).toBe(true);
    expect(await stored("expired")).toBeNull();
  });

  it("keeps recent attempts if the alarm fires early", async () => {
    await take("early", 3);

    await runDurableObjectAlarm(env.LIMITER.getByName("early"));

    expect(await stored("early")).toHaveLength(3);
    const alarm = await runInDurableObject(env.LIMITER.getByName("early"), (_limiter, state) =>
      state.storage.getAlarm(),
    );
    expect(alarm).not.toBeNull();
  });
});
