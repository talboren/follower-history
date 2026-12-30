import {
  type AccountError,
  type ChartState,
  type HistoryResponse,
  type ParsedChart,
  parseChart,
} from "@follower-history/core";
import type { Tracker } from "./tracker";

/** Longer paths than this are not ten usernames. */
export const MAX_PATH = 1000;

export interface RequestedChart {
  view: ChartState;
  response: HistoryResponse;
  /** `errors` of the response, safe to draw. */
  errors: AccountError[];
}

/** Reads what a chart address asks for, with the same limits as a visit to the page. */
export async function requestChart(
  tracker: Tracker,
  parsed: ParsedChart,
  client: string,
): Promise<RequestedChart> {
  const { view, invalid } = parsed;
  // What is not a username only matters when nothing else can be drawn.
  const names = view.usernames.length > 0 ? view.usernames : invalid.slice(0, 10);
  const response = await tracker.history(names, client);
  const errors = response.errors.map((error) => ({ ...error, username: drawable(error.username) }));
  return { view, response, errors };
}

/** Asking again soon may give a better answer. */
export function isSettled({ response }: RequestedChart): boolean {
  return response.errors.every(({ code }) => code === "invalid_username");
}

const MAX_NAME = 30;

/** Anything can stand in a link. The fonts in the images only have Latin letters. */
function drawable(name: string): string {
  const letters = [...name].map((letter) => (/[\x20-\x7e\xa1-\xff]/.test(letter) ? letter : "?"));
  return letters.length > MAX_NAME
    ? `${letters.slice(0, MAX_NAME).join("")}\u2026`
    : letters.join("");
}

/** The parts of `/og/a,b.png` or `/embed/a,b`, or null when the path is something else. */
export function parseChartPath(url: URL, prefix: string, extension: string): ParsedChart | null {
  const { pathname, searchParams } = url;
  if (!pathname.startsWith(prefix) || !pathname.endsWith(extension)) return null;
  const accounts = pathname.slice(prefix.length, pathname.length - extension.length);
  if (accounts === "" || accounts.length > MAX_PATH) return null;
  return parseChart(accounts, searchParams);
}
