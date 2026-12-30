import { describe, expect, it } from "vitest";
import { nearestIndex } from "../src/readings";

describe("nearestIndex", () => {
  it("finds the nearest item, and the earlier one when two are equally near", () => {
    const xs = [0, 10, 20, 40];
    expect([-5, 0, 4, 5, 6, 29, 30, 31, 99].map((x) => nearestIndex(xs, x))).toEqual([
      0, 0, 0, 0, 1, 2, 2, 3, 3,
    ]);
    expect(nearestIndex([7], 100)).toBe(0);
  });
});
