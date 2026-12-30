import { describe, expect, it } from "vitest";
import { assignSlots } from "../src/slots";

const slots = (map: ReadonlyMap<string, number>) => Object.fromEntries(map);

describe("assignSlots", () => {
  it("follows the URL on a fresh load", () => {
    expect(slots(assignSlots(new Map(), ["B", "a", "c"]))).toEqual({ b: 0, a: 1, c: 2 });
  });

  it("keeps colours when an account is removed and reuses the free one", () => {
    const first = assignSlots(new Map(), ["a", "b", "c"]);
    const second = assignSlots(first, ["b", "c"]);
    expect(slots(second)).toEqual({ b: 1, c: 2 });
    expect(slots(assignSlots(second, ["b", "c", "d"]))).toEqual({ b: 1, c: 2, d: 0 });
  });
});
