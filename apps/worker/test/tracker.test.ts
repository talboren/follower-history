import type { AccountStatus, FollowerProvider, ProviderLookup } from "@follower-history/core";
import {
  type ActiveProvider,
  createFixture,
  fixture,
  ProviderFailure,
} from "@follower-history/providers";
import { beforeEach, expect, test } from "vitest";
import { handleApi } from "../src/api";
import { Store } from "../src/store";
import { type Job, Tracker, type TrackerOptions } from "../src/tracker";
import { sqliteDatabase } from "./sqlite";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const CENT = 10_000;

/** A pretend X: change `users` to rename, suspend or delete someone. */
const x = {
  users: new Map<string, { username: string; followers: number; status: AccountStatus }>(),
  failure: null as ProviderFailure | null,
  calls: [] as string[][],
};

let now: number;
let store: Store;
let jobs: Job[];

function read(keys: string[], method: "lookup" | "refresh"): ProviderLookup {
  x.calls.push(keys);
  if (x.failure) throw x.failure;
  const result: ProviderLookup = { profiles: [], errors: [] };
  for (const key of keys) {
    const [id, user] =
      [...x.users].find(([id, { username }]) =>
        method === "refresh" ? id === key : username.toLowerCase() === key.toLowerCase(),
      ) ?? [];
    if (!id || !user || user.status === "not_found" || user.status === "suspended") {
      result.errors.push({
        username: key,
        code: user?.status === "suspended" ? "suspended" : "not_found",
        message: "",
      });
      continue;
    }
    const observation = {
      at: new Date(now).toISOString(),
      followers: user.followers,
      kind: "observed" as const,
      source: "x-api",
    };
    result.profiles.push({
      id,
      username: user.username,
      displayName: user.username,
      avatarUrl: null,
      status: user.status,
      observation,
    });
  }
  return result;
}

const provider: FollowerProvider = {
  id: "x-api",
  lookup: async (names) => read(names, "lookup"),
  refresh: async (ids) => read(ids, "refresh"),
};

function tracker(over: Partial<TrackerOptions> = {}, source: FollowerProvider | null = provider) {
  const active: ActiveProvider = {
    provider: source,
    definition: {
      id: "x-api",
      fixture: false,
      batchSize: 100,
      cost: { perAccount: CENT, oncePerDay: true, perBackfill: 0 },
      create: () => source,
    },
  };
  return new Tracker({
    store,
    active,
    dailyBudget: 100 * CENT,
    clientDailyReads: 100,
    enqueue: async (more) => void jobs.push(...more),
    now: () => now,
    sleep: () => new Promise((resolve) => setTimeout(resolve, 1)),
    ...over,
  });
}

const user = (id: string, username: string, followers = 100, status: AccountStatus = "active") =>
  x.users.set(id, { username, followers, status });

async function look(names: string, service = tracker()) {
  const { accounts, errors } = await service.history(names.split(","), "client");
  return {
    accounts: accounts.map(({ account, requestedAs, observations }) => ({
      name: account.username,
      requestedAs,
      counts: observations.map(({ followers }) => followers),
    })),
    errors: errors.map(({ username, code }) => [username, code]),
  };
}

/** What cron and the queue do together. */
async function poll(service = tracker()) {
  await service.schedule();
  for (const job of jobs.splice(0)) await service.run(job);
}

beforeEach(() => {
  now = Date.parse("2026-12-30T12:00:00Z");
  store = new Store(sqliteDatabase(), false, () => now);
  jobs = [];
  x.users.clear();
  x.calls = [];
  x.failure = null;
});

