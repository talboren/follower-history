import { describe, expect, it } from "vitest";
import { type ChartState, chartPath, MODES, parseChart, parseChartUrl, RANGES } from "../src";

const parse = (path: string) => parseChartUrl(new URL(path, "https://example.test"));

describe("chart links", () => {
  it("reads the documented example", () => {
    expect(parse("/talboren,shaharglazner?range=90d&mode=growth")).toEqual({
      view: {
        usernames: ["talboren", "shaharglazner"],
        range: "90d",
        mode: "growth",
        hidden: [],
      },
      invalid: [],
      dropped: [],
    });
  });

  it("leaves defaults out", () => {
    const view: ChartState = { usernames: ["a", "b"], range: "all", mode: "total", hidden: [] };
    expect(chartPath(view)).toBe("/a,b");
    expect(chartPath({ ...view, usernames: [] })).toBe("/");
  });

  it("round-trips every mode and range", () => {
    const custom = { from: "2026-01-01", to: "2026-02-01" };
    for (const mode of MODES) {
      for (const range of [...RANGES, custom]) {
        const view: ChartState = { usernames: ["a", "b"], range, mode, hidden: ["b"] };
        expect(parse(chartPath(view)).view).toEqual(view);
      }
    }
  });

  it("falls back instead of failing", () => {
    expect(parse("/a?range=5m&mode=nope").view).toMatchObject({ range: "all", mode: "total" });
    expect(parse("/a?from=2026-02-30&to=2026-03-01").view.range).toBe("all");
    expect(parse("/%E0%A4%A").invalid).toEqual(["%E0%A4%A"]);
  });

  it("keeps the first ten accounts and says which were dropped", () => {
    const names = Array.from({ length: 11 }, (_, i) => `user${i}`);
    const { view, dropped } = parse(`/${names.join(",")}`);
    expect(view.usernames).toEqual(names.slice(0, 10));
    expect(dropped).toEqual(["user10"]);
  });

  it("accepts an encoded path segment and ignores hidden names not on the chart", () => {
    const { view } = parseChart("a%2C%40b", new URLSearchParams("hide=B,c"));
    expect(view).toMatchObject({ usernames: ["a", "b"], hidden: ["b"] });
  });
});
