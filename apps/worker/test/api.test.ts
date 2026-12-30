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
  context = { store, tracker, now: Date.now, allow: async () => true };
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
