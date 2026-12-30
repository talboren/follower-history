import type { ChartMode } from "./contract";
import { formatDate, formatDay, formatTime, MONTHS } from "./format";
import { DAY_MS } from "./time";

const STEPS = [1, 2, 2.5, 5, 10];

/** Round-numbered ticks covering [min, max], and the step between them. */
export function niceTicks(
  min: number,
  max: number,
  count: number,
  minStep = 0,
): { ticks: number[]; step: number } {
  const raw = Math.max((max - min) / Math.max(1, count), minStep, Number.EPSILON);
  const power = 10 ** Math.floor(Math.log10(raw));
  const isWhole = (n: number) => Math.abs(n - Math.round(n)) < 1e-9;
  let step = power * 10;
  for (const factor of STEPS) {
    const candidate = factor * power;
    if (candidate < raw * (1 - 1e-9)) continue;
    // Whole things, such as followers, never get a tick at 2.5.
    if (minStep >= 1 && !isWhole(candidate)) continue;
    step = candidate;
    break;
  }
  const first = Math.floor(min / step + 1e-9);
  const last = Math.ceil(max / step - 1e-9);
  const ticks: number[] = [];
  for (let i = first; i <= last; i += 1) ticks.push(Number((i * step).toPrecision(12)));
  return { ticks, step };
}

/**
 * Vertical ticks. Changes always include zero. Totals do unless every line would be
 * squeezed into the top half: 48,300 to 48,900 would look flat.
 */
export function valueTicks(
  values: number[],
  mode: ChartMode,
  count: number,
): { ticks: number[]; step: number } {
  const isTotal = mode === "total";
  let min = Number.POSITIVE_INFINITY;
  let max = Number.NEGATIVE_INFINITY;
  for (const value of values) {
    min = Math.min(min, value);
    max = Math.max(max, value);
  }
  if (min > max) [min, max] = [0, 1];
  if (!isTotal || min < max * 0.5) {
    min = Math.min(0, min);
    max = Math.max(0, max);
  }
  if (min === max) {
    const pad = isTotal ? Math.max(2, Math.abs(min) * 0.01) : 1;
    max += pad;
    min = isTotal ? Math.max(0, min - pad) : min;
  }
  return niceTicks(min, max, count, mode === "percent" ? 0 : 1);
}

export interface Tick {
  value: number;
  label: string;
}

const HOUR = 3_600_000;
const FIXED_STEPS = [
  HOUR,
  3 * HOUR,
  6 * HOUR,
  12 * HOUR,
  DAY_MS,
  2 * DAY_MS,
  7 * DAY_MS,
  14 * DAY_MS,
];
const MONTH_STEPS = [1, 2, 3, 6, 12, 24, 60, 120, 240];
/** 1970-01-05, so that weekly ticks fall on Mondays. */
const MONDAY = 4 * DAY_MS;

/** Calendar ticks inside [min, max], at most `count` of them where possible. */
export function timeTicks(min: number, max: number, count: number): Tick[] {
  const span = max - min;
  const ticks: Tick[] = [];
  // Days read well up to about three months. Beyond that, months do.
  const fixed = span <= 100 * DAY_MS && FIXED_STEPS.find((step) => span / step <= count);
  if (fixed) {
    const offset = fixed >= 7 * DAY_MS ? MONDAY : 0;
    let year = new Date(min).getUTCFullYear();
    for (let t = Math.ceil((min - offset) / fixed) * fixed + offset; t <= max; t += fixed) {
      const isMidnight = t % DAY_MS === 0;
      // The first tick always has a date, so an axis of hours says which day it is.
      const isDated = isMidnight || ticks.length === 0;
      const isNewYear = isDated && new Date(t).getUTCFullYear() !== year;
      if (isNewYear) year = new Date(t).getUTCFullYear();
      const date = isNewYear ? formatDate(t) : formatDay(t);
      const label = isMidnight ? date : isDated ? `${date}, ${formatTime(t)}` : formatTime(t);
      ticks.push({ value: t, label });
    }
    return ticks;
  }

  const months = span / (30.44 * DAY_MS);
  const step = MONTH_STEPS.find((size) => months / size <= count) ?? 600;
  const start = new Date(min);
  let month = Math.ceil((start.getUTCFullYear() * 12 + start.getUTCMonth()) / step) * step;
  for (; ; month += step) {
    const year = Math.floor(month / 12);
    const t = Date.UTC(year, month % 12, 1);
    if (t > max) return ticks;
    if (t < min) continue;
    // January is written as its year. The first tick always says which year it is.
    const name = MONTHS[month % 12] ?? "";
    const label = month % 12 === 0 ? String(year) : ticks.length > 0 ? name : `${name} ${year}`;
    ticks.push({ value: t, label });
  }
}

/** Day ticks for `aligned` mode. */
export function dayTicks(max: number, count: number): Tick[] {
  return niceTicks(0, max, count, 1)
    .ticks.filter((day) => day <= max)
    .map((day) => ({ value: day, label: day === 0 ? "Day 0" : day.toLocaleString("en-US") }));
}
