import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { HistoryResponse } from "@follower-history/core";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { createTestHarness } from "wrangler";

const configPath = join(import.meta.dirname, "../wrangler.jsonc");
const datasets = join(import.meta.dirname, "../../../docs/qa/datasets");
const secrets = { X_BEARER_TOKEN: "", DATA_PROVIDER: "fixture" };
const env = "durable-object";

const server = createTestHarness({
  workers: [{ configPath, env, secrets, vars: { DEV_CONTROLS: "true", DAILY_BUDGET_USD: "0.05" } }],
});
beforeAll(() => server.listen(), 30_000);
afterAll(() => server.close());

const send = async (method: string, path: string, body?: unknown) => {
  const init = body === undefined ? { method } : { method, body: JSON.stringify(body) };
  return (await server.fetch(`/api/dev/${path}`, init)).json();
};
const history = async (names: string) =>
  (await (await server.fetch(`/api/history?accounts=${names}`)).json()) as HistoryResponse;

beforeEach(() => send("POST", "reset"));

test("every QA dataset comes back from the API unchanged", async () => {
  const files = readdirSync(datasets).filter((file) => /^\d.*\.json$/.test(file));
  expect(files.length).toBeGreaterThan(0);
  for (const file of files) {
    const data = JSON.parse(readFileSync(join(datasets, file), "utf8"));
    await send("PUT", "dataset", data);
    const names = data.accounts.map((entry: HistoryResponse["accounts"][number]) => {
      return entry.account.username;
    });
    const { accounts, errors, generatedAt } = await history(names.join(","));
    expect(errors, file).toEqual([]);
    expect(
      accounts.map(({ account, observations }) => ({ account, observations })),
      file,
    ).toEqual(data.accounts);
    expect(Date.parse(generatedAt), file).toBe(Date.parse(data.now));
  }
}, 30_000);

test("a rename can be played through the real schedule", async () => {
  await send("PUT", "clock", { now: "2027-01-14T12:00:00Z" });
  const before = await history("oldname_demo");
  await send("PUT", "clock", { now: "2027-01-15T23:00:00Z" });
  await send("POST", "tick");
  const after = await history("oldname_demo,newname_demo");
  expect(after.errors).toEqual([]);
  expect(after.accounts).toHaveLength(1);
  expect(after.accounts[0]).toMatchObject({
    account: { username: "newname_demo" },
    requestedAs: ["oldname_demo", "newname_demo"],
  });
  expect(after.accounts[0]?.observations).toHaveLength(
    (before.accounts[0]?.observations.length ?? 0) + 1,
  );
});

test("fixture reads are counted and stop at the budget", async () => {
  await Promise.all(Array.from({ length: 8 }, (_, i) => history(`person${i}`)));
  expect(await send("GET", "stats")).toEqual({ calls: 3, accounts: 3 });
  const { errors } = await history("person_x");
  expect(errors[0]?.code).toBe("budget_exhausted");
});

test("the controls do not exist elsewhere", async () => {
  const elsewhere = await server.fetch("https://follower-history.example/api/dev/stats");
  expect(elsewhere.status).toBe(404);
  const deployed = createTestHarness({ workers: [{ configPath, env, secrets }] });
  try {
    await deployed.listen();
    expect((await deployed.fetch("/api/dev/stats")).status).toBe(404);
  } finally {
    await deployed.close();
  }
}, 30_000);
