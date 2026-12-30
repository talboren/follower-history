import { type ErrorCode, MAX_ACCOUNTS } from "./contract";

/** A sentence that takes the chart's place, and what to know about it. */
export interface Message {
  title: string;
  detail?: string;
}

export const LIMIT_TEXT = `Up to ${MAX_ACCOUNTS} accounts`;

/**
 * Why the only account asked for cannot be drawn. The page and the images say the
 * same: docs/design/design.md, section 7. Only the name asked for is shown.
 */
export function errorText(code: ErrorCode, username: string): Message {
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
      // Removed on request. Never say why: docs/architecture.md, X data rules, 3.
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
    case "invalid_username":
      return { title: `“${username}” isn’t an X username` };
    case "too_many_accounts":
      return { title: LIMIT_TEXT };
  }
}
