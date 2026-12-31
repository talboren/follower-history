import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { Entry } from "../src/api";
import { answered, onRecorded, recorded, searched } from "../src/recent-searches";

const posted: string[][] = [];

beforeEach(() => {
  posted.length = 0;
  vi.stubGlobal("fetch", async (_: string, init: RequestInit) => {
    posted.push(JSON.parse(String(init.body)).ids);
    return Response.json({ ok: true });
  });
});
afterEach(() => vi.unstubAllGlobals());

const found = (id: string, code?: "budget_exhausted"): Entry => ({
  history: {
    account: {
      id,
      username: id,
      displayName: id,
      avatarUrl: null,
      status: "active",
      trackingStartedAt: "2026-01-01T00:00:00.000Z",
      lastObservedAt: null,
    },
    requestedAs: [id],
    observations: [],
    backfill: "done",
  },
  error: code ? { username: id, code, message: "" } : null,
  fixture: true,
});
const failed = (code: NonNullable<Entry["error"]>["code"]): Entry => ({
  history: null,
  error: { username: "a", code, message: "" },
  fixture: false,
});

test("reports a search once, by id, when its account is found", async () => {
  searched(["TalBoren", "b"]);
  await recorded();
  expect(posted).toEqual([]);
  answered(new Map([["talboren", found("1")]]));
  answered(new Map([["talboren", found("1")]]));
  answered(new Map([["b", found("2", "budget_exhausted")]]));
  await recorded();
  expect(posted).toEqual([["1"], ["2"]]);
});

test("an account nobody typed is not reported", async () => {
  answered(new Map([["github", found("1")]]));
  await recorded();
  expect(posted).toEqual([]);
});

test("a name without an account is forgotten, a temporary failure is not", async () => {
  searched(["gone", "later"]);
  answered(
    new Map([
      ["gone", failed("not_found")],
      ["later", failed("offline")],
    ]),
  );
  answered(
    new Map([
      ["gone", found("1")],
      ["later", found("2")],
    ]),
  );
  await recorded();
  expect(posted).toEqual([["2"]]);
});

test("the list is told after each report, also a failed one", async () => {
  vi.stubGlobal("fetch", async () => {
    throw new Error("offline");
  });
  let calls = 0;
  const stop = onRecorded(() => {
    calls++;
  });
  searched(["a"]);
  answered(new Map([["a", found("1")]]));
  await recorded();
  expect(calls).toBe(1);
  stop();
});
