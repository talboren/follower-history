import type { ChartMode, ChartState } from "./contract";
import { DAY_MS, parseDateString } from "./time";

const LOCALE = "en-US";
const integer = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 0 });
/** Written out rather than taken from Intl, whose short months differ between engines. */
export const MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");

const MINUS = "\u2212";

function signed(value: number, text: string): string {
  return value > 0 ? `+${text}` : value < 0 ? `${MINUS}${text}` : text;
}

/** An exact count: 48,312. */
export function formatCount(value: number): string {
  return integer.format(value);
}

/** An exact value in the unit of the mode: 48,312, +120, −3 or +4.2%. */
export function formatValue(value: number, mode: ChartMode): string {
  if (mode === "total") return formatCount(value);
  if (mode === "percent") {
    const digits = Math.abs(value) < 10 ? 2 : 1;
    const rounded = Number(value.toFixed(digits));
    return `${signed(rounded, Math.abs(rounded).toLocaleString(LOCALE))}%`;
  }
  return signed(value, formatCount(Math.abs(value)));
}

const UNITS: [number, string][] = [
  [1e9, "B"],
  [1e6, "M"],
  [1e3, "K"],
];

/** A count for tight spaces: 1,284, 18.5K, 1.25M. Exact below 10,000, rounded above. */
export function formatCompact(value: number): string {
  if (value < 1e4) return formatCount(value);
  // 999,950 and up would read "1,000K".
  const [scale, unit, digits] =
    value >= 999_995_000 ? [1e9, "B", 2] : value >= 999_950 ? [1e6, "M", 2] : [1e3, "K", 1];
  return `${(value / scale).toLocaleString(LOCALE, { maximumFractionDigits: digits })}${unit}`;
}

/** A change for tight spaces: +7, −59, 0, +18.5K. */
export function formatCompactChange(value: number): string {
  return signed(value, formatCompact(Math.abs(value)));
}

/** An axis label with just enough decimals to tell neighbouring ticks apart. */
export function formatTick(value: number, step: number, max: number, mode: ChartMode): string {
  const size = Math.abs(value);
  let text: string;
  if (mode === "percent") {
    text = `${trimmed(size, step)}%`;
  } else {
    // One unit for the whole axis. Below 10,000 numbers are written out.
    const unit = max >= 1e4 ? UNITS.find(([scale]) => max >= scale) : undefined;
    text =
      unit && size > 0 ? `${trimmed(size / unit[0], step / unit[0])}${unit[1]}` : formatCount(size);
  }
  return mode === "total" ? text : signed(value, text);
}

function trimmed(value: number, step: number): string {
  let digits = 0;
  while (digits < 6 && Math.abs(step * 10 ** digits - Math.round(step * 10 ** digits)) > 1e-6) {
    digits += 1;
  }
  return value.toLocaleString(LOCALE, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

/** 30 Dec */
export function formatDay(ms: number): string {
  const date = new Date(ms);
  return `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]}`;
}

/** 30 Dec 2026 */
export function formatDate(ms: number): string {
  return `${formatDay(ms)} ${new Date(ms).getUTCFullYear()}`;
}

/** 14:05 */
export function formatTime(ms: number): string {
  return new Date(ms).toISOString().slice(11, 16);
}

/** 30 Dec, or 30 Dec 2025 when that is not the current year. */
export function formatShortDate(ms: number, now: number): string {
  const isThisYear = new Date(ms).getUTCFullYear() === new Date(now).getUTCFullYear();
  return isThisYear ? formatDay(ms) : formatDate(ms);
}

/** 30 Dec 2026, 14:05 UTC */
export function formatDateTime(ms: number): string {
  return `${formatDate(ms)}, ${formatTime(ms)} UTC`;
}

export const MODE_LABELS: Record<ChartMode, string> = {
  total: "Total followers",
  growth: "Net growth",
  percent: "Percentage growth",
  daily: "Daily change",
  aligned: "Aligned at day 0",
};

export function formatRange(range: ChartState["range"]): string {
  switch (range) {
    case "7d":
      return "Last 7 days";
    case "30d":
      return "Last 30 days";
    case "90d":
      return "Last 90 days";
    case "1y":
      return "Last year";
    case "all":
      return "All time";
    default: {
      const from = parseDateString(range.from);
      const to = parseDateString(range.to);
      if (from === null || to === null) return "Custom range";
      return to - from < DAY_MS ? formatDate(from) : `${formatDate(from)} to ${formatDate(to)}`;
    }
  }
}

/** "@a", "@a and @b" or "@a, @b and @c". */
export function nameList(usernames: string[]): string {
  const names = usernames.map((name) => `@${name}`);
  const last = names.pop() ?? "";
  return names.length > 0 ? `${names.join(", ")} and ${last}` : last;
}
