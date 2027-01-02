import {
  type Account,
  type AccountError,
  type AccountHistory,
  type AccountStatus,
  type BackfillStatus,
  type Observation,
  type ProviderLookup,
  type RecentResponse,
  type SearchResponse,
  TREND_DAYS,
} from "@follower-history/core";
import type { SqlDatabase, SqlParam, Statement } from "./database";
import { nextPoll } from "./polling";

const DAY = 86_400_000;
/** The page puts a date on older counts. Where there is no room for one, they are left out. */
const STALE = 2 * DAY;

export interface StoredAccount extends Account {
  followers: number | null;
  lastRequestedAt: string;
  nextPollAt: string;
  backfill: Exclude<BackfillStatus, "unsupported">;
  /** False once someone else holds the username, until the next refresh finds the new one. */
  usernameCurrent: boolean;
}

/** X data rules: an account in one of these states is hidden at once, then deleted. */
export type WithdrawnStatus = Exclude<AccountStatus, "active">;

export type CachedError = Pick<AccountError, "code" | "message">;

/** `running`: another request is reading it now. */
export type LiveRead = { key: string; running: boolean; error: CachedError | null };

interface AccountRow {
  id: string;
  username: string;
  username_key: string | null;
  display_name: string;
  avatar_url: string | null;
  status: AccountStatus;
  followers: number | null;
  tracking_started_at: string;
  last_observed_at: string | null;
  last_requested_at: string;
  next_poll_at: string;
  backfill: StoredAccount["backfill"];
}

const iso = (ms: number) => new Date(ms).toISOString();
const day = (ms: number) => iso(ms).slice(0, 10);
const IN_LIST = "IN (SELECT value FROM json_each(?))";

/** All SQL lives here. A store sees either real accounts or fixtures, never both. */
export class Store {
  private readonly fixture: 0 | 1;

  constructor(
    private readonly db: SqlDatabase,
    fixture: boolean,
    private readonly now: () => number = Date.now,
  ) {
    this.fixture = fixture ? 1 : 0;
  }

  // Accounts

  async byUsername(names: string[]): Promise<Map<string, StoredAccount>> {
    const rows = await this.db.all<AccountRow>(
      `SELECT * FROM accounts WHERE fixture = ? AND username_key ${IN_LIST}`,
      [this.fixture, json(names.map(lower))],
    );
    return new Map(rows.map((row) => [row.username_key as string, toAccount(row)]));
  }

  /** The account that used each name most recently, for links made before a rename. */
  async byFormerUsername(names: string[]): Promise<Map<string, StoredAccount>> {
    if (names.length === 0) return new Map();
    const rows = await this.db.all<AccountRow & { former: string }>(
      `SELECT a.*, u.username_key AS former
       FROM usernames u JOIN accounts a ON a.id = u.account_id
       WHERE u.username_key ${IN_LIST} AND a.fixture = ? AND a.status <> 'not_found'
       ORDER BY u.last_seen_at`,
      [json(names.map(lower)), this.fixture],
    );
    return new Map(rows.map((row) => [row.former, toAccount(row)]));
  }

  async byId(ids: string[]): Promise<Map<string, StoredAccount>> {
    const rows = await this.db.all<AccountRow>(
      `SELECT * FROM accounts WHERE fixture = ? AND id ${IN_LIST}`,
      [this.fixture, json(ids)],
    );
    return new Map(rows.map((row) => [row.id, toAccount(row)]));
  }

  /** Which of these ids were removed on request. */
  async removed(ids: string[]): Promise<Set<string>> {
    const rows = await this.db.all<{ id: string }>(
      `SELECT id FROM removed_accounts WHERE id ${IN_LIST}`,
      [json(ids)],
    );
    return new Set(rows.map(({ id }) => id));
  }

