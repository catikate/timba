import { describe, expect, it } from "vitest";
import { CODE_ALPHABET, randomCode, randomToken, sha256Hex } from "../../worker/codes.ts";

describe("room codes", () => {
  it("uses the alphabet from docs/architecture.md", () => {
    expect(CODE_ALPHABET).toBe("ABCDEFGHJKLMNPQRSTUVWXYZ23456789");
  });

  it("has 6 characters, all from the alphabet", () => {
    for (let i = 0; i < 500; i++) expect(randomCode()).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
  });

  it("does not repeat itself", () => {
    expect(new Set(Array.from({ length: 500 }, randomCode)).size).toBe(500);
  });
});

describe("tokens", () => {
  it("carries 128 random bits as hex", () => {
    expect(randomToken()).toMatch(/^[0-9a-f]{32}$/);
    expect(randomToken()).not.toBe(randomToken());
  });

  it("is stored as a SHA-256 hash", async () => {
    expect(await sha256Hex("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });
});
