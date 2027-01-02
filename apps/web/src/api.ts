import {
  type AccountError,
  type AccountHistory,
  type HistoryResponse,
  type ReadyResponse,
  type RecentResponse,
  type RecordSearchRequest,
  type SearchResponse,
  usernameKey,
} from "@follower-history/core";

/** What we know about one requested username. Stored data and an error can come together. */
export interface Entry {
  history: AccountHistory | null;
  /**
   * Two codes are ours. `offline`: the request never got a usable answer. `busy`: our
   * own API refused it for a minute, unlike `rate_limited`, which lasts for the day.
   */
  error: (Omit<AccountError, "code"> & { code: AccountError["code"] | "offline" | "busy" }) | null;
  fixture: boolean;
}

/** Never rejects: a failed request becomes an error for each username in it. */
export async function fetchEntries(usernames: string[]): Promise<Map<string, Entry>> {
  const failed = (code: "offline" | "busy") =>
    new Map(
      usernames.map((username): [string, Entry] => [
        usernameKey(username),
        { history: null, error: { username, code, message: "" }, fixture: false },
      ]),
    );

  let response: Response;
  let body: Partial<HistoryResponse> | null;
  try {
    response = await fetch(`/api/history?accounts=${usernames.map(encodeURIComponent).join(",")}`);
    body = (await response.json().catch(() => null)) as Partial<HistoryResponse> | null;
  } catch {
    return failed("offline");
  }
  if (!body || !Array.isArray(body.accounts) || !Array.isArray(body.errors)) {
    return failed(response.status === 429 ? "busy" : "offline");
  }

  const { accounts, errors, fixture = false } = body;
  return new Map(
    usernames.map((username): [string, Entry] => {
      const key = usernameKey(username);
      const history =
        accounts.find((item) => item.requestedAs.some((name) => usernameKey(name) === key)) ??
        accounts.find((item) => usernameKey(item.account.username) === key) ??
        null;
      const error =
        errors.find((item) => usernameKey(item.username) === key) ??
        (history ? null : { username, code: "provider_unavailable" as const, message: "" });
      return [key, { history, error, fixture }];
    }),
  );
}

export async function searchAccounts(
  query: string,
  signal: AbortSignal,
): Promise<SearchResponse["results"]> {
  const response = await fetch(`/api/search?q=${encodeURIComponent(query)}`, { signal });
  if (!response.ok) return [];
  const body = (await response.json()) as Partial<SearchResponse>;
  return Array.isArray(body.results) ? body.results : [];
}

/** Which of these can draw a line. None when there is no usable answer. */
export async function fetchReady(usernames: string[]): Promise<string[]> {
  try {
    const response = await fetch(`/api/ready?accounts=${usernames.join(",")}`);
    // Around a deployment the answer can come from a version without this address.
    const body = (await response.json()) as Partial<ReadyResponse>;
    return Array.isArray(body.ready) ? body.ready : [];
  } catch {
    return [];
  }
}

/** The first page, or the one after `after`. Null when there is no usable answer. */
export async function fetchRecent(after?: string): Promise<RecentResponse | null> {
  try {
    const response = await fetch(after ? `/api/recent?after=${after}` : "/api/recent");
    const body = (await response.json()) as Partial<RecentResponse>;
    if (!Array.isArray(body.results)) return null;
    return {
      // Around a deployment the answer can come from a version without these fields.
      results: body.results.map((item) => ({
        ...item,
        followers: item.followers ?? null,
        trend: Array.isArray(item.trend) ? item.trend : [],
      })),
      next: typeof body.next === "string" ? body.next : null,
      today: typeof body.today === "string" ? body.today : "",
      fixture: body.fixture === true,
    };
  } catch {
    return null;
  }
}

/** Never rejects: a search that is not recorded is only missing from a list. */
export async function postSearch(ids: string[]): Promise<void> {
  try {
    await fetch("/api/recent", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ids } satisfies RecordSearchRequest),
      // Also when the visitor leaves at once.
      keepalive: true,
    });
  } catch {}
}
