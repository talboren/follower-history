import { describe, expect, it } from "vitest";
import { buildChart, type ChartState, drawnSeries, seriesValues } from "../src";
import { history, NOW, obs } from "./helpers";

// The maths is covered by datasets.test.ts. This covers what the datasets do not.

const view: ChartState = { usernames: ["a", "b", "old"], range: "all", mode: "total", hidden: [] };
const days = [obs("2026-12-29", 5), obs("2026-12-30", 8)];
const response = (...accounts: ReturnType<typeof history>[]) => ({ accounts, fixture: false });

describe("seriesValues", () => {
  it.each([
    ["no_observations", [], "total", "all"],
    ["none_in_range", [obs("2020-01-01", 1)], "total", "7d"],
    ["zero_baseline", [obs("2026-12-29", 0), obs("2026-12-30", 5)], "percent", "all"],
    ["one_reading", [obs("2026-12-30", 5)], "growth", "all"],
    ["one_reading", [obs("2026-12-30", 5)], "aligned", "all"],
    ["no_consecutive_days", [obs("2026-12-30", 5)], "daily", "all"],
    [null, [obs("2026-12-30", 5)], "total", "all"],
  ] as const)("says %s", (note, observations, mode, range) => {
    expect(seriesValues([...observations], mode, range, NOW).note).toBe(note);
  });

  it("sorts, skips broken dates and prefers an observation for the same instant", () => {
    const observations = [
      obs("2026-12-30", 3),
      obs("2026-12-29", 1, { kind: "estimated" }),
      obs("2026-12-29", 2),
      obs("2026-12-29", 9, { kind: "estimated" }),
      obs("not a date", 4),
    ];
    const { points } = seriesValues(observations, "total", "all", NOW);
    expect(points.map((p) => [p.value, p.kind])).toEqual([
      [2, "observed"],
      [3, "observed"],
    ]);
  });
});

describe("buildChart", () => {
  it("follows the order of the URL and links renamed accounts to the name in it", () => {
    const renamed = { ...history("New", days), requestedAs: ["old"] };
    const model = buildChart(
      response(renamed, history("A", days)),
      { ...view, hidden: ["OLD"] },
      NOW,
    );
    expect(model.series.map((s) => [s.account.username, s.slot, s.formerly, s.hidden])).toEqual([
      ["A", 0, null, false],
      ["New", 2, "old", true],
    ]);
    expect(drawnSeries(model).map((s) => s.account.username)).toEqual(["A"]);
  });

  it("keeps colours it is given", () => {
    const slots = new Map([["b", 4]]);
    const model = buildChart(
      response(history("b", days)),
      { ...view, usernames: ["b"] },
      NOW,
      slots,
    );
    expect(model.series[0]?.slot).toBe(4);
  });

  it("gives a short history a wide axis and a custom range its full width", () => {
    const one = response(history("a", [obs("2026-12-30", 5)]));
    const [min, max] = buildChart(one, view, NOW).domain;
    expect(max - min).toBe(30 * 86_400_000);
    const custom = { ...view, range: { from: "2026-12-01", to: "2026-12-31" } };
    expect(buildChart(one, custom, NOW).domain).toEqual([
      Date.parse("2026-12-01"),
      Date.parse("2027-01-01") - 1,
    ]);
  });

  it("ends at now, so a line that stopped is seen to stop", () => {
    const old = response(history("a", [obs("2026-01-01", 5), obs("2026-01-02", 6)]));
    expect(buildChart(old, view, NOW).domain[1]).toBe(NOW);
  });
});
