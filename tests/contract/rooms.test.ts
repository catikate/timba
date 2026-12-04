import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { createdRoom, errorBody, roomSummary } from "../../shared/protocol.ts";

const origin = "http://example.com";

const post = (body: string, headers: Record<string, string> = { origin }) =>
  exports.default.fetch(`${origin}/api/rooms`, { method: "POST", headers, body });
const get = (code: string) => exports.default.fetch(`${origin}/api/rooms/${code}`);

describe("POST /api/rooms", () => {
  it.each(["truco", "chess", "sudoku", "garabato"])("creates a %s room", async (game) => {
    const response = await post(JSON.stringify({ game }));

    expect(response.status).toBe(201);
    expect(response.headers.get("cache-control")).toBe("no-store");
    const body = createdRoom.parse(await response.json());
    expect(body.code).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
  });

  it.each([
    ["no body", ""],
    ["broken JSON", "{"],
    ["a JSON array", "[]"],
    ["an unknown game", '{"game":"poker"}'],
    ["a missing game", "{}"],
    ["an extra property", '{"game":"chess","locked":true}'],
    ["a body over 8 KB", JSON.stringify({ game: "chess", pad: "x".repeat(9000) })],
  ])("answers 400 to %s", async (_case, body) => {
    const response = await post(body);

    expect(response.status).toBe(400);
    expect(errorBody.parse(await response.json())).toEqual({ error: "bad_request" });
  });

  it.each([
    ["without an Origin", {}],
    ["from another site", { origin: "https://evil.example" }],
  ])("answers 403 %s", async (_case, headers: Record<string, string>) => {
    const response = await post('{"game":"chess"}', headers);

    expect(response.status).toBe(403);
    expect(errorBody.parse(await response.json())).toEqual({ error: "forbidden_origin" });
  });
});

describe("GET /api/rooms/:code", () => {
  it("summarises a new room without secrets", async () => {
    const { code } = createdRoom.parse(await (await post('{"game":"sudoku"}')).json());

    const response = await get(code);

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(roomSummary.parse(await response.json())).toEqual({
      game: "sudoku",
      phase: "waiting",
      players: 0,
      max: 12,
      locked: false,
    });
  });

  it.each([
    ["an unknown code", "ZZZZZZ"],
    ["a short code", "ABC"],
    ["a long code", "ABCDEFG"],
    ["a lowercase code", "abcdef"],
    ["letters outside the alphabet", "OOOIII"],
  ])("answers 404 to %s", async (_case, code) => {
    const response = await get(code);

    expect(response.status).toBe(404);
    expect(errorBody.parse(await response.json())).toEqual({ error: "not_found" });
  });
});