  /**
   * Stores live readings of active accounts: profile, username history and count, in
   * one transaction. Accounts removed on request are skipped.
   */
  async saveProfiles(profiles: ProviderLookup["profiles"], requested: boolean): Promise<void> {
    const now = this.now();
    const ids = profiles.map(({ id }) => id);
    const [known, removed] = await Promise.all([this.byId(ids), this.removed(ids)]);
    const rows = profiles
      .filter(({ id }) => !removed.has(id))
      .map((profile) => {
        const before = known.get(profile.id);
        const followers = profile.observation?.followers ?? before?.followers ?? null;
        const lastRequestedAt = requested || !before ? iso(now) : before.lastRequestedAt;
        const next = nextPoll(
          { id: profile.id, status: profile.status, lastRequestedAt: Date.parse(lastRequestedAt) },
          now,
        );
        return {
          id: profile.id,
          username: profile.username,
          key: lower(profile.username),
          name: profile.displayName,
          avatar: avatar(profile.avatarUrl),
          status: profile.status,
          followers,
          observedAt: profile.observation?.at ?? null,
          startedAt: iso(trackingStart(profile.observation, now)),
          requestedAt: lastRequestedAt,
          next: iso(next),
        };
      });
    if (rows.length === 0) return;
    const list = json(rows);
    const at = iso(now);

    await this.db.batch([
      // Free every name involved first, so that a swap between two accounts is possible.
      // Whoever loses a name is read again soon, to learn the new one.
      {
        sql: `UPDATE accounts SET username_key = NULL, next_poll_at = ?
              WHERE fixture = ? AND username_key IN (SELECT value ->> 'key' FROM json_each(?))`,
        params: [at, this.fixture, list],
      },
      {
        sql: `INSERT INTO accounts (id, fixture, username, username_key, display_name, avatar_url,
                status, followers, tracking_started_at, last_observed_at, last_requested_at, next_poll_at)
              SELECT value ->> 'id', ?, value ->> 'username', value ->> 'key', value ->> 'name',
                value ->> 'avatar', value ->> 'status', value ->> 'followers', value ->> 'startedAt',
                value ->> 'observedAt', value ->> 'requestedAt', value ->> 'next'
              FROM json_each(?) WHERE true
              ON CONFLICT (id) DO UPDATE SET
                username = excluded.username, username_key = excluded.username_key,
                display_name = excluded.display_name, avatar_url = excluded.avatar_url,
                status = excluded.status, followers = excluded.followers,
                last_observed_at = COALESCE(excluded.last_observed_at, last_observed_at),
                last_requested_at = excluded.last_requested_at,
                next_poll_at = excluded.next_poll_at, withdrawn_since = NULL`,
        params: [this.fixture, list],
      },
      {
        sql: `INSERT INTO usernames
              SELECT value ->> 'id', value ->> 'key', value ->> 'username', ?, ?
              FROM json_each(?) WHERE true
              ON CONFLICT (account_id, username_key) DO UPDATE SET
                username = excluded.username, last_seen_at = excluded.last_seen_at`,
        params: [at, at, list],
      },
      ...rows.flatMap(({ id }) => {
        const observation = profiles.find((profile) => profile.id === id)?.observation;
        return observation ? [this.insertObservations(id, [observation])] : [];
      }),
    ]);
  }

  /**
   * X says the account is suspended, protected or gone. Its data is hidden from now on,
   * and deleted if X still says so at least 24 hours after it first did.
   */
  async withdraw(id: string, status: WithdrawnStatus): Promise<void> {
    const now = this.now();
    const confirmed = await this.db.all(
      "SELECT 1 FROM accounts WHERE id = ? AND withdrawn_since <= ?",
      [id, iso(now - DAY)],
    );
    if (confirmed.length > 0) return this.remove(id, false);
    await this.db.batch([
      {
        // The name of an account that is gone is free for someone else to take.
        sql: `UPDATE accounts SET status = ?1, next_poll_at = ?2,
                username_key = CASE WHEN ?1 = 'not_found' THEN NULL ELSE username_key END,
                withdrawn_since = COALESCE(withdrawn_since, ?3)
              WHERE id = ?4`,
        params: [status, iso(now + DAY), iso(now), id],
      },
    ]);
  }

  /** Deletes everything held about an account. `block` keeps it from being tracked again. */
  async remove(id: string, block: boolean): Promise<void> {
    await this.db.batch([
      { sql: "DELETE FROM observations WHERE account_id = ?", params: [id] },
      { sql: "DELETE FROM usernames WHERE account_id = ?", params: [id] },
      { sql: "DELETE FROM accounts WHERE id = ?", params: [id] },
      ...(block
        ? [
            {
              sql: "INSERT INTO removed_accounts VALUES (?, ?) ON CONFLICT DO NOTHING",
              params: [id, iso(this.now())],
            },
          ]
        : []),
    ]);
  }