test("an unknown account is looked up, stored, and tracked daily from then on", async () => {
  user("1", "TalBoren", 100);
  const first = await tracker().history(["@talboren"], "client");
  expect(first).toMatchObject({ errors: [], fixture: false });
  expect(first.accounts[0]).toMatchObject({
    account: { id: "1", username: "TalBoren", trackingStartedAt: "2026-12-30T12:00:00.000Z" },
    requestedAs: ["talboren"],
    backfill: "unsupported",
  });
  for (const followers of [110, 120]) {
    now += DAY;
    user("1", "TalBoren", followers);
    now = Date.parse(new Date(now).toISOString().slice(0, 10)) + 21 * HOUR;
    await poll();
  }
  expect((await look("talboren")).accounts[0]?.counts).toEqual([100, 110, 120]);
  expect(x.calls).toEqual([["talboren"], ["1"], ["1"]]);
});

test("only backfilled counts are from before tracking started", async () => {
  // Real time passes between reading a count and saving it.
  const clock = () => now++;
  const service = tracker({
    store: new Store(sqliteDatabase(), true, clock),
    active: { definition: fixture, provider: createFixture(clock) },
    now: clock,
  });
  const { accounts } = await service.history(["new_demo", "talboren"], "client");
  const earlier = accounts.map(({ account, backfill, observations }) => [
    account.username,
    backfill,
    observations.length,
    observations.filter(({ at }) => at < account.trackingStartedAt).length,
  ]);
  expect(earlier).toEqual([
    ["new_demo", "done", 1, 0],
    ["talboren", "done", 801, 800],
  ]);
});

test("recording and listing searches never reads from X", async () => {
  user("1", "a");
  const service = tracker();
  await look("a,typo", service);
  // Old enough that opening its chart would read it again.
  now += 2 * DAY;
  x.calls = [];
  const context = {
    store,
    tracker: service,
    fixture: false,
    now: () => now,
    allow: async () => true,
  };
  const headers = { "sec-fetch-site": "same-origin" };
  const body = JSON.stringify({ ids: ["1", "2", "typo"] });
  const url = "https://example.test/api/recent";
  await handleApi(new Request(url, { method: "POST", headers, body }), context);
  const list = await handleApi(new Request(url), context);
  expect(await list.json()).toMatchObject({ results: [{ id: "1", username: "a" }] });
  expect([x.calls, jobs]).toEqual([[], []]);
});

test("only stored, active accounts with two counts are ready, and asking reads nothing", async () => {
  for (const [id, name] of ["Two", "one", "gone"].entries()) user(`${id}`, name);
  await look("two,gone");
  now += DAY;
  await poll();
  await look("one");
  await store.withdraw("2", "suspended");
  // Old enough that opening their charts would read them again.
  now += 2 * DAY;
  x.calls = [];
  expect(await tracker().ready(["TWO", "one", "gone", "unknown", "not a name"])).toEqual(["TWO"]);
  expect([x.calls, jobs]).toEqual([[], []]);
});

test("visits to the homepage keep its examples read when the budget is short", async () => {
  user("1", "example", 2_000_000);
  user("2", "other", 2_000_000);
  await look("example");
  now += HOUR;
  await look("other");
  // Enough for one scheduled account a day.
  const service = tracker({ dailyBudget: 2 * CENT });
  const days = async (count: number, visited: boolean) => {
    now = (Math.floor(now / DAY) + 1) * DAY;
    x.calls = [];
    for (let hour = 0; hour < count * 24; hour++, now += HOUR) {
      const before = x.calls.length;
      if (visited) await service.ready(["example"]);
      expect(x.calls).toHaveLength(before);
      await poll(service);
    }
    return x.calls;
  };
  // Every two hours, which X charges for once a day.
  const calls = await days(10, true);
  expect(new Set(calls.flat())).toEqual(new Set(["1"]));
  expect(calls.length).toBeGreaterThan(100);
  // Without visits, once a day.
  await days(7, false);
  expect(await days(3, false)).toHaveLength(3);
});

test("spelling, order and repeats cause no second read", async () => {
  user("1", "a");
  user("2", "b");
  await look("a,b");
  const again = await look("@B, A,b,a,");
  expect(again.accounts.map(({ name }) => name)).toEqual(["b", "a"]);
  expect(x.calls).toHaveLength(1);
});

