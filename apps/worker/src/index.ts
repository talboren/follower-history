import { ProviderFailure } from "@follower-history/providers";
import { handleApi, reply } from "./api";
import { handleDev } from "./dev";
import { handleEmbed } from "./embed";
import { handlePage, withHeaders } from "./page";
import { allow, type Env, log, setup } from "./service";
import { handleSocialImage } from "./social-image";
import type { Job } from "./tracker";

export { FollowerHistoryStore } from "./durable-object";
export type { Env } from "./service";
export { ChartImage } from "./social-image";

async function route(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  // Over http, browsers refuse to copy, and link previews would spread the http address.
  if (env.SITE_HOST && (url.host !== env.SITE_HOST || url.protocol === "http:")) {
    const headers = { location: `https://${env.SITE_HOST}${url.pathname}${url.search}` };
    return new Response(null, { status: 301, headers });
  }
  const { pathname } = url;
  // `/api`, `/og` and `/embed` alone are usernames.
  if (pathname.startsWith("/api/")) return answerApi(request, env);
  if (pathname.startsWith("/og/")) return handleSocialImage(request, env);
  if (pathname.startsWith("/embed/")) return handleEmbed(request, env);
  return handlePage(request, env);
}

async function answerApi(request: Request, env: Env): Promise<Response> {
  const { store, tracker, now, dev, fixture } = setup(env);
  if (dev) {
    const answer = await handleDev(request, store, () => setup(env, true).tracker.schedule());
    if (answer) return answer;
  }
  const response = await handleApi(request, {
    store,
    tracker,
    fixture,
    now,
    allow: (key) => allow(env, key),
    adminToken: env.ADMIN_TOKEN,
  });
  // Tests change the clock and the data between requests.
  if (dev) response.headers.set("cache-control", "no-store");
  return response;
}

export default {
  async fetch(request, env) {
    try {
      return withHeaders(await route(request, env), env);
    } catch (error) {
      log("request_failed", { error });
      return withHeaders(reply({ error: "internal_error" }, 500), env);
    }
  },

  async scheduled(_controller, env) {
    await setup(env).tracker.schedule();
  },

  async queue(batch, env) {
    const { tracker } = setup(env);
    for (const message of batch.messages) {
      try {
        await tracker.run(message.body);
        message.ack();
      } catch (error) {
        log("job_failed", { job: message.body.type, attempt: message.attempts, error });
        const failure = error instanceof ProviderFailure ? error.options : null;
        // An account whose job is dropped becomes due again when its lease runs out.
        if (failure && !failure.retryable) message.ack();
        else {
          const wait = Math.max(failure?.retryAfterSeconds ?? 0, 60 * 2 ** message.attempts);
          message.retry({ delaySeconds: Math.min(wait, 3600) });
        }
      }
    }
  },
} satisfies ExportedHandler<Env, Job>;
