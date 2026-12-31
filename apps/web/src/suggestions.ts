import { type AccountHistory, usernameKey } from "@follower-history/core";

/**
 * Comparisons offered on the homepage. An entry is only shown once every account in it
 * has at least two stored counts. The first such entry is also the example chart.
 * Ten accounts at most in total.
 */
export const SUGGESTIONS: readonly (readonly string[])[] = [
  ["talboren", "shaharglazner"],
  ["github", "gitlab"],
  ["vercel", "cloudflare"],
];

/** The suggestions in which every account has enough history to draw a line. */
export function readySuggestions(
  accounts: AccountHistory[],
  suggestions = SUGGESTIONS,
): (readonly string[])[] {
  const ready = new Set(
    accounts
      .filter((item) => item.observations.length >= 2)
      .flatMap((item) => item.requestedAs.map(usernameKey)),
  );
  return suggestions.filter((names) => names.every((name) => ready.has(usernameKey(name))));
}
