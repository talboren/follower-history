import type { RecentResponse } from "@follower-history/core";
import {
  DAY_MS,
  formatCompact,
  formatCompactChange,
  formatDay,
  parseDateString,
  TREND_DAYS,
} from "@follower-history/core";

/** The least a graph's height stands for, so that a few followers stay almost flat. */
const MIN_SPAN = 10;
const MIN_SHARE = 0.01;
/** Room for the dot, in pixels. */
const PADDING = 3;

interface Day {
  /** 0 is the oldest day, `TREND_DAYS - 1` is today. */
  index: number;
  followers: number;
}

export interface Trend {
  days: Day[];
  /** Newest day minus the oldest, or null with a single day. */
  change: number | null;
  /** The change in words, for screen readers. Empty with a single day. */
  words: string;
}

/** Null when there is nothing to draw, as in an answer from before the graphs. */
export function readTrend(
  { followers, trend }: RecentResponse["results"][number],
  today: string,
): Trend | null {
  const end = parseDateString(today);
  if (followers === null || end === null || trend.length !== TREND_DAYS) return null;
  const days = trend.flatMap((count, index) =>
    count === null ? [] : [{ index, followers: count }],
  );
  const first = days[0];
  const last = days.at(-1);
  if (!first || !last) return null;
  if (first === last) return { days, change: null, words: "" };
  const change = last.followers - first.followers;
  const amount =
    change === 0 ? "no change" : `${change > 0 ? "up" : "down"} ${formatCompact(Math.abs(change))}`;
  const since = formatDay(end - (TREND_DAYS - 1 - first.index) * DAY_MS);
  return { days, change, words: `, ${amount} since ${since}` };
}

/** Paths for one size: the line, the dashes across missing days, and lone days. */
export function trendShape(days: Day[], width: number, height: number) {
  const counts = days.map(({ followers }) => followers);
  const [low, high] = [Math.min(...counts), Math.max(...counts)];
  const span = Math.max(high - low, (counts.at(-1) ?? 0) * MIN_SHARE, MIN_SPAN);
  const round = (value: number) => Math.round(value * 10) / 10;
  const points = days.map(({ index, followers }) => ({
    index,
    x: round(PADDING + (index * (width - 2 * PADDING)) / (TREND_DAYS - 1)),
    y: round(height / 2 - ((followers - (high + low) / 2) / span) * (height - 2 * PADDING)),
  }));
  const joined = (i: number) => points[i]?.index === (points[i - 1]?.index ?? Number.NaN) + 1;
  let line = "";
  let gap = "";
  points.forEach(({ x, y }, i) => {
    const before = points[i - 1];
    if (!before) return;
    const step = `M${before.x} ${before.y}L${x} ${y}`;
    if (joined(i)) line += step;
    else gap += step;
  });
  return {
    line,
    gap,
    /** Days with a gap on both sides, which no line reaches. The newest has its own dot. */
    lone: points.slice(0, -1).filter((_, i) => !joined(i) && !joined(i + 1)),
    newest: points.at(-1),
  };
}

function Graph({ days, width, height }: { days: Day[]; width: number; height: number }) {
  const { line, gap, lone, newest } = trendShape(days, width, height);
  return (
    <svg viewBox={`0 0 ${width} ${height}`} width={width} height={height} aria-hidden="true">
      {gap && <path className="trend-gap" d={gap} />}
      {line && <path className="trend-line" d={line} />}
      {lone.map(({ x, y }) => (
        <circle key={x} cx={x} cy={y} r="1" />
      ))}
      {newest && <circle cx={newest.x} cy={newest.y} r="2.25" />}
    </svg>
  );
}

/** The last 7 days and the change in them. The row's link says the same in words. */
export function TrendCells({ trend }: { trend: Trend | null }) {
  const change = trend?.change ?? null;
  return (
    <>
      <span className="trend">
        {trend && (
          <>
            {/* Drawn for each size rather than scaled, which would change the line. */}
            <Graph days={trend.days} width={96} height={20} />
            <Graph days={trend.days} width={48} height={24} />
          </>
        )}
      </span>
      {change !== null && (
        <span className="recent-change numbers" aria-hidden="true">
          {formatCompactChange(change)}
        </span>
      )}
    </>
  );
}
