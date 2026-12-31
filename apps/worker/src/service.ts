import { type ActiveProvider, selectProvider } from "@follower-history/providers";
import { d1Database, durableObjectDatabase } from "./database";
import { devClock, devProvider } from "./dev";
import type { FollowerHistoryStore } from "./durable-object";
import type { ChartImage } from "./social-image";
import { Store } from "./store";
import { type Job, Tracker } from "./tracker";

/** Bindings and variables. Everything marked optional can be left out. */
export interface Env {
  /** Storage: D1, or the Durable Object where D1 is not available. */
  DB?: D1Database;
  STORE?: DurableObjectNamespace<FollowerHistoryStore>;
  /** Without a queue, scheduled reads run inside the cron job. */
  JOBS?: Queue<Job>;
  /** The built web app. */
  ASSETS?: Fetcher;
  /** Draws social images. */
  IMAGES?: DurableObjectNamespace<ChartImage>;
  API_LIMITER?: RateLimit;
  DAILY_BUDGET_USD?: string;
  CLIENT_DAILY_READS?: string;
  DATA_PROVIDER?: string;
  X_BEARER_TOKEN?: string;
  ADMIN_TOKEN?: string;
  /** "true" keeps the whole site out of search engines. */
  NOINDEX?: string;
  /** The site's one address. Requests to any other are redirected to it. */
  SITE_HOST?: string;
  /** "true" switches the embeds on. Never on a public site: docs/architecture.md, X data rules, 8. */
  EMBEDS?: string;
  /** "true" enables the test controls in dev.ts, with fixtures on localhost only. */
  DEV_CONTROLS?: string;
}

/** The service for one request, on whichever storage is configured. */
export function setup(env: Env, inline = false) {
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
  return { store, tracker, now, dev, fixture: active.definition.fixture };
}

/** A missing or mistyped limit means zero, never "no limit". */
function setting(value: string | undefined, name: string): number {
  const number = Number(value);
  if (value !== undefined && value !== "" && number >= 0 && Number.isFinite(number)) return number;
  log("bad_setting", { name });
  return 0;
}

export function log(event: string, details: Record<string, unknown>) {
  const { error, ...rest } = details;
  const reason = error instanceof Error ? { error: error.message } : {};
  console.log(JSON.stringify({ event, ...rest, ...reason }));
}

/** False when this client is over its request rate. */
export async function allow(env: Env, client: string): Promise<boolean> {
  return (await env.API_LIMITER?.limit({ key: client }))?.success ?? true;
}
