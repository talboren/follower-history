import {
  type ChartMode,
  type ChartState,
  MAX_ACCOUNTS,
  MODES,
  RANGES,
  type RangePreset,
} from "./contract";
import { parseDateString } from "./time";
import { parseUsernames, usernameKey } from "./username";

export interface ParsedChart {
  view: ChartState;
  /** Path entries that are not usernames. */
  invalid: string[];
  /** Usernames past MAX_ACCOUNTS, which were left out. */
  dropped: string[];
}

function decode(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

function parseRange(params: URLSearchParams): ChartState["range"] {
  const from = params.get("from") ?? "";
  const to = params.get("to") ?? "";
  const fromMs = parseDateString(from);
  const toMs = parseDateString(to);
  if (fromMs !== null && toMs !== null && fromMs <= toMs) {
    return { from, to };
  }
  const preset = params.get("range")?.toLowerCase();
  return RANGES.find((range) => range === preset) ?? "all";
}

function parseMode(params: URLSearchParams): ChartMode {
  const mode = params.get("mode")?.toLowerCase();
  return MODES.find((candidate) => candidate === mode) ?? "total";
}

/**
 * `accounts` is the comma-separated path segment, encoded or not. The Worker can
 * use this for `/og/:accounts.png` and `/embed/:accounts` once it has removed the
 * extension. Unknown options fall back to their defaults: a link never fails.
 */
export function parseChart(accounts: string, params: URLSearchParams): ParsedChart {
  const { usernames, invalid } = parseUsernames(decode(accounts));
  const kept = usernames.slice(0, MAX_ACCOUNTS);
  const hide = new Set(parseUsernames(params.get("hide") ?? "").usernames.map(usernameKey));
  return {
    view: {
      usernames: kept,
      range: parseRange(params),
      mode: parseMode(params),
      hidden: kept.filter((username) => hide.has(usernameKey(username))),
    },
    invalid,
    dropped: usernames.slice(MAX_ACCOUNTS),
  };
}

/** Parses an app URL such as `/talboren,shaharglazner?range=90d&mode=growth`. */
export function parseChartUrl(url: { pathname: string; search: string }): ParsedChart {
  return parseChart(url.pathname.replace(/^\/+|\/+$/g, ""), new URLSearchParams(url.search));
}

/** Query string for a view, with "?" when it is not empty. Defaults are left out. */
export function chartSearch(view: ChartState): string {
  const parts: string[] = [];
  if (typeof view.range === "object") {
    parts.push(`from=${view.range.from}`, `to=${view.range.to}`);
  } else if (view.range !== "all") {
    parts.push(`range=${view.range}`);
  }
  if (view.mode !== "total") parts.push(`mode=${view.mode}`);
  if (view.hidden.length > 0) parts.push(`hide=${view.hidden.join(",")}`);
  return parts.length > 0 ? `?${parts.join("&")}` : "";
}

/** App path for a view. The inverse of `parseChartUrl`. */
export function chartPath(view: ChartState): string {
  return `/${view.usernames.join(",")}${chartSearch(view)}`;
}

export const RANGE_DAYS: Record<Exclude<RangePreset, "all">, number> = {
  "7d": 7,
  "30d": 30,
  "90d": 90,
  "1y": 365,
};
