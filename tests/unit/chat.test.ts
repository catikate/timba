// What a chat message may contain (docs/adr/0016-chat.md).
import { describe, expect, it } from "vitest";
import { cleanChat } from "../../shared/chat.ts";

const FAMILY = "\u{1F469}\u200D\u{1F469}\u200D\u{1F467}";
const SCOTLAND = "\u{1F3F4}\u{E0067}\u{E0062}\u{E0073}\u{E0063}\u{E0074}\u{E007F}";

describe("cleanChat", () => {
  it.each([
    ["ordinary Spanish", "¡Quiero retruco, che! ñ"],
    ["a joined emoji", FAMILY],
    ["a skin tone", "\u{1F44D}\u{1F3FD}"],
    ["a flag with tag characters", SCOTLAND],
    ["a keycap", "1\uFE0F\u20E3"],
    ["a heart drawn as emoji", "\u2764\uFE0F"],
    ["repeated spaces", "a    b"],
  ])("keeps %s", (_case, text) => {
    expect(cleanChat(text)).toBe(text);
  });

  it.each([
    ["surrounding space", "  hola  ", "hola"],
    ["a zero-width space", "ga\u200Bto", "gato"],
    ["a joiner between letters", "ga\u200Dto", "gato"],
    ["a soft hyphen", "ga\u00ADto", "gato"],
    ["direction overrides", "\u202Ehola\u2066\u200F", "hola"],
    ["control characters", "ho\u0000l\u0007a", "hola"],
    ["an unpaired surrogate", "hola\uD800", "hola"],
    ["hidden tag characters", "ga\u{E0074}to", "gato"],
    ["tags that spell something else after a flag", "\u{1F3F4}\u{E0067}\u{E0061}\u{E007F}", "\u{1F3F4}"],
  ])("removes %s", (_case, raw, expected) => {
    expect(cleanChat(raw)).toBe(expected);
  });

  it("turns line breaks and tabs into spaces", () => {
    expect(cleanChat("a\nb\r\nc\td\u2028e")).toBe("a b c d e");
  });

  it("composes accents", () => {
    expect(cleanChat("a\u0301")).toBe("á");
  });

  it("cuts accents stacked on one character at 10 code points", () => {
    const cleaned = cleanChat(`x${"\u0336".repeat(50)}y`);

    expect(cleaned).toBe(`x${"\u0336".repeat(9)}y`);
  });

  it.each([
    ["nothing", ""],
    ["only space", " \n\t "],
    ["only invisible characters", "\u200B\u202E"],
    ["301 characters", "a".repeat(301)],
  ])("refuses %s", (_case, raw) => {
    expect(cleanChat(raw)).toBeNull();
  });

  it("counts an emoji as one of the 300 characters", () => {
    expect(cleanChat(FAMILY.repeat(300))).toBe(FAMILY.repeat(300));
    expect(cleanChat(FAMILY.repeat(301))).toBeNull();
  });
});
