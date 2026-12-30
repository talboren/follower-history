import { type AccountHistory, type BackfillStatus, nameList } from "@follower-history/core";
import { describe, expect, it } from "vitest";
import { mergeEntry } from "../src/merge-entry";
import { aloneText, backfillLines, CHIP_TEXT, linkNotice, serviceNotice } from "../src/messages";

describe("an account removed on request", () => {
  it("is named as typed, without a reason", () => {
    expect(aloneText("unavailable", "Ada")).toEqual({ title: "@Ada isn’t available here" });
    expect(CHIP_TEXT.unavailable).toBe("Not available here");
    expect(serviceNotice([{ username: "Ada", code: "unavailable", isStored: false }])).toBeNull();
  });
});

describe("serviceNotice", () => {
  it("tells stored counts from accounts never read", () => {
    const notice = serviceNotice([
      { username: "a", code: "provider_unavailable", isStored: true },
      { username: "b", code: "provider_unavailable", isStored: false },
      { username: "c", code: "suspended", isStored: false },
    ]);
    expect(notice).toEqual({
      text: "Can’t reach X right now. Showing stored counts. No counts for @b yet.",
      retry: ["a", "b"],
      hasToWait: false,
    });
  });

  it("does not offer a retry that cannot help today", () => {
    for (const code of ["budget_exhausted", "rate_limited"] as const) {
      const notice = serviceNotice([{ username: "a", code, isStored: true }]);
      expect(notice?.retry).toEqual([]);
      expect(notice?.text).toContain("tomorrow");
    }
  });

  it("puts our own API first", () => {
    const notice = serviceNotice([
      { username: "a", code: "budget_exhausted", isStored: true },
      { username: "b", code: "offline", isStored: false },
    ]);
    expect(notice?.text).toBe("Can’t load follower history. Check your connection.");
  });
});

describe("linkNotice", () => {
  it("combines everything a link lost", () => {
    expect(linkNotice([], [])).toBeNull();
    expect(linkNotice(["name!"], ["k"])).toBe(
      "This link has 11 accounts. Showing the first 10. Left out: @k. Left out of this link: “name!”. That isn’t an X username.",
    );
    expect(linkNotice(["x".repeat(5000)], [])?.length).toBeLessThan(200);
  });
});

describe("mergeEntry", () => {
  const history = { requestedAs: ["a"] } as never;
  const held = { history, error: null, fixture: true };
  const failed = (code: "offline" | "suspended" | "unavailable") => ({
    history: null,
    error: { username: "a", code, message: "" },
    fixture: false,
  });

  it("keeps counts when a refresh fails", () => {
    expect(mergeEntry(held, failed("offline"))).toMatchObject({
      history,
      fixture: true,
      error: { code: "offline" },
    });
  });

  it("drops them when the account is withdrawn", () => {
    for (const code of ["suspended", "unavailable"] as const) {
      expect(mergeEntry(held, failed(code)).history).toBeNull();
    }
  });
});

describe("nameList", () => {
  it("reads as a sentence", () => {
    expect([[], ["a"], ["a", "b"], ["a", "b", "c"]].map(nameList)).toEqual([
      "",
      "@a",
      "@a and @b",
      "@a, @b and @c",
    ]);
  });
});

describe("backfillLines", () => {
  const history = (username: string, backfill: BackfillStatus, first = "2026-03-02") =>
    ({
      account: { username, trackingStartedAt: "2026-03-01T00:00:00.000Z" },
      backfill,
      observations: [{ at: `${first}T00:00:00.000Z` }],
    }) as AccountHistory;
  const texts = (...accounts: AccountHistory[]) => backfillLines(accounts).map(({ text }) => text);

  it("states every account's search on a shared chart", () => {
    expect(
      texts(
        history("a", "unsupported"),
        history("b", "unavailable"),
        history("c", "done"),
        history("d", "pending"),
      ),
    ).toEqual([
      "Looking for earlier counts for @d.",
      "No earlier counts were found for @c.",
      "We couldn’t check for earlier counts for @b. We’ll try again later.",
      "Earlier counts are unknown for @a.",
    ]);
  });

  it("gives accounts in the same state one line", () => {
    expect(
      texts(history("a", "unsupported"), history("b", "done"), history("c", "unsupported")),
    ).toEqual([
      "No earlier counts were found for @b.",
      "Earlier counts are unknown for @a and @c.",
    ]);
  });

  it("does not name the only account", () => {
    expect(texts(history("a", "done"))).toEqual(["No earlier counts were found."]);
  });

  it("does not take the account's own first reading for an earlier count", () => {
    expect(texts(history("a", "done", "2026-03-01"))).toEqual(["No earlier counts were found."]);
  });

  it("says nothing once the line shows earlier counts, unless the search is not over", () => {
    const early = "2026-02-01";
    expect(texts(history("a", "done", early), history("b", "unsupported", early))).toEqual([]);
    expect(texts(history("a", "unavailable", early), history("b", "done"))).toEqual([
      "No earlier counts were found for @b.",
      "We couldn’t check for earlier counts for @a. We’ll try again later.",
    ]);
  });
});
