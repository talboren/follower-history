import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "vitest";
import { createTestHarness, unstable_readConfig } from "wrangler";
import { configPath, secrets } from "./runtime";

const run = promisify(execFile);
const SCRIPT = join(import.meta.dirname, "../scripts/check-site.mjs");

const env = "live";

/** The Cloudflare account also hosts other live products. */
test("the public site uses nothing but its own", () => {
  const config = unstable_readConfig({ config: configPath, env });
  expect(config.name).toBe("follower-history-preview");
  expect(config.d1_databases.map((database) => database.database_name)).toEqual([
    "follower-history-preview",
  ]);
  expect(config.routes).toEqual([
    { pattern: "follower-history.com/*", zone_name: "follower-history.com" },
    { pattern: "www.follower-history.com/*", zone_name: "follower-history.com" },
    { pattern: "followerhistory.tal.bo", custom_domain: true },
  ]);
  expect([config.workers_dev, config.preview_urls]).toEqual([true, false]);
  const outside = [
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
    DATA_PROVIDER: "x-api",
    SITE_HOST: "follower-history.com",
  });
});

test("the public site passes the checks that are run after a deployment", async () => {
  const vars = { SITE_HOST: "" };
  const server = createTestHarness({ workers: [{ configPath, env, secrets, vars }] });
  try {
    const { url } = await server.listen();
    await server.getWorker().applyD1Migrations("DB");
    const { stdout } = await run(process.execPath, [SCRIPT, url.href, "--index"]).catch(
      (error) => error,
    );
    expect(stdout).toContain("Everything passed.");
    expect(stdout).not.toContain("FAIL");
  } finally {
    await server.close();
  }
}, 60_000);

test("any other address redirects to the same chart on the public one", async () => {
  const server = createTestHarness({ workers: [{ configPath, env, secrets }] });
  try {
    await server.listen();
    const worker = server.getWorker();
    const path = "/talboren,shaharglazner?range=90d&mode=growth";
    for (const host of [
      "www.follower-history.com",
      "followerhistory.tal.bo",
      "follower-history-preview.talboren2.workers.dev",
    ]) {
      const response = await worker.fetch(`https://${host}${path}`, { redirect: "manual" });
      expect([host, response.status, response.headers.get("location")]).toEqual([
        host,
        301,
        `https://follower-history.com${path}`,
      ]);
    }
  } finally {
    await server.close();
  }
}, 60_000);

test("http redirects to the same address on https, which does not redirect again", async () => {
  const server = createTestHarness({ workers: [{ configPath, env, secrets }] });
  try {
    await server.listen();
    // Asked directly: the harness's own address turns https back into http in redirects.
    const worker = server.getWorker();
    await worker.applyD1Migrations("DB");
    const site = "follower-history.com";
    for (const path of [
      "/",
      "/talboren",
      "/talboren,shaharglazner?range=90d&mode=growth",
      "/og/talboren,shaharglazner.png?range=90d&mode=growth",
      "/api/health",
      "/favicon.svg",
    ]) {
      const response = await worker.fetch(`http://${site}${path}`, { redirect: "manual" });
      expect([response.status, response.headers.get("location")]).toEqual([
        301,
        `https://${site}${path}`,
      ]);
    }
    for (const path of ["/", "/api/health"]) {
      const response = await worker.fetch(`https://${site}${path}`, { redirect: "manual" });
      expect([path, response.status]).toEqual([path, 200]);
    }
  } finally {
    await server.close();
  }
}, 60_000);

test("no secret has a place in the configuration", () => {
  expect(readFileSync(configPath, "utf8")).not.toMatch(/BEARER|ADMIN_TOKEN|account_id/);
});
