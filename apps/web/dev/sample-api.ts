import type {
  Account,
  AccountError,
  AccountHistory,
  HistoryResponse,
  Observation,
  ProviderLookup,
  ReadyResponse,
  RecentResponse,
  SearchResponse,
} from "@follower-history/core";
import {
  MAX_ACCOUNTS,
  MAX_RECENT,
  parseUsernames,
  TREND_DAYS,
  toDateString,
} from "@follower-history/core";
import { createFixture } from "@follower-history/providers";

/*
 * Stands in for the Worker in development and in browser tests. It answers in the
 * shape of the shared contract with invented numbers, always marked `fixture: true`.
 * It is part of the dev server only and never reaches the built app.
 *
 * On top of the fixture provider's accounts (missing_demo, suspended_demo, outage_demo,
 * new_demo, gap_demo, zero_demo) these show states that need a tracking backend:
 */
const EXTRA = {
  estimate_demo: "older counts are estimates and sparse archive readings",
  renamed_demo: "now called new_name_demo",
  pending_demo: "earlier counts are still being looked for",
  budget_demo: "stored counts, but today's budget is spent",
  limited_demo: "nothing stored, and the visitor has used up the day's new accounts",
  removed_demo: "removed on request",
  stale_demo: "last read 18 days ago",
  stored_demo: "stored counts, but the source is down",
  hostile_demo: "a display name full of markup",
} as const;

/** These have stored counts as well as an error. */
const STORED_ERRORS: Partial<Record<string, AccountError["code"]>> = {
  budget_demo: "budget_exhausted",
  stored_demo: "provider_unavailable",
};

const DAY = 86_400_000;
const KNOWN = [
  "talboren",
  "shaharglazner",
  "github",
  "gitlab",
  "vercel",
  "cloudflare",
  "gap_demo",
  "new_demo",
  "zero_demo",
  ...Object.keys(EXTRA),
];

const provider = createFixture();

function reshape(name: string, observations: Observation[]): Observation[] {
  if (name !== "estimate_demo") return observations;
  const recent = Date.now() - 120 * DAY;
  return observations.flatMap((o, i) => {
    if (Date.parse(o.at) >= recent) return [o];
    if (i < 300)
      return i % 5 === 0 ? [{ ...o, kind: "estimated" as const, source: "estimate" }] : [];
    const sourceUrl = "https://example.com/archived-page";
    return i % 30 === 0 ? [{ ...o, source: "wayback", sourceUrl }] : [];
  });
}

async function history(requested: string): Promise<AccountHistory | AccountError> {
  const key = requested.toLowerCase();
  if (key === "limited_demo") {
    return { username: requested, code: "rate_limited", message: "Sample data: rate limited." };
  }
  if (key === "removed_demo") {
    return { username: requested, code: "unavailable", message: "Sample data." };
  }
  const name = key === "renamed_demo" ? "new_name_demo" : key;
  let result: ProviderLookup;
  try {
    result = await provider.lookup([name]);
  } catch {
    return { username: requested, code: "provider_unavailable", message: "Sample data: outage." };
  }
  const profile = result.profiles[0];
  if (!profile?.observation || profile.status !== "active") {
    const status = profile && profile.status !== "active" ? profile.status : "not_found";
    const code = result.errors[0]?.code ?? status;
    return { username: requested, code, message: "Sample data." };
  }
  const isNew = key === "new_demo" || key === "pending_demo";
  const account: Account = {
    id: profile.id,
    username: name === key ? requested : name,
    displayName:
      key === "hostile_demo"
        ? `"><img src=x onerror="window.__xss=1">\u202Eתורה`
        : `${name} (sample)`,
    avatarUrl: null,
    status: profile.status,
    trackingStartedAt: isNew
      ? profile.observation.at
      : new Date(Date.now() - 120 * DAY).toISOString(),
    lastObservedAt: profile.observation.at,
  };
  const earlier = isNew ? [] : ((await provider.backfill?.(account)) ?? []);
  // Days since the last reading.
  const age = { budget_demo: 3, stored_demo: 1, stale_demo: 18 }[key] ?? 0;
  const observations = age
    ? earlier.slice(0, -age)
    : [...reshape(key, earlier), profile.observation];
  return {
    account: { ...account, lastObservedAt: observations.at(-1)?.at ?? null },
    requestedAs: [requested],
    observations,
    backfill: key === "pending_demo" ? "pending" : "done",
  };
}

const result = (username: string): SearchResponse["results"][number] => ({
  id: `fixture-${username}`,
  username,
  displayName: `${username} (sample)`,
  avatarUrl: null,
});

/** The answer to a request, or null when it is not for the API. */
export async function respond(
  url: URL,
): Promise<HistoryResponse | ReadyResponse | SearchResponse | RecentResponse | null> {
  // Always the same ten, whatever is searched for: the browser tests share this server.
  if (url.pathname === "/api/recent") {
    const now = Date.now();
    const results = await Promise.all(
      KNOWN.slice(0, MAX_RECENT).map(async (name) => {
        const answer = await history(name);
        const observations = "account" in answer ? answer.observations : [];
        const trend = Array.from({ length: TREND_DAYS }, (_, i) => {
          const date = toDateString(now - (TREND_DAYS - 1 - i) * DAY);
          const reading = observations.findLast(
            ({ at, kind }) => at.startsWith(date) && kind === "observed",
          );
          return reading?.followers ?? null;
        });
        return { ...result(name), followers: observations.at(-1)?.followers ?? null, trend };
      }),
    );
    return { results, today: toDateString(now), fixture: true };
  }
  if (url.pathname === "/api/search") {
    const q = (url.searchParams.get("q") ?? "").toLowerCase();
    const names = KNOWN.filter((name) => name.includes(q)).slice(0, 6);
    return { results: names.map(result) };
  }
  if (url.pathname !== "/api/history" && url.pathname !== "/api/ready") return null;
  const { usernames } = parseUsernames(url.searchParams.get("accounts") ?? "");
  const results = await Promise.all(usernames.slice(0, MAX_ACCOUNTS).map(history));
  if (url.pathname === "/api/ready") {
    const ready = results.flatMap((r) =>
      "account" in r && r.observations.length >= 2 ? r.requestedAs : [],
    );
    return { ready };
  }
  const errors = results.filter((r): r is AccountError => "code" in r);
  for (const username of usernames) {
    const code = STORED_ERRORS[username.toLowerCase()];
    if (code) errors.push({ username, code, message: "Sample data." });
  }
  return {
    accounts: results.filter((r): r is AccountHistory => "account" in r),
    errors,
    fixture: true,
    generatedAt: new Date().toISOString(),
  };
}
