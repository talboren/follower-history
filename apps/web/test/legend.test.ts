import type { AccountHistory, ChartState } from "@follower-history/core";
import { describe, expect, it } from "vitest";
import { findHistory, removeAccount, toggleHidden } from "../src/legend";

const account = (username: string, requestedAs: string[]): AccountHistory => ({
  account: {
    id: username,
    username,
    displayName: username,
    avatarUrl: null,
    status: "active",
    trackingStartedAt: "2026-12-30T00:00:00Z",
    lastObservedAt: null,
  },
  requestedAs,
  observations: [],
  backfill: "done",
});
const accounts = [account("New", ["old", "new"]), account("b", ["b"])];
const view = (hidden: string[]): ChartState => ({
  usernames: ["old", "new", "b"],
  range: "all",
  mode: "total",
  hidden,
});

describe("switching lines", () => {
  it("shows a renamed account by taking all its names out of hide", () => {
    for (const hidden of [["old"], ["new"], ["old", "new"]]) {
      expect(toggleHidden(view(hidden), accounts, "old").hidden).toEqual([]);
    }
    expect(toggleHidden(view(["old", "b"]), accounts, "new").hidden).toEqual(["b"]);
  });

  it("hides one, in the order of the address", () => {
    expect(toggleHidden(view(["b"]), accounts, "old").hidden).toEqual(["old", "b"]);
  });

  it("removes a renamed account under all its names", () => {
    expect(removeAccount(view(["old", "b"]), accounts, "old")).toMatchObject({
      usernames: ["b"],
      hidden: ["b"],
    });
  });

  it("removes an account that never loaded", () => {
    expect(removeAccount(view([]), [], "b").usernames).toEqual(["old", "new"]);
  });
});

describe("findHistory", () => {
  it("prefers the account that was asked for by this name", () => {
    // "old" now belongs to someone else, while its former owner was asked for by id.
    const both = [account("old", []), account("moved", ["old"])];
    expect(findHistory(both, "OLD")?.account.id).toBe("moved");
    expect(findHistory(both, "nobody")).toBeUndefined();
  });
});
