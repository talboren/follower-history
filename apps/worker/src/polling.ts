import type { AccountStatus } from "@follower-history/core";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

export interface PollInput {
  id: string;
  status: AccountStatus;
  /** Milliseconds. */
  lastRequestedAt: number;
}

/**
 * When to read an account next. An account whose chart was opened in the last week is read
 * every two hours, whatever its size: where a source bills once per UTC day, that costs the
 * same as one reading. Every other account gets one reading per UTC day. Not more often than
 * this, because a chart loads every stored reading.
 */
export function nextPoll(account: PollInput, now: number): number {
  // A withdrawn account is deleted or restored by a second read at least a day later.
  if (account.status !== "active") return now + DAY;
  const viewedThisWeek = now - account.lastRequestedAt < 7 * DAY;
  if (viewedThisWeek) return nextSlot(now, 2 * HOUR, hash(account.id) % (2 * HOUR));
  // In the first 20 hours, leaving time for retries before midnight.
  return (Math.floor(now / DAY) + 1) * DAY + (hash(account.id) % (20 * HOUR));
}

/**
 * Each account has its own fixed times, so that load is spread and stays spread after an
 * outage makes many accounts due at once.
 */
function nextSlot(now: number, interval: number, offset: number): number {
  return (Math.floor((now - offset) / interval) + 1) * interval + offset;
}

function hash(id: string): number {
  let hash = 0;
  for (let i = 0; i < id.length; i++) hash = (Math.imul(hash, 31) + id.charCodeAt(i)) >>> 0;
  return hash;
}
