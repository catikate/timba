import { describe, expect, it } from "vitest";
import { originAllowed } from "../../worker/origin.ts";

const request = (origin?: string) =>
  new Request("https://timba.example.workers.dev/api/rooms", { headers: origin ? { origin } : {} });

describe("Origin check (docs/adr/0010)", () => {
  it("accepts the site's own origin with nothing configured", () => {
    expect(originAllowed(request("https://timba.example.workers.dev"), undefined)).toBe(true);
  });

  it("accepts an origin listed in ALLOWED_ORIGINS", () => {
    const list = "http://localhost:4321, http://127.0.0.1:4321";
    expect(originAllowed(request("http://127.0.0.1:4321"), list)).toBe(true);
  });

  it.each([
    ["a missing Origin", undefined],
    ["another site", "https://evil.example"],
    ["the opaque origin", "null"],
    ["a look-alike prefix", "https://timba.example.workers.dev.evil.example"],
    ["the same host over http", "http://timba.example.workers.dev"],
  ])("rejects %s", (_case, origin) => {
    expect(originAllowed(request(origin), "http://localhost:4321")).toBe(false);
  });

  it("does not treat an empty list entry as a match", () => {
    expect(originAllowed(request(), ",")).toBe(false);
  });
});
