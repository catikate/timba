// Looking inside a room and moving its clock, shared by the room tests.
import { runDurableObjectAlarm, runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { expect, vi } from "vitest";

export const room = (code: string) => env.ROOMS.getByName(code);

export const timers = (code: string) =>
  runInDurableObject(room(code), (_room, state) =>
    state.storage.sql.exec<{ name: string; due_at: number }>("SELECT name, due_at FROM timers").toArray(),
  );

export const timer = async (code: string, prefix: string) => (await timers(code)).find((t) => t.name.startsWith(prefix));

// Moves every deadline into the past by `by` milliseconds, then fires the alarm.
export const elapse = async (code: string, by: number) => {
  await runInDurableObject(room(code), (_room, state) => {
    state.storage.sql.exec("UPDATE timers SET due_at = due_at - ?", by);
  });
  await runDurableObjectAlarm(room(code));
};

// Waits until the room has noticed that this player's connection dropped.
export const dropNoticed = (code: string, playerId: string) =>
  vi.waitFor(async () => expect(await timer(code, `leave:${playerId}`)).toBeDefined());
