import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { errorBody } from "../../shared/protocol.ts";
import { connect, newRoom, origin } from "../support/socket.ts";

const upgrade = (code: string, headers: Record<string, string>) =>
  exports.default.fetch(`${origin}/api/rooms/${code}/ws`, { headers });

describe("GET /api/rooms/:code/ws", () => {
  it.each([
    ["without an Origin", { upgrade: "websocket" }],
    ["from another site", { upgrade: "websocket", origin: "https://evil.example" }],
  ])("refuses the upgrade %s", async (_case, headers: Record<string, string>) => {
    const response = await upgrade(await newRoom("SKTAAA"), headers);

    expect(response.status).toBe(403);
    expect(errorBody.parse(await response.json())).toEqual({ error: "forbidden_origin" });
  });

  it("answers 426 to a plain request", async () => {
    const response = await upgrade(await newRoom("SKTBBB"), { origin });

    expect(response.status).toBe(426);
    expect(errorBody.parse(await response.json())).toEqual({ error: "upgrade_required" });
  });

  it.each([
    ["an unknown code", "SKTZZZ"],
    ["a malformed code", "abc"],
  ])("accepts and then closes with 4001 for %s", async (_case, code) => {
    expect(await (await connect(code)).closed()).toBe(4001);
  });

  it("answers the keepalive ping with pong", async () => {
    const client = await connect(await newRoom("SKTCCC"));

    client.socket.send("ping");

    expect(await client.raw()).toBe("pong");
  });

  it("holds 12 connections and closes the 13th with 4002", async () => {
    const code = await newRoom("SKTDDD");
    const seated = [];
    for (let i = 0; i < 12; i++) seated.push(await connect(code));

    expect(await (await connect(code)).closed()).toBe(4002);
    expect(seated.every((client) => client.isOpen())).toBe(true);
  });
});
