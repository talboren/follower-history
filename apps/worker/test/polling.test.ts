import { expect, test } from "vitest";
import { nextPoll } from "../src/polling";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const NOW = Date.parse("2026-12-30T01:00:00Z");
const account = { id: "1", status: "active" as const, lastRequestedAt: NOW };

test("an account nobody views is read exactly once every UTC day, even when jobs run late", () => {
  for (let id = 0; id < 200; id++) {
    let time = NOW;
    for (let i = 1; i < 10; i++) {
      time = nextPoll({ ...account, id: String(id), lastRequestedAt: 0 }, time) + 3 * HOUR;
      expect(Math.floor(time / DAY)).toBe(Math.floor(NOW / DAY) + i);
    }
  }
});

test("an account viewed this week is read every two hours, on every UTC day", () => {
  for (let id = 0; id < 200; id++) {
    const viewed = { ...account, id: String(id) };
    const first = nextPoll(viewed, NOW);
    expect(first).toBeGreaterThan(NOW);
    expect(first).toBeLessThanOrEqual(NOW + 2 * HOUR);
    // A late job does not move the times that follow.
    expect(nextPoll(viewed, first + HOUR)).toBe(first + 2 * HOUR);
  }
  expect(nextPoll({ ...account, lastRequestedAt: NOW - 8 * DAY }, NOW)).toBeGreaterThanOrEqual(
    NOW + 23 * HOUR,
  );
});

test("accounts due at the same moment spread out again", () => {
  const ticks = new Map<number, number>();
  for (let i = 0; i < 80; i++) {
    const next = nextPoll({ ...account, id: String(117163019 + i * 7919) }, NOW);
    const tick = Math.ceil(next / (HOUR / 6));
    ticks.set(tick, (ticks.get(tick) ?? 0) + 1);
  }
  expect(Math.max(...ticks.values())).toBeLessThan(20);
});

test.each(["suspended", "protected", "not_found"] as const)(
  "a %s account is read again after a day",
  (status) => expect(nextPoll({ ...account, status }, NOW)).toBe(NOW + DAY),
);