test("50 simultaneous requests for a new account make one call", async () => {
  user("1", "a", 7);
  const slow: FollowerProvider = {
    ...provider,
    lookup: async (names) => {
      await new Promise((resolve) => setTimeout(resolve, 20));
      return read(names, "lookup");
    },
  };
  const results = await Promise.all(Array.from({ length: 50 }, () => look("a", tracker({}, slow))));
  expect(x.calls).toHaveLength(1);
  expect(results.every(({ accounts }) => accounts[0]?.counts[0] === 7)).toBe(true);
});

test("invalid names and an eleventh account are named, and the rest are drawn", async () => {
  const names = Array.from({ length: 11 }, (_, i) => `user${i}`);
  names.forEach((name, i) => {
    user(String(i), name);
  });
  const result = await look(["bad-name", "waytoolongusername", ...names].join(","));
  expect(result.accounts).toHaveLength(10);
  expect(result.errors).toEqual([
    ["bad-name", "invalid_username"],
    ["waytoolongusername", "invalid_username"],
    ["user10", "too_many_accounts"],
  ]);
});

test("the budget is never exceeded, even by parallel requests", async () => {
  for (let i = 0; i < 20; i++) user(String(i), `user${i}`);
  const results = await Promise.all(
    Array.from({ length: 20 }, (_, i) => look(`user${i}`, tracker({ dailyBudget: 5 * CENT }))),
  );
  // Half of the five, rounded up, is for visitors. The rest is for scheduled reads.
  expect(x.calls.flat()).toHaveLength(3);
  expect(results.filter(({ errors }) => errors[0]?.[1] === "budget_exhausted")).toHaveLength(17);

  now += DAY + 9 * HOUR;
  x.calls = [];
  await poll(tracker({ dailyBudget: 5 * CENT }));
  await poll(tracker({ dailyBudget: 5 * CENT }));
  expect(x.calls.flat()).toHaveLength(2);
});

test("a spent budget still serves stored data and says why it is old", async () => {
  user("1", "a", 100);
  await look("a");
  now += 2 * DAY;
  expect(await look("a", tracker({ dailyBudget: 0 }))).toEqual({
    accounts: [{ name: "a", requestedAs: ["a"], counts: [100] }],
    errors: [["a", "budget_exhausted"]],
  });
  expect(x.calls).toHaveLength(1);
});

test("one client cannot spend the budget, and missing names are remembered", async () => {
  const limited = tracker({ clientDailyReads: 2 });
  expect((await look("n1,n2,n3", limited)).errors).toEqual([
    ["n1", "not_found"],
    ["n2", "not_found"],
    ["n3", "rate_limited"],
  ]);
  expect((await look("n1", limited)).errors).toEqual([["n1", "not_found"]]);
  expect(x.calls).toEqual([["n1", "n2"]]);
});

test("a renamed account keeps one history, found by either name", async () => {
  user("1", "before", 100);
  await look("before");
  user("1", "after", 110);
  now += DAY + 9 * HOUR;
  await poll();
  expect(await look("before,after")).toEqual({
    accounts: [{ name: "after", requestedAs: ["before", "after"], counts: [100, 110] }],
    errors: [],
  });
});

test("an old name that now belongs to someone else shows its new owner", async () => {
  user("1", "name", 100);
  await look("name");
  user("1", "moved", 110);
  user("2", "name", 5);
  now += DAY + 9 * HOUR;
  await poll();
  expect((await look("name,moved")).accounts).toEqual([
    { name: "name", requestedAs: ["name"], counts: [5] },
    { name: "moved", requestedAs: ["moved"], counts: [100, 110] },
  ]);
});

/** Account 1 was tracked as `a`, and we know that it is now `a2`. */
async function renamedAway() {
  user("1", "a", 100);
  await look("a");
  user("1", "a2", 110);
  now += DAY + 9 * HOUR;
  await poll();
}

