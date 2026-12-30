import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { ProviderLookup } from "@follower-history/core";
import { afterAll, beforeEach, describe, expect, test } from "vitest";
import type { SqlDatabase } from "../src/database";
import { Store } from "../src/store";
import { type Runtime, startRuntime } from "./runtime";
import { sqliteDatabase } from "./sqlite";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const START = Date.parse("2026-12-30T12:00:00Z");

let runtime: Promise<Runtime> | undefined;
const cloudflare = () => {
  runtime ??= startRuntime();
  return runtime;
};
afterAll(async () => (await runtime)?.close());

/** Every storage test runs on each database the service can use. */
describe.each([
  { name: "Node SQLite", open: async () => sqliteDatabase() },
  { name: "D1", open: async () => (await cloudflare()).d1() },
  { name: "Durable Object", open: async () => (await cloudflare()).durableObject() },
])("on $name", ({ open }) => {
  let db: SqlDatabase;
  let store: Store;
  let now: number;

  beforeEach(async () => {
    now = START;
    db = await open();
    store = new Store(db, false, () => now);
  }, 30_000);

  type Profile = ProviderLookup["profiles"][number];

  const profile = (id: string, username: string, followers = 100, over: Partial<Profile> = {}) => ({
    id,
    username,
    displayName: username,
    avatarUrl: null,
    status: "active" as const,
    observation: {
      at: new Date(now).toISOString(),
      followers,
      kind: "observed" as const,
      source: "x-api",
    },
    ...over,
  });

  const counts = async (id: string) =>
    (await store.observations([id])).get(id)?.map(({ followers }) => followers);

  test("keeps ids beyond 2^53 exact and matches names in any case", async () => {
    await store.saveProfiles([profile("9007199254740993", "TalBoren")], true);
    const account = (await store.byUsername(["TALBOREN"])).get("talboren");
    expect(account).toMatchObject({ id: "9007199254740993", username: "TalBoren" });
  });

  test("adds one observation per reading and never rewrites one", async () => {
    await store.saveProfiles([profile("1", "a", 100)], true);
    await store.saveProfiles([profile("1", "a", 999)], true);
    now += DAY;
    await store.saveProfiles([profile("1", "a", 120)], false);
    expect(await counts("1")).toEqual([100, 120]);
  });

  test("tracking starts at the first reading, however long saving it took", async () => {
    const read = profile("1", "a");
    const uncounted = profile("2", "b", 0, { observation: null });
    now += 800;
    await store.saveProfiles([read, uncounted], true);
    const started = async (id: string) => (await store.byId([id])).get(id)?.trackingStartedAt;
    expect(await started("1")).toBe(new Date(START).toISOString());
    expect(await started("2")).toBe(new Date(START + 800).toISOString());
    now += DAY;
    await store.saveProfiles([profile("1", "a", 120)], false);
    expect(await started("1")).toBe(new Date(START).toISOString());
  });

  test("the migration repairs accounts whose tracking started after their first reading", async () => {
    const sql = readFileSync(
      join(import.meta.dirname, "../migrations/0002_tracking_started.sql"),
      "utf8",
    );
    const early = { followers: 5, kind: "observed" as const, source: "x-api" };
    await store.saveProfiles([profile("late", "a"), profile("right", "b")], true);
    await store.saveProfiles([profile("none", "c", 0, { observation: null })], true);
    for (const id of ["late", "right", "none"]) {
      await store.saveBackfill(id, [{ ...early, at: new Date(START - 12 * HOUR).toISOString() }]);
    }
    await db.batch([
      {
        sql: "UPDATE accounts SET tracking_started_at = ? WHERE id = 'late'",
        params: [new Date(START + 38).toISOString()],
      },
    ]);
    for (let run = 0; run < 2; run++) {
      await db.batch([{ sql, params: [] }]);
      const accounts = [...(await store.byId(["late", "right", "none"])).values()];
      expect(accounts.map(({ trackingStartedAt }) => trackingStartedAt)).toEqual(
        Array(3).fill(new Date(START).toISOString()),
      );
    }
  });

  test("a rename keeps one history, and the old name still leads to it", async () => {
    await store.saveProfiles([profile("1", "before", 100)], true);
    now += DAY;
    await store.saveProfiles([profile("1", "after", 110)], false);
    expect((await store.byUsername(["before"])).size).toBe(0);
    expect((await store.byUsername(["after"])).get("after")?.id).toBe("1");
    expect((await store.byFormerUsername(["before"])).get("before")?.username).toBe("after");
    expect(await counts("1")).toEqual([100, 110]);
  });

  test("a name taken by someone else moves without merging histories", async () => {
    await store.saveProfiles([profile("1", "name", 100)], true);
    now += DAY;
    await store.saveProfiles([profile("2", "name", 5)], true);
    expect((await store.byUsername(["name"])).get("name")?.id).toBe("2");
    expect(await counts("1")).toEqual([100]);
    expect(await counts("2")).toEqual([5]);
    const first = (await store.byId(["1"])).get("1");
    expect(first).toMatchObject({
      usernameCurrent: false,
      nextPollAt: new Date(now).toISOString(),
    });
  });

  test("two accounts can swap names in one refresh", async () => {
    await store.saveProfiles([profile("1", "a"), profile("2", "b")], true);
    now += DAY;
    await store.saveProfiles([profile("1", "b"), profile("2", "a")], false);
    const found = await store.byUsername(["a", "b"]);
    expect([found.get("a")?.id, found.get("b")?.id]).toEqual(["2", "1"]);
  });

  test("drops impossible readings and unsafe links", async () => {
    await store.saveProfiles(
      [profile("1", "a", 100, { avatarUrl: "https://evil.example/a.png" })],
      true,
    );
    const base = { kind: "observed" as const, source: "test" };
    await store.saveBackfill("1", [
      { ...base, at: "2099-01-01T00:00:00Z", followers: 1 },
      { ...base, at: "not a date", followers: 2 },
      { ...base, at: "2026-01-01T00:00:00Z", followers: -3 },
      { ...base, at: "2026-01-02T00:00:00Z", followers: Number.NaN },
      { ...base, at: "2026-01-03T00:00:00+02:00", followers: 5, sourceUrl: "javascript:alert(1)" },
    ]);
    const history = (await store.observations(["1"])).get("1");
    expect(history?.[0]).toEqual({ ...base, at: "2026-01-02T22:00:00.000Z", followers: 5 });
    expect(history).toHaveLength(2);
    expect((await store.byId(["1"])).get("1")?.avatarUrl).toBeNull();
  });

  test("removal deletes every trace, and a blocked account stays away", async () => {
    await store.saveProfiles([profile("1", "a"), profile("2", "b")], true);
    await store.remove("1", true);
    await store.remove("2", false);
    await store.saveProfiles([profile("1", "a"), profile("2", "b")], true);
    expect((await store.byId(["1", "2"])).size).toBe(1);
    expect(await counts("1")).toEqual([]);
    expect((await store.byFormerUsername(["a"])).size).toBe(0);
  });

  test("a withdrawn account is deleted only by a second report a day later", async () => {
    await store.saveProfiles([profile("1", "a"), profile("2", "b")], true);
    await store.withdraw("1", "suspended");
    await store.withdraw("2", "protected");
    now += 23 * HOUR;
    await store.withdraw("1", "not_found");
    expect(await counts("1")).toHaveLength(1);
    await store.saveProfiles([profile("2", "b", 101)], false);
    now += 2 * HOUR;
    await store.withdraw("1", "suspended");
    await store.withdraw("2", "suspended");
    expect([...(await store.byId(["1", "2"])).keys()]).toEqual(["2"]);
    expect(await counts("1")).toEqual([]);
    expect(await counts("2")).toEqual([100, 101]);
  });

  test("fixtures and real accounts do not see each other", async () => {
    const fixtures = new Store(db, true, () => now);
    await fixtures.saveProfiles([profile("fixture-a", "a")], true);
    await store.saveProfiles([profile("1", "a")], true);
    expect((await fixtures.byUsername(["a"])).get("a")?.id).toBe("fixture-a");
    expect((await store.byUsername(["a"])).get("a")?.id).toBe("1");
    expect(await store.search("a", 8)).toHaveLength(1);
  });

  test("only one caller reads a key at a time, and leases run out", async () => {
    const claims = await Promise.all([1, 2, 3].map(() => store.claimReads(["a", "b"], 1000)));
    expect(claims.map(({ size }) => size).sort()).toEqual([0, 0, 2]);
    expect((await store.liveReads(["a"])).get("a")).toMatchObject({ running: true, error: null });
    now += 1001;
    expect((await store.claimReads(["a"], 1000)).size).toBe(1);
  });

  test("remembers a failure for a while", async () => {
    const error = { code: "not_found" as const, message: "gone" };
    await store.claimReads(["a"], 1000);
    await store.finishReads([{ key: "a", error, rememberMs: HOUR }]);
    expect((await store.claimReads(["a"], 1000)).size).toBe(0);
    expect((await store.liveReads(["a"])).get("a")).toEqual({ key: "a", running: false, error });
    now += HOUR;
    expect((await store.claimReads(["a"], 1000)).size).toBe(1);
  });

  test("daily limits grant what is left, never more, and reset at midnight UTC", async () => {
    const grants = await Promise.all([3, 3, 3].map((n) => store.take("spend", n, 10, 55)));
    expect(grants.reduce((sum, n) => sum + n)).toBe(5);
    await store.giveBack("spend", 2, 10);
    expect(await store.take("spend", 9, 10, 55)).toBe(2);
    expect(await store.take("spend", 1, 10, 0)).toBe(0);
    now = Date.parse("2026-12-31T00:00:00Z");
    expect(await store.take("spend", 1, 10, 55)).toBe(1);
  });

  test("due accounts are claimed once, most recently viewed first, within capacity", async () => {
    for (const id of ["1", "2", "3"]) {
      await store.saveProfiles([profile(id, `user${id}`)], true);
      now += HOUR;
    }
    now += 2 * DAY;
    expect((await store.claimDue(10, 2, HOUR)).sort()).toEqual(["2", "3"]);
    expect(await store.claimDue(10, 2, HOUR)).toEqual([]);
    expect(await store.claimDue(10, 100, HOUR)).toEqual(["1"]);
  });

  test("withdrawn accounts are due first, whatever the capacity", async () => {
    await store.saveProfiles([profile("1", "a")], true);
    await store.withdraw("1", "suspended");
    expect(await store.withdrawnToday()).toBe(0);
    now += HOUR;
    await store.saveProfiles([profile("2", "b"), profile("3", "c")], true);
    now += 2 * DAY;
    expect(await store.withdrawnToday()).toBe(1);
    expect(await store.claimDue(1, 1, HOUR)).toEqual(["1"]);
    expect(await store.claimDue(10, 1, HOUR)).toHaveLength(1);
  });

  test("search leaves out accounts not read for a week", async () => {
    await store.saveProfiles([profile("1", "a")], true);
    now += 7 * DAY;
    expect(await store.search("a", 8)).toHaveLength(1);
    now += 1;
    expect(await store.search("a", 8)).toEqual([]);
  });

  test("search matches the start of names and treats wildcards as text", async () => {
    await store.saveProfiles(
      [profile("1", "tal_b", 5), profile("2", "talxb", 50), profile("3", "other", 500)],
      true,
    );
    const names = async (q: string) => (await store.search(q, 8)).map(({ username }) => username);
    expect(await names("TAL")).toEqual(["talxb", "tal_b"]);
    expect(await names("tal_")).toEqual(["tal_b"]);
    expect(await names("%")).toEqual([]);
  });

  test("search finds long names in any script by their beginning", async () => {
    const displayNames = [
      "a".repeat(50),
      "א".repeat(50),
      "あ".repeat(50),
      "😀".repeat(50),
      "%_\\".repeat(16),
    ];
    await store.saveProfiles(
      displayNames.map((displayName, i) => profile(`${i}`, `user${i}`, 100, { displayName })),
      true,
    );
    for (const [i, displayName] of displayNames.entries()) {
      const characters = [...displayName];
      for (const length of [1, 13, 17, 25, characters.length]) {
        const found = await store.search(characters.slice(0, length).join(""), 8);
        expect(found.map(({ id }) => id)).toEqual([`${i}`]);
      }
      expect(await store.search(`${displayName}x`, 8)).toEqual([]);
    }
  });

  test("search finds names with capitals outside English as written", async () => {
    await store.saveProfiles(
      [
        profile("1", "one", 100, { displayName: "Иван Petrov" }),
        profile("2", "two", 100, { displayName: "élan" }),
      ],
      true,
    );
    const ids = async (q: string) => (await store.search(q, 8)).map(({ id }) => id);
    expect(await ids("Иван PET")).toEqual(["1"]);
    expect(await ids("ÉLAN")).toEqual(["2"]);
  });
});
