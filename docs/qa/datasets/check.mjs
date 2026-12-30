// Recomputes every expected value in 01-08 with a deliberately plain
// implementation of the rules in ../test-plan.md. It checks the datasets, not
// the app, and shares no code with the app. Run: node docs/qa/datasets/check.mjs
import { readdirSync, readFileSync } from "node:fs";

const DAY = 86_400_000;
const PRESET_DAYS = { "7d": 7, "30d": 30, "90d": 90, "1y": 365 };
const ms = (iso) => Date.parse(iso);
const dayOf = (iso) => iso.slice(0, 10);
const dayNumber = (day) => ms(`${day}T00:00:00.000Z`) / DAY;
const kindOf = (...readings) =>
  readings.every((r) => r.kind === "observed") ? "observed" : "estimated";

function windowOf(range, now) {
  if (range === "all") return [-Infinity, Infinity];
  if (typeof range === "string") {
    return [ms(now) - PRESET_DAYS[range] * DAY, ms(now)];
  }
  return [dayNumber(range.from) * DAY, (dayNumber(range.to) + 1) * DAY - 1];
}

function daily(readings, [start, end]) {
  const closing = new Map();
  for (const r of readings) {
    const held = closing.get(dayOf(r.at));
    if (held?.kind === "observed" && r.kind === "estimated") continue;
    closing.set(dayOf(r.at), r);
  }
  const rows = [];
  for (const [day, r] of closing) {
    const yesterday = dayOf(new Date(dayNumber(day) * DAY - DAY).toISOString());
    const before = closing.get(yesterday);
    if (!before || ms(r.at) < start || ms(r.at) > end) continue;
    rows.push([day, r.followers - before.followers, kindOf(r, before)]);
  }
  return rows;
}

function compute(readings, { range, mode }, now) {
  const [start, end] = windowOf(range, now);
  if (mode === "daily") return daily(readings, [start, end]);
  const seen = readings.filter((r) => ms(r.at) >= start && ms(r.at) <= end);
  const first = seen[0];
  return seen.map((r) => {
    const growth = r.followers - first.followers;
    if (mode === "total") return [r.at, r.followers, r.kind];
    if (mode === "growth") return [r.at, growth, kindOf(r, first)];
    if (mode === "aligned") {
      return [(ms(r.at) - ms(first.at)) / DAY, growth, kindOf(r, first)];
    }
    const percent = first.followers ? (growth / first.followers) * 100 : null;
    return [r.at, percent, kindOf(r, first)];
  });
}

function gaps(readings) {
  const pairs = readings.slice(1).map((r, i) => [readings[i].at, r.at]);
  return pairs.filter(
    ([a, b]) => dayNumber(dayOf(b)) - dayNumber(dayOf(a)) > 1,
  );
}

const same = (a, b) =>
  a === b ||
  (typeof a === "number" && typeof b === "number" && Math.abs(a - b) < 1e-9);

const folder = new URL("./", import.meta.url);
let cases = 0;
let failures = 0;
const fail = (message) => {
  failures += 1;
  console.error(`FAIL ${message}`);
};

for (const file of readdirSync(folder).sort()) {
  if (!/^\d\d-.*\.json$/.test(file)) continue;
  const data = JSON.parse(readFileSync(new URL(file, folder), "utf8"));
  for (const test of data.cases) {
    cases += 1;
    const name = `${file} ${JSON.stringify(test.range)} ${test.mode}`;
    if (Object.keys(test.expected).length !== data.accounts.length) {
      fail(`${name}: an account has no expected result`);
    }
    for (const { account, observations } of data.accounts) {
      const actual = compute(observations, test, data.now);
      const expected = test.expected[account.username] ?? [];
      const matches =
        actual.length === expected.length &&
        actual.every(
          ([x, value, kind], i) =>
            same(x, expected[i][0]) &&
            same(value, expected[i][1]) &&
            kind === (expected[i][2] ?? "observed"),
        );
      if (!matches) {
        fail(
          `${name} ${account.username}\n  expected ${JSON.stringify(expected)}\n  computed ${JSON.stringify(actual)}`,
        );
      }
      const expectedGaps = test.gaps?.[account.username];
      if (
        test.gaps &&
        JSON.stringify(gaps(observations)) !== JSON.stringify(expectedGaps)
      ) {
        fail(`${name} ${account.username}: gaps differ`);
      }
    }
  }
}

console.log(`${cases} cases, ${failures} failures`);
process.exitCode = failures || cases === 0 ? 1 : 0;