test.each(["protected", "suspended"] as const)(
  "an old name whose new owner is %s does not lead to the former owner",
  async (status) => {
    await renamedAway();
    user("9", "a", 5, status);
    expect(await look("a")).toEqual({ accounts: [], errors: [["a", status]] });
  },
);

test("an old name whose new owner was removed does not lead to the former owner", async () => {
  await renamedAway();
  user("9", "a", 5);
  await tracker().remove("9");
  expect(await look("a,a2")).toEqual({
    accounts: [{ name: "a2", requestedAs: ["a2"], counts: [100, 110] }],
    errors: [["a", "unavailable"]],
  });
});

test.each([
  ["provider_unavailable", {}],
  ["rate_limited", { clientDailyReads: 0 }],
  ["budget_exhausted", { dailyBudget: 0 }],
] as const)("an old name shows only the error on %s: its owner is unknown", async (code, over) => {
  await renamedAway();
  if (code === "provider_unavailable") {
    x.failure = new ProviderFailure("HTTP 503", { retryable: true, unbilled: true });
  }
  expect(await look("a", tracker(over))).toEqual({ accounts: [], errors: [["a", code]] });
  // The new name still works, and so does the old one once X confirms it is free.
  expect((await look("a2", tracker(over))).accounts[0]?.requestedAs).toEqual(["a2"]);
  x.failure = null;
  now += 60_000;
  expect((await look("a")).accounts[0]).toMatchObject({ name: "a2", requestedAs: ["a"] });
});

test("a view that discovers a rename asks who has the old name now", async () => {
  user("1", "a", 100);
  await look("a");
  now += 2 * DAY;
  user("1", "a2", 110);
  user("9", "a", 5);
  expect(await look("a")).toEqual({
    accounts: [{ name: "a", requestedAs: ["a"], counts: [5] }],
    errors: [],
  });
});

test("a view that discovers a rename follows it when the old name is free", async () => {
  user("1", "a", 100);
  await look("a");
  now += 2 * DAY;
  user("1", "a2", 110);
  expect(await look("a")).toEqual({
    accounts: [{ name: "a2", requestedAs: ["a"], counts: [100, 110] }],
    errors: [],
  });
});

test("a numeric username is not mistaken for a removed id", async () => {
  user("123", "a");
  await look("a");
  await tracker().remove("123");
  expect((await look("a,123")).errors).toEqual([
    ["a", "unavailable"],
    ["123", "not_found"],
  ]);
});

test.each(["suspended", "protected", "not_found"] as const)(
  "a %s account is hidden at once, then deleted by a second read",
  async (status) => {
    user("1", "a");
    await look("a");
    user("1", "a", 100, status);
    now += DAY + 9 * HOUR;
    await poll();
    expect(await look("a")).toEqual({ accounts: [], errors: [["a", status]] });
    expect(await store.search("a", 8)).toEqual([]);
    expect((await store.observations(["1"])).get("1")).toHaveLength(1);
    now += DAY + HOUR;
    await poll();
    expect((await store.byId(["1"])).size).toBe(0);
    expect((await store.observations(["1"])).get("1")).toEqual([]);
  },
);

test.each([1, 3])(
  "newer views cannot put off deleting %i withdrawn accounts on one read a day",
  async (count) => {
    const small = () => tracker({ dailyBudget: 2 * CENT });
    const ids = Array.from({ length: count }, (_, i) => `1${i}`);
    for (const id of ids) {
      user(id, `gone${id}`);
      await look(`gone${id}`);
      user(id, `gone${id}`, 100, "suspended");
      await store.withdraw(id, "suspended");
    }
    user("2", "bob");
    await look("bob");
    for (let hour = 0; hour < 24 * (count + 2); hour++) {
      now += HOUR;
      await look("bob", small());
      x.calls = [];
      await poll(small());
      expect(x.calls.flat().length).toBeLessThanOrEqual(1);
    }
    expect((await store.byId(ids)).size).toBe(0);
    for (const id of ids) expect((await store.observations([id])).get(id)).toEqual([]);
    expect((await store.byId(["2"])).size).toBe(1);
  },
);

