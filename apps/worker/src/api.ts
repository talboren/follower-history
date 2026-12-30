import type { HistoryResponse, SearchResponse } from "@follower-history/core";
import { clientKey, sameSecret } from "./client";
import type { Store } from "./store";
import type { Tracker } from "./tracker";

export interface ApiContext {
  tracker: Tracker;
  store: Store;
  now: () => number;
  /** False when this client is over its request rate. */
  allow: (client: string) => Promise<boolean>;
  adminToken?: string | undefined;
}

const MAX_QUERY = 1000;
const CACHE = "public, max-age=60";

/** Answers `/api/*`. For our own page only: no cross-origin access. */
export async function handleApi(request: Request, context: ApiContext): Promise<Response> {
  const url = new URL(request.url);
  if (url.pathname === "/api/health") return reply({ ok: true });

  const removal = /^\/api\/accounts\/([\w-]{1,40})$/.exec(url.pathname);
  if (removal) return removeAccount(request, removal[1] as string, context);

  if (url.pathname !== "/api/history" && url.pathname !== "/api/search") {
    return reply({ error: "not_found" }, 404);
  }
  if (request.method !== "GET" && request.method !== "HEAD") {
    return reply({ error: "method_not_allowed" }, 405, { allow: "GET, HEAD" });
  }
  const client = await clientKey(request, context.now());
  if (!(await context.allow(client))) {
    return reply({ error: "rate_limited" }, 429, { "retry-after": "60" });
  }

  if (url.pathname === "/api/search") {
    const query = (url.searchParams.get("q") ?? "").trim().replace(/^@/, "");
    // Counted in characters: an emoji has a length of 2.
    const results =
      query === "" || [...query].length > 50 ? [] : await context.store.search(query, 8);
    return reply({ results } satisfies SearchResponse, 200, { "cache-control": CACHE });
  }

  const accounts = url.searchParams.get("accounts") ?? "";
  if (accounts.trim() === "" || accounts.length > MAX_QUERY) {
    return reply({ error: "bad_request", message: "Use ?accounts=name,name" }, 400);
  }
  const body: HistoryResponse = await context.tracker.history(accounts.split(","), client);
  const settled = body.errors.every(({ code }) => code === "invalid_username");
  return reply(body, 200, settled ? { "cache-control": CACHE } : {});
}

/** For removal requests: `DELETE /api/accounts/:id` with the operator's token. */
async function removeAccount(
  request: Request,
  id: string,
  { adminToken, tracker }: ApiContext,
): Promise<Response> {
  const given = /^Bearer (.+)$/.exec(request.headers.get("authorization") ?? "")?.[1];
  // Without a configured token the route does not exist.
  if (!adminToken) return reply({ error: "not_found" }, 404);
  if (!given || !(await sameSecret(given, adminToken))) {
    return reply({ error: "unauthorized" }, 401);
  }
  if (request.method !== "DELETE") {
    return reply({ error: "method_not_allowed" }, 405, { allow: "DELETE" });
  }
  await tracker.remove(id);
  return reply({ removed: id });
}

export function reply(body: unknown, status = 200, headers: HeadersInit = {}): Response {
  return Response.json(body, {
    status,
    headers: {
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      "cross-origin-resource-policy": "same-origin",
      ...headers,
    },
  });
}
