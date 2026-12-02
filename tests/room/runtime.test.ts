import { describe, expect, it } from "vitest";

// Harness check only: room behaviour tests arrive in phase 2.
describe("room test project", () => {
  it("runs inside the Workers runtime", () => {
    expect(navigator.userAgent).toBe("Cloudflare-Workers");
  });
});
