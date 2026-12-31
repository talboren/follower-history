import type { AccountHistory } from "@follower-history/core";
import { describe, expect, it } from "vitest";
import { readySuggestions } from "../src/suggestions";

const history = (username: string, readings: number): AccountHistory => ({
  account: {
    id: username,
    username,
    displayName: username,
    avatarUrl: null,
    status: "active",
    trackingStartedAt: "2026-12-30T15:30:00Z",
    lastObservedAt: null,
  },
  requestedAs: [username],
  observations: Array.from({ length: readings }, (_, i) => ({
    at: `2026-12-30T${16 + i}:00:00Z`,
    followers: 100 + i,
    kind: "observed",
    source: "fixture",
  })),
  backfill: "done",
});
const PAIRS = [
  ["a", "b"],
  ["c", "D"],
];

describe("readySuggestions", () => {
  it("leaves out a pair in which only one account has two readings", () => {
    const accounts = [history("a", 1), history("b", 2), history("c", 3), history("d", 2)];
    expect(readySuggestions(accounts, PAIRS)).toEqual([["c", "D"]]);
  });

  it("keeps the order, and offers nothing when no pair is ready", () => {
    const ready = ["a", "b", "c", "d"].map((name) => history(name, 2));
    expect(readySuggestions(ready, PAIRS)).toEqual(PAIRS);
    expect(readySuggestions([history("a", 2), history("c", 2)], PAIRS)).toEqual([]);
  });
});
