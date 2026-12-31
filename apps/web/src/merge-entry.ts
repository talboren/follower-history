import type { Entry } from "./api";

type Code = NonNullable<Entry["error"]>["code"];

/** Problems with the service, which say nothing about the account itself. */
export const TEMPORARY: ReadonlySet<Code> = new Set<Code>([
  "offline",
  "busy",
  "rate_limited",
  "provider_unavailable",
  "budget_exhausted",
]);

/**
 * A failed refresh must not take away counts that are on the page. Anything said about
 * the account itself, such as suspended, does: that data is withdrawn.
 */
export function mergeEntry(held: Entry | undefined, next: Entry): Entry {
  const isTemporary = next.error !== null && TEMPORARY.has(next.error.code);
  if (next.history || !held?.history || !isTemporary) return next;
  return { history: held.history, error: next.error, fixture: held.fixture };
}
