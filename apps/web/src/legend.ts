import { type AccountHistory, type ChartState, usernameKey } from "@follower-history/core";

/** The account a requested username led to, under its current or a former name. */
export function findHistory(
  accounts: AccountHistory[],
  username: string,
): AccountHistory | undefined {
  const key = usernameKey(username);
  return (
    accounts.find((item) => item.requestedAs.some((name) => usernameKey(name) === key)) ??
    accounts.find((item) => usernameKey(item.account.username) === key)
  );
}

/** Every name in the address that stands for the same account as `username`. */
function sameAccount(accounts: AccountHistory[], username: string): Set<string> {
  const history = findHistory(accounts, username);
  return new Set(
    [username, ...(history ? [history.account.username, ...history.requestedAs] : [])].map(
      usernameKey,
    ),
  );
}

/**
 * Switches an account's line on or off. A renamed account can be in the address under
 * several names and any of them hides it, so showing it removes them all.
 */
export function toggleHidden(
  view: ChartState,
  accounts: AccountHistory[],
  username: string,
): ChartState {
  const names = sameAccount(accounts, username);
  const others = view.hidden.filter((name) => !names.has(usernameKey(name)));
  if (others.length < view.hidden.length) return { ...view, hidden: others };
  // In the order of the address, so that the same chart always has the same link.
  const hidden = view.usernames.filter((name) => name === username || others.includes(name));
  return { ...view, hidden };
}

/** Takes an account off the chart, under all its names. */
export function removeAccount(
  view: ChartState,
  accounts: AccountHistory[],
  username: string,
): ChartState {
  const names = sameAccount(accounts, username);
  const keep = (name: string) => !names.has(usernameKey(name));
  return { ...view, usernames: view.usernames.filter(keep), hidden: view.hidden.filter(keep) };
}
