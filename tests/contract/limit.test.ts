import { env, exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { errorBody } from "../../shared/protocol.ts";
import worker from "../../worker/index.ts";

const origin = "http://example.com";
const request = (ip: string, body = '{"game":"chess"}') =>
  new Request(`${origin}/api/rooms`, { method: "POST", headers: { origin, "cf-connecting-ip": ip }, body });
const post = (ip: string, body?: string) => exports.default.fetch(request(ip, body));

const statuses = async (ip: string, times: number, body?: string) => {
  const seen: number[] = [];
  for (let i = 0; i < times; i++) seen.push((await post(ip, body)).status);
  return seen;
};

describe("room creation limit", () => {
  it("answers 429 to the 11th room from one client, and not to another client", async () => {
    expect(await statuses("203.0.113.1", 10)).toEqual(Array(10).fill(201));

    const response = await post("203.0.113.1");

    expect(response.status).toBe(429);
    expect(errorBody.parse(await response.json())).toEqual({ error: "rate_limited" });
    expect((await post("203.0.113.2")).status).toBe(201);
  });

  it("does not count rejected requests", async () => {
    await statuses("203.0.113.3", 12, "{}");

    expect((await post("203.0.113.3")).status).toBe(201);
  });

  it.each([undefined, ""])("refuses to create rooms when IP_SALT is %j", async (salt) => {
    const response = await worker.fetch(
      request("203.0.113.4") as Parameters<typeof worker.fetch>[0],
      { ...env, IP_SALT: salt as string },
    );

    expect(response.status).toBe(503);
    expect(errorBody.parse(await response.json())).toEqual({ error: "unavailable" });
  });
});
