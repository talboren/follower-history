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
} as const;

const DAY = 86_400_000;
const HISTORY_DAYS = 800;

export const fixture: ProviderDefinition = {
  id: "fixture",
  fixture: true,
  batchSize: 100,
  cost: { perAccount: 0, oncePerDay: false, perBackfill: 0 },
  create: () => createFixture(),
};

export function createFixture(now: () => number = Date.now): FollowerProvider {
  function read(keys: string[], names: string[]): ProviderLookup {
    if (names.includes("outage_demo" satisfies keyof typeof SCENARIOS)) {
      throw new ProviderFailure("Simulated outage", { retryable: true, unbilled: true });
    }
    const result: ProviderLookup = { profiles: [], errors: [] };
    names.forEach((name, index) => {
      const error = scenarioError(keys[index] as string, name);
      if (error) {
        result.errors.push(error);
        return;
      }
      result.profiles.push({
        id: `fixture-${name}`,
        username: name,
        displayName: `${name} (sample)`,
        avatarUrl: null,
        status: name === "protected_demo" ? "protected" : "active",
        observation: observe(name, now()),
      });
    });
    return result;
  }

  return {
    id: "fixture",
    lookup: async (usernames) =>
      read(
        usernames,
        usernames.map((name) => name.toLowerCase()),
      ),
    refresh: async (ids) =>
      read(
        ids,
        ids.map((id) => id.replace(/^fixture-/, "")),
      ),
    async backfill(account) {
      const name = account.username.toLowerCase();
      if (name === "new_demo") return [];
      const today = Math.floor(now() / DAY);
      const observations: Observation[] = [];
      for (let ago = HISTORY_DAYS; ago > 0; ago--) {
        if (name === "gap_demo" && ago > 90 && ago <= 150) continue;
        observations.push(observe(name, (today - ago) * DAY));
      }
      return observations;
    },
  };
}

function scenarioError(username: string, name: string): AccountError | null {
  if (name === "missing_demo") {
    return { username, code: "not_found", message: "Sample data: no such account." };
  }
  if (name === "suspended_demo") {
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
  if (name === "zero_demo") followers = Math.max(0, day - 20_300) * 3;
  return {
    at: new Date(time).toISOString(),
    followers: Math.round(followers),
    kind: "observed",
    source: "fixture",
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
