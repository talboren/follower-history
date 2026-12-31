import { type AccountHistory, buildChart, type ChartState } from "@follower-history/core";
import { describe, expect, it } from "vitest";
import { nearestIndex, readingStops, readingsAt } from "../src/readings";

describe("nearestIndex", () => {
  it("finds the nearest item, and the earlier one when two are equally near", () => {
    const xs = [0, 10, 20, 40];
    expect([-5, 0, 4, 5, 6, 29, 30, 31, 99].map((x) => nearestIndex(xs, x))).toEqual([
      0, 0, 0, 0, 1, 2, 2, 3, 3,
    ]);
    expect(nearestIndex([7], 100)).toBe(0);
  });
});

const NOW = "2026-12-31T08:32:00Z";
const MINUTE = 60_000;

function account(
  username: string,
  counts: Record<string, number>,
  trackingStartedAt = Object.keys(counts)[0] ?? "",
): AccountHistory {
  return {
    account: {
      id: username,
      username,
      displayName: username,
      avatarUrl: null,
      status: "active",
      trackingStartedAt,
      lastObservedAt: null,
    },
    requestedAs: [username],
    observations: Object.entries(counts).map(([at, followers]) => ({
      at,
      followers,
      kind: "observed",
      source: "fixture",
    })),
    backfill: "done",
  };
}

/** Every account at the stop nearest to `at`: a moment, or elapsed days when aligned. */
function read(
  accounts: AccountHistory[],
  at: string | number,
  { mode = "total", range = "all" }: Partial<ChartState> = {},
) {
  const usernames = accounts.map((item) => item.account.username);
  const now = Date.parse(NOW);
  const model = buildChart(
    { accounts, fixture: true },
    { usernames, range, mode, hidden: [] },
    now,
  );
  const { stops, tracks } = readingStops(model.series.filter((series) => series.note === null));
  const x = typeof at === "number" ? at : Date.parse(at);
  const stop = stops[nearestIndex(stops, x)] ?? 0;
  const reach = mode === "aligned" ? 0.01 : 10 * MINUTE;
  return Object.fromEntries(
    readingsAt(tracks, stop, reach, { mode, now }).map((row) => [
      row.series.account.username,
      [row.value, row.detail, row.isAway],
    ]),
  );
}

// As on the live site: read at different times on the same day.
const often = account("often", {
  "2026-12-30T15:30:00Z": 1000,
  "2026-12-30T22:00:00Z": 1010,
  "2026-12-31T00:10:00Z": 1020,
  "2026-12-31T06:40:00Z": 1030,
});
const seldom = account("seldom", {
  "2026-12-30T15:30:00Z": 500,
  "2026-12-30T21:40:00Z": 509,
  "2026-12-31T02:50:00Z": 511,
});

