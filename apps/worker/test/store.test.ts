import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { Observation, ProviderLookup } from "@follower-history/core";
import { selectProvider } from "@follower-history/providers";
import { afterAll, beforeEach, describe, expect, test } from "vitest";
import type { SqlDatabase } from "../src/database";
import type { Env } from "../src/index";
import { Store } from "../src/store";
import { Tracker } from "../src/tracker";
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

  const recent = async (limit = 10) =>
    (await store.recentSearches(limit)).results.map(({ username }) => username);

  test("the last search is on top, each account once, up to the limit", async () => {
    const names = Array.from({ length: 12 }, (_, i) => `user_${i}`);
    await store.saveProfiles(
      names.map((name, i) => profile(`${i}`, name)),
      true,
    );
    // Asked for, but never searched for.
    expect(await recent()).toEqual([]);
    for (let i = 0; i < 12; i++) {
      now += 1000;
      await store.recordSearch([`${i}`]);
    }
    expect(await recent()).toEqual(names.slice(2).reverse());

    now += 1000;
    await store.recordSearch(["5"]);
    expect(await recent()).toEqual([
      "user_5",
      ...names
        .slice(2)
        .reverse()
        .filter((name) => name !== "user_5"),
    ]);

    // Typed together: in the order typed.
    now += 1000;
    await store.recordSearch(["3", "0", "3"]);
    expect(await recent(3)).toEqual(["user_3", "user_0", "user_5"]);
  });

  test("other reads and requests do not change the recent searches", async () => {
    await store.saveProfiles([profile("1", "a"), profile("2", "b")], true);
    await store.recordSearch(["1"]);
    now += 2 * HOUR;
    await store.recordSearch(["2"]);
    now += 2 * HOUR;
    await store.touch([...(await store.byId(["1"])).values()]);
    await store.saveProfiles([profile("1", "a", 101)], true);
    expect(await recent()).toEqual(["b", "a"]);
  });

  test("a renamed account is listed once, under the name it has now", async () => {
    await store.saveProfiles([profile("1", "before")], true);
    await store.recordSearch(["1"]);
    now += HOUR;
    await store.saveProfiles([profile("1", "after")], false);
    await store.recordSearch(["1"]);
    expect(await recent()).toEqual(["after"]);
    // Someone else has the name now, and this account's new one is not known yet.
    await store.saveProfiles([profile("2", "after")], true);
    expect(await recent()).toEqual([]);
    await store.saveProfiles([profile("1", "latest")], false);
    expect(await recent()).toEqual(["latest"]);
  });

  test("only stored, active accounts are recent searches", async () => {
    await store.saveProfiles(
      ["1", "2", "3", "4"].map((id) => profile(id, `user_${id}`)),
      true,
    );
    await store.recordSearch(["1", "2", "3", "4", "unknown"]);
    await store.withdraw("1", "suspended");
    await store.withdraw("2", "not_found");
    await store.remove("3", true);
    expect(await recent()).toEqual(["user_4"]);

    // Removed, and searched for again.
    await store.saveProfiles([profile("3", "user_3")], true);
    await store.recordSearch(["3", "1"]);
    expect(await recent()).toEqual(["user_4"]);

    // Restored by X within a day.
    await store.saveProfiles([profile("1", "user_1")], false);
    expect(await recent()).toEqual(["user_1", "user_4"]);

    // Everyone ever searched for, also when the budget has not reached them for a month.
    now += 30 * DAY;
    expect(await recent()).toEqual(["user_1", "user_4"]);
  });

  test("the recent searches come in pages that together have everyone once", async () => {
    const ids = Array.from({ length: 7 }, (_, i) => `${i}`);
    await store.saveProfiles(
      ids.map((id) => profile(id, `user_${id}`)),
      true,
    );
    // In one batch, a millisecond apart, and two at the same moment.
    await store.recordSearch(ids.slice(0, 5));
    now += 1000;
    await store.recordSearch(["5"]);
    await store.recordSearch(["6"]);
    const page = async (after: string | null) => {
      const { results, next } = await store.recentSearches(3, after);
      return [results.map(({ id }) => id).join(), next];
    };
    expect(await page(null)).toEqual(["5,6,0", "0"]);
    expect(await page("5")).toEqual(["6,0,1", "1"]);
    expect(await page("0")).toEqual(["1,2,3", "3"]);
    expect(await page("3")).toEqual(["4", null]);

    // Hidden since the last page: the next one still starts in the same place.
    await store.withdraw("3", "suspended");
    expect(await page("3")).toEqual(["4", null]);
    // Searched for again, it is on top, and nobody is missed.
    now += 1000;
    await store.recordSearch(["0"]);
    expect(await page("0")).toEqual(["5,6,1", "1"]);
    // Deleted, or never there: from the top.
    await store.remove("2", true);
    expect(await page("2")).toEqual(["0,5,6", "6"]);
  });

  test("a recent search has its latest count, unless that is over 48 hours old", async () => {
    await store.saveProfiles([profile("1", "a", 100), profile("2", "zero", 0)], true);
    now += HOUR;
    await store.saveProfiles([profile("1", "a", 120), profile("2", "zero", 0)], false);
    await store.recordSearch(["1", "2"]);
    const listed = async (hours: number) => {
      now = START + HOUR + hours * HOUR;
      const { results } = await store.recentSearches(10);
      return results.map(({ trend, ...rest }) => ({ ...rest, days: trend.map((n) => n !== null) }));
    };
    const a = { id: "1", username: "a", displayName: "a", avatarUrl: null };
    const zero = { id: "2", username: "zero", displayName: "zero", avatarUrl: null };
    // Exactly these fields: no `searched_at`.
    const fresh = [
      { ...a, followers: 120 },
      { ...zero, followers: 0 },
    ];
    // The only day with a reading, two days ago.
    const days = Array.from({ length: 8 }, (_, i) => i === 5);
    expect(await listed(47)).toEqual(fresh.map((row) => ({ ...row, days })));
    expect(await listed(48)).toEqual(fresh.map((row) => ({ ...row, days })));
    const none = days.map(() => false);
    expect(await listed(49)).toEqual([
      { ...a, followers: null, days: none },
      { ...zero, followers: null, days: none },
    ]);
  });

  test("a recent search has the last observed count of each of 8 UTC days", async () => {
    const at = (time: string, followers: number, kind: Observation["kind"] = "observed") => ({
      at: `2026-12-${time}.000Z`,
      followers,
      kind,
      source: "wayback",
    });
    now = Date.parse("2026-12-30T00:00:00Z");
    await store.saveProfiles([profile("1", "a", 70), profile("2", "new", 5)], true);
    await store.saveBackfill("1", [
      at("22T23:59:59", 1),
      at("23T00:00:00", 10),
      at("24T08:00:00", 20),
      at("24T23:59:59", 21),
      // Only an estimate, then an estimate after an observed count.
      at("25T12:00:00", 999, "estimated"),
      at("26T10:00:00", 40),
      at("26T12:00:00", 999, "estimated"),
      at("29T23:59:59", 60),
    ]);
    now = Date.parse("2026-12-30T09:00:00Z");
    await store.saveProfiles([profile("1", "a", 71)], false);
    await store.recordSearch(["1", "2"]);
    const trends = async () => {
      const { results, today } = await store.recentSearches(10);
      return [today, ...results.map(({ trend }) => trend)];
    };
    const none = Array(7).fill(null);
    now = Date.parse("2026-12-30T23:59:59.999Z");
    expect(await trends()).toEqual([
      "2026-12-30",
      [10, 21, null, 40, null, null, 60, 71],
      [...none, 5],
    ]);
    // The next day begins, and nobody has been read in it yet.
    now += 1;
    expect(await trends()).toEqual([
      "2026-12-31",
      [21, null, 40, null, null, 60, 71, null],
      [...none.slice(1), 5, null],
    ]);
  });

  test("recent searches of fixtures and real accounts are separate", async () => {
    const fixtures = new Store(db, true, () => now);
    await fixtures.saveProfiles([profile("fixture-a", "a")], true);
    await store.saveProfiles([profile("1", "a")], true);
    await store.recordSearch(["fixture-a"]);
    await fixtures.recordSearch(["1"]);
    const sample = async () => (await fixtures.recentSearches(10)).results;
    expect([await recent(), await sample()]).toEqual([[], []]);
    await fixtures.recordSearch(["fixture-a"]);
    expect([await recent(), await sample()]).toMatchObject([[], [{ id: "fixture-a" }]]);
  });

  test("knows which accounts have two counts", async () => {
    await store.saveProfiles([profile("1", "a"), profile("2", "b")], true);
    await store.saveProfiles([profile("3", "c", 0, { observation: null })], true);
    now += DAY;
    await store.saveProfiles([profile("2", "b")], false);
    expect(await store.withTwoCounts(["1", "2", "3", "4"])).toEqual(new Set(["2"]));
    expect(await store.withTwoCounts([])).toEqual(new Set());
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

test("the migration for searches keeps every account, and lists none of them", () => {
  const db = new DatabaseSync(":memory:");
  const migrate = (file: string) =>
    db.exec(readFileSync(join(import.meta.dirname, "../migrations", file), "utf8"));
  migrate("0001_init.sql");
  migrate("0002_tracking_started.sql");
  db.exec(`INSERT INTO accounts (id, fixture, username, username_key, display_name, status,
             tracking_started_at, last_requested_at, next_poll_at)
           VALUES ('1', 0, 'A', 'a', 'A', 'active', '2026', '2026', '2026')`);
  db.exec("INSERT INTO observations VALUES ('1', '2026', 'x-api', 5, 'observed', NULL, '2026')");
  const before = db.prepare("SELECT * FROM accounts").get();
  migrate("0003_searches.sql");
  expect(db.prepare("SELECT * FROM accounts").all()).toEqual([{ ...before, searched_at: null }]);
  expect(db.prepare("SELECT followers FROM observations").all()).toEqual([{ followers: 5 }]);
});

/** An empty D1, and a way to learn how many rows it reads. */
async function countedD1() {
  const { d1, servers } = await cloudflare();
  await d1();
  const { DB } = await servers.d1.getWorker<Required<Env>>().getEnv();
  let read = 0;
  const db: SqlDatabase = {
    async all<Row>(sql: string, params: (string | number | null)[] = []) {
      const { results, meta } = await DB.prepare(sql)
        .bind(...params)
        .all<Row>();
      read += meta.rows_read;
      return results;
    },
    async batch(statements) {
      const done = await DB.batch(
        statements.map(({ sql, params }) => DB.prepare(sql).bind(...params)),
      );
      for (const { meta } of done) read += meta.rows_read;
    },
  };
  const rowsRead = async (work: () => Promise<unknown>) => {
    read = 0;
    await work();
    return read;
  };
  return { db, rowsRead };
}

// The free plan allows 5 million rows read a day, and every visit to the homepage does these.
test("a page of recent searches reads about 10 rows of D1 an account, however far down", async () => {
  const { db, rowsRead } = await countedD1();
  let now = START - 8 * DAY;
  const store = new Store(db, false, () => now);
  const ids = Array.from({ length: 60 }, (_, i) => `${i}`);
  const observation = () => ({
    at: new Date(now).toISOString(),
    followers: 2_000_000,
    kind: "observed" as const,
    source: "x-api",
  });
  const save = () =>
    store.saveProfiles(
      ids.map((id) => ({
        id,
        username: `user_${id}`,
        displayName: id,
        avatarUrl: null,
        status: "active" as const,
        observation: observation(),
      })),
      true,
    );
  await save();
  // Every two hours, like the largest accounts.
  const history: Observation[] = [];
  for (; now <= START; now += 2 * HOUR) history.push(observation());
  for (const id of ids) await store.saveBackfill(id, history);
  now = START;
  await save();
  for (let i = 0; i < 60; i += 10) {
    await store.recordSearch(ids.slice(i, i + 10));
    now -= 1000;
  }
  now = START;

  const read = await rowsRead(async () => {
    expect((await store.recentSearches(20)).results).toHaveLength(20);
  });
  expect(read).toBeGreaterThan(40);
  expect(read).toBeLessThanOrEqual(200);
  const further = await rowsRead(async () => {
    expect((await store.recentSearches(20, "39")).results).toHaveLength(20);
  });
  expect(further).toBeLessThanOrEqual(205);
}, 30_000);

test("checking which examples are ready reads about 40 rows of D1, however long their histories", async () => {
  const { db, rowsRead } = await countedD1();
  let now = START;
  const store = new Store(db, false, () => now);
  const tracker = new Tracker({
    store,
    active: selectProvider({}),
    dailyBudget: 0,
    clientDailyReads: 0,
    enqueue: async () => {},
  });
  const ids = Array.from({ length: 50 }, (_, i) => `${i}`);
  await store.saveProfiles(
    ids.map((id) => ({
      id,
      username: `user_${id}`,
      displayName: id,
      avatarUrl: null,
      status: "active" as const,
      observation: null,
    })),
    true,
  );
  const examples = ids.slice(0, 6);
  const history = (length: number): Observation[] =>
    Array.from({ length }, (_, i) => ({
      at: new Date(START - (i + 1) * 2 * HOUR).toISOString(),
      followers: 2_000_000,
      kind: "observed" as const,
      source: "x-api",
    }));
  const names = examples.map((id) => `user_${id}`);
  const check = () => rowsRead(async () => expect(await tracker.ready(names)).toEqual(names));

  for (const id of examples) await store.saveBackfill(id, history(2));
  const short = await check();
  for (const id of examples) await store.saveBackfill(id, history(1000));
  expect(await check()).toBe(short);
  expect(short).toBeGreaterThanOrEqual(12);
  expect(short).toBeLessThanOrEqual(40);
  // Once an hour it also notes that the accounts were viewed.
  now += 2 * HOUR;
  const noting = await check();
  expect(noting).toBeGreaterThan(short);
  expect(noting).toBeLessThanOrEqual(60);
}, 30_000);
