import type { AccountHistory, Observation } from "../src";

export function obs(at: string, followers: number, extra: Partial<Observation> = {}): Observation {
  return {
    at: at.length === 10 ? `${at}T12:00:00Z` : at,
    followers,
    kind: "observed",
    source: "fixture",
    ...extra,
  };
}

export function history(
  username: string,
  observations: Observation[],
  id = username,
): AccountHistory {
  return {
    account: {
      id,
      username,
      displayName: username,
      avatarUrl: null,
      status: "active",
      trackingStartedAt: observations[0]?.at ?? "2026-12-30T12:00:00Z",
      lastObservedAt: observations.at(-1)?.at ?? null,
    },
    requestedAs: [username],
    observations,
    backfill: "done",
  };
}

export const NOW = Date.parse("2026-12-30T15:00:00Z");