  /** Records interest, at most hourly per account to keep writes low. */
  async touch(accounts: StoredAccount[]): Promise<void> {
    const now = this.now();
    const rows = accounts
      .filter(({ lastRequestedAt }) => Date.parse(lastRequestedAt) < now - 3_600_000)
      .map((account) => ({
        id: account.id,
        next: iso(nextPoll({ ...account, lastRequestedAt: now }, now)),
      }));
    if (rows.length === 0) return;
    await this.db.batch([
      {
        sql: `UPDATE accounts SET last_requested_at = ?, next_poll_at = MIN(next_poll_at, j.next)
              FROM (SELECT value ->> 'id' AS id, value ->> 'next' AS next FROM json_each(?)) AS j
              WHERE accounts.id = j.id`,
        params: [iso(now), json(rows)],
      },
    ]);
  }

  /**
   * Suggests accounts read in the last week. One we have not read for longer may have
   * been suspended since; opening its chart reads it again.
   */
  async search(query: string, limit: number): Promise<SearchResponse["results"]> {
    // Not LIKE: D1 and Durable Objects refuse patterns over 50 bytes. SQLite's lower()
    // changes only A-Z, so display names are also compared with the query as typed.
    const rows = await this.db.all<AccountRow>(
      `SELECT * FROM accounts
       WHERE fixture = ?1 AND status = 'active' AND last_observed_at >= ?5
         AND (substr(username_key, 1, length(?2)) = ?2
           OR lower(substr(display_name, 1, length(?2))) = ?2
           OR lower(substr(display_name, 1, length(?3))) = lower(?3))
       ORDER BY username_key = ?2 DESC, followers DESC LIMIT ?4`,
      [this.fixture, lower(query), query, limit, iso(this.now() - 7 * DAY)],
    );
    return rows.map(toResult);
  }

  // Recent searches

  /**
   * Notes that someone searched for these accounts, the first of them on top. Only the
   * time is kept. Ids that are not of a stored, active account are ignored.
   */
  async recordSearch(ids: string[]): Promise<void> {
    const now = this.now();
    // A millisecond apart, so that accounts typed together keep their order.
    const rows = [...new Set(ids)].map((id, i) => ({ id, at: iso(now - i) }));
    if (rows.length === 0) return;
    await this.db.batch([
      {
        sql: `UPDATE accounts SET searched_at = j.at
              FROM (SELECT value ->> 'id' AS id, value ->> 'at' AS at FROM json_each(?)) AS j
              WHERE accounts.id = j.id AND fixture = ? AND status = 'active'`,
        params: [json(rows), this.fixture],
      },
    ]);
  }

  /**
   * Every account searched for, the latest search first, in pages. Leaves out withdrawn
   * accounts, and those whose username is someone else's now, until we know the new one. A
   * count over 48 hours old is null, and so are the days before it.
   *
   * A page starts after an account, not after a number of rows: that reads no more rows
   * further down, and does not show when the search was. If the account was searched for
   * again it is on top now, and if it was deleted the list starts over. Either way the page
   * gets accounts it already has, which it skips, and misses none.
   *
   * Every visit to the homepage runs this, and D1 has a daily limit of rows read. So each
   * day is one lookup of its last reading, not a scan of a day's 12 or so, and the
   * account's own row already has the latest.
   */
  async recentSearches(
    limit: number,
    after: string | null = null,
  ): Promise<Omit<RecentResponse, "fixture">> {
    const now = this.now();
    const [last] = after
      ? await this.db.all<{ searched_at: string | null }>(
          "SELECT searched_at FROM accounts WHERE id = ? AND fixture = ?",
          [after, this.fixture],
        )
      : [];
    // Above every time there is, for the first page.
    const from = last?.searched_at ? { at: last.searched_at, id: after } : { at: "9", id: "" };
    const days = Array.from({ length: TREND_DAYS }, (_, i) =>
      day(now - (TREND_DAYS - 1 - i) * DAY),
    );
    const columns = days.map((_, i) => {
      const start = `?${i + 6}`;
      return `CASE
        WHEN last_observed_at < ?4 OR ${start} > date(last_observed_at) THEN NULL
        WHEN ${start} = date(last_observed_at) THEN followers
        ELSE (SELECT o.followers FROM observations o
              WHERE o.account_id = recent.id AND o.at >= ${start} AND o.at < ?${i + 7}
                AND o.kind = 'observed'
              ORDER BY o.at DESC LIMIT 1)
        END AS day_${i}`;
    });
    const rows = await this.db.all<AccountRow & Record<`day_${number}`, number | null>>(
      `SELECT *, ${columns.join(", ")} FROM (
         SELECT * FROM accounts
         WHERE fixture = ?1 AND searched_at IS NOT NULL AND status = 'active'
           AND username_key IS NOT NULL
           AND searched_at <= ?2 AND (searched_at < ?2 OR id > ?5)
         ORDER BY searched_at DESC, id LIMIT ?3
       ) AS recent ORDER BY searched_at DESC, id`,
      [this.fixture, from.at, limit, iso(now - STALE), from.id, ...days, day(now + DAY)],
    );
    const fresh = iso(now - STALE);
    return {
      results: rows.map((row) => ({
        ...toResult(row),
        followers: (row.last_observed_at ?? "") >= fresh ? row.followers : null,
        trend: days.map((_, i) => row[`day_${i}`] ?? null),
      })),
      next: rows.length === limit ? (rows.at(-1)?.id ?? null) : null,
      today: day(now),
    };
  }

