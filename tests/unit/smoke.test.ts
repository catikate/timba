import { describe, expect, it } from "vitest";
import { smoke } from "../../scripts/lib/smoke.ts";

const answering = (status: number) => async () => new Response("", { status });

describe("smoke check", () => {
  it("passes when the home page answers 200", async () => {
    expect(await smoke("https://example.com", answering(200))).toEqual([]);
  });

  it("reports a bad status", async () => {
    expect(await smoke("https://example.com", answering(500))).toEqual(["GET / answered 500, expected 200"]);
  });

  it("reports an unreachable host", async () => {
    const failing = async (): Promise<Response> => {
      throw new Error("offline");
    };
    expect(await smoke("https://example.com", failing)).toEqual(["GET / failed: offline"]);
  });
});
