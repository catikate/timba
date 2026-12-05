// Router for /api/*. Static files are served by Workers Static Assets before reaching this code.
import { createRoom } from "../shared/protocol.ts";
import { CODE_PATTERN, randomCode, randomToken, sha256Hex } from "./codes.ts";
import { createWithFreeCode } from "./create.ts";
import { originAllowed } from "./origin.ts";
import { refuse } from "./refuse.ts";

export { Limiter } from "./limiter.ts";
export { Room } from "./room.ts";

const MAX_BODY_BYTES = 8 * 1024;

const json = (body: unknown, status = 200): Response =>
  Response.json(body, { status, headers: { "cache-control": "no-store" } });
const failure = (error: string, status: number): Response => json({ error }, status);

// Cloudflare documents no way to recognise a free-plan limit; this is how users report it (adr/0018-quota.md).
const QUOTA_MESSAGE = "Exceeded allowed";

async function orQuota(response: Promise<Response>): Promise<Response> {
  try {
    return await response;
  } catch (error) {
    if (error instanceof Error && error.message.includes(QUOTA_MESSAGE)) return failure("quota", 503);
    throw error;
  }
}

async function readJson(request: Request): Promise<unknown> {
  const text = await request.text();
  if (new TextEncoder().encode(text).length > MAX_BODY_BYTES) return undefined;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

// ALLOWED_ORIGINS is optional, so it is not part of the generated Env type.
const allowed = (request: Request, env: Env): boolean =>
  originAllowed(request, (env as Env & { ALLOWED_ORIGINS?: string }).ALLOWED_ORIGINS);

async function create(request: Request, env: Env): Promise<Response> {
  if (!allowed(request, env)) return failure("forbidden_origin", 403);

  const body = createRoom.safeParse(await readJson(request));
  if (!body.success) return failure("bad_request", 400);

  // Without the salt there is no private way to count clients, so refuse rather than skip the limit.
  if (!env.IP_SALT) return failure("unavailable", 503);
  // Cloudflare always sets this header; requests without it would share one limit.
  const ip = request.headers.get("cf-connecting-ip") ?? "";
  const limiter = env.LIMITER.getByName(await sha256Hex(ip + env.IP_SALT));
  if (!(await limiter.take())) return failure("rate_limited", 429);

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

async function socket(request: Request, code: string, env: Env): Promise<Response> {
  if (!allowed(request, env)) return failure("forbidden_origin", 403);
  if (request.headers.get("upgrade")?.toLowerCase() !== "websocket") return failure("upgrade_required", 426);
  return CODE_PATTERN.test(code) ? env.ROOMS.getByName(code).fetch(request) : refuse(4001);
}

export default {
  async fetch(request, env): Promise<Response> {
    const { pathname } = new URL(request.url);
    if (request.method === "POST" && pathname === "/api/rooms") return orQuota(create(request, env));
    const [, code, suffix] = /^\/api\/rooms\/([^/]+?)(\/ws)?$/.exec(pathname) ?? [];
    if (request.method === "GET" && code !== undefined) {
      return suffix ? socket(request, code, env) : orQuota(lookup(code, env));
    }
    return failure("not_found", 404);
  },
} satisfies ExportedHandler<Env>;
