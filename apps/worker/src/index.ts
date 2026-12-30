import { ProviderFailure, selectProvider } from "@follower-history/providers";
import { handleApi, reply } from "./api";
import { d1Database, durableObjectDatabase } from "./database";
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
}

function setup(env: Env) {
  const active = selectProvider({ ...env });
  const db = env.DB ? d1Database(env.DB) : env.STORE ? durableObjectDatabase(env.STORE) : null;
  if (!db) throw new Error("No storage binding: configure DB or STORE");
  const store = new Store(db, active.definition.fixture);
  const tracker: Tracker = new Tracker({
    store,
    active,
    dailyBudget: setting(env.DAILY_BUDGET_USD, "DAILY_BUDGET_USD") * 1_000_000,
    clientDailyReads: setting(env.CLIENT_DAILY_READS, "CLIENT_DAILY_READS"),
    enqueue: async (jobs) => {
      if (env.JOBS) {
        for (let i = 0; i < jobs.length; i += 100) {
          await env.JOBS.sendBatch(jobs.slice(i, i + 100).map((body) => ({ body })));
        }
        return;
      }
      for (const job of jobs) {
        await tracker.run(job).catch((error) => log("job_failed", { job: job.type, error }));
      }
    },
    log,
  });
  return { store, tracker };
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
      const { store, tracker } = setup(env);
      return await handleApi(request, {
        store,
        tracker,
        now: Date.now,
        allow: async (key) => (await env.API_LIMITER?.limit({ key }))?.success ?? true,
        adminToken: env.ADMIN_TOKEN,
      });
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
