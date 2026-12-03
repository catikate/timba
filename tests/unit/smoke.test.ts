import { describe, expect, it } from "vitest";
import { smoke } from "../../scripts/lib/smoke.ts";

const good: Record<string, string> = {
  "content-security-policy": "default-src 'none'; script-src 'self'; frame-ancestors 'none'",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
};
const answering = (status: number, headers = good) => async () => new Response("", { status, headers });

describe("smoke check", () => {
  it("passes when both pages answer 200 with the security headers", async () => {
    expect(await smoke("https://example.com", answering(200))).toEqual([]);
  });

  it("reports a bad status on every page", async () => {
    expect(await smoke("https://example.com", answering(500))).toEqual([
      "GET / answered 500, expected 200",
      "GET /reglas answered 500, expected 200",
    ]);
  });

  it("reports missing security headers", async () => {
    const problems = await smoke("https://example.com", answering(200, {}));
    expect(problems).toContain("GET / content-security-policy lacks \"default-src 'none'\"");
    expect(problems).toContain("GET / x-content-type-options lacks \"nosniff\"");
    expect(problems).toContain('GET /reglas referrer-policy lacks "no-referrer"');
  });

  it("reports an unreachable host", async () => {
    const failing = async (): Promise<Response> => {
      throw new Error("offline");
    };
    expect(await smoke("https://example.com", failing)).toEqual([
      "GET / failed: offline",
      "GET /reglas failed: offline",
    ]);
  });
});