  // Observations

  async observations(ids: string[]): Promise<Map<string, Observation[]>> {
    const rows = await this.db.all<Observation & { id: string; sourceUrl: string | null }>(
      `SELECT account_id AS id, at, followers, kind, source, source_url AS sourceUrl
       FROM observations WHERE account_id ${IN_LIST} ORDER BY account_id, at`,
      [json(ids)],
    );
    const result = new Map<string, Observation[]>(ids.map((id) => [id, []]));
    for (const { id, sourceUrl, ...observation } of rows) {
      result.get(id)?.push(sourceUrl ? { ...observation, sourceUrl } : observation);
    }
    return result;
  }

  /** Which of these ids have two counts or more. Reads two rows of each, however many it has. */
  async withTwoCounts(ids: string[]): Promise<Set<string>> {
    const rows = await this.db.all<{ id: string }>(
      `SELECT value AS id FROM json_each(?)
       WHERE EXISTS (SELECT 1 FROM observations WHERE account_id = value LIMIT 1 OFFSET 1)`,
      [json(ids)],
    );
    return new Set(rows.map(({ id }) => id));
  }

  async saveBackfill(id: string, observations: Observation[]): Promise<void> {
    await this.db.batch([
      this.insertObservations(id, observations),
      {
        sql: "UPDATE accounts SET backfill = 'done' WHERE id = ?",
        params: [id],
      },
    ]);
  }

  async backfillUnavailable(id: string): Promise<void> {
    await this.db.batch([
      { sql: "UPDATE accounts SET backfill = 'unavailable' WHERE id = ?", params: [id] },
    ]);
  }

  /** Drops anything that cannot be a reading: a bad count, or a time in the future. */
  private insertObservations(id: string, observations: Observation[]): Statement {
    const now = this.now();
    const rows = observations.flatMap(({ at, followers, kind, source, sourceUrl }) => {
      const time = Date.parse(at);
      if (!(time <= now + 60_000) || !Number.isSafeInteger(followers) || followers < 0) return [];
      const url = sourceUrl?.startsWith("https://") ? sourceUrl : null;
      return [{ at: iso(time), followers, kind, source, url }];
    });
    return {
      // The account may have been removed while its data was being read.
      sql: `INSERT INTO observations
            SELECT ?1, value ->> 'at', value ->> 'source', value ->> 'followers',
              value ->> 'kind', value ->> 'url', ?2
            FROM json_each(?3) WHERE EXISTS (SELECT 1 FROM accounts WHERE id = ?1)
            ON CONFLICT DO NOTHING`,
      params: [id, iso(now), json(rows)],
    };
  }

  // One live read at a time

  /**
   * Takes the keys nobody else is reading and that have not just failed. The caller
   * must release each with `finishReads`; a crashed caller's lease runs out.
   */
  async claimReads(keys: string[], leaseMs: number): Promise<Set<string>> {
    if (keys.length === 0) return new Set();
    const now = this.now();
    const rows = await this.db.all<{ key: string }>(
      `INSERT INTO live_reads (key, lease_until)
       SELECT value, ?1 FROM json_each(?2) WHERE true
       ON CONFLICT (key) DO UPDATE SET lease_until = excluded.lease_until, error = NULL, error_until = NULL
         WHERE live_reads.lease_until <= ?3 AND COALESCE(live_reads.error_until, '') <= ?3
       RETURNING key`,
      [iso(now + leaseMs), json(keys.map(this.scoped)), iso(now)],
    );
    return new Set(rows.map(({ key }) => key.slice(2)));
  }

