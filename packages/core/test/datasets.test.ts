import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  type Account,
  type ChartMode,
  type ChartState,
  chartPath,
  isGap,
  type Observation,
  parseChartUrl,
  parseUsername,
  parseUsernames,
  seriesValues,
  toDateString,
} from "../src";

// QA's hand-calculated answers. See docs/qa/test-plan.md for the format.
const folder = new URL("../../../docs/qa/datasets/", import.meta.url);
const load = <T>(name: string): T => JSON.parse(readFileSync(new URL(name, folder), "utf8")) as T;

type Row = [x: string | number, value: number | null, kind?: "estimated"];

interface Dataset {
  now: string;
  accounts: { account: Account; observations: Observation[] }[];
  cases: {
    range: ChartState["range"];
    mode: ChartMode;
    expected: Record<string, Row[]>;
    gaps?: Record<string, [string, string][]>;
  }[];
}

for (const file of readdirSync(folder).filter((name) => /^\d\d-.*\.json$/.test(name))) {
  const data = load<Dataset>(file);
  describe(file, () => {
    it.each(data.cases.map((c) => [`${JSON.stringify(c.range)} ${c.mode}`, c] as const))(
      "%s",
      (_, { range, mode, expected, gaps }) => {
        for (const { account, observations } of data.accounts) {
          const { points } = seriesValues(observations, mode, range, Date.parse(data.now));
          const rows = (expected[account.username] ?? []).filter((row) => row[1] !== null);
          expect(points.map((p) => p.kind)).toEqual(rows.map((row) => row[2] ?? "observed"));
          points.forEach((p, i) => {
            const [x, value] = rows[i] ?? [];
            expect(p.value).toBeCloseTo(value ?? Number.NaN, 9);
            if (mode === "aligned") expect(p.x).toBeCloseTo(Number(x), 9);
            else if (mode === "daily") expect(toDateString(p.x)).toBe(x);
            else expect(p.x).toBe(Date.parse(String(x)));
          });
          if (gaps && mode !== "daily" && points.length === observations.length) {
            const found = points
              .slice(1)
              .map((p, i) => [points[i] ?? p, p] as const)
              .filter(([a, b]) => isGap(a, b))
              .map(([a, b]) => [a.at, b.at]);
            expect(found).toEqual(gaps[account.username]);
          }
        }
      },
    );
  });
}

describe("url-states.json", () => {
  interface UrlCase {
    url: string;
    state: Omit<ChartState, "hidden">;
    canonical: string;
    invalid?: string[];
  }
  const data = load<{ required: UrlCase[]; proposed: UrlCase[] }>("url-states.json");
  it.each([...data.required, ...data.proposed])("$url", ({ url, state, canonical, invalid }) => {
    const parsed = parseChartUrl(new URL(url, "https://example.test"));
    expect(parsed.view).toMatchObject(state);
    expect(chartPath(parsed.view)).toBe(canonical);
    expect([...parsed.invalid, ...parsed.dropped]).toEqual(invalid ?? []);
  });
});

describe("usernames.json", () => {
  interface NameCase {
    input: string;
    username: string | null;
  }
  interface ListCase {
    input: string;
    usernames: string[];
  }
  const data = load<{ required: NameCase[]; proposed: NameCase[]; lists: ListCase[] }>(
    "usernames.json",
  );
  it.each([...data.required, ...data.proposed])("$input", ({ input, username }) => {
    expect(parseUsername(input)).toBe(username);
  });
  it.each(data.lists)("$input, as a list", ({ input, usernames }) => {
    expect(parseUsernames(input)).toEqual({ usernames, invalid: [] });
  });
});
