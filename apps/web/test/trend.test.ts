import { describe, expect, it } from "vitest";
import { readTrend, trendShape } from "../src/trend";

const N = null;
const account = (trend: (number | null)[], followers: number | null = 949) => ({
  id: "1",
  username: "sample_ada",
  displayName: "Sample Ada",
  avatarUrl: null,
  followers,
  trend,
});
const read = (trend: (number | null)[], followers?: number | null) =>
  readTrend(account(trend, followers), "2026-12-30");
const shape = (trend: (number | null)[]) => trendShape(read(trend)?.days ?? [], 96, 20);

describe("readTrend", () => {
  it("is nothing without a reading, a recent count or the fields", () => {
    expect(read(Array(8).fill(N))).toBeNull();
    expect(read([1, 2, 3, 4, 5, 6, 7, 8], null)).toBeNull();
    expect(read([])).toBeNull();
    expect(readTrend(account([1, 2, 3, 4, 5, 6, 7, 8]), "")).toBeNull();
  });

  it("claims no change from one reading", () => {
    expect(read([N, N, N, N, N, N, N, 5])).toMatchObject({ change: null, words: "" });
  });

  it("compares the newest day with the oldest, and dates the oldest", () => {
    const words = (trend: (number | null)[]) => {
      const { change, words } = read(trend) ?? {};
      return [change, words];
    };
    expect(words([942, 943, 943, 944, 946, 947, 948, 949])).toEqual([7, ", up 7 since 23 Dec"]);
    expect(words([N, N, 9460, N, N, 9401, N, N])).toEqual([-59, ", down 59 since 25 Dec"]);
    expect(words([N, N, N, N, N, N, 0, 0])).toEqual([0, ", no change since 29 Dec"]);
    expect(words([0, N, N, N, N, N, N, 18_540])).toEqual([18_540, ", up 18.5K since 23 Dec"]);
  });
});

describe("trendShape", () => {
  it("is one dot at the right for a first reading today", () => {
    const { line, gap, lone, newest } = shape([N, N, N, N, N, N, N, 5]);
    expect([line, gap, lone]).toEqual(["", "", []]);
    expect(newest).toMatchObject({ x: 93, y: 10 });
  });

  it("does not stretch a short history", () => {
    expect(shape([N, N, N, N, N, N, 0, 100]).line).toBe("M80.1 17L93 3");
  });

  it("is level in the middle when nothing changed", () => {
    const { line, newest } = shape(Array(8).fill(39));
    expect(line.match(/ 10(?=L|M|$)/g)).toHaveLength(14);
    expect(newest?.y).toBe(10);
  });

  it("uses the full height only for a change of 1% and 10 followers", () => {
    const height = (from: number, to: number) => {
      const [start = 0, end = 0] = [
        ...shape([from, N, N, N, N, N, N, to]).gap.matchAll(/ (\S+?)(?=L|$)/g),
      ].map(([, y]) => Number(y));
      return start - end;
    };
    expect(height(39, 40)).toBeCloseTo(1.4, 5);
    expect(height(39, 49)).toBeCloseTo(14, 5);
    expect(height(99_500, 100_000)).toBeCloseTo(7, 5);
    expect(height(99_000, 100_000)).toBeCloseTo(14, 5);
    expect(height(100, 50_000)).toBeCloseTo(14, 5);
  });

  it("dashes missing days and marks a lone day between them", () => {
    const { line, gap, lone, newest } = shape([10, 10, N, 10, N, N, 10, 10]);
    expect(line).toBe("M3 10L15.9 10M80.1 10L93 10");
    expect(gap).toBe("M15.9 10L41.6 10M41.6 10L80.1 10");
    expect(lone.map(({ x }) => x)).toEqual([41.6]);
    expect(newest?.x).toBe(93);
    // The oldest day, when the next is missing.
    expect(shape([10, N, 10, 10, 10, 10, 10, 10]).lone.map(({ x }) => x)).toEqual([3]);
  });
});
