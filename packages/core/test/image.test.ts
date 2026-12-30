import { describe, expect, it } from "vitest";
import {
  type AccountError,
  buildChart,
  type ChartState,
  DARK_THEME,
  type HistoryResponse,
  LIGHT_THEME,
  renderReadmeImage,
  renderSocialImage,
} from "../src";
import { history, NOW, obs } from "./helpers";

const view: ChartState = { usernames: ["a", "b"], range: "all", mode: "total", hidden: [] };
type Accounts = HistoryResponse["accounts"];
const chart = (accounts: Accounts, extra: Partial<ChartState> = {}, fixture = false) =>
  buildChart(
    { accounts, fixture },
    { ...view, usernames: accounts.map((item) => item.account.username), ...extra },
    NOW,
  );

const mixed = history("a", [
  obs("2026-12-20", 100, { kind: "estimated" }),
  obs("2026-12-21", 110),
  obs("2026-12-22", 120),
  obs("2026-12-29", 150),
  obs("2026-12-30", 160),
]);
const fresh = history("b", [obs("2026-12-29", 50), obs("2026-12-30", 60)]);
const older = history("old", [obs("2026-12-11", 30), obs("2026-12-12", 40)]);
const ten = Array.from({ length: 10 }, (_, i) =>
  history(`account_${i}`, [
    obs("2026-12-01", 100 + i),
    obs(i % 3 === 0 ? "2026-12-12" : "2026-12-30", 200 + i),
  ]),
);

const count = (svg: string, text: string) => svg.split(text).length - 1;

describe.each([
  ["social image", renderSocialImage, 'width="1200" height="630"'],
  ["README image", renderReadmeImage, 'width="800" height="420"'],
])("%s", (_, render, size) => {
  it("has its fixed size, a label and a title", () => {
    const svg = render(chart([mixed]));
    expect(svg).toContain(size);
    expect(svg).toMatch(/role="img" aria-label="Total followers, all time: @a 160"/);
    expect(svg).toContain("<title>Total followers, all time: @a 160</title>");
  });

  it("gives one date when all accounts were last read on the same day", () => {
    const svg = render(chart([mixed, fresh]));
    expect(count(svg, "Last reading 30 Dec 2026")).toBe(1);
    expect(svg).not.toContain(">Read ");
  });

  it("puts a date under every name when the days differ, and no single date", () => {
    const svg = render(chart([mixed, fresh, older]));
    expect(count(svg, ">Read 30 Dec 2026<")).toBe(2);
    expect(count(svg, ">Read 12 Dec 2026<")).toBe(1);
    expect(svg).not.toContain("Last reading");
  });

  it("dates all ten accounts", () => {
    const svg = render(chart(ten));
    expect(count(svg, ">Read 12 Dec 2026<")).toBe(4);
    expect(count(svg, ">Read 30 Dec 2026<")).toBe(6);
    for (const { account } of ten) expect(svg).toContain(`>@${account.username}<`);
  });

  it("compares UTC days, not times", () => {
    const early = history("early", [obs("2026-12-29", 1), obs("2026-12-30T00:00:00Z", 2)]);
    const before = history("before", [obs("2026-12-28", 1), obs("2026-12-29T23:59:59Z", 2)]);
    expect(render(chart([fresh, early]))).not.toContain(">Read ");
    expect(count(render(chart([early, before])), ">Read ")).toBe(2);
  });

  it("compares only the accounts drawn", () => {
    const svg = render(chart([mixed, older], { hidden: ["old"] }));
    expect(svg).toContain("Last reading 30 Dec 2026");
    expect(svg).not.toContain("@old");
    expect(svg).not.toContain("12 Dec 2026");
  });

  it("uses the latest reading on record when the range ends earlier", () => {
    const range = { from: "2026-12-01", to: "2026-12-12" };
    const long = history("long", [
      obs("2026-12-05", 1),
      obs("2026-12-06", 2),
      obs("2026-12-30", 3),
    ]);
    const svg = render(chart([long, older], { range }));
    expect(svg).toContain(">Read 30 Dec 2026<");
    expect(svg).toContain(">Read 12 Dec 2026<");
    // Month names keep their capitals.
    expect(svg).toContain("Total followers, 1 Dec 2026 to 12 Dec 2026");
  });

  it("names an account without a line and says why", () => {
    const svg = render(chart([mixed, older], { range: "7d" }));
    expect(svg).toContain(">@old<");
    expect(svg).toContain(">No data in this range<");
    // The one line that is drawn needs only one date.
    expect(svg).toContain("Last reading 30 Dec 2026");
    expect(svg).not.toContain(">Read ");
  });

  it("explains only the treatments in view", () => {
    const svg = render(chart([mixed]));
    for (const text of ["Observed", "Estimated", "No data"]) expect(svg).toContain(`>${text}<`);
    const plain = render(chart([fresh]));
    expect(plain).toContain(">Observed<");
    expect(plain).not.toMatch(/>(Estimated|No data)</);
    expect(render(chart([mixed], { mode: "daily" }))).toContain(">Empty: no data<");
  });

  it("says when the axis does not start at zero", () => {
    expect(render(chart([mixed]))).toContain(">Axis starts at 100<");
    expect(render(chart([mixed], { mode: "growth" }))).not.toContain("Axis starts");
  });

  it("names a view other than the default, and sample data", () => {
    const svg = render(chart([mixed], { mode: "growth", range: "90d" }, true));
    expect(svg).toContain("Net growth, last 90 days");
    expect(svg).toMatch(/>[^<]*Sample data/);
    expect(render(chart([mixed]))).not.toMatch(/>(Total followers, all time|Sample data)[.<]/);
  });

  it("shows a single count as a count, whatever the mode", () => {
    const one = history("one", [obs("2026-12-30", 1284)]);
    for (const mode of ["total", "growth", "percent", "daily", "aligned"] as const) {
      const svg = render(chart([one], { mode }));
      expect(svg).toContain("1,284");
      expect(svg).toContain("First observation \u00b7 no trend yet");
      expect(svg).toMatch(/Tracking (since|started) 30 Dec 2026/);
      expect(svg).not.toContain(">0<");
    }
  });

  it("dates a single count that is older than the start of tracking", () => {
    const one = history("one", [obs("2026-12-12", 1284)]);
    one.account.trackingStartedAt = "2026-12-30T12:00:00Z";
    expect(render(chart([one]))).toContain("Last reading 12 Dec 2026");
  });

  it("is always an image, even with nothing to draw", () => {
    expect(render(chart([]))).toContain(">No accounts to show<");
    expect(render(chart([mixed], { hidden: ["a"] }))).toContain(">All accounts are hidden<");
  });

  it("escapes every name and writes no NaN", () => {
    const evil = history('"><script>alert(1)</script>&\u0000', [obs("2026-12-30", 1)]);
    for (const accounts of [[], [evil], [evil, mixed], [history("a", [])], ten]) {
      for (const mode of ["total", "growth", "percent", "daily", "aligned"] as const) {
        const svg = render(chart(accounts, { mode }));
        expect(svg).not.toMatch(/<script|NaN|Infinity|undefined/);
        expect(svg).not.toContain("\u0000");
      }
    }
  });

  it("draws in either theme without CSS variables", () => {
    const svg = render(chart([mixed]), { theme: DARK_THEME });
    expect(svg).toContain(`fill="${DARK_THEME.background}"`);
    expect(svg).not.toContain(LIGHT_THEME.series[0]);
    expect(svg).not.toContain("var(");
  });
});

