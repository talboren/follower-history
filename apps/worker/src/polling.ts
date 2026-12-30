import type { AccountStatus } from "@follower-history/core";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

export interface PollInput {
  id: string;
  status: AccountStatus;
  followers: number | null;
  /** Milliseconds. */
  lastRequestedAt: number;
}

/**
 * When to read an account next. Every account gets one reading per UTC day, at its
 * own time of day so that load is spread. Popular accounts that people are looking
 * at are read more often, which costs nothing extra where a source bills once a day.
 */
export function nextPoll(account: PollInput, now: number): number {
  const daily = (Math.floor(now / DAY) + 1) * DAY + timeOfDay(account.id);
  // A withdrawn account is deleted or restored by a second read at least a day later.
  if (account.status !== "active") return now + DAY;

  const viewedThisWeek = now - account.lastRequestedAt < 7 * DAY;
  const followers = account.followers ?? 0;
  if (!viewedThisWeek || followers < 10_000) return daily;
  const interval = followers >= 1_000_000 ? 2 : followers >= 100_000 ? 6 : 12;
  return Math.min(daily, now + interval * HOUR);
}

/** A fixed offset in the first 20 hours, leaving time for retries before midnight. */
function timeOfDay(id: string): number {
  let hash = 0;
  for (let i = 0; i < id.length; i++) hash = (Math.imul(hash, 31) + id.charCodeAt(i)) >>> 0;
  return hash % (20 * HOUR);
}
