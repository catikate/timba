import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

describe("unknown API paths", () => {
  it("answers 404 with the Error shape from docs/openapi.yaml", async () => {
    const response = await exports.default.fetch("http://example.com/api/nope");

    expect(response.status).toBe(404);
    expect(response.headers.get("content-type")).toContain("application/json");
    expect(await response.json()).toEqual({ error: "not_found" });
  });
});
