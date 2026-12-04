// A test client for the room WebSocket, talking to the Worker as a browser would.
import { env, exports } from "cloudflare:workers";
import { expect, vi } from "vitest";
import { serverMessage, type ServerMessage } from "../../shared/protocol.ts";
import { CODE_PATTERN, sha256Hex } from "../../worker/codes.ts";

// Payload of each server message, by type.
type Payloads = { [M in ServerMessage as M["t"]]: M["d"] };

export const origin = "http://example.com";
export const HOST_KEY = "host-key-for-tests";

export async function newRoom(code: string, game: "truco" | "chess" | "sudoku" | "garabato" = "truco"): Promise<string> {
  // The router refuses other codes, so a typo here would test the wrong thing.
  if (!CODE_PATTERN.test(code)) throw new Error(`not a room code: ${code}`);
  await env.ROOMS.getByName(code).init(game, await sha256Hex(HOST_KEY));
  return code;
}

export async function connect(code: string, headers: Record<string, string> = {}) {
  const response = await exports.default.fetch(`${origin}/api/rooms/${code}/ws`, {
    headers: { upgrade: "websocket", origin, ...headers },
  });
  const socket = response.webSocket;
  if (!socket) throw new Error(`no WebSocket, status ${response.status}`);

  const received: string[] = [];
  let closeCode: number | null = null;
  socket.addEventListener("message", (event) => received.push(String(event.data)));
  socket.addEventListener("close", (event) => (closeCode = event.code));
  socket.accept();

  let read = 0;
  const raw = () => vi.waitFor(() => (expect(received.length).toBeGreaterThan(read), received[read++] ?? ""));
  const next = async (): Promise<ServerMessage> => serverMessage.parse(JSON.parse(await raw()));
  const send = (t: string, d: unknown = {}) => socket.send(JSON.stringify({ v: 1, t, d }));

  return {
    socket,
    raw,
    next,
    send,
    unread: () => received.length - read,
    closed: () => vi.waitFor(() => (expect(closeCode).not.toBeNull(), closeCode)),
    isOpen: () => closeCode === null,
    // Reads until a message of this type arrives.
    async until<T extends keyof Payloads>(type: T): Promise<Payloads[T]> {
      for (;;) {
        // Typed loosely on purpose: TypeScript cannot narrow the union through a generic.
        const message: { t: string; d: unknown } = await next();
        if (message.t === type) return message.d as Payloads[T];
      }
    },
    async join(alias: string, extra: Record<string, unknown> = {}) {
      send("join", { alias, ...extra });
      return this.until("welcome");
    },
  };
}
