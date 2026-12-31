import { usernameKey } from "@follower-history/core";

/**
 * Comparisons offered on the homepage. An entry is only shown once every account in it
 * has at least two stored counts. Ten accounts at most in total. Short pairs come first:
 * the homepage shows as many as fit on one line, and a phone has room for two.
 * The homepage never starts tracking an account: open the chart of a new pair once.
 */
export const SUGGESTIONS: readonly (readonly string[])[] = [
  ["github", "gitlab"],
  ["vercel", "cloudflare"],
  ["talboren", "shaharglazner"],
];

/** The suggestions in which every account is one of `usernames`, those that can draw a line. */
export function readySuggestions(
  usernames: string[],
  suggestions = SUGGESTIONS,
): (readonly string[])[] {
  const ready = new Set(usernames.map(usernameKey));
  return suggestions.filter((names) => names.every((name) => ready.has(usernameKey(name))));
}
