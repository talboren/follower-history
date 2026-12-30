import { expect, test } from "vitest";
import { createFixture, selectProvider } from "../src";

const NOW = Date.parse("2026-12-30T12:00:00Z");
const provider = createFixture(() => NOW);

async function track(username: string) {
  const { profiles } = await provider.lookup([username]);
  const profile = profiles[0];
  if (!profile?.observation) throw new Error("Expected a profile");
  const account = { ...profile, trackingStartedAt: "", lastObservedAt: null };
  return { profile, history: (await provider.backfill?.(account)) ?? [] };
}

test("any username gives a repeatable, labelled series that leads to the live count", async () => {
  const { profile, history } = await track("TalBoren");
  expect(await track("talboren")).toEqual({ profile, history });
  expect(history).toHaveLength(800);
  expect(history.every(({ source }) => source === "fixture")).toBe(true);
  expect(profile.displayName).toContain("sample");
  const last = history.at(-1)?.followers ?? 0;
  expect(Math.abs((profile.observation?.followers ?? 0) - last)).toBeLessThan(last * 0.05);
});

test("acts out the special cases", async () => {
  const { errors } = await provider.lookup(["missing_demo", "suspended_demo"]);
  expect(errors.map(({ code }) => code)).toEqual(["not_found", "suspended"]);
  await expect(provider.lookup(["outage_demo"])).rejects.toThrow("Simulated outage");
  expect((await track("protected_demo")).profile.status).toBe("protected");
  expect((await track("new_demo")).history).toHaveLength(0);
  expect((await track("gap_demo")).history).toHaveLength(740);
  expect((await track("zero_demo")).history[0]?.followers).toBe(0);
});

test("limits, timeouts and hostile text can be tried out", async () => {
  await expect(provider.lookup(["limited_demo"])).rejects.toMatchObject({
    options: { retryAfterSeconds: 600 },
  });
  const impatient = createFixture(
    () => NOW,
    async () => {},
  );
  await expect(impatient.lookup(["slow_demo"])).rejects.toThrow("timeout");
  expect((await track("hostile1_demo")).profile.displayName).toContain("<script>");
  const kinds = new Set((await track("estimate_demo")).history.map(({ kind }) => kind));
  expect([...kinds]).toEqual(["estimated", "observed"]);
  expect((await track("huge_demo")).profile.observation?.followers).toBeGreaterThan(100_000_000);
});

test("one account changes its name on a known day", async () => {
  const later = createFixture(() => Date.parse("2027-01-16T00:00:00Z"));
  const names = ["oldname_demo", "newname_demo"];
  const found = async (source: typeof provider) =>
    (await source.lookup(names)).profiles.map(({ id, username }) => [id, username]);
  expect(await found(provider)).toEqual([["fixture-oldname_demo", "oldname_demo"]]);
  expect(await found(later)).toEqual([["fixture-oldname_demo", "newname_demo"]]);
  const refreshed = await later.refresh?.(["fixture-oldname_demo", "9000000000000000003"]);
  expect(refreshed?.profiles.map(({ username }) => username)).toEqual(["newname_demo"]);
  expect(refreshed?.errors).toEqual([]);
});

test("chooses X when its credential is present, otherwise fixtures", () => {
  expect(selectProvider({}).definition.id).toBe("fixture");
  expect(selectProvider({ X_BEARER_TOKEN: "test" }).definition.id).toBe("x-api");
});

test("a pinned provider without its credential does not fall back to fixtures", () => {
  const { definition, provider } = selectProvider({ DATA_PROVIDER: "x-api" });
  expect([definition.id, provider]).toEqual(["x-api", null]);
  expect(() => selectProvider({ DATA_PROVIDER: "typo" })).toThrow("typo");
});
