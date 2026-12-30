import { type ActiveProvider, ProviderFailure, selectProvider } from "@follower-history/providers";
import { handleApi, reply } from "./api";
import { d1Database, durableObjectDatabase } from "./database";
import { devClock, devProvider, handleDev } from "./dev";
import type { FollowerHistoryStore } from "./durable-object";
import { Store } from "./store";
import { type Job, Tracker } from "./tracker";

export { FollowerHistoryStore } from "./durable-object";

/** Bindings and variables. Everything marked optional can be left out. */
export interface Env {
  /** Storage: D1, or the Durable Object where D1 is not available. */
  DB?: D1Database;
  STORE?: DurableObjectNamespace<FollowerHistoryStore>;
  /** Without a queue, scheduled reads run inside the cron job. */
  JOBS?: Queue<Job>;
  API_LIMITER?: RateLimit;
  DAILY_BUDGET_USD?: string;
  CLIENT_DAILY_READS?: string;
  DATA_PROVIDER?: string;
  X_BEARER_TOKEN?: string;
  ADMIN_TOKEN?: string;
  /** "true" enables the test controls in dev.ts, with fixtures on localhost only. */
  DEV_CONTROLS?: string;
}

function setup(env: Env, inline = false) {
  const selected = selectProvider({ ...env });
  const dev = env.DEV_CONTROLS === "true" && selected.definition.fixture;
  const active: ActiveProvider = dev ? devProvider(selected) : selected;
  const now = dev ? devClock : Date.now;
  const db = env.DB ? d1Database(env.DB) : env.STORE ? durableObjectDatabase(env.STORE) : null;
  if (!db) throw new Error("No storage binding: configure DB or STORE");
  const store = new Store(db, active.definition.fixture, now);
  const tracker: Tracker = new Tracker({
    store,
    active,
    dailyBudget: setting(env.DAILY_BUDGET_USD, "DAILY_BUDGET_USD") * 1_000_000,
    clientDailyReads: setting(env.CLIENT_DAILY_READS, "CLIENT_DAILY_READS"),
    enqueue: async (jobs) => {
      if (env.JOBS && !inline) {
        for (let i = 0; i < jobs.length; i += 100) {
          await env.JOBS.sendBatch(jobs.slice(i, i + 100).map((body) => ({ body })));
        }
        return;
      }
      for (const job of jobs) {
        await tracker.run(job).catch((error) => log("job_failed", { job: job.type, error }));
      }
    },
    now,
    log,
  });
  return { store, tracker, now, dev };
}

/** A missing or mistyped limit means zero, never "no limit". */
function setting(value: string | undefined, name: string): number {
  const number = Number(value);
  if (value !== undefined && value !== "" && number >= 0 && Number.isFinite(number)) return number;
  log("bad_setting", { name });
  return 0;
}

function log(event: string, details: Record<string, unknown>) {
  const { error, ...rest } = details;
  const reason = error instanceof Error ? { error: error.message } : {};
  console.log(JSON.stringify({ event, ...rest, ...reason }));
}

export default {
  async fetch(request, env) {
    try {
      const { store, tracker, now, dev } = setup(env);
      if (dev) {
        const answer = await handleDev(request, store, () => setup(env, true).tracker.schedule());
        if (answer) return answer;
      }
      const response = await handleApi(request, {
        store,
        tracker,
        now,
        allow: async (key) => (await env.API_LIMITER?.limit({ key }))?.success ?? true,
        adminToken: env.ADMIN_TOKEN,
      });
      // Tests change the clock and the data between requests.
      if (dev) response.headers.set("cache-control", "no-store");
      return response;
    } catch (error) {
      log("request_failed", { error });
      return reply({ error: "internal_error" }, 500);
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
