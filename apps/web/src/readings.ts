import {
  type ChartModel,
  DAY_MS,
  dayIndex,
  formatDateTime,
  formatShortDate,
  formatTime,
  formatValue,
  type Series,
  type SeriesPoint,
} from "@follower-history/core";

/** Index of the item whose `x` is nearest to `target`. `sorted` must be ascending. */
export function nearestIndex(sorted: readonly number[], target: number): number {
  let low = 0;
  let high = sorted.length - 1;
  while (low < high) {
    const middle = (low + high) >> 1;
    if ((sorted[middle] ?? 0) < target) low = middle + 1;
    else high = middle;
  }
  const before = sorted[low - 1];
  const here = sorted[low];
  return before !== undefined && here !== undefined && target - before <= here - target
    ? low - 1
    : low;
}

export interface Track {
  series: Series;
  xs: number[];
}

/** Positions the crosshair can stop at: every reading of every visible account. */
export function readingStops(drawn: Series[]): { stops: number[]; tracks: Track[] } {
  const tracks = drawn.map((series) => ({ series, xs: series.points.map((p) => p.x) }));
  const stops = [...new Set(tracks.flatMap((track) => track.xs))].sort((a, b) => a - b);
  return { stops, tracks };
}

/** What the tooltip and the screen reader say about one account at the crosshair. */
export interface Reading {
  series: Series;
  /** The reading the text is about, for a marker at its own position. */
  point: SeriesPoint | null;
  /** The value, or why there is none. */
  value: string;
  /** How and when the value was obtained, or more about why there is none. */
  detail: string;
  /** As much of `detail` as fits beside the value, when there is no room for a second line. */
  brief: string;
  /** The value was not read at the crosshair, and must not look as if it was. */
  isAway: boolean;
}

/**
 * Every account at one stop of the crosshair, highest first. `reach` is how far a reading
 * may be from the crosshair, in units of `x`, and still count as being on it.
 */
export function readingsAt(
  tracks: Track[],
  at: number,
  reach: number,
  { mode, now }: { mode: ChartModel["mode"]; now: number },
): Reading[] {
  const lowest = Number.NEGATIVE_INFINITY;
  return tracks
    .map((track): Reading => {
      const { series } = track;
      const point = pointFor(track, at, mode === "daily" ? 0 : reach);
      if (!point || (mode === "aligned" && isUnreached(point, at, now))) {
        return { series, point: null, ...absence(series, at, mode), brief: "", isAway: true };
      }
      const when = whenRead(point, at, mode);
      return {
        series,
        point,
        value: formatValue(point.value, mode),
        detail: [
          point.kind === "estimated" ? "Estimated" : "Observed",
          point.source === "wayback" ? "web archive" : null,
          when.text,
        ]
          .filter(Boolean)
          .join(", "),
        brief: [point.kind === "estimated" ? "Est." : null, when.brief].filter(Boolean).join(" "),
        isAway: when.isAway,
      };
    })
    .sort((a, b) => (b.point?.value ?? lowest) - (a.point?.value ?? lowest));
}

/** The reading at the crosshair, or else the latest one before it. Never one in between. */
function pointFor({ series, xs }: Track, at: number, reach: number): SeriesPoint | undefined {
  const index = nearestIndex(xs, at);
  const nearest = series.points[index];
  if (!nearest || Math.abs(nearest.x - at) <= reach) return nearest;
  // The change on one day says nothing about another.
  if (reach === 0) return undefined;
  return nearest.x < at ? nearest : series.points[index - 1];
}

/** Aligned: this account's history is too short to have such a day at all. */
function isUnreached(point: SeriesPoint, at: number, now: number): boolean {
  return point.t + (at - point.x) * DAY_MS > now;
}

function absence(
  series: Series,
  at: number,
  mode: ChartModel["mode"],
): Pick<Reading, "value" | "detail"> {
  const [first] = series.points;
  const last = series.points.at(-1);
  if (mode === "aligned") {
    return {
      value: "Not reached yet",
      detail: last ? `Last reading on day ${formatElapsed(last.x)}` : "",
    };
  }
  const started = Date.parse(series.account.trackingStartedAt);
  const isBefore = mode === "daily" ? dayIndex(at) < dayIndex(started) : at < started;
  if (isBefore && first && first.x > at) {
    return { value: "Not tracked yet", detail: `Tracking started ${dateTime(started, at)}` };
  }
  if (mode === "daily") {
    return { value: "No daily change", detail: "Needs a reading on this day and the day before" };
  }
  // Older readings may exist outside the range.
  return {
    value: "No reading yet",
    detail: first ? `First in this range ${dateTime(first.t, at)}` : "",
  };
}

/** When a reading was made, as far as the heading above it does not say so already. */
function whenRead(
  point: SeriesPoint,
  at: number,
  mode: ChartModel["mode"],
): { text: string | null; brief: string | null; isAway: boolean } {
  if (mode === "daily") return { text: null, brief: null, isAway: false };
  if (mode === "aligned") {
    const day = formatElapsed(point.x);
    const isAway = day !== formatElapsed(at);
    const date = formatDateTime(point.t);
    return isAway
      ? { text: `read on day ${day}, ${date}`, brief: `day ${day}`, isAway }
      : { text: date, brief: null, isAway };
  }
  if (formatDateTime(point.t) === formatDateTime(at)) {
    return { text: null, brief: null, isAway: false };
  }
  const days = Math.floor(Math.abs(at - point.t) / DAY_MS);
  const age = [days.toLocaleString("en-US"), days === 1 ? "day" : "days"];
  // Kept on one line.
  const distance =
    days > 0 ? `, ${[...age, point.t < at ? "earlier" : "later"].join("\u00a0")}` : "";
  return {
    text: `read ${dateTime(point.t, at)}${distance}`,
    brief: dayIndex(point.t) === dayIndex(at) ? formatTime(point.t) : formatShortDate(point.t, at),
    isAway: true,
  };
}

/** "30 Dec, 21:40 UTC", with the year when it is not that of the crosshair. */
function dateTime(t: number, at: number): string {
  return `${formatShortDate(t, at)}, ${formatTime(t)} UTC`;
}

export function formatElapsed(days: number): string {
  return days.toLocaleString("en-US", { maximumFractionDigits: 1 });
}
