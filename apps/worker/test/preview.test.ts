import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "vitest";
import { createTestHarness, unstable_readConfig } from "wrangler";
import { configPath, secrets } from "./runtime";

const run = promisify(execFile);
const SCRIPT = join(import.meta.dirname, "../scripts/check-site.mjs");

/** The Cloudflare account also hosts live products. */
test.each(["preview", "preview-durable-object"])("%s uses nothing but its own", (env) => {
  const config = unstable_readConfig({ config: configPath, env });
  expect(config.name).toBe("follower-history-preview");
  expect(config.d1_databases.map((database) => database.database_name)).toEqual(
    env === "preview" ? ["follower-history-preview"] : [],
  );
  expect([config.workers_dev, config.preview_urls]).toEqual([true, false]);
  const outside = [
    config.route,
    config.routes,
    config.services,
    config.kv_namespaces,
    config.r2_buckets,
    config.queues.producers,
    config.queues.consumers,
    config.tail_consumers,
  ];
  expect(outside.flat().filter(Boolean)).toEqual([]);
  expect(config.durable_objects.bindings.every((binding) => !binding.script_name)).toBe(true);
  expect(config.vars).toEqual({
    DAILY_BUDGET_USD: "1.6",
    CLIENT_DAILY_READS: "20",
    NOINDEX: "true",
  });
});

test.each(["preview", "preview-durable-object"])(
  "%s passes the checks that are run after a deployment",
  async (env) => {
    const server = createTestHarness({ workers: [{ configPath, env, secrets }] });
    try {
      const { url } = await server.listen();
      if (env === "preview") await server.getWorker().applyD1Migrations("DB");
      const { stdout } = await run(process.execPath, [SCRIPT, url.href]).catch((error) => error);
      expect(stdout).toContain("Everything passed.");
      expect(stdout).not.toContain("FAIL");
    } finally {
      await server.close();
    }
  },
  60_000,
);

test("no secret has a place in the configuration", () => {
  expect(readFileSync(configPath, "utf8")).not.toMatch(/BEARER|ADMIN_TOKEN|account_id/);
});
