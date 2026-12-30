import type {
  Account,
  ChartMode,
  ChartState,
  HistoryResponse,
  Observation,
  ObservationKind,
} from "./contract";
import { DAY_MS, dayIndex, parseDateString, startOfDay } from "./time";
import { RANGE_DAYS } from "./url-state";
import { usernameKey } from "./username";

/*
 * The rules are in docs/architecture.md under "Chart and URL rules". They are
 * checked against the hand-calculated answers in docs/qa/datasets.
 */

export interface SeriesPoint {
  /** Milliseconds since the epoch, or elapsed days since the baseline in `aligned` mode. */
  x: number;
  /** The plotted number: a count, a change or a percentage, depending on the mode. */
  value: number;
  /** The follower count this point comes from. */
  followers: number;
  /** When that count was true, ISO 8601 UTC. */
  at: string;
  /** The same moment in milliseconds. */
  t: number;
  kind: ObservationKind;
  source: string;
  sourceUrl?: string;
}

/** Why a series cannot be drawn. */
export type SeriesNote =
  | "no_observations"
  | "none_in_range"
  /** Percentage growth from zero followers has no meaning. */
  | "zero_baseline"
  /** Growth needs two readings. The only point is the baseline, which must not read as "0". */
  | "one_reading"
  /** Daily change needs readings on two days in a row. */
  | "no_consecutive_days";

export interface Series {
  account: Account;
  /** Picks the colour. The position in the URL unless the caller says otherwise. */
  slot: number;
  /** The name in the URL when it is no longer the account's own. */
  formerly: string | null;
  hidden: boolean;
  /** The account has one count on record in total, so nothing can be said about a trend. */
  isFirstObservation: boolean;
  points: SeriesPoint[];
  /** The latest reading on record as a total, even if the range ends earlier. */
  latest: SeriesPoint | null;
  /** When set, there is nothing to draw and this says why. */
  note: SeriesNote | null;
}

export interface ChartModel {
  mode: ChartMode;
  range: ChartState["range"];
  series: Series[];
  /** Horizontal extent. Days from zero in `aligned` mode, otherwise milliseconds. */
  domain: [number, number];
  /** True when the numbers are sample data. */
  fixture: boolean;
}

interface Sample {
  t: number;
  observation: Observation;
}

/** Sorted, valid and with one observation per instant, preferring observed ones. */
function clean(observations: Observation[]): Sample[] {
  const byTime = new Map<number, Observation>();
  for (const observation of observations) {
    const t = Date.parse(observation.at);
    if (Number.isNaN(t) || !Number.isFinite(observation.followers)) continue;
    const existing = byTime.get(t);
    if (!existing || (existing.kind === "estimated" && observation.kind === "observed")) {
      byTime.set(t, observation);
    }
  }
  return [...byTime].map(([t, observation]) => ({ t, observation })).sort((a, b) => a.t - b.t);
}

/** The last reading of each day, ascending. An observed one beats a later estimate. */
function lastPerDay(samples: Sample[]): Sample[] {
  const byDay = new Map<number, Sample>();
  for (const sample of samples) {
    const held = byDay.get(dayIndex(sample.t));
    if (held?.observation.kind === "observed" && sample.observation.kind === "estimated") continue;
    byDay.set(dayIndex(sample.t), sample);
  }
  return [...byDay.values()];
}

/** First and last instant of a range, both included. */
export function rangeBounds(range: ChartState["range"], now: number): [number, number] {
  if (range === "all") return [Number.NEGATIVE_INFINITY, Number.POSITIVE_INFINITY];
  if (typeof range === "string") return [now - RANGE_DAYS[range] * DAY_MS, now];
  return [
    parseDateString(range.from) ?? Number.NEGATIVE_INFINITY,
    (parseDateString(range.to) ?? Number.POSITIVE_INFINITY) + DAY_MS - 1,
  ];
}

function point(sample: Sample, x: number, value: number, base?: Sample): SeriesPoint {
  const { followers, at, kind, source, sourceUrl } = sample.observation;
  return {
    x,
    value,
    followers,
    at,
    t: sample.t,
    kind: base?.observation.kind === "estimated" ? "estimated" : kind,
    source,
    ...(sourceUrl === undefined ? {} : { sourceUrl }),
  };
}

