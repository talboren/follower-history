import type { AccountHistory, HistoryResponse, RecentResponse } from "@follower-history/core";
import { selectProvider } from "@follower-history/providers";
import { beforeEach, expect, test } from "vitest";
import { type ApiContext, handleApi } from "../src/api";
import { network } from "../src/client";
import { Store } from "../src/store";
import { Tracker } from "../src/tracker";
import { sqliteDatabase } from "./sqlite";

let context: ApiContext;

beforeEach(() => {
  const store = new Store(sqliteDatabase(), true);
  const tracker = new Tracker({
    store,
    active: selectProvider({}),
    dailyBudget: 0,
    clientDailyReads: 20,
    enqueue: async () => {},
  });
  context = { store, tracker, fixture: true, now: Date.now, allow: async () => true };
});

const call = (path: string, init?: RequestInit, over: Partial<ApiContext> = {}) =>
  handleApi(new Request(`https://example.test${path}`, init), { ...context, ...over });

test("serves labelled fixtures with no credentials", async () => {
  const response = await call("/api/history?accounts=talboren,shaharglazner");
  expect(response.headers.get("x-content-type-options")).toBe("nosniff");
  expect(response.headers.get("access-control-allow-origin")).toBeNull();
  const body = await response.json();
  expect(body).toMatchObject({
    fixture: true,
    errors: [],
    accounts: [{ requestedAs: ["talboren"], backfill: "done" }, { requestedAs: ["shaharglazner"] }],
  });
  const search = await (await call("/api/search?q=@tal")).json();
  expect(search).toMatchObject({ results: [{ username: "talboren" }] });
});

test("says which accounts can draw a line, and leaves the recent searches alone", async () => {
  const ready = async () => (await call("/api/ready?accounts=talboren,new_demo,Github")).json();
  // Nothing is stored yet, and asking does not change that.
  expect(await ready()).toEqual({ ready: [] });
  expect(await ready()).toEqual({ ready: [] });
  await call("/api/history?accounts=talboren,new_demo,github");
  expect(await ready()).toEqual({ ready: ["talboren", "Github"] });
  expect(await recent()).toEqual([]);
  expect((await call("/api/ready")).status).toBe(400);
  expect((await call("/api/ready?accounts=a", { method: "POST" })).status).toBe(405);
  const limited = await call("/api/ready?accounts=a", {}, { allow: async () => false });
  expect(limited.status).toBe(429);
});

test("search answers any text", async () => {
  await call("/api/history?accounts=talboren");
  const texts = ["a", "%", "_", "\\", "א", "あ", "😀", "\0"].flatMap((text) =>
    [1, 13, 17, 25, 50, 51].map((length) => text.repeat(length)),
  );
  for (const text of texts) {
    const response = await call(`/api/search?q=${encodeURIComponent(text)}`);
    expect(response.status).toBe(200);
  }
  expect((await call("/api/search?q=%ff%d7")).status).toBe(200);
});

test("search accepts 50 characters, however they are encoded", async () => {
  const asked: string[] = [];
  context.store.search = async (query) => {
    asked.push(query);
    return [];
  };
  for (const length of [50, 51]) {
    await call(`/api/search?q=${encodeURIComponent("😀".repeat(length))}`);
  }
  expect(asked).toEqual(["😀".repeat(50)]);
});

test("temporary failures are not cached", async () => {
  const good = await call("/api/history?accounts=talboren");
  expect(good.headers.get("cache-control")).toContain("max-age=60");
  const bad = await call("/api/history?accounts=outage_demo");
  expect(bad.headers.get("cache-control")).toBe("no-store");
  expect(await bad.json()).toMatchObject({ errors: [{ code: "provider_unavailable" }] });
});

test("refuses bad requests quickly", async () => {
  const status = async (path: string, init?: RequestInit) => (await call(path, init)).status;
  expect(await status("/api/history")).toBe(400);
  expect(await status(`/api/history?accounts=${",".repeat(5000)}`)).toBe(400);
  expect(await status("/api/history?accounts=a", { method: "POST" })).toBe(405);
  expect(await status("/api/unknown")).toBe(404);
  expect(await status("/api/history?accounts=%00,%ff,a%2Fb")).toBe(200);
  const limited = await call("/api/search?q=a", {}, { allow: async () => false });
  expect([limited.status, limited.headers.get("retry-after")]).toEqual([429, "60"]);
});

const OWN = { "sec-fetch-site": "same-origin" };
const record = (body: unknown, headers: HeadersInit = OWN, over: Partial<ApiContext> = {}) =>
  call("/api/recent", { method: "POST", headers, body: JSON.stringify(body) }, over);
const recent = async () => {
  const response = await call("/api/recent");
  expect(response.headers.get("cache-control")).toBe("no-store");
  const { results } = (await response.json()) as RecentResponse;
  return results.map(({ username }) => username);
};

