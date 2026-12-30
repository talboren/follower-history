/** X usernames are 1 to 15 letters, digits or underscores. */
const USERNAME = /^[A-Za-z0-9_]{1,15}$/;
const PROFILE_HOSTS = new Set(["x.com", "twitter.com"]);

/** First path segments on x.com that are pages, not profiles. */
const X_PAGES = new Set([
  "compose",
  "explore",
  "hashtag",
  "home",
  "i",
  "intent",
  "login",
  "logout",
  "messages",
  "notifications",
  "privacy",
  "search",
  "settings",
  "share",
  "signup",
  "tos",
]);

/** Case-insensitive key for comparing usernames. */
export function usernameKey(username: string): string {
  return username.toLowerCase();
}

/**
 * Accepts `talboren`, `@talboren` and profile URLs on x.com or twitter.com.
 * Returns the username without "@", in the casing given, or null.
 */
export function parseUsername(input: string): string | null {
  const text = input.trim();
  const bare = text.startsWith("@") ? text.slice(1) : text;
  if (USERNAME.test(bare)) return bare;

  const match = /^(?:https?:\/\/)?(?:www\.|mobile\.|m\.)?([a-z.]+)\/([^?#]*)/i.exec(text);
  if (!match || !PROFILE_HOSTS.has((match[1] ?? "").toLowerCase())) return null;
  const segment = (match[2] ?? "").split("/")[0] ?? "";
  const name = segment.startsWith("@") ? segment.slice(1) : segment;
  if (!USERNAME.test(name) || X_PAGES.has(name.toLowerCase())) return null;
  return name;
}

export interface ParsedUsernames {
  /** Unique, in the order given. Not limited to MAX_ACCOUNTS. */
  usernames: string[];
  /** Entries that are not usernames, as typed. */
  invalid: string[];
}

/** Splits on commas and whitespace, so a pasted list works. */
export function parseUsernames(text: string): ParsedUsernames {
  const usernames: string[] = [];
  const invalid: string[] = [];
  const seen = new Set<string>();
  for (const part of text.split(/[\s,]+/)) {
    if (part === "") continue;
    const username = parseUsername(part);
    if (username === null) {
      invalid.push(part);
    } else if (!seen.has(usernameKey(username))) {
      seen.add(usernameKey(username));
      usernames.push(username);
    }
  }
  return { usernames, invalid };
}
