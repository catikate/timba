import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const spec = readFileSync("docs/frontend.md", "utf8").split("## Design tokens")[1]?.split("\nFonts")[0] ?? "";
const tokens = [...spec.matchAll(/([a-z]+) (#[0-9a-f]{3,6})/g)].map(([, name, value]) => [name, value] as const);
const css = existsSync("src/styles/tokens.css") ? readFileSync("src/styles/tokens.css", "utf8") : "";

describe("design tokens", () => {
  it("finds the tokens in docs/frontend.md", () => {
    expect(tokens).toHaveLength(11);
  });

  it.each(tokens)("declares --%s as %s", (name, value) => {
    expect(css).toContain(`--${name}: ${value};`);
  });
});
