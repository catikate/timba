// Inbound WebSocket messages (docs/protocol.md, "Envelope").
import { type ClientMessage, clientMessage, PROTOCOL_VERSION } from "../shared/protocol.ts";

const MAX_BYTES = 8 * 1024;

export function parseMessage(raw: string | ArrayBuffer): ClientMessage | "bad_message" | "bad_version" {
  if (typeof raw !== "string" || new TextEncoder().encode(raw).length > MAX_BYTES) return "bad_message";
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return "bad_message";
  }
  const version = typeof value === "object" && value !== null && "v" in value ? value.v : undefined;
  if (typeof version === "number" && version !== PROTOCOL_VERSION) return "bad_version";
  const parsed = clientMessage.safeParse(value);
  return parsed.success ? parsed.data : "bad_message";
}