/** The points for one account in one mode, and why they cannot be drawn if so. */
export function seriesValues(
  observations: Observation[],
  mode: ChartMode,
  range: ChartState["range"],
  now: number,
): Pick<Series, "points" | "note"> {
  const all = clean(observations);
  if (all.length === 0) return { points: [], note: "no_observations" };
  const [from, to] = rangeBounds(range, now);
  const inRange = all.filter((sample) => sample.t >= from && sample.t <= to);
  const first = inRange[0];
  if (!first) return { points: [], note: "none_in_range" };

  if (mode === "total") {
    return { points: inRange.map((s) => point(s, s.t, s.observation.followers)), note: null };
  }

  if (mode === "daily") {
    const points: SeriesPoint[] = [];
    let previous: Sample | undefined;
    // Days before the range are read too: the first visible day changed from one of them.
    for (const sample of lastPerDay(all)) {
      const isNextDay = previous && dayIndex(sample.t) - dayIndex(previous.t) === 1;
      if (previous && isNextDay && sample.t >= from && sample.t <= to) {
        const change = sample.observation.followers - previous.observation.followers;
        points.push(point(sample, startOfDay(sample.t), change, previous));
      }
      previous = sample;
    }
    return { points, note: points.length === 0 ? "no_consecutive_days" : null };
  }

  const baseline = first.observation.followers;
  if (mode === "percent" && baseline === 0) return { points: [], note: "zero_baseline" };
  const points = inRange.map((sample) => {
    const growth = sample.observation.followers - baseline;
    const x = mode === "aligned" ? (sample.t - first.t) / DAY_MS : sample.t;
    return point(sample, x, mode === "percent" ? (growth / baseline) * 100 : growth, first);
  });
  return { points, note: points.length === 1 ? "one_reading" : null };
}

/** True when at least one whole UTC day has no reading between two neighbouring points. */
export function isGap(a: SeriesPoint, b: SeriesPoint): boolean {
  return dayIndex(b.t) - dayIndex(a.t) > 1;
}

/** Series that have a line or point on the chart. */
export function drawnSeries(model: ChartModel): Series[] {
  return model.series.filter((series) => !series.hidden && series.note === null);
}

/**
 * How the latest readings of accounts with a line compare. When their UTC days
 * differ, one date cannot stand for them all and each account needs its own.
 */
export function lastReadingDays(series: Series[]): { earliest: number | null; differ: boolean } {
  const times = series.flatMap((item) => (item.note === null && item.latest ? item.latest.t : []));
  return {
    earliest: times.length > 0 ? Math.min(...times) : null,
    differ: new Set(times.map(dayIndex)).size > 1,
  };
}

/**
 * Everything needed to draw a view, with no dependence on size or theme.
 *
 * `slots` maps username keys to colours. The page uses it to keep colours when an
 * account is removed; everywhere else the position in the URL decides.
 */
export function buildChart(
  response: Pick<HistoryResponse, "accounts" | "fixture">,
  view: ChartState,
  now: number,
  slots?: ReadonlyMap<string, number>,
): ChartModel {
  const keys = view.usernames.map(usernameKey);
  const hidden = new Set(view.hidden.map(usernameKey));
  const placed = response.accounts.map((history, i) => {
    const own = usernameKey(history.account.username);
    const names = [...history.requestedAs.map(usernameKey), own];
    const positions = names.map((name) => keys.indexOf(name)).filter((k) => k >= 0);
    // An account that was not asked for goes last rather than being lost.
    const position = positions.length > 0 ? Math.min(...positions) : keys.length + i;
    const former = history.requestedAs.find((name) => usernameKey(name) !== own);
    const samples = clean(history.observations);
    const latest = samples.at(-1);
    const series: Series = {
      account: history.account,
      slot: slots?.get(keys[position] ?? own) ?? position,
      formerly: former ?? null,
      hidden: names.some((name) => hidden.has(name)),
      isFirstObservation: samples.length === 1,
      latest: latest ? point(latest, latest.t, latest.observation.followers) : null,
      ...seriesValues(history.observations, view.mode, view.range, now),
    };
    return { position, series };
  });
  const series = placed.sort((a, b) => a.position - b.position).map((item) => item.series);
  return {
    mode: view.mode,
    range: view.range,
    series,
    domain: xDomain(series, view, now),
    fixture: response.fixture,
  };
}

/** A history shorter than this is drawn on a wider axis, so two readings are not a trend. */
const MIN_SPAN = 7 * DAY_MS;

function xDomain(series: Series[], view: ChartState, now: number): [number, number] {
  // Hidden lines still count, so switching one off does not move the others.
  const drawable = series.filter((item) => item.note === null);
  const starts = drawable.map((item) => item.points[0]?.x ?? now);
  const ends = drawable.map((item) => item.points.at(-1)?.x ?? now);
  if (view.mode === "aligned") return [0, Math.max(1, ...ends)];
  if (typeof view.range === "object") return rangeBounds(view.range, now);

  // From the first reading in range to now, so a line that stopped is seen to stop.
  const start = Math.min(now, ...starts);
  const end = Math.max(now, ...ends);
  if (end - start >= MIN_SPAN) return [start, end];
  const isLone = drawable.length === 1 && drawable[0]?.points.length === 1;
  return isLone ? loneDomain(start) : [start - DAY_MS, start + 8 * DAY_MS];
}

/** Room to the right of a single reading, for what has yet to happen. */
export function loneDomain(t: number): [number, number] {
  return [t - 2 * DAY_MS, t + 28 * DAY_MS];
}
