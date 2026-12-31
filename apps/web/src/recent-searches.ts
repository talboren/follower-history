import { usernameKey } from "@follower-history/core";
import { type Entry, postSearch } from "./api";
import { TEMPORARY } from "./merge-entry";

/**
 * Tells the server what was typed in the search field. Opening a chart in any other way
 * never comes here. Only an account that was found is reported, by its id, so a search
 * waits here until its answer arrives.
 */
const waiting = new Set<string>();
const listeners = new Set<() => void>();
let recording: Promise<unknown> = Promise.resolve();

/** The visitor submitted these usernames in the search field. */
export function searched(usernames: string[]): void {
  for (const username of usernames) waiting.add(usernameKey(username));
}

/** Reports the searches answered by these entries. A temporary failure may still be retried. */
export function answered(entries: ReadonlyMap<string, Entry>): void {
  const ids: string[] = [];
  for (const key of waiting) {
    const entry = entries.get(key);
    if (!entry || (!entry.history && entry.error && TEMPORARY.has(entry.error.code))) continue;
    waiting.delete(key);
    if (entry.history) ids.push(entry.history.account.id);
  }
  if (ids.length === 0) return;
  // One after the other, so that the last search ends up on top.
  recording = recording
    .then(() => postSearch(ids))
    .then(() => {
      for (const listener of listeners) listener();
    });
}

/** Settles when every search reported so far is in the list. */
export const recorded = (): Promise<unknown> => recording;

/** Calls back after each report, until the returned function is called. */
export function onRecorded(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
