import {
  type AccountHistory,
  type ChartModel,
  DAY_MS,
  dayIndex,
  formatCompact,
  formatDateTime,
  formatShortDate,
} from "@follower-history/core";

const STALE_MS = 2 * DAY_MS;

export interface LastReadings {
  /** How fresh the numbers are, under the chart. Null when there is no line. */
  key: string | null;
  /** The latest count on record for an account, with its date when that needs saying. */
  count: (accountId: string) => string | null;
  /** Dates are shown on every account. */
  isDated: boolean;
  /** "12 Dec" */
  date: (accountId: string) => string | null;
}

/**
 * The latest reading on record, even if the range ends earlier. Hidden accounts count
 * too, so switching a line off does not change what the others say.
 */
export function lastReadings(
  accounts: AccountHistory[],
  model: ChartModel,
  now: number,
): LastReadings {
  const latest = new Map(
    accounts.flatMap(({ account, observations }) => {
      const last = observations.at(-1);
      return last ? [[account.id, { t: Date.parse(last.at), followers: last.followers }]] : [];
    }),
  );
  const times = model.series
    .filter((series) => series.note === null)
    .flatMap((series) => latest.get(series.account.id)?.t ?? []);
  const earliest = Math.min(...times);
  const differs = new Set(times.map(dayIndex)).size > 1;
  const isStale = times.length > 0 && now - earliest > STALE_MS;
  const isDated = differs || isStale;

  let key: string | null = null;
  if (differs) key = "Last reading dates are shown on each account";
  else if (times.length > 0) {
    const age = isStale ? `, ${Math.floor((now - earliest) / DAY_MS)} days ago` : "";
    key = `Last reading ${formatDateTime(earliest)}${age}`;
  }

  const date = (id: string) => {
    const last = latest.get(id);
    return last ? formatShortDate(last.t, now) : null;
  };
  return {
    key,
    isDated,
    date,
    count: (id) => {
      const last = latest.get(id);
      if (!last) return null;
      return isDated
        ? `${formatCompact(last.followers)} on ${date(id)}`
        : formatCompact(last.followers);
    },
  };
}
