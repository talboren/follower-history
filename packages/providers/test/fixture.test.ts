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

test("chooses X when its credential is present, otherwise fixtures", () => {
  expect(selectProvider({}).definition.id).toBe("fixture");
  expect(selectProvider({ X_BEARER_TOKEN: "test" }).definition.id).toBe("x-api");
});

test("a pinned provider without its credential does not fall back to fixtures", () => {
  const { definition, provider } = selectProvider({ DATA_PROVIDER: "x-api" });
  expect([definition.id, provider]).toEqual(["x-api", null]);
  expect(() => selectProvider({ DATA_PROVIDER: "typo" })).toThrow("typo");
});