  /** Keys absent from the result are neither being read nor remembered as failed. */
  async liveReads(keys: string[]): Promise<Map<string, LiveRead>> {
    const now = iso(this.now());
    const rows = await this.db.all<{ key: string; lease_until: string; error: string | null }>(
      `SELECT key, lease_until, CASE WHEN error_until > ?1 THEN error END AS error
       FROM live_reads
       WHERE key IN (SELECT value FROM json_each(?2)) AND (lease_until > ?1 OR error_until > ?1)`,
      [now, json(keys.map(this.scoped))],
    );
    return new Map(
      rows.map((row) => {
        const key = row.key.slice(2);
        return [
          key,
          {
            key,
            running: row.lease_until > now,
            error: row.error ? (JSON.parse(row.error) as CachedError) : null,
          },
        ];
      }),
    );
  }

  /** Releases leases. An error with a lifetime is remembered, so it is not asked again soon. */
  async finishReads(
    outcomes: { key: string; error?: CachedError; rememberMs?: number }[],
  ): Promise<void> {
    if (outcomes.length === 0) return;
    const now = this.now();
    await this.db.batch(
      outcomes.map(({ key, error, rememberMs }) =>
        error && rememberMs
          ? {
              sql: "UPDATE live_reads SET lease_until = '', error = ?, error_until = ? WHERE key = ?",
              params: [json(error), iso(now + rememberMs), this.scoped(key)],
            }
          : { sql: "DELETE FROM live_reads WHERE key = ?", params: [this.scoped(key)] },
      ),
    );
  }

  /** Fixtures and real accounts have separate keys and separate daily limits. */
  private readonly scoped = (key: string) => `${this.fixture}:${key}`;

  // Daily limits

  /**
   * Takes up to `wanted` units of `size` from today's limit and returns how many were
   * granted. One statement does the check and the write, so parallel callers cannot
   * overshoot.
   */
  async take(name: string, wanted: number, size: number, limit: number): Promise<number> {
    if (wanted <= 0) return 0;
    const today = day(this.now());
    await this.db.batch([
      {
        sql: "INSERT INTO counters (day, name) VALUES (?, ?) ON CONFLICT DO NOTHING",
        params: [today, this.scoped(name)],
      },
    ]);
    // Numbers arrive as REAL, and this needs whole-number division.
    const grant =
      "MAX(0, MIN(CAST(?1 AS INTEGER), (CAST(?3 AS INTEGER) - used) / CAST(?2 AS INTEGER)))";
    const rows = await this.db.all<{ granted: number }>(
      `UPDATE counters SET granted = ${grant}, used = used + CAST(?2 AS INTEGER) * ${grant}
       WHERE day = ?4 AND name = ?5 RETURNING granted`,
      [wanted, size, Math.floor(limit), today, this.scoped(name)],
    );
    return rows[0]?.granted ?? 0;
  }

  /** Returns units that were certainly not used. */
  async giveBack(name: string, units: number, size: number): Promise<void> {
    if (units <= 0) return;
    await this.db.batch([
      {
        sql: "UPDATE counters SET used = MAX(0, used - ?) WHERE day = ? AND name = ?",
        params: [units * size, day(this.now()), this.scoped(name)],
      },
    ]);
  }

  // Scheduled work

  /**
   * Takes accounts that are due and hides them from other runs for `leaseMs`. Withdrawn
   * accounts come first, because their data must be deleted. Of the others only the
   * `capacity` most recently viewed qualify, so a budget that cannot cover everyone goes
   * to the charts people look at.
   */
  async claimDue(limit: number, capacity: number, leaseMs: number): Promise<string[]> {
    const now = this.now();
    const params: SqlParam[] = [iso(now + leaseMs), this.fixture, iso(now), capacity, limit];
    const rows = await this.db.all<{ id: string }>(
      `UPDATE accounts SET next_poll_at = ?1 WHERE id IN (
         SELECT id FROM (
           SELECT * FROM (
             SELECT id, next_poll_at, last_requested_at, 0 AS turn FROM accounts
             WHERE fixture = ?2 AND status <> 'active'
           )
           UNION ALL
           SELECT * FROM (
             SELECT id, next_poll_at, last_requested_at, 1 AS turn FROM accounts
             WHERE fixture = ?2 AND status = 'active'
             ORDER BY last_requested_at DESC, id LIMIT ?4
           )
         ) WHERE next_poll_at <= ?3 ORDER BY turn, last_requested_at DESC, id LIMIT ?5
       ) RETURNING id`,
      params,
    );
    return rows.map(({ id }) => id);
  }

