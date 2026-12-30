import { expect, test } from "vitest";
import { nextPoll } from "../src/polling";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const NOW = Date.parse("2026-12-30T01:00:00Z");
const account = { id: "1", status: "active" as const, followers: 50, lastRequestedAt: NOW };

test("a small account is read exactly once every UTC day, even when jobs run late", () => {
  for (let id = 0; id < 200; id++) {
    let time = NOW;
    for (let i = 1; i < 10; i++) {
      time = nextPoll({ ...account, id: String(id) }, time) + 3 * HOUR;
      expect(Math.floor(time / DAY)).toBe(Math.floor(NOW / DAY) + i);
    }
  }
});

test("popular accounts are read more often while people look at them", () => {
  const popular = { ...account, followers: 2_000_000 };
  expect(nextPoll(popular, NOW)).toBe(NOW + 2 * HOUR);
  expect(nextPoll({ ...popular, lastRequestedAt: NOW - 8 * DAY }, NOW)).toBeGreaterThan(
    NOW + 20 * HOUR,
  );
});

test.each(["suspended", "protected", "not_found"] as const)(
  "a %s account is read again after a day",
  (status) => expect(nextPoll({ ...account, status }, NOW)).toBe(NOW + DAY),
);