test("an account X gives no clear answer about is not charged every hour", async () => {
  user("1", "a");
  await look("a");
  await store.withdraw("1", "suspended");
  now += DAY;
  const unclear: FollowerProvider = {
    ...provider,
    refresh: async (ids) => {
      x.calls.push(ids);
      const errors = ids.map((username) => ({
        username,
        code: "provider_unavailable" as const,
        message: "",
      }));
      return { profiles: [], errors };
    },
  };
  x.calls = [];
  for (let hour = 0; hour < 23; hour++) {
    await poll(tracker({}, unclear));
    now += HOUR;
  }
  expect(x.calls).toHaveLength(1);
  expect((await store.byId(["1"])).get("1")?.status).toBe("suspended");
});

test("an account that comes back in time keeps its history", async () => {
  user("1", "a", 100);
  await look("a");
  user("1", "a", 100, "suspended");
  now += DAY + 9 * HOUR;
  await poll();
  user("1", "a", 90);
  now += DAY + HOUR;
  await poll();
  expect((await look("a")).accounts[0]?.counts).toEqual([100, 90]);
});

test("an account that was never public is not stored", async () => {
  user("1", "a", 100, "protected");
  expect((await look("a")).errors).toEqual([["a", "protected"]]);
  expect((await store.byId(["1"])).size).toBe(0);
});

test("a view that finds a stored account suspended says so", async () => {
  user("1", "a");
  await look("a");
  now += 3 * DAY;
  user("1", "a", 0, "not_found");
  expect(await look("a")).toEqual({ accounts: [], errors: [["a", "not_found"]] });
});

test("an outage hides nothing, stores nothing, costs nothing and is not hammered", async () => {
  user("1", "a", 100);
  await look("a");
  now += 2 * DAY;
  x.failure = new ProviderFailure("HTTP 503", { retryable: true, unbilled: true });
  const small = tracker({ dailyBudget: 2 * CENT });
  for (let i = 0; i < 3; i++) {
    expect(await look("a,new", small)).toEqual({
      accounts: [{ name: "a", requestedAs: ["a"], counts: [100] }],
      errors: expect.arrayContaining([["new", expect.stringMatching(/unavailable|exhausted/)]]),
    });
  }
  expect(x.calls.length).toBeLessThanOrEqual(4);
  x.failure = null;
  now += 60_000;
  user("2", "new", 1);
  expect((await look("new", small)).accounts[0]?.counts).toEqual([1]);
});

test.each(["lookup", "refresh"] as const)(
  "a %s that fails unbilled does not use up the client's allowance",
  async (method) => {
    const limited = tracker({ clientDailyReads: 2 });
    user("1", "a");
    user("2", "b");
    user("3", "c");
    if (method === "refresh") {
      await look("a,b");
      now += 2 * DAY;
    }
    x.calls = [];
    x.failure = new ProviderFailure("HTTP 503", { retryable: true, unbilled: true });
    const down = [
      ["a", "provider_unavailable"],
      ["b", "provider_unavailable"],
    ];
    for (let retry = 0; retry < 3; retry++) {
      expect((await look("a,b", limited)).errors).toEqual(down);
      // Within 30 seconds the failure is remembered, and X is not asked again.
      now += 29_000;
      expect((await look("a,b", limited)).errors).toEqual(down);
      expect(x.calls).toHaveLength(retry + 1);
      now += 2_000;
    }

    // The whole allowance is left, and no more than that.
    x.failure = null;
    expect((await look("a,b", limited)).errors).toEqual([]);
    expect((await look("c", limited)).errors).toEqual([["c", "rate_limited"]]);
  },
);

