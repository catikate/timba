import { runDurableObjectAlarm, runInDurableObject } from "cloudflare:test";
import { env, exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

const TTL = 30 * 60 * 1000;

const room = (code: string) => env.ROOMS.getByName(code);
const tables = (code: string) =>
  runInDurableObject(room(code), (_room, state) =>
    state.storage.sql
      .exec<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE '\\_%' ESCAPE '\\'")
      .toArray()
      .map((row) => row.name),
  );
const alarmOf = (code: string) => runInDurableObject(room(code), (_room, state) => state.storage.getAlarm());
const makeDue = (code: string) =>
  runInDurableObject(room(code), (_room, state) => {
    state.storage.sql.exec("UPDATE timers SET due_at = due_at - ?", TTL);
  });

describe("expiry of a room nobody joins", () => {
  it("is scheduled 30 minutes after creation", async () => {
    const before = Date.now();
    await room("EXPAAA").init("chess", "hash");
    const after = Date.now();

    const alarm = (await alarmOf("EXPAAA")) ?? 0;

    expect(alarm).toBeGreaterThanOrEqual(before + TTL);
    expect(alarm).toBeLessThanOrEqual(after + TTL);
  });

  it("is not postponed by lookups or by a second init", async () => {
    await room("EXPBBB").init("chess", "hash");
    const alarm = await alarmOf("EXPBBB");

    await exports.default.fetch("http://example.com/api/rooms/EXPBBB");
    await room("EXPBBB").init("truco", "other");

    expect(alarm).not.toBeNull();
    expect(await alarmOf("EXPBBB")).toBe(alarm);
  });

  it("deletes everything, so the code answers 404", async () => {
    await room("EXPCCC").init("chess", "hash");
    await makeDue("EXPCCC");

    expect(await runDurableObjectAlarm(room("EXPCCC"))).toBe(true);

    expect(await tables("EXPCCC")).toEqual([]);
    expect(await alarmOf("EXPCCC")).toBeNull();
    expect((await exports.default.fetch("http://example.com/api/rooms/EXPCCC")).status).toBe(404);
  });

  it("keeps the room and the schedule if the alarm fires early", async () => {
    await room("EXPDDD").init("chess", "hash");
    const alarm = await alarmOf("EXPDDD");

    expect(await runDurableObjectAlarm(room("EXPDDD"))).toBe(true);

    expect((await room("EXPDDD").summary())?.game).toBe("chess");
    expect(await alarmOf("EXPDDD")).toBe(alarm);
  });

  it("frees the code for a new room", async () => {
    await room("EXPEEE").init("chess", "hash");
    await makeDue("EXPEEE");
    await runDurableObjectAlarm(room("EXPEEE"));

    expect(await room("EXPEEE").init("sudoku", "hash")).toBe(true);
    expect((await room("EXPEEE").summary())?.game).toBe("sudoku");
  });

  it("writes nothing if the alarm runs again after deletion", async () => {
    await runInDurableObject(room("EXPFFF"), (instance) => instance.alarm?.());

    expect(await tables("EXPFFF")).toEqual([]);
  });
});
