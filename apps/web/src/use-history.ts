import { type AccountHistory, type HistoryResponse, usernameKey } from "@follower-history/core";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { type Entry, fetchEntries } from "./api";
import { mergeEntry } from "./merge-entry";
import { answered } from "./recent-searches";

/** How long to wait before asking again whether earlier counts were found. */
const BACKFILL_DELAYS = [4_000, 8_000, 16_000, 30_000, 60_000];

export interface HistoryData {
  response: Pick<HistoryResponse, "accounts" | "fixture">;
  errors: NonNullable<Entry["error"]>[];
  /** Usernames still loading. */
  loading: string[];
  /** When the data last changed, for relative ranges. */
  now: number;
  retry: (usernames: string[]) => void;
}

/**
 * Loads each username once and keeps it, so adding an account asks only for that
 * account and Back needs no request at all.
 */
export function useHistory(usernames: string[]): HistoryData {
  const [entries, setEntries] = useState<ReadonlyMap<string, Entry>>(new Map());
  const [now, setNow] = useState(Date.now);
  const inFlight = useRef(new Set<string>());
  const list = usernames.join(",");

  const load = useCallback(async (names: string[]) => {
    const wanted = names.filter((name) => !inFlight.current.has(usernameKey(name)));
    if (wanted.length === 0) return;
    for (const name of wanted) inFlight.current.add(usernameKey(name));
    const loaded = await fetchEntries(wanted);
    for (const name of wanted) inFlight.current.delete(usernameKey(name));
    // Here too, because the visitor may have left the chart meanwhile.
    answered(loaded);
    setNow(Date.now());
    setEntries((current) => {
      const next = new Map(current);
      for (const [key, entry] of loaded) next.set(key, mergeEntry(current.get(key), entry));
      return next;
    });
  }, []);

  useEffect(() => {
    // A search for an account that is already loaded.
    answered(entries);
    const missing = list.split(",").filter((name) => name && !entries.has(usernameKey(name)));
    void load(missing);
  }, [list, entries, load]);

  const pending = usernames
    .filter((name) => entries.get(usernameKey(name))?.history?.backfill === "pending")
    .join(",");
  useEffect(() => {
    if (!pending) return;
    let attempt = 0;
    let timer: ReturnType<typeof setTimeout>;
    const schedule = () => {
      const delay = BACKFILL_DELAYS[attempt];
      if (delay === undefined) return;
      attempt += 1;
      timer = setTimeout(() => void load(pending.split(",")).then(schedule), delay);
    };
    schedule();
    return () => clearTimeout(timer);
  }, [pending, load]);

  const retry = useCallback(
    (names: string[]) => {
      const isStored = (name: string) => Boolean(entries.get(usernameKey(name))?.history);
      // Counts on the chart stay there meanwhile. The rest go back to loading.
      const forget = new Set(names.filter((name) => !isStored(name)).map(usernameKey));
      setEntries((current) => new Map([...current].filter(([key]) => !forget.has(key))));
      void load(names.filter(isStored));
    },
    [entries, load],
  );

  return useMemo(() => {
    const names = list ? list.split(",") : [];
    const found = names.map((name) => entries.get(usernameKey(name)));
    return {
      response: {
        accounts: mergeById(found.flatMap((entry) => entry?.history ?? [])),
        fixture: found.some((entry) => entry?.fixture),
      },
      errors: found.flatMap((entry) => entry?.error ?? []),
      loading: names.filter((_, i) => !found[i]),
      now,
      retry,
    };
  }, [list, entries, now, retry]);
}

/** An account asked for by its old and its new name is still one account. */
function mergeById(histories: AccountHistory[]): AccountHistory[] {
  const byId = new Map<string, AccountHistory>();
  for (const item of histories) {
    const held = byId.get(item.account.id);
    byId.set(
      item.account.id,
      held ? { ...held, requestedAs: [...held.requestedAs, ...item.requestedAs] } : item,
    );
  }
  return [...byId.values()];
}
