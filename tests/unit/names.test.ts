import { describe, expect, it } from "vitest";
import { cleanAlias, cleanPronouns, uniqueAlias } from "../../shared/names.ts";

const rainbow = "\u{1F3F3}\uFE0F\u200D\u{1F308}";
const trans = "\u{1F3F3}\uFE0F\u200D\u26A7\uFE0F";
const technologist = "\u{1F469}\u{1F3FD}\u200D\u{1F4BB}";
const kiss = "\u{1F469}\u{1F3FB}\u200D\u2764\uFE0F\u200D\u{1F48B}\u200D\u{1F468}\u{1F3FF}";

describe("aliases", () => {
  it("is normalised to NFC and trimmed", () => {
    expect(cleanAlias("  Jose\u0301  ")).toBe("Jos\u00E9");
  });

  it.each([
    ["plain letters", "Ro"],
    ["accents and spaces", "La \u00D1ata de Bel\u00E9n"],
    ["the rainbow flag", `Fran ${rainbow}`],
    ["the trans flag", trans],
    ["a profession with a skin tone", technologist],
    ["the longest joined emoji", kiss],
    ["a country flag", "\u{1F1E6}\u{1F1F7}"],
    ["a keycap", "1\uFE0F\u20E3"],
    ["another script", "\u05E0\u05D5\u05E2\u05D4"],
  ])("accepts %s", (_case, name) => {
    expect(cleanAlias(name)).toBe(name);
  });

  it.each([
    ["a newline", "Ro\nFran"],
    ["a tab", "Ro\tFran"],
    ["a null byte", "Ro\u0000"],
    ["a line separator", "Ro\u2028Fran"],
    ["a zero-width space", "R\u200Bo"],
    ["a zero-width non-joiner", "R\u200Co"],
    ["a word joiner", "R\u2060o"],
    ["a soft hyphen", "R\u00ADo"],
    ["a joiner between letters", "R\u200Do"],
    ["a joiner after an emoji only", "\u{1F308}\u200D"],
    ["a joiner before an emoji only", "\u200D\u{1F308}"],
    ["two joiners in a row", "\u{1F3F3}\u200D\u200D\u{1F308}"],
    ["a right-to-left override", "Ro\u202Enarf"],
    ["a bidi isolate", "\u2067Ro\u2069"],
    ["a right-to-left mark", "Ro\u200F"],
    ["an invisible filler letter", "\u3164"],
    ["a combining grapheme joiner", "R\u034Fo"],
    ["a variation selector on a letter", "R\uFE0Fo"],
    ["hidden tag characters", "Ro\u{E0041}"],
    ["a lone surrogate", "Ro\uD800"],
    ["stacked accents without end", `R${"\u0301".repeat(20)}`],
  ])("rejects %s", (_case, name) => {
    expect(cleanAlias(name)).toBeNull();
  });

  it("must have between 1 and 20 characters", () => {
    expect(cleanAlias("")).toBeNull();
    expect(cleanAlias("   ")).toBeNull();
    expect(cleanAlias("a".repeat(20))).toBe("a".repeat(20));
    expect(cleanAlias("a".repeat(21))).toBeNull();
  });

  it("refuses oversized input before examining it", () => {
    expect(cleanAlias(`${" ".repeat(1000)}Ro`)).toBeNull();
  });

  it("counts an emoji as one character", () => {
    expect(cleanAlias(rainbow.repeat(20))).toBe(rainbow.repeat(20));
    expect(cleanAlias(rainbow.repeat(21))).toBeNull();
  });
});

describe("pronouns", () => {
  it("may be empty", () => {
    expect(cleanPronouns("  ")).toBe("");
  });

  it("follows the same character rules and length", () => {
    expect(cleanPronouns(" elle ")).toBe("elle");
    expect(cleanPronouns("el\u200Ble")).toBeNull();
    expect(cleanPronouns("a".repeat(21))).toBeNull();
  });
});

describe("duplicate aliases", () => {
  it("keeps a free alias", () => {
    expect(uniqueAlias("Ro", ["Fran"])).toBe("Ro");
  });

  it("numbers from 2, ignoring case", () => {
    expect(uniqueAlias("Ro", ["ro"])).toBe("Ro 2");
    expect(uniqueAlias("RO", ["Ro", "ro 2"])).toBe("RO 3");
  });

  it.each([
    ["full-width letters", "\uFF32\uFF4F", "Ro"],
    ["a no-break space", "La\u00A0Ro", "La Ro"],
    ["repeated spaces", "La  Ro", "La Ro"],
    ["an emoji with and without its selector", "\u2764\uFE0F", "\u2764"],
  ])("treats look-alikes with %s as the same name", (_case, wanted, taken) => {
    expect(uniqueAlias(wanted, [taken])).toBe(`${wanted} 2`);
  });

  it("shortens a long alias to fit the number, without splitting an emoji", () => {
    const long = `${"a".repeat(17)}${rainbow}bc`;

    expect(uniqueAlias(long, [long])).toBe(`${"a".repeat(17)}${rainbow} 2`);
  });

  it("does not leave a double space after shortening", () => {
    const long = `${"a".repeat(17)} bc`;

    expect(uniqueAlias(long, [long])).toBe(`${"a".repeat(17)} 2`);
  });
});