describe("social image", () => {
  it("draws lines and points at twice the size of the page", () => {
    const svg = renderSocialImage(chart([mixed]));
    expect(svg).toMatch(/data-line="observed"[^>]*stroke-width="4"/);
    expect(svg).toMatch(/data-line="gap"[^>]*stroke-width="2" stroke-dasharray="8 8"/);
    expect(svg).toMatch(/<circle [^>]*r="9" [^>]*stroke-width="3"/);
    expect(svg).not.toContain("Tracking started");
  });

  it("carries the site's address, however long", () => {
    const credit = "follower-history-preview.a-long-subdomain.workers.dev";
    const svg = renderSocialImage(chart([mixed], { mode: "percent", range: "90d" }, true), {
      credit,
    });
    expect(svg).toContain(`>${credit}<`);
    expect(svg).toContain(">Sample data. Percentage growth, last 90 days<");
    expect(svg).toContain(">Last reading 30 Dec 2026<");
    expect(renderSocialImage(chart([mixed]), { credit: "<b>" })).not.toContain("<b>");
  });
});

describe("README image", () => {
  it("loads no fonts", () => {
    expect(renderReadmeImage(chart([mixed]))).not.toMatch(/Geist|url\(/);
  });
});

describe.each([
  ["social image", renderSocialImage],
  ["README image", renderReadmeImage],
])("%s with nothing to draw", (_, render) => {
  const error = (username: string, code: AccountError["code"]) => ({ username, code, message: "" });
  const texts = (svg: string) =>
    [...svg.matchAll(/<text [^>]*>([^<]*)</g)].map((match) => match[1]).sort();

  it("names an account removed on request and nothing else", () => {
    const svg = render(chart([]), { errors: [error("Ada", "unavailable")] });
    expect(texts(svg)).toEqual(["@Ada isn’t available here", "Follower History"]);
  });

  it("says why any other account cannot be drawn", () => {
    const svg = render(chart([], {}, true), { errors: [error("nobody", "not_found")] });
    expect(svg).toContain(">No X account called @nobody<");
    expect(svg).toContain(">Check the spelling. It may also have been renamed or deleted.<");
    expect(svg).toContain("Sample data");
  });

  it("does not tell the reader about somebody else's allowance", () => {
    const svg = render(chart([]), { errors: [error("Ada", "rate_limited")] });
    expect(texts(svg)).toEqual(["Follower History", "No counts for @Ada yet"]);
  });

  it("names several failed accounts without mixing up their reasons", () => {
    const errors = ["a", "b", "c", "d", "e"].map((name) => error(name, "suspended"));
    const svg = render(chart([]), { errors });
    expect(svg).toContain(">None of these accounts can be shown<");
    expect(svg).toContain(">@a, @b, @c and 2 more<");
  });

  it("draws the accounts it can when others fail", () => {
    const svg = render(chart([mixed]), { errors: [error("Ada", "unavailable")] });
    expect(svg).toContain(">@a<");
    expect(svg).not.toContain("Ada");
  });

  it("escapes what was asked for", () => {
    const svg = render(chart([]), { errors: [error("<b>", "invalid_username")] });
    expect(svg).not.toContain("<b>");
  });
});
