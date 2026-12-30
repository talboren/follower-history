import { describe, expect, it } from "vitest";
import {
  buildChart,
  type ChartState,
  chartCsv,
  DARK_THEME,
  formatCompact,
  formatShortDate,
  formatTick,
  formatValue,
  fromX,
  type HistoryResponse,
  niceTicks,
  renderChart,
  renderChartSvg,
  timeTicks,
  toX,
  valueTicks,
} from "../src";
import { history, NOW, obs } from "./helpers";

const view: ChartState = { usernames: ["a", "b"], range: "all", mode: "total", hidden: [] };
const response = (accounts: HistoryResponse["accounts"], fixture = false) => ({
  accounts,
  fixture,
});
const mixed = history("a", [
  obs("2026-12-20", 100, { kind: "estimated" }),
  obs("2026-12-21", 110),
  obs("2026-12-22", 120),
  obs("2026-12-29", 150),
  obs("2026-12-30", 160),
]);

describe("renderChart", () => {
  it("draws estimates and gaps differently from observations", () => {
    const svg = renderChartSvg(buildChart(response([mixed]), view, NOW), {
      width: 800,
      height: 400,
    });
    expect(svg).toContain('data-line="estimated"');
    // 21 to 22 December and 29 to 30 December, as two separate lines.
    expect(svg.match(/data-line="observed"/g)).toHaveLength(2);
    expect(svg.match(/data-line="gap"/g)).toHaveLength(1);
    const daily = renderChartSvg(buildChart(response([mixed]), { ...view, mode: "daily" }, NOW), {
      width: 800,
      height: 400,
    });
    expect(daily).not.toContain('data-line="gap"');
  });

  it("joins a gap with a thin grey dashed line, in both themes", () => {
    const model = buildChart(response([mixed]), view, NOW);
    const size = { width: 800, height: 400 };
    const dash = 'stroke-width="1" stroke-dasharray="4 4"';
    expect(renderChartSvg(model, size)).toContain(`stroke="#8f8f8f" ${dash}`);
    expect(renderChartSvg(model, { ...size, theme: DARK_THEME })).toContain(
      `stroke="#6e6e6e" ${dash}`,
    );
  });

  it("puts no captions on gaps", () => {
    for (const mode of ["total", "growth", "percent", "daily", "aligned"] as const) {
      const svg = renderChartSvg(buildChart(response([mixed]), { ...view, mode }, NOW), {
        width: 800,
        height: 400,
      });
      expect(svg).not.toMatch(/>No data</i);
    }
  });

  it("marks both ends of every unbroken run, smaller where readings are close", () => {
    const start = Date.parse("2026-01-01T12:00:00Z");
    const day = (n: number) => obs(new Date(start + n * 86_400_000).toISOString(), 1000 + n);
    const range = (from: number, to: number) =>
      Array.from({ length: to - from + 1 }, (_, i) => day(from + i));
    // Two runs of daily readings, too close together for points between their ends.
    const dense = history("a", [...range(0, 99), ...range(150, 249)]);
    const now = start + 249 * 86_400_000;
    const svg = renderChartSvg(buildChart(response([dense]), view, now), {
      width: 800,
      height: 400,
    });
    const radii = [...svg.matchAll(/<circle [^>]*? r="([\d.]+)"/g)].map((match) => match[1]);
    expect(radii).toEqual(["2", "2", "2", "4.5"]);
  });

  it("explains estimates, gaps and the last reading when it stands alone", () => {
    const options = { width: 1200, height: 630, frame: true };
    const svg = renderChartSvg(buildChart(response([mixed]), view, NOW), options);
    expect(svg).toContain(
      "Dotted lines and hollow points are estimates; grey dashes have no data; last reading 30 Dec 2026",
    );
    // Daily change draws no dashes.
    const daily = renderChartSvg(
      buildChart(response([mixed]), { ...view, mode: "daily" }, NOW),
      options,
    );
    expect(daily).toContain("empty stretches have no data");
    expect(daily).not.toContain("grey dashes");
  });

  it("does not present a single reading as zero growth", () => {
    const one = response([history("a", [obs("2026-12-30", 547)])]);
    const size = { width: 800, height: 400, frame: true };
    const growth = renderChartSvg(buildChart(one, { ...view, mode: "growth" }, NOW), size);
    expect(growth).toContain("First observation \u00b7 no trend yet");
    expect(growth).not.toContain(">0<");
    const total = renderChartSvg(buildChart(one, view, NOW), size);
    expect(total).toContain(">547<");
    expect(total).toContain(">First observation \u00b7 no trend yet<");
    expect(total).toContain("Tracking started 30 Dec 2026");
  });

  it("is deterministic and labels sample data", () => {
    const model = buildChart(response([mixed], true), view, NOW);
    const options = { width: 1200, height: 630, frame: true, credit: "example.test" };
    expect(renderChartSvg(model, options)).toBe(renderChartSvg(model, options));
    expect(renderChartSvg(model, options)).toContain(">Sample data<");
    expect(renderChartSvg({ ...model, fixture: false }, options)).not.toContain("Sample data");
  });

  it("dates each account when they were last read on different days", () => {
    const older = history("b", [obs("2026-12-01", 1), obs("2026-12-02", 2)]);
    const options = { width: 1200, height: 630, frame: true };
    const svg = renderChartSvg(buildChart(response([mixed, older]), view, NOW), options);
    expect(svg).toContain("160, 30 Dec 2026<");
    expect(svg).toContain("2, 2 Dec 2026<");
  });

  it("escapes every name", () => {
    const evil = history('"><script>alert(1)</script>&\u0000', [obs("2026-12-30", 1)]);
    const svg = renderChartSvg(buildChart(response([evil]), view, NOW), {
      width: 900,
      height: 400,
      frame: true,
      credit: "<b>",
    });
    expect(svg).not.toMatch(/<script|<b>/);
    expect(svg).not.toContain("\u0000");
    expect(svg).toContain("&lt;script&gt;");
  });

  it("leaves hidden lines out", () => {
    const model = buildChart(
      response([mixed, history("b", mixed.observations)]),
      { ...view, hidden: ["a"] },
      NOW,
    );
    const svg = renderChartSvg(model, { width: 800, height: 400 });
    expect(svg).not.toContain('data-series="a"');
    expect(svg).toContain('data-series="b"');
  });

  it("never writes NaN, whatever is missing", () => {
    const cases = [[], [history("a", [])], [history("a", [obs("2026-12-30", 0)])], [mixed]];
    for (const accounts of cases) {
      for (const mode of ["total", "growth", "percent", "daily", "aligned"] as const) {
        const model = buildChart(response(accounts), { ...view, mode }, NOW);
        for (const size of [
          { width: 320, height: 240 },
          { width: 1200, height: 630 },
        ]) {
          expect(renderChartSvg(model, { ...size, frame: true })).not.toMatch(
            /NaN|Infinity|undefined/,
          );
        }
      }
    }
  });

  it("keeps years of data small", () => {
    const long = Array.from({ length: 5000 }, (_, i) =>
      obs(new Date(NOW - i * 86_400_000).toISOString(), 5000 - i),
    );
    const svg = renderChartSvg(buildChart(response([history("a", long)]), view, NOW), {
      width: 600,
      height: 300,
    });
    expect(svg.length).toBeLessThan(40_000);
  });

  it("maps positions there and back", () => {
    const { layout } = renderChart(buildChart(response([mixed]), view, NOW), {
      width: 800,
      height: 400,
    });
    const t = Date.parse("2026-12-25");
    expect(fromX(layout, toX(layout, t))).toBeCloseTo(t, -1);
  });
});

