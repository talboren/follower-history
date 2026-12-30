import { usernameKey } from "@follower-history/core";

/**
 * Which colour each account has. Accounts already on the page keep theirs when
 * another is removed, and a new one takes the lowest free colour. On a fresh load
 * that is simply the order in the URL.
 */
export function assignSlots(
  previous: ReadonlyMap<string, number>,
  usernames: string[],
): ReadonlyMap<string, number> {
  const keys = usernames.map(usernameKey);
  const next = new Map(
    keys.flatMap((key) => {
      const slot = previous.get(key);
      return slot === undefined ? [] : [[key, slot] as const];
    }),
  );
  const taken = new Set(next.values());
  for (const key of keys) {
    if (next.has(key)) continue;
    let slot = 0;
    while (taken.has(slot)) slot += 1;
    taken.add(slot);
    next.set(key, slot);
  }
  return next;
}