describe("readingsAt", () => {
  it("shows the latest earlier reading with its own time, never one in between", () => {
    expect(read([often, seldom], "2026-12-30T22:00:00Z")).toEqual({
      often: ["1,010", "Observed", false],
      seldom: ["509", "Observed, read 30 Dec, 21:40 UTC", true],
    });
    // The next reading, at 02:50, is nearer in time but had not happened yet.
    expect(read([often, seldom], "2026-12-31T00:10:00Z").seldom).toEqual([
      "509",
      "Observed, read 30 Dec, 21:40 UTC",
      true,
    ]);
    expect(read([often, seldom], "2026-12-30T15:30:00Z").seldom).toEqual([
      "500",
      "Observed",
      false,
    ]);
  });

  it("gives a reading within reach its own time too", () => {
    const later = account("later", { "2026-12-30T15:00:00Z": 7, "2026-12-30T22:05:00Z": 8 });
    expect(read([often, later], "2026-12-30T21:59:00Z").later).toEqual([
      "8",
      "Observed, read 30 Dec, 22:05 UTC",
      true,
    ]);
  });

  it("says how old a reading is after a day or more, with the year when it differs", () => {
    const stale = account("stale", { "2025-12-01T12:00:00Z": 40, "2026-12-26T12:00:00Z": 41 });
    expect(read([often, stale], "2026-12-30T22:00:00Z").stale).toEqual([
      "41",
      "Observed, read 26 Dec, 12:00 UTC, 4\u00a0days\u00a0earlier",
      true,
    ]);
    const older = account("older", { "2025-12-01T12:00:00Z": 40 });
    expect(read([often, older], "2026-12-30T22:00:00Z").older?.[1]).toBe(
      "Observed, read 1 Dec 2025, 12:00 UTC, 394\u00a0days\u00a0earlier",
    );
  });

  it("says when tracking had not started", () => {
    const late = account("late", { "2026-12-31T03:00:00Z": 9, "2026-12-31T05:00:00Z": 10 });
    for (const mode of ["total", "growth", "percent"] as const) {
      expect(read([often, late], "2026-12-30T22:00:00Z", { mode }).late).toEqual([
        "Not tracked yet",
        "Tracking started 31 Dec, 03:00 UTC",
        true,
      ]);
    }
  });

  it("does not call an account untracked because the range starts later", () => {
    const held = account("held", { "2026-12-01T12:00:00Z": 5, "2026-12-31T05:00:00Z": 6 });
    const range = { from: "2026-12-30", to: "2026-12-31" };
    expect(read([often, held], "2026-12-30T22:00:00Z", { range }).held).toEqual([
      "No reading yet",
      "First in this range 31 Dec, 05:00 UTC",
      true,
    ]);
  });

  it("dates earlier growth and percentages in the same way", () => {
    const when = "Observed, read 30 Dec, 21:40 UTC";
    const at = "2026-12-31T00:10:00Z";
    expect(read([often, seldom], at, { mode: "growth" }).seldom).toEqual(["+9", when, true]);
    expect(read([often, seldom], at, { mode: "percent" }).seldom).toEqual(["+1.8%", when, true]);
  });

  it("has a short form, which says when only for a reading away from the crosshair", () => {
    const brief = (accounts: AccountHistory[], at: number, mode: ChartState["mode"]) => {
      const model = buildChart(
        { accounts, fixture: true },
        { usernames: accounts.map((a) => a.account.username), hidden: [], range: "all", mode },
        Date.parse(NOW),
      );
      const { tracks } = readingStops(model.series);
      const rows = readingsAt(tracks, at, 0.01, { mode, now: Date.parse(NOW) });
      return Object.fromEntries(rows.map((row) => [row.series.account.username, row.brief]));
    };
    const old = account("old", { "2025-12-01T12:00:00Z": 40 });
    const [guess] = old.observations;
    if (guess) guess.kind = "estimated";
    const day = account("day", { "2026-12-26T12:00:00Z": 41 });
    const at = Date.parse("2026-12-30T22:00:00Z");
    expect(brief([often, seldom, day, old], at, "total")).toEqual({
      often: "",
      seldom: "21:40",
      day: "26 Dec",
      old: "Est. 1 Dec 2025",
    });
    const long = account("long", { "2026-12-01T12:00:00Z": 1, "2026-12-11T12:00:00Z": 2 });
    const short = account("short", { "2026-12-10T12:00:00Z": 1, "2026-12-13T12:00:00Z": 2 });
    expect(brief([long, short], 10, "aligned")).toEqual({ long: "", short: "day 3" });
  });

  it("never shows one day's change on another day", () => {
    const daily = account("daily", {
      "2026-12-27T12:00:00Z": 10,
      "2026-12-28T12:00:00Z": 12,
      "2026-12-29T12:00:00Z": 15,
      "2026-12-30T12:00:00Z": 19,
    });
    const gapped = account("gapped", {
      "2026-12-27T12:00:00Z": 10,
      "2026-12-28T12:00:00Z": 11,
      "2026-12-30T12:00:00Z": 13,
    });
    const at = (day: number) => read([daily, gapped, often], `2026-12-${day}`, { mode: "daily" });
    expect(at(28)).toMatchObject({
      daily: ["+2", "Observed", false],
      gapped: ["+1", "Observed", false],
      often: ["Not tracked yet", "Tracking started 30 Dec, 15:30 UTC", true],
    });
    const none = ["No daily change", "Needs a reading on this day and the day before", true];
    expect(at(29).gapped).toEqual(none);
    // The day tracking started has a reading, but nothing to compare it with.
    expect(at(30)).toMatchObject({ gapped: none, often: none });
  });

  it("names the day of an earlier reading when aligned", () => {
    const old = account("old", {
      "2026-12-01T12:00:00Z": 100,
      "2026-12-02T12:00:00Z": 101,
      "2026-12-03T12:00:00Z": 103,
      "2026-12-21T12:00:00Z": 110,
    });
    const sparse = account("sparse", { "2026-12-10T12:00:00Z": 20, "2026-12-11T12:00:00Z": 22 });
    const at = (day: number) => read([old, sparse], day, { mode: "aligned" });
    expect(at(1).sparse).toEqual(["+2", "Observed, 11 Dec 2026, 12:00 UTC", false]);
    expect(at(2).sparse).toEqual(["+2", "Observed, read on day 1, 11 Dec 2026, 12:00 UTC", true]);
    // Day 20 would be 30 December.
    expect(at(20).sparse?.[0]).toBe("+2");
    const fresh = account("fresh", { "2026-12-28T12:00:00Z": 1, "2026-12-29T12:00:00Z": 2 });
    expect(read([old, fresh], 20, { mode: "aligned" }).fresh).toEqual([
      "Not reached yet",
      "Last reading on day 1",
      true,
    ]);
  });
});