describe("axes", () => {
  it("uses round steps", () => {
    expect(niceTicks(0, 97, 5).ticks).toEqual([0, 20, 40, 60, 80, 100]);
    expect(niceTicks(0, 2, 6, 1).ticks).toEqual([0, 1, 2]);
  });

  it("keeps zero for changes, and for totals unless that would flatten the lines", () => {
    expect(valueTicks([48_300, 48_900], "total", 5).ticks[0]).toBeGreaterThan(40_000);
    expect(valueTicks([100, 48_900], "total", 5).ticks[0]).toBe(0);
    expect(valueTicks([20, 90], "growth", 5).ticks[0]).toBe(0);
    expect(valueTicks([0], "total", 5).ticks[0]).toBe(0);
  });

  it("writes labels that differ from tick to tick", () => {
    expect(formatTick(48_250, 50, 48_900, "total")).toBe("48.25K");
    expect(formatTick(1500, 500, 5000, "growth")).toBe("+1,500");
    expect(formatTick(0, 1000, 20_000, "total")).toBe("0");
  });

  it("puts time ticks on calendar boundaries and names the year when it changes", () => {
    const ticks = timeTicks(Date.parse("2025-10-15"), Date.parse("2026-03-15"), 6);
    expect(ticks.map((t) => t.label)).toEqual(["Nov 2025", "Dec", "2026", "Feb", "Mar"]);
  });
});

describe("hour axes", () => {
  it("says which day it is even without a midnight tick", () => {
    const ticks = timeTicks(Date.parse("2026-12-30T01:00Z"), Date.parse("2026-12-30T23:00Z"), 4);
    expect(ticks.map((t) => t.label)).toEqual(["30 Dec, 06:00", "12:00", "18:00"]);
  });
});

describe("text", () => {
  it("formats values by mode", () => {
    expect(formatValue(48_312, "total")).toBe("48,312");
    expect(formatValue(-3, "daily")).toBe("\u22123");
    expect(formatValue(4.256, "percent")).toBe("+4.26%");
    expect(formatValue(-0.001, "percent")).toBe("0%");
  });
});

describe("compact text", () => {
  it("shortens large counts without rounding up a unit", () => {
    const cases: [number, string][] = [
      [0, "0"],
      [1_284, "1,284"],
      [9_999, "9,999"],
      [12_512, "12.5K"],
      [150_000, "150K"],
      [999_949, "999.9K"],
      [999_950, "1M"],
      [1_250_000, "1.25M"],
      [150_000_000, "150M"],
      [1_500_000_000, "1.5B"],
    ];
    expect(cases.map(([value]) => formatCompact(value))).toEqual(cases.map(([, text]) => text));
  });

  it("names the year only when it is not this one", () => {
    expect(formatShortDate(Date.parse("2026-12-12"), NOW)).toBe("12 Dec");
    expect(formatShortDate(Date.parse("2025-12-12"), NOW)).toBe("12 Dec 2025");
  });
});

describe("chartCsv", () => {
  it("lists what is on the chart with its provenance", () => {
    const model = buildChart(response([mixed], true), { ...view, mode: "growth" }, NOW);
    const lines = chartCsv(model).split("\r\n");
    expect(lines[0]).toBe(
      "username,account_id,observed_at,followers,net_growth,kind,source,source_url,sample_data",
    );
    expect(lines[2]).toBe("a,a,2026-12-21T12:00:00Z,110,10,estimated,fixture,,true");
  });

  it("does not let text run as a formula", () => {
    const evil = history("a", [obs("2026-12-30", 1, { source: '=HYPERLINK("x")' })]);
    expect(chartCsv(buildChart(response([evil]), view, NOW))).toContain(`"'=HYPERLINK(""x"")"`);
  });
});
