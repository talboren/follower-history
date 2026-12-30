import type { Series, SeriesPoint } from "@follower-history/core";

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

export function nearestPoint({ series, xs }: Track, x: number): SeriesPoint | undefined {
  return series.points[nearestIndex(xs, x)];
}
