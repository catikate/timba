// Router for /api/*. Static files are served by Workers Static Assets before reaching this code.
import { createRoom } from "../shared/protocol.ts";
import { CODE_PATTERN, randomCode, randomToken, sha256Hex } from "./codes.ts";
import { createWithFreeCode } from "./create.ts";
import { originAllowed } from "./origin.ts";

export { Room } from "./room.ts";

const MAX_BODY_BYTES = 8 * 1024;

const json = (body: unknown, status = 200): Response =>
  Response.json(body, { status, headers: { "cache-control": "no-store" } });
const failure = (error: string, status: number): Response => json({ error }, status);

async function readJson(request: Request): Promise<unknown> {
  const text = await request.text();
  if (new TextEncoder().encode(text).length > MAX_BODY_BYTES) return undefined;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

async function create(request: Request, env: Env): Promise<Response> {
  // ALLOWED_ORIGINS is optional, so it is not part of the generated Env type.
  const { ALLOWED_ORIGINS } = env as Env & { ALLOWED_ORIGINS?: string };
  if (!originAllowed(request, ALLOWED_ORIGINS)) return failure("forbidden_origin", 403);

  const body = createRoom.safeParse(await readJson(request));
  if (!body.success) return failure("bad_request", 400);

  const hostKey = randomToken();
  const hostKeyHash = await sha256Hex(hostKey);
  const code = await createWithFreeCode(randomCode, (candidate) =>
    env.ROOMS.getByName(candidate).init(body.data.game, hostKeyHash),
  );
  return code ? json({ code, hostKey }, 201) : failure("unavailable", 503);
}

async function lookup(code: string, env: Env): Promise<Response> {
  // A malformed code never reaches a Durable Object.
  const summary = CODE_PATTERN.test(code) ? await env.ROOMS.getByName(code).summary() : null;
  return summary ? json(summary) : failure("not_found", 404);
}

export default {
  async fetch(request, env): Promise<Response> {
    const { pathname } = new URL(request.url);
    if (request.method === "POST" && pathname === "/api/rooms") return create(request, env);
    const code = /^\/api\/rooms\/([^/]+)$/.exec(pathname)?.[1];
    if (request.method === "GET" && code !== undefined) return lookup(code, env);
    return failure("not_found", 404);
  },
} satisfies ExportedHandler<Env>;
