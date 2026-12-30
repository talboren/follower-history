import { join } from "node:path";
import { createTestHarness } from "wrangler";
import { d1Database, durableObjectDatabase, type SqlDatabase } from "../src/database";
import type { Env } from "../src/index";

export const configPath = join(import.meta.dirname, "../wrangler.jsonc");

/** These win over a developer's own .dev.vars, so tests never make a paid read. */
export const secrets = { X_BEARER_TOKEN: "", DATA_PROVIDER: "fixture" };

export type Runtime = Awaited<ReturnType<typeof startRuntime>>;

/** The Worker in Cloudflare's own runtime, once per storage option, with local data. */
export async function startRuntime() {
  const servers = {
    d1: createTestHarness({ workers: [{ configPath, secrets }] }),
    durableObject: createTestHarness({
      workers: [{ configPath, secrets, env: "durable-object" }],
    }),
  };
  await Promise.all([servers.d1.listen(), servers.durableObject.listen()]);
  const d1Worker = servers.d1.getWorker<Required<Env>>();
  await d1Worker.applyD1Migrations("DB");
  const { DB } = await d1Worker.getEnv();
  const { STORE } = await servers.durableObject.getWorker<Required<Env>>().getEnv();
  const db = d1Database(DB);
  let objects = 0;

  return {
    servers,
    /** Emptied each time. */
    async d1(): Promise<SqlDatabase> {
      const tables = ["observations", "usernames", "accounts", "live_reads", "counters"];
      await db.batch(
        [...tables, "removed_accounts"].map((table) => ({
          sql: `DELETE FROM ${table}`,
          params: [],
        })),
      );
      return db;
    },
    /** A new object each time. */
    durableObject: async (): Promise<SqlDatabase> =>
      durableObjectDatabase(STORE, `test-${objects++}`),
    close: () => Promise.all([servers.d1.close(), servers.durableObject.close()]),
  };
}
