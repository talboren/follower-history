import { type BackfillStatus, MAX_ACCOUNTS } from "@follower-history/core";
import type { Entry } from "./api";

/** All wording for docs/design/design.md, section 7. */
export type Code = NonNullable<Entry["error"]>["code"];

export const LIMIT_TEXT = `Up to ${MAX_ACCOUNTS} accounts`;

/** Asking again may help. */
const RETRYABLE: ReadonlySet<Code> = new Set<Code>(["busy", "provider_unavailable", "offline"]);
export const isRetryable = (code: Code) => RETRYABLE.has(code);

/** Why an account has no line, on its chip. */
export const CHIP_TEXT: Record<Code, string> = {
  invalid_username: "Not a username",
  too_many_accounts: "Left out",
  not_found: "No X account with this name",
  suspended: "Suspended on X",
  protected: "Protected account",
  // Removed on request. Never say why: docs/architecture.md, X data rules, 3.
  unavailable: "Not available here",
  busy: "Not read yet",
  rate_limited: "Not read yet",
  provider_unavailable: "Not read yet",
  budget_exhausted: "Not read yet",
  offline: "Not loaded",
};

/** Takes the chart's place when the only account cannot be drawn. */
export function aloneText(code: Code, username: string): { title: string; detail?: string } {
  const name = `@${username}`;
  switch (code) {
    case "not_found":
      return {
        title: `No X account called ${name}`,
        detail: "Check the spelling. It may also have been renamed or deleted.",
      };
    case "suspended":
      return {
        title: `${name} is suspended on X`,
        detail: "We don’t show follower history for suspended accounts.",
      };
    case "protected":
      return {
        title: `${name} is a protected account`,
        detail: "We only show follower history for public accounts.",
      };
    case "unavailable":
      return { title: `${name} isn’t available here` };
    case "provider_unavailable":
      return {
        title: "Can’t reach X right now",
        detail: `We have no stored counts for ${name} yet.`,
      };
    case "budget_exhausted":
      return {
        title: "No new accounts today",
        detail: "Today’s limit for new readings is used up. Try again tomorrow.",
      };
    case "rate_limited":
      return {
        title: "No more new accounts for you today",
        detail: "You have looked up many new accounts today. Try again tomorrow.",
      };
    case "busy":
      return { title: "Too many requests", detail: "Try again in a minute." };
    case "offline":
      return { title: "Can’t load follower history", detail: "Check your connection." };
    case "invalid_username":
      return { title: `“${username}” isn’t an X username` };
    case "too_many_accounts":
      return { title: LIMIT_TEXT };
  }
}

export interface Problem {
  username: string;
  code: Code;
  /** Older counts are on the chart. */
  isStored: boolean;
}

export interface ServiceNotice {
  text: string;
  /** Accounts to ask for again, when that may help. */
  retry: string[];
  /** Asking again only helps after a while. */
  hasToWait: boolean;
}

type ServiceCode = Extract<
  Code,
  "offline" | "busy" | "provider_unavailable" | "rate_limited" | "budget_exhausted"
>;

const list = (names: string[]) => names.map((name) => `@${name}`).join(", ");

/** The one row above the chart about the service, most fundamental problem first. */
export function serviceNotice(problems: Problem[]): ServiceNotice | null {
  const order: ServiceCode[] = [
    "offline",
    "busy",
    "provider_unavailable",
    "rate_limited",
    "budget_exhausted",
  ];
  const code = order.find((item) => problems.some((problem) => problem.code === item));
  if (!code) return null;
  const affected = problems.filter((problem) => problem.code === code);
  const unread = affected.filter((problem) => !problem.isStored).map(({ username }) => username);
  const counts = [
    unread.length < affected.length ? "Showing stored counts." : "",
    unread.length > 0 ? `No counts for ${list(unread)} yet.` : "",
  ]
    .filter(Boolean)
    .join(" ");
  const text = {
    offline: "Can’t load follower history. Check your connection.",
    busy: `Too many requests. ${counts} Try again in a minute.`,
    provider_unavailable: `Can’t reach X right now. ${counts}`,
    rate_limited: `You have looked up many new accounts today. ${counts} Try again tomorrow.`,
    budget_exhausted: `Today’s limit for new readings is used up. ${counts} New counts resume tomorrow.`,
  }[code];
  return {
    text,
    retry: problems.filter((item) => isRetryable(item.code)).map(({ username }) => username),
    hasToWait: code === "busy",
  };
}

const MAX_QUOTE = 40;
const quote = (text: string) =>
  `“${text.length > MAX_QUOTE ? `${text.slice(0, MAX_QUOTE)}…` : text}”`;

/** What a link asked for and did not get, in one row. */
export function linkNotice(invalid: string[], dropped: string[]): string | null {
  const parts: string[] = [];
  if (dropped.length > 0) {
    parts.push(
      `This link has ${MAX_ACCOUNTS + dropped.length} accounts. Showing the first ${MAX_ACCOUNTS}. Left out: ${list(dropped)}.`,
    );
  }
  if (invalid.length > 0) {
    parts.push(
      `Left out of this link: ${invalid.map(quote).join(", ")}. ${invalid.length > 1 ? "Those aren’t X usernames." : "That isn’t an X username."}`,
    );
  }
  return parts.join(" ") || null;
}

/** Under the search field. */
export const inputText = {
  invalid: (text: string) =>
    `${quote(text)} isn’t an X username. Use letters, numbers and underscores, up to 15 characters.`,
  empty: "Enter an X username, such as @talboren.",
  shown: (usernames: string[]) =>
    `${list(usernames)} ${usernames.length > 1 ? "are" : "is"} already on the chart.`,
  /** `held` is how many are on the chart already. */
  full: (held: number, asked: number) =>
    held > 0 ? `${LIMIT_TEXT}. Remove one to add another.` : `${LIMIT_TEXT}. You entered ${asked}.`,
};

/** What we can say about the time before tracking started. */
export const BACKFILL_TEXT: Record<BackfillStatus, string> = {
  pending: "Looking for earlier counts.",
  done: "No earlier counts were found.",
  unavailable: "We couldn’t check for earlier counts. We’ll try again later.",
  unsupported: "Earlier counts are unknown.",
};

/** "@a", "@a and @b" or "@a, @b and @c". */
export function nameList(usernames: string[]): string {
  const names = usernames.map((name) => `@${name}`);
  const last = names.pop() ?? "";
  return names.length > 0 ? `${names.join(", ")} and ${last}` : last;
}
