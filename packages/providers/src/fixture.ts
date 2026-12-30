import type {
  AccountError,
  FollowerProvider,
  Observation,
  ProviderLookup,
} from "@follower-history/core";
import { type ProviderDefinition, ProviderFailure } from "./provider";

/**
 * Invented data for development, tests and self-hosting without credentials.
 * Every observation has source "fixture", and the API sets `fixture: true`.
 *
 * Any valid username works and always gives the same series. These act out a case:
 */
const SCENARIOS = {
  missing_demo: "no such account",
  suspended_demo: "suspended account",
  protected_demo: "protected account",
  outage_demo: "the source is down",
  new_demo: "tracking began just now: a single observation",
  gap_demo: "a two-month gap",
  zero_demo: "a history that starts at zero followers",
  huge_demo: "more than 100 million followers",
  falling_demo: "a count that falls, once sharply",
  estimate_demo: "older counts are estimates",
  limited_demo: "the source is rate limiting us",
  slow_demo: "the source does not answer, and gives up after 6 seconds",
  oldname_demo: "renamed to newname_demo on 15 January 2027",
  newname_demo: "see oldname_demo",
} as const;
type Scenario = keyof typeof SCENARIOS;

const RENAMED_AT = Date.parse("2027-01-15T00:00:00Z");

/** `hostile1_demo` to `hostile7_demo` have these as display names and in links. */
const HOSTILE = [
  "<script>window.__xss=1</script>",
  '"><img src=x onerror="window.__xss=1">',
  '</title></svg><svg onload="window.__xss=1">',
  "]]><script>window.__xss=1</script>",
  "&lt;script&gt; &amp; \"quotes\" 'single'",
  "javascript:window.__xss=1",
  '=HYPERLINK("https://example.com","x")',
];
const hostileText = (name: string) => HOSTILE[Number(/^hostile(\d)_demo$/.exec(name)?.[1]) - 1];

const DAY = 86_400_000;
const HISTORY_DAYS = 800;

export const fixture: ProviderDefinition = {
  id: "fixture",
  fixture: true,
  batchSize: 100,
  cost: { perAccount: 0, oncePerDay: false, perBackfill: 0 },
  create: () => createFixture(),
};

export function createFixture(
  now: () => number = Date.now,
  sleep: (ms: number) => Promise<void> = (ms) => new Promise((done) => setTimeout(done, ms)),
): FollowerProvider {
  /** `series` names the invented person; `key` is how they were asked for. */
  async function read(people: { key: string; series: string }[]): Promise<ProviderLookup> {
    const asked = (name: Scenario) => people.some(({ series }) => series === name);
    if (asked("outage_demo")) fail("Simulated outage");
    if (asked("limited_demo")) fail("Simulated rate limit", 600);
    if (asked("slow_demo")) {
      await sleep(6000);
      fail("Simulated timeout");
    }
    const result: ProviderLookup = { profiles: [], errors: [] };
    for (const { key, series } of people) {
      const error = scenarioError(key, series);
      if (error) {
        result.errors.push(error);
        continue;
      }
      const renamed = series === "oldname_demo" && now() >= RENAMED_AT;
      const username = renamed ? "newname_demo" : series;
      const hostile = hostileText(series);
      result.profiles.push({
        id: `fixture-${series}`,
        username,
        displayName: hostile ?? `${username} (sample)`,
        avatarUrl: hostile ?? null,
        status: series === "protected_demo" ? "protected" : "active",
        observation: observe(series, now()),
      });
    }
    return result;
  }

  return {
    id: "fixture",
    lookup: (usernames) => {
      const [held, free] =
        now() < RENAMED_AT ? ["oldname_demo", "newname_demo"] : ["newname_demo", "oldname_demo"];
      return read(
        usernames.map((key) => {
          const name = key.toLowerCase();
          if (name === free) return { key, series: "missing_demo" };
          return { key, series: name === held ? "oldname_demo" : name };
        }),
      );
    },
    // Accounts loaded from a test dataset have other ids. There is nothing new about them.
    refresh: (ids) =>
      read(
        ids
          .filter((id) => id.startsWith("fixture-"))
          .map((key) => ({ key, series: key.slice("fixture-".length) })),
      ),
    async backfill(account) {
      if (!account.id.startsWith("fixture-")) return [];
      const series = account.id.slice("fixture-".length);
      if (series === "new_demo") return [];
      const today = Math.floor(now() / DAY);
      const observations: Observation[] = [];
      for (let ago = HISTORY_DAYS; ago > 0; ago--) {
        if (series === "gap_demo" && ago > 90 && ago <= 150) continue;
        const observation = observe(series, (today - ago) * DAY);
        if (series === "estimate_demo" && ago > 200) observation.kind = "estimated";
        observations.push(observation);
      }
      return observations;
    },
  };
}

function fail(message: string, retryAfterSeconds?: number): never {
  throw new ProviderFailure(message, {
    retryable: true,
    unbilled: true,
    ...(retryAfterSeconds === undefined ? {} : { retryAfterSeconds }),
  });
}

function scenarioError(username: string, series: string): AccountError | null {
  if (series === "missing_demo") {
    return { username, code: "not_found", message: "Sample data: no such account." };
  }
  if (series === "suspended_demo") {
    return { username, code: "suspended", message: "Sample data: suspended account." };
  }
  return null;
}

/** The invented count at any moment. A pure function of name and time, so series join up. */
function observe(name: string, time: number): Observation {
  const seed = hash(name);
  const day = time / DAY;
  const size = 10 ** (2.5 + (seed % 1000) / 300);
  // Logistic growth around a midpoint within the last few years, with small waves.
  const midpoint = 20_200 + ((seed >>> 10) % 500);
  const pace = 120 + ((seed >>> 19) % 200);
  let followers = size / (1 + Math.exp((midpoint - day) / pace));
  followers *= 1 + 0.01 * Math.sin(day / 9 + (seed % 7)) + 0.004 * Math.sin(day / 2.3);
  // Day 20,300 is 1 August 2025, and 20,600 is 28 May 2026.
  if (name === "zero_demo") followers = Math.max(0, day - 20_300) * 3;
  if (name === "huge_demo") followers = 120_000_000 + Math.max(0, day - 19_800) * 40_000;
  if (name === "falling_demo") {
    followers = Math.max(
      1000,
      90_000 - Math.max(0, day - 19_800) * 30 - (day > 20_600 ? 25_000 : 0),
    );
  }
  const hostile = hostileText(name);
  return {
    at: new Date(time).toISOString(),
    followers: Math.round(followers),
    kind: "observed",
    source: "fixture",
    ...(hostile === undefined ? {} : { sourceUrl: `https://example.com/${hostile}` }),
  };
}

/** FNV-1a, 32 bits. */
function hash(text: string): number {
  let value = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    value = Math.imul(value ^ text.charCodeAt(i), 0x01000193);
  }
  return value >>> 0;
}