test("only a recorded search is listed, and removal takes it away", async () => {
  await call("/api/history?accounts=talboren,shaharglazner");
  await call("/api/search?q=talboren");
  expect(await recent()).toEqual([]);

  expect((await record({ ids: ["fixture-talboren"] })).status).toBe(200);
  expect((await record({ ids: ["fixture-shaharglazner", "fixture-nobody"] })).status).toBe(200);
  // A page load and a cached chart change nothing.
  await call("/api/history?accounts=talboren");
  expect(await recent()).toEqual(["shaharglazner", "talboren"]);

  const headers = { authorization: "Bearer token" };
  const init = { method: "DELETE", headers };
  await call("/api/accounts/fixture-shaharglazner", init, { adminToken: "token" });
  expect(await recent()).toEqual(["talboren"]);
});

test("the list has the latest stored counts, and says when they are fixtures", async () => {
  const history = await (await call("/api/history?accounts=talboren")).json();
  const { account, observations } = (history as HistoryResponse).accounts[0] as AccountHistory;
  await record({ ids: [account.id] });
  const { id, username, displayName, avatarUrl } = account;
  const followers = observations.at(-1)?.followers;
  expect(followers).toBeGreaterThan(0);
  // Exactly these fields: the time of a search is not public.
  const trend = expect.arrayContaining([followers]);
  const results = [{ id, username, displayName, avatarUrl, followers, trend }];
  const today = expect.stringMatching(/^\d{4}-\d\d-\d\d$/);
  const body = (await (await call("/api/recent")).json()) as RecentResponse;
  expect(body).toEqual({ results, next: null, today, fixture: true });
  expect(body.results[0]?.trend).toHaveLength(8);
  const real = await call("/api/recent", {}, { fixture: false });
  expect(await real.json()).toEqual({ results, next: null, today, fixture: false });
  const after = await call(`/api/recent?after=${id}`);
  expect(await after.json()).toEqual({ results: [], next: null, today, fixture: true });
  expect((await call("/api/recent?after=a%20b")).status).toBe(400);
});

test("a search is recorded only for our own page, within the rate limit", async () => {
  await call("/api/history?accounts=talboren");
  const ids = ["fixture-talboren"];
  const refused: Record<string, string>[] = [
    {},
    { "sec-fetch-site": "cross-site" },
    { "sec-fetch-site": "same-site" },
    { "sec-fetch-site": "none" },
    { "sec-fetch-site": "cross-site", origin: "https://example.test" },
    { origin: "https://evil.example" },
    { origin: "null" },
  ];
  for (const headers of refused) expect((await record({ ids }, headers)).status).toBe(403);
  const limited = await record({ ids }, OWN, { allow: async () => false });
  expect([limited.status, limited.headers.get("retry-after")]).toEqual([429, "60"]);
  expect(await recent()).toEqual([]);

  // A browser too old for the first header.
  expect((await record({ ids }, { origin: "https://example.test" })).status).toBe(200);
  expect(await recent()).toEqual(["talboren"]);
});

test("refuses a search that is not a short list of ids", async () => {
  const bad = [null, [], {}, { ids: "1" }, { ids: [] }, { ids: [1] }, { ids: ["a b"] }];
  for (const body of [...bad, { ids: Array(11).fill("1") }]) {
    expect((await record(body)).status).toBe(400);
  }
  const broken = { method: "POST", headers: OWN, body: "{" };
  expect((await call("/api/recent", broken)).status).toBe(400);
  const response = await call("/api/recent", { method: "PUT" });
  expect([response.status, response.headers.get("allow")]).toEqual([405, "GET, HEAD, POST"]);
});

test("removal needs the operator's token", async () => {
  await call("/api/history?accounts=talboren");
  const path = "/api/accounts/fixture-talboren";
  const remove = async (token?: string, adminToken?: string) => {
    const headers: HeadersInit = token ? { authorization: `Bearer ${token}` } : {};
    return (await call(path, { method: "DELETE", headers }, { adminToken })).status;
  };
  expect(await remove("anything")).toBe(404);
  expect(await remove(undefined, "right")).toBe(401);
  expect(await remove("wrong", "right")).toBe(401);
  expect(await remove("right", "right")).toBe(200);
  const body = await (await call("/api/history?accounts=talboren")).json();
  expect(body).toMatchObject({ accounts: [], errors: [{ code: "unavailable" }] });
});

test("one IPv6 customer counts as one client", () => {
  expect(network("2001:db8:1:2:aaaa::1")).toBe(network("2001:0db8:0001:0002::9"));
  expect(network("2001:db8::1")).toBe("2001:db8:0:0");
  expect(network("203.0.113.9")).toBe("203.0.113.9");
});
