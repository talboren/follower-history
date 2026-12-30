import { type AccountHistory, buildChart } from "@follower-history/core";
import { describe, expect, it } from "vitest";
import { lastReadings } from "../src/last-reading";

const NOW = Date.parse("2026-12-30T15:00:00Z");
const account = (username: string, ...days: string[]): AccountHistory => ({
  account: {
    id: username,
    username,
    displayName: username,
    avatarUrl: null,
    status: "active",
    trackingStartedAt: days[0] ?? "",
    lastObservedAt: null,
  },
  requestedAs: [username],
  observations: days.map((at, i) => ({
    at: `${at}:00Z`,
    followers: 17_800 + i,
    kind: "observed",
    source: "fixture",
  })),
  backfill: "done",
});
function read(accounts: AccountHistory[], extra: { hidden?: string[]; to?: string } = {}) {
  const usernames = accounts.map((item) => item.account.username);
  const range = extra.to ? { from: "2026-01-01", to: extra.to } : ("all" as const);
  const view = { usernames, range, mode: "total" as const, hidden: extra.hidden ?? [] };
  const response = { accounts, fixture: true };
  return lastReadings(accounts, buildChart(response, view, NOW), NOW);
}
const fresh = account("a", "2026-12-29T09:00", "2026-12-30T09:00");
const old = account("b", "2026-12-11T09:00", "2026-12-12T09:00");

describe("lastReadings", () => {
  it("needs no date on the account while everything is fresh", () => {
    const readings = read([fresh, account("c", "2026-12-29T07:00", "2026-12-30T08:00")]);
    expect(readings.count("a")).toBe("17.8K");
    // The earliest, so that no account looks fresher than it is.
    expect(readings.key).toBe("Last reading 30 Dec 2026, 08:00 UTC");
  });

  it("says how old a stale count is", () => {
    const readings = read([old]);
    expect(readings.count("b")).toBe("17.8K on 12 Dec");
    expect(readings.key).toBe("Last reading 12 Dec 2026, 09:00 UTC, 18 days ago");
  });

  it("dates every account when they differ, hidden ones included", () => {
    for (const hidden of [[], ["b"]]) {
      const readings = read([fresh, old], { hidden });
      expect(readings.count("a")).toBe("17.8K on 30 Dec");
      expect(readings.count("b")).toBe("17.8K on 12 Dec");
      expect(readings.key).toBe("Last reading dates are shown on each account");
    }
  });

  it("uses the latest reading on record when the range ends earlier", () => {
    expect(read([fresh], { to: "2026-12-29" }).key).toBe("Last reading 30 Dec 2026, 09:00 UTC");
  });
});
