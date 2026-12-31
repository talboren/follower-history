import { type AccountHistory, usernameKey } from "@follower-history/core";

/**
 * Comparisons offered on the homepage. An entry is only shown once every account in it
 * has at least two stored counts. Ten accounts at most in total. Short pairs come first:
 * the homepage shows as many as fit on one line, and a phone has room for two.
 */
export const SUGGESTIONS: readonly (readonly string[])[] = [
  ["github", "gitlab"],
  ["vercel", "cloudflare"],
  ["talboren", "shaharglazner"],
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