  /** How many withdrawn accounts still need their confirming read before midnight UTC. */
  async withdrawnToday(): Promise<number> {
    const midnight = iso((Math.floor(this.now() / DAY) + 1) * DAY);
    const rows = await this.db.all<{ n: number }>(
      `SELECT COUNT(*) AS n FROM accounts
       WHERE fixture = ? AND status <> 'active' AND next_poll_at < ?`,
      [this.fixture, midnight],
    );
    return rows[0]?.n ?? 0;
  }

  async postpone(accounts: StoredAccount[]): Promise<void> {
    const now = this.now();
    await this.db.batch(
      accounts.map((account) => ({
        sql: "UPDATE accounts SET next_poll_at = ? WHERE id = ?",
        // `lastRequestedAt: 0` asks for the plain daily slot, which is tomorrow.
        params: [iso(nextPoll({ ...account, lastRequestedAt: 0 }, now)), account.id],
      })),
    );
  }

  // Test controls. Fixtures only: see dev.ts.

  /** Stores accounts exactly as given, replacing any with the same id. */
  async load(accounts: Pick<AccountHistory, "account" | "observations">[]): Promise<void> {
    this.fixturesOnly();
    for (const { account } of accounts) await this.remove(account.id, false);
    await this.saveProfiles(
      accounts.map(({ account }) => ({ ...account, observation: null })),
      true,
    );
    for (const { account, observations } of accounts) {
      await this.saveBackfill(account.id, observations);
      await this.db.batch([
        {
          sql: `UPDATE accounts SET tracking_started_at = ?, last_observed_at = ?, followers = ?
                WHERE id = ?`,
          params: [
            account.trackingStartedAt,
            account.lastObservedAt,
            observations.at(-1)?.followers ?? null,
            account.id,
          ],
        },
      ]);
    }
  }

  /** Forgets every fixture. Real accounts and their limits are not touched. */
  async clearFixtures(): Promise<void> {
    this.fixturesOnly();
    const mine = "IN (SELECT id FROM accounts WHERE fixture = 1)";
    await this.db.batch(
      [
        `DELETE FROM observations WHERE account_id ${mine}`,
        `DELETE FROM usernames WHERE account_id ${mine}`,
        "DELETE FROM accounts WHERE fixture = 1",
        "DELETE FROM live_reads WHERE key LIKE '1:%'",
        "DELETE FROM counters WHERE name LIKE '1:%'",
      ].map((sql) => ({ sql, params: [] })),
    );
  }

  private fixturesOnly(): void {
    if (!this.fixture) throw new Error("Only for fixtures");
  }

  /** Clears expired bookkeeping. Client counters hold hashed addresses, so they go soon. */
  async prune(): Promise<void> {
    const now = this.now();
    await this.db.batch([
      {
        sql: "DELETE FROM live_reads WHERE lease_until <= ?1 AND COALESCE(error_until, '') <= ?1",
        params: [iso(now)],
      },
      {
        sql: "DELETE FROM counters WHERE name LIKE '_:client:%' AND day < ?",
        params: [day(now - DAY)],
      },
      { sql: "DELETE FROM counters WHERE day < ?", params: [day(now - 90 * DAY)] },
    ]);
  }
}

const lower = (text: string) => text.toLowerCase();
const json = (value: unknown) => JSON.stringify(value);

/**
 * A new account is tracked from its first reading, which is a moment older than `now`.
 * Otherwise that reading would count as one from before tracking started.
 */
function trackingStart(first: Observation | null, now: number): number {
  const at = Date.parse(first?.at ?? "");
  return Number.isNaN(at) ? now : Math.min(at, now);
}

/** Avatars are loaded by browsers and by our image renderer: only from X's own hosts. */
function avatar(url: string | null): string | null {
  if (!url || !URL.canParse(url)) return null;
  const { protocol, hostname } = new URL(url);
  return protocol === "https:" && hostname.endsWith(".twimg.com") ? url : null;
}

function toResult(row: AccountRow): SearchResponse["results"][number] {
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    avatarUrl: row.avatar_url,
  };
}

function toAccount(row: AccountRow): StoredAccount {
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    avatarUrl: row.avatar_url,
    status: row.status,
    trackingStartedAt: row.tracking_started_at,
    lastObservedAt: row.last_observed_at,
    followers: row.followers,
    lastRequestedAt: row.last_requested_at,
    nextPollAt: row.next_poll_at,
    backfill: row.backfill,
    usernameCurrent: row.username_key !== null,
  };
}