test("reads that X may have billed use up the client's allowance", async () => {
  const limited = tracker({ clientDailyReads: 2 });
  user("1", "a");
  x.failure = new ProviderFailure("No response", { retryable: true, unbilled: false });
  expect((await look("a", limited)).errors).toEqual([["a", "provider_unavailable"]]);
  x.failure = null;
  expect((await look("missing", limited)).errors).toEqual([["missing", "not_found"]]);
  now += 31_000;
  expect((await look("a", limited)).errors).toEqual([["a", "rate_limited"]]);
});

test("a failed scheduled read is passed back to the queue to retry", async () => {
  user("1", "a", 100);
  await look("a");
  now += DAY + 9 * HOUR;
  x.failure = new ProviderFailure("HTTP 429", { retryable: true, unbilled: true });
  await expect(poll()).rejects.toBe(x.failure);
  x.failure = null;
  await tracker().run({ type: "refresh", ids: ["1"] });
  expect((await look("a")).accounts[0]?.counts).toEqual([100, 100]);
});

test("without a credential stored data is still served", async () => {
  user("1", "a", 100);
  await look("a");
  const result = await look("a,b", tracker({}, null));
  expect(result.accounts[0]?.counts).toEqual([100]);
  expect(result.errors).toEqual([["b", "provider_unavailable"]]);
});

test.each(["active", "protected", "suspended"] as const)(
  "an account removed on request is unavailable when X returns its id as %s",
  async (status) => {
    user("1", "a");
    await look("a");
    await tracker().remove("1");
    // A lookup of a suspended name may come back with the profile, and so with the id.
    const named: FollowerProvider = {
      ...provider,
      lookup: async (names) => {
        const { profiles } = read(names, "lookup");
        return { profiles: profiles.map((profile) => ({ ...profile, status })), errors: [] };
      },
    };
    const answer = await look("a", tracker({}, named));
    expect(answer).toEqual({ accounts: [], errors: [["a", "unavailable"]] });
    expect((await store.byId(["1"])).size).toBe(0);
    expect((await store.observations(["1"])).get("1")).toEqual([]);
    expect((await store.byFormerUsername(["a"])).size).toBe(0);
  },
);

test.each(["active", "suspended"] as const)(
  "an account removed while it is being refreshed as %s is unavailable",
  async (status) => {
    user("1", "a");
    await look("a");
    user("1", "a", 100, status);
    now += 2 * DAY;
    const racing: FollowerProvider = {
      ...provider,
      refresh: async (ids) => {
        await store.remove("1", true);
        return read(ids, "refresh");
      },
    };
    expect(await look("a", tracker({}, racing))).toEqual({
      accounts: [],
      errors: [["a", "unavailable"]],
    });
    expect((await store.byId(["1"])).size).toBe(0);
  },
);

test("when X returns no id for a removed account, X's own answer stands", async () => {
  user("1", "a");
  await look("a");
  await tracker().remove("1");
  user("1", "a", 100, "suspended");
  expect(await look("a")).toEqual({ accounts: [], errors: [["a", "suspended"]] });
  expect((await store.byId(["1"])).size).toBe(0);
});

test("backfill is queued, never blocks the first answer, and is retried", async () => {
  user("1", "a", 100);
  let archive: "down" | "up" = "down";
  const withArchive: FollowerProvider = {
    ...provider,
    backfill: async () => {
      if (archive === "down") throw new ProviderFailure("x", { retryable: true, unbilled: true });
      return [{ at: "2020-01-01T00:00:00Z", followers: 1, kind: "observed", source: "archive" }];
    },
  };
  const service = tracker({}, withArchive);
  const status = async () => (await service.history(["a"], "client")).accounts[0]?.backfill;
  expect(await status()).toBe("pending");
  await expect(poll(service)).rejects.toBeInstanceOf(ProviderFailure);
  expect(await status()).toBe("unavailable");
  archive = "up";
  now += DAY + 9 * HOUR;
  await poll(service);
  await poll(service);
  expect(await status()).toBe("done");
  expect((await look("a", service)).accounts[0]?.counts).toEqual([1, 100, 100]);
});
