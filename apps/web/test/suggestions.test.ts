import { describe, expect, it } from "vitest";
import { readySuggestions } from "../src/suggestions";

const PAIRS = [
  ["a", "b"],
  ["c", "D"],
];

describe("readySuggestions", () => {
  it("leaves out a pair in which only one account is ready", () => {
    expect(readySuggestions(["b", "C", "d"], PAIRS)).toEqual([["c", "D"]]);
  });

  it("keeps the order, and offers nothing when no pair is ready", () => {
    expect(readySuggestions(["d", "c", "b", "a"], PAIRS)).toEqual(PAIRS);
    expect(readySuggestions(["a", "c"], PAIRS)).toEqual([]);
  });
});
