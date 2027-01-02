/**
 * Contract shared by the web app, the Worker and the data providers.
 * Change it in its own small pull request: both sides build against it.
 */

/** How a number was obtained. Estimates must never be labelled `observed`. */
export type ObservationKind = "observed" | "estimated";

export interface Observation {
  /** When the count was true, ISO 8601 UTC. Not when we imported it. */
  at: string;
  followers: number;
  kind: ObservationKind;
  /** Provider id, e.g. "x-api", "wayback", "fixture". */
  source: string;
  /** Public evidence for the number, such as an archive snapshot. */
  sourceUrl?: string;
}

export type AccountStatus = "active" | "suspended" | "not_found" | "protected";

export interface Account {
  /** Immutable X user id. A string, because it exceeds 2^53. */
  id: string;
  /** Current username, without "@", in X's own casing. */
  username: string;
  displayName: string;
  avatarUrl: string | null;
  status: AccountStatus;
  /**
   * When this service first read the account, ISO 8601 UTC. Its own first reading is
   * never before this, so every observation that is came from the backfill.
   */
  trackingStartedAt: string;
  /** Last successful live read, or null if there has been none. */
  lastObservedAt: string | null;
}

/**
 * The search for counts from before we started tracking.
 * - `pending`: still looking, or queued.
 * - `done`: finished. No backfilled observations means none were found.
 * - `unavailable`: the source could not be reached. It will be tried again.
 *   Observations already found are still returned.
 * - `unsupported`: no backfill source is switched on, so nothing was searched.
 *   Never show this as "none found".
 */
export type BackfillStatus = "pending" | "done" | "unavailable" | "unsupported";

export interface AccountHistory {
  account: Account;
  /**
   * The requested usernames that led here, in request order. After a rename this
   * holds the old name, and both names if both were requested.
   */
  requestedAs: string[];
  /** Ascending by `at`. Gaps are left as gaps. */
  observations: Observation[];
  backfill: BackfillStatus;
}

export type ErrorCode =
  | "invalid_username"
  | "too_many_accounts"
  | "not_found"
  | "suspended"
  | "protected"
  /** Not tracked here, whatever its state on X. The UI gives no reason. */
  | "unavailable"
  | "rate_limited"
  | "provider_unavailable"
  | "budget_exhausted";

export interface AccountError {
  /** The username as requested. */
  username: string;
  code: ErrorCode;
  message: string;
}

/**
 * GET /api/history?accounts=talboren,shaharglazner
 * One failing account does not fail the others: it is listed in `errors`.
 * If we hold stored data for it, it is listed in `accounts` as well, except when
 * the code is `suspended`, `protected`, `not_found` or `unavailable`: that data is
 * withdrawn.
 * See "X data rules" in docs/architecture.md.
 */
export interface HistoryResponse {
  accounts: AccountHistory[];
  errors: AccountError[];
  /** True when any data comes from development fixtures. The UI must say so. */
  fixture: boolean;
  generatedAt: string;
}

/**
 * GET /api/ready?accounts=github,gitlab: which of these have enough stored counts to draw
 * a line, two or more. Never reads from X.
 */
export interface ReadyResponse {
  /** Usernames as requested. One that is not stored, or is withdrawn, is left out. */
  ready: string[];
}

/** GET /api/search?q=tal — autocomplete over accounts we already track. */
export interface SearchResponse {
  results: Pick<Account, "id" | "username" | "displayName" | "avatarUrl">[];
}

/**
 * GET /api/recent: every account that anyone searched for, the latest search first, a page
 * at a time. `?after=<next>` gives the page after one with that `next`.
 * POST /api/recent with a `RecordSearchRequest` puts accounts at the top.
 */
export interface RecentResponse {
  results: (SearchResponse["results"][number] & {
    /** The latest stored count, or null when it is over 48 hours old. */
    followers: number | null;
    /**
     * The last observed count of each of the `TREND_DAYS` UTC days up to `today`, oldest
     * first. Null for a day without one, and for every day when `followers` is null.
     */
    trend: (number | null)[];
  })[];
  /** Where the next page starts, or null at the end of the list. */
  next: string | null;
  /** The UTC date of the last value in every `trend`, so that page and server agree. */
  today: string;
  /** True when the accounts are development fixtures. The UI must say so. */
  fixture: boolean;
}

/** The accounts a visitor's search led to, by X user id, in the order typed. */
export interface RecordSearchRequest {
  ids: string[];
}

/** Accounts in one page of the recent searches. */
export const RECENT_PAGE = 20;

/** From seven days ago to today. */
export const TREND_DAYS = 8;

export const MAX_ACCOUNTS = 10;

export const RANGES = ["7d", "30d", "90d", "1y", "all"] as const;
export type RangePreset = (typeof RANGES)[number];

/** `total` | net change | percent change | daily change | aligned at day zero */
export const MODES = ["total", "growth", "percent", "daily", "aligned"] as const;
export type ChartMode = (typeof MODES)[number];

/**
 * The whole chart lives in the URL: /talboren,shaharglazner?range=90d&mode=growth
 * Defaults (range=all, mode=total) are omitted. Custom range: ?from=2026-01-01&to=2026-02-01
 * Lines switched off in the legend: ?hide=shaharglazner
 * Parameter order: range or from and to, then mode, then hide.
 */
export interface ChartState {
  usernames: string[];
  range: RangePreset | { from: string; to: string };
  mode: ChartMode;
  /** Names from `usernames` whose lines are switched off. Usually empty. */
  hidden: string[];
}

/** Implement this to add a data source. */
export interface FollowerProvider {
  id: string;
  /** Current profiles. Usernames that cannot be read are returned as errors. */
  lookup(usernames: string[]): Promise<ProviderLookup>;
  /** Re-read by immutable id, so renames are followed. */
  refresh?(ids: string[]): Promise<ProviderLookup>;
  /** Past observations, if this source has any. */
  backfill?(account: Account): Promise<Observation[]>;
}

export interface ProviderLookup {
  profiles: {
    id: string;
    username: string;
    displayName: string;
    avatarUrl: string | null;
    status: AccountStatus;
    observation: Observation | null;
  }[];
  errors: AccountError[];
}
