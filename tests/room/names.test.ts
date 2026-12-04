import { describe, expect, it } from "vitest";
import { cleanAlias } from "../../shared/names.ts";

// Names are checked on the server, so the emoji rules must hold with the Workers runtime's Unicode data too.
describe("name rules in the Workers runtime", () => {
  it("accepts flag emoji and rejects a stray joiner", () => {
    const rainbow = "\u{1F3F3}\uFE0F\u200D\u{1F308}";

    expect(cleanAlias(rainbow.repeat(20))).toBe(rainbow.repeat(20));
    expect(cleanAlias("R\u200Do")).toBeNull();
  });
});
