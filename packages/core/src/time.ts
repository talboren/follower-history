/** Everything is UTC, so a chart looks the same to everyone who opens its link. */
export const DAY_MS = 86_400_000;

/** Days since 1970-01-01 UTC. */
export function dayIndex(ms: number): number {
  return Math.floor(ms / DAY_MS);
}

export function startOfDay(ms: number): number {
  return dayIndex(ms) * DAY_MS;
}

/** `YYYY-MM-DD` in UTC. */
export function toDateString(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

/** Start of a `YYYY-MM-DD` date in UTC, or null if there is no such date. */
export function parseDateString(text: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
  const ms = Date.parse(`${text}T00:00:00Z`);
  return Number.isNaN(ms) || toDateString(ms) !== text ? null : ms;
}
