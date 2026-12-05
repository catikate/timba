// A free-plan limit answers 503 `quota` (docs/openapi.yaml, adr/0018-quota.md).
import { env, exports } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";
import { errorBody } from "../../shared/protocol.ts";
import worker from "../../worker/index.ts";
import { Limiter } from "../../worker/limiter.ts";
import { Room } from "../../worker/room.ts";

const origin = "http://example.com";
// Messages as users report them; Cloudflare does not document them.
const REPORTED = [
  "Exceeded allowed volume of requests in Durable Objects free tier.",
  "Exceeded allowed duration in Durable Objects free tier.",
  "Exceeded allowed rows read in Durable Objects free tier.",
  "Exceeded allowed rows written in Durable Objects free tier.",
];

const create = () =>
  new Request(`${origin}/api/rooms`, { method: "POST", headers: { origin }, body: '{"game":"chess"}' });
const lookup = () => new Request(`${origin}/api/rooms/QTAAAA`);

const calls = [
  ["creating a room, at the limiter", Limiter.prototype, "take", create],
  ["creating a room, at the room", Room.prototype, "init", create],
  ["looking a room up", Room.prototype, "summary", lookup],
] as const;

// Makes a real Durable Object method fail, so the error crosses the same boundary as in production.
function breaks(target: object, method: string, message: string): void {
  vi.spyOn(target as Record<string, () => never>, method).mockImplementation(() => {
    throw new Error(message);
  });
}

afterEach(() => vi.restoreAllMocks());

describe.each(calls)("%s", (_case, target, method, request) => {
  it.each(REPORTED)("answers 503 quota to: %s", async (message) => {
    breaks(target, method, message);

    const response = await exports.default.fetch(request());

    expect(response.status).toBe(503);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(errorBody.parse(await response.json())).toEqual({ error: "quota" });
  });

  it("does not call another failure a quota", async () => {
    breaks(target, method, "something else broke");

    // Called directly, so that the rejection can be observed.
    const response = worker.fetch(request() as Parameters<typeof worker.fetch>[0], env);

    await expect(response).rejects.toThrow("something else broke");
  });
});
