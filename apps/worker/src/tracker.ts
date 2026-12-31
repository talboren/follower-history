import {
  type AccountError,
  type AccountHistory,
  type HistoryResponse,
  MAX_ACCOUNTS,
  type ProviderLookup,
  parseUsernames,
} from "@follower-history/core";
import { type ActiveProvider, ProviderFailure } from "@follower-history/providers";
import type { CachedError, Store, StoredAccount, WithdrawnStatus } from "./store";

const SECOND = 1000;
const HOUR = 3600 * SECOND;
const DAY = 24 * HOUR;

/** Longer than a provider call with all its retries. */
const LEASE_MS = 45 * SECOND;
const WAIT_MS = 10 * SECOND;
const REMEMBER_MISSING_MS = 6 * HOUR;
const REMEMBER_FAILURE_MS = 30 * SECOND;

export type Job = { type: "refresh"; ids: string[] } | { type: "backfill"; id: string };

export interface TrackerOptions {
  store: Store;
  active: ActiveProvider;
  /** Millionths of a US dollar. Nothing is ever spent beyond this in one UTC day. */
  dailyBudget: number;
  /** Live reads one client may cause per UTC day. Unbilled failures do not count. */
  clientDailyReads: number;
  enqueue: (jobs: Job[]) => Promise<void>;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  log?: (event: string, details: Record<string, unknown>) => void;
}

const ERRORS = {
  invalid_username: "This is not a valid X username.",
  too_many_accounts: `A chart holds up to ${MAX_ACCOUNTS} accounts.`,
  not_found: "There is no X account with this name.",
  suspended: "X has suspended this account.",
  protected: "This account is protected.",
  unavailable: "This account isn't available here.",
  rate_limited: "You have looked up many new accounts today. Try again tomorrow.",
  provider_unavailable: "X cannot be reached right now. Try again shortly.",
  budget_exhausted: "No more live counts today. New counts resume tomorrow (UTC).",
} satisfies Record<AccountError["code"], string>;

const cached = (code: AccountError["code"]): CachedError => ({ code, message: ERRORS[code] });

export class Tracker {
  private readonly store: Store;
  private readonly now: () => number;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly log: NonNullable<TrackerOptions["log"]>;
  /**
   * The daily budget in two fixed parts, so visitors cannot starve scheduled reads and
   * scheduled reads cannot starve visitors. Together they never exceed the whole.
   */
  private readonly budgets: Record<"visitors" | "scheduled", number>;

  constructor(private readonly options: TrackerOptions) {
    this.store = options.store;
    this.now = options.now ?? Date.now;
    this.sleep = options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
    this.log = options.log ?? (() => {});
    const unit = Math.max(1, options.active.definition.cost.perAccount);
    const visitors = Math.ceil(options.dailyBudget / 2 / unit) * unit;
    this.budgets = {
      visitors: Math.min(visitors, options.dailyBudget),
      scheduled: Math.max(0, options.dailyBudget - visitors),
    };
  }

  // Requests

  async history(requested: string[], client: string): Promise<HistoryResponse> {
    const { names, errors } = parseNames(requested);
    const report = (name: string, error: CachedError) => errors.push({ username: name, ...error });

    const before = await this.store.byUsername(names);
    const unknown = names.filter((name) => !before.has(name.toLowerCase()));
    const stale = [...before.values()].filter(
      ({ status, lastObservedAt }) =>
        status === "active" &&
        lastObservedAt !== null &&
        Date.parse(lastObservedAt) < this.now() - DAY,
    );

    const [unread, unrefreshed] = await Promise.all([
      this.readLive("lookup", unknown.map(lower), client),
      this.readLive(
        "refresh",
        stale.map(({ id }) => id),
        client,
      ),
    ]);

    const changed = unknown.length > 0 || stale.length > 0;
    let found = changed ? await this.store.byUsername(names) : before;
    const errorFor = (key: string) => unread.get(key) ?? unrefreshed.get(before.get(key)?.id ?? "");

    // A refresh may have just shown that an account gave up this name. Ask who has it now.
    const vacated = names.map(lower).filter((key) => !found.has(key) && !errorFor(key));
    if (vacated.length > 0) {
      for (const [key, error] of await this.readLive("lookup", vacated, client)) {
        unread.set(key, error);
      }
      found = await this.store.byUsername(names);
    }

    // A link made before a rename leads to the renamed account, but only when X says that
    // nobody has the name now. If it has an owner we cannot show, or we could not ask,
    // another person's chart would be the wrong answer.
    const former = await this.store.byFormerUsername(
      names.map(lower).filter((key) => !found.has(key) && errorFor(key)?.code === "not_found"),
    );

    const matches = new Map<string, { account: StoredAccount; requestedAs: string[] }>();
    for (const name of names) {
      const key = name.toLowerCase();
      const account = found.get(key) ?? former.get(key);
      const error = errorFor(key);
      if (!account) {
        report(name, error ?? cached("provider_unavailable"));
      } else if (account.status !== "active") {
        report(name, cached(account.status));
      } else {
        // Finding the account under its new name answers "no such name".
        if (error && !former.has(key)) report(name, error);
        const match = matches.get(account.id);
        if (match) match.requestedAs.push(name);
        else matches.set(account.id, { account, requestedAs: [name] });
      }
    }

    const accounts = [...matches.values()];
    const { definition, provider } = this.options.active;
    if (definition.fixture) {
      for (const { account } of accounts) {
        if (account.backfill !== "pending") continue;
        await this.backfill(account.id);
        account.backfill = "done";
      }
    }
    const [observations] = await Promise.all([
      this.store.observations(accounts.map(({ account }) => account.id)),
      this.store.touch(accounts.map(({ account }) => account)),
    ]);

    return {
      accounts: accounts.map(
        ({ account, requestedAs }): AccountHistory => ({
          account: {
            id: account.id,
            username: account.username,
            displayName: account.displayName,
            avatarUrl: account.avatarUrl,
            status: account.status,
            trackingStartedAt: account.trackingStartedAt,
            lastObservedAt: account.lastObservedAt,
          },
          requestedAs,
          observations: observations.get(account.id) ?? [],
          backfill: provider?.backfill ? account.backfill : "unsupported",
        }),
      ),
      errors,
      fixture: definition.fixture,
      generatedAt: new Date(this.now()).toISOString(),
    };
  }

  /**
   * Which of these have two stored counts, for the examples on the homepage. Never reads
   * from X. It does count as viewing them, as opening their chart does: the homepage is
   * what keeps its examples among the accounts that scheduled reads put first.
   */
  async ready(requested: string[]): Promise<string[]> {
    const { names } = parseNames(requested);
    const stored = await this.store.byUsername(names);
    const active = [...stored.values()].filter(({ status }) => status === "active");
    const [ready] = await Promise.all([
      this.store.withTwoCounts(active.map(({ id }) => id)),
      this.store.touch(active),
    ]);
    return names.filter((name) => ready.has(stored.get(name.toLowerCase())?.id ?? ""));
  }

  /**
   * Reads accounts now, on behalf of a visitor. Each key is read by one request at a
   * time, and passes the client's limit and the budget. Returns why keys failed.
   */
  private async readLive(
    method: "lookup" | "refresh",
    keys: string[],
    client: string,
  ): Promise<Map<string, CachedError>> {
    const failed = new Map<string, CachedError>();
    if (keys.length === 0) return failed;
    const lock = (key: string) => (method === "refresh" ? `id:${key}` : key);
    const claimed = await this.store.claimReads(keys.map(lock), LEASE_MS);
    let mine = keys.filter((key) => claimed.has(lock(key)));
    const others = keys.filter((key) => !claimed.has(lock(key)));

    const release = async (dropped: string[], error: CachedError) => {
      for (const key of dropped) failed.set(key, error);
      await this.store.finishReads(dropped.map((key) => ({ key: lock(key) })));
    };

    const counter = `client:${client}`;
    const allowed = await this.store.take(counter, mine.length, 1, this.options.clientDailyReads);
    await release(mine.slice(allowed), cached("rate_limited"));
    mine = mine.slice(0, allowed);

    const affordable = await this.charge("visitors", mine.length);
    await this.store.giveBack(counter, mine.length - affordable, 1);
    await release(mine.slice(affordable), cached("budget_exhausted"));
    mine = mine.slice(0, affordable);

    if (mine.length > 0) {
      let outcomes: Map<string, CachedError>;
      let rememberFailureMs = REMEMBER_FAILURE_MS;
      try {
        outcomes = await this.readAndSave(method, mine, "visitors", mine.length, true);
      } catch (error) {
        if (!(error instanceof ProviderFailure)) {
          await release(mine, cached("provider_unavailable"));
          throw error;
        }
        // An outage is not the visitor's doing, so trying again later must stay possible.
        if (error.options.unbilled) await this.store.giveBack(counter, mine.length, 1);
        const wait = (error.options.retryAfterSeconds ?? 0) * SECOND;
        rememberFailureMs = Math.min(Math.max(wait, REMEMBER_FAILURE_MS), HOUR / 4);
        outcomes = new Map(mine.map((key) => [key, cached("provider_unavailable")]));
      }
      await this.store.finishReads(
        mine.map((key) => {
          const error = outcomes.get(key);
          if (!error) return { key: lock(key) };
          failed.set(key, error);
          const rememberMs =
            error.code === "provider_unavailable" ? rememberFailureMs : REMEMBER_MISSING_MS;
          return { key: lock(key), error, rememberMs };
        }),
      );
    }

    // Stored data can be shown at once; only an unknown account is worth waiting for.
    const waitMs = method === "lookup" ? WAIT_MS : 0;
    for (const [key, error] of await this.waitFor(others.map(lock), waitMs)) {
      failed.set(method === "refresh" ? key.slice(3) : key, error);
    }
    return failed;
  }

  /** Waits for reads that other requests started, and returns those that failed. */
  private async waitFor(keys: string[], waitMs: number): Promise<Map<string, CachedError>> {
    const failed = new Map<string, CachedError>();
    if (keys.length === 0) return failed;
    let delay = 100;
    for (let waited = 0; ; waited += delay, delay = Math.min(delay * 2, SECOND)) {
      const reads = await this.store.liveReads(keys);
      const running = [...reads.values()].filter((read) => read.running);
      if (running.length === 0 || waited >= waitMs) {
        for (const { key, error } of reads.values()) if (error) failed.set(key, error);
        if (waitMs > 0) {
          for (const { key } of running) failed.set(key, cached("provider_unavailable"));
        }
        return failed;
      }
      await this.sleep(delay);
    }
  }

  // Live reads. The only place that calls a provider's `lookup` and `refresh`.

  /** `reserved` accounts' worth of the budget is left for other reads. */
  private async charge(
    budget: "visitors" | "scheduled",
    accounts: number,
    reserved = 0,
  ): Promise<number> {
    const { perAccount } = this.options.active.definition.cost;
    if (perAccount === 0) return accounts;
    const limit = this.budgets[budget] - reserved * perAccount;
    return this.store.take(`budget:${budget}`, accounts, perAccount, Math.max(0, limit));
  }

  /**
   * Reads accounts that have been charged for, stores what came back, and returns the
   * reason for each key that gave no count.
   */
  private async readAndSave(
    method: "lookup" | "refresh",
    keys: string[],
    budget: "visitors" | "scheduled",
    charged: number,
    requested: boolean,
  ): Promise<Map<string, CachedError>> {
    const { definition, provider } = this.options.active;
    let result: ProviderLookup;
    try {
      const read = provider?.[method];
      if (!provider || !read) {
        throw new ProviderFailure("Not available", { retryable: false, unbilled: true });
      }
      result = await read.call(provider, keys);
    } catch (error) {
      const failure =
        error instanceof ProviderFailure
          ? error
          : new ProviderFailure("Unexpected error", { retryable: true, unbilled: false });
      if (failure.options.unbilled) {
        await this.store.giveBack(`budget:${budget}`, charged, definition.cost.perAccount);
      }
      this.log("provider_failed", {
        provider: definition.id,
        method,
        accounts: keys.length,
        reason: failure.message,
      });
      throw failure;
    }

    const outcomes = new Map<string, CachedError>();
    const withdrawn: [id: string, status: WithdrawnStatus][] = [];
    const active: ProviderLookup["profiles"] = [];
    // A refresh names accounts by id even in its errors.
    const failedIds = method === "refresh" ? result.errors.map(({ username }) => username) : [];
    const blocked = await this.store.removed([
      ...result.profiles.map(({ id }) => id),
      ...failedIds,
    ]);
    for (const profile of result.profiles) {
      const key = method === "refresh" ? profile.id : profile.username.toLowerCase();
      if (blocked.has(profile.id)) {
        outcomes.set(key, cached("unavailable"));
      } else if (profile.status === "active") {
        active.push(profile);
      } else {
        withdrawn.push([profile.id, profile.status]);
        outcomes.set(key, cached(profile.status));
      }
    }
    for (const { username, code } of result.errors) {
      if (method === "refresh" && blocked.has(username)) {
        outcomes.set(username, cached("unavailable"));
        continue;
      }
      outcomes.set(username.toLowerCase(), cached(code));
      if (method === "refresh" && (code === "suspended" || code === "not_found")) {
        withdrawn.push([username, code]);
      }
    }
    await this.store.saveProfiles(active, requested);
    for (const [id, status] of withdrawn) await this.store.withdraw(id, status);

    if (method === "lookup" && provider?.backfill && !definition.fixture) {
      const stored = await this.store.byId(active.map(({ id }) => id));
      await this.options.enqueue(
        [...stored.values()]
          .filter(({ backfill }) => backfill === "pending")
          .map(({ id }) => ({ type: "backfill", id })),
      );
    }
    return outcomes;
  }

  // Scheduled work

  /** Cron: queue the accounts that are due. */
  async schedule(): Promise<void> {
    const { definition, provider } = this.options.active;
    await this.store.prune();
    if (!provider) return;
    const { perAccount } = definition.cost;
    const capacity = perAccount === 0 ? 1_000_000 : Math.floor(this.budgets.scheduled / perAccount);
    const due = await this.store.claimDue(1000, capacity, HOUR);
    const jobs: Job[] = [];
    for (let i = 0; i < due.length; i += definition.batchSize) {
      jobs.push({ type: "refresh", ids: due.slice(i, i + definition.batchSize) });
    }
    if (jobs.length > 0) await this.options.enqueue(jobs);
  }

  /** Queue. Throws a retryable `ProviderFailure` when the job should run again later. */
  async run(job: Job): Promise<void> {
    if (job.type === "backfill") return this.backfill(job.id);

    const stored = await this.store.byId(job.ids);
    const accounts = job.ids.flatMap((id) => stored.get(id) ?? []);
    const { oncePerDay } = this.options.active.definition.cost;
    const today = new Date(this.now()).toISOString().slice(0, 10);
    const free = accounts.filter(
      ({ lastObservedAt }) => oncePerDay && lastObservedAt?.startsWith(today),
    );
    const paid = accounts.filter((account) => !free.includes(account));
    // Withdrawn accounts first. Ordinary reads leave room for those still due today, so
    // that a busy day cannot put off the read that leads to deletion.
    const withdrawn = paid.filter(({ status }) => status !== "active");
    const ordinary = paid.filter(({ status }) => status === "active");
    const confirming = await this.charge("scheduled", withdrawn.length);
    const waiting = Math.max(0, (await this.store.withdrawnToday()) - confirming);
    const reading = await this.charge("scheduled", ordinary.length, waiting);
    const postponed = [...withdrawn.slice(confirming), ...ordinary.slice(reading)];
    if (postponed.length > 0) {
      await this.store.postpone(postponed);
      this.log("budget_exhausted", { postponed: postponed.length });
    }
    const affordable = [...withdrawn.slice(0, confirming), ...ordinary.slice(0, reading)];
    const ids = [...free, ...affordable].map(({ id }) => id);
    if (ids.length > 0) {
      const failed = await this.readAndSave("refresh", ids, "scheduled", affordable.length, false);
      // No clear answer for these. Without this they would be charged again every hour.
      const unclear = accounts.filter(({ id }) => failed.get(id)?.code === "provider_unavailable");
      await this.store.postpone(unclear);
    }

    if (this.options.active.provider?.backfill) {
      const unfinished = accounts.filter(({ backfill }) => backfill !== "done");
      await this.options.enqueue(unfinished.map(({ id }) => ({ type: "backfill", id })));
    }
  }

  private async backfill(id: string): Promise<void> {
    const { definition, provider } = this.options.active;
    const account = (await this.store.byId([id])).get(id);
    if (!account || account.backfill === "done" || account.status !== "active") return;
    if (!provider?.backfill) return;
    const { perBackfill } = definition.cost;
    if (perBackfill > 0) {
      const granted = await this.store.take(
        "budget:scheduled",
        1,
        perBackfill,
        this.budgets.scheduled,
      );
      if (granted === 0) return this.store.backfillUnavailable(id);
    }
    try {
      await this.store.saveBackfill(id, await provider.backfill(account));
    } catch (error) {
      await this.store.backfillUnavailable(id);
      throw error;
    }
  }

  /** Removal at the request of the account's owner or X. The account is not tracked again. */
  async remove(id: string): Promise<void> {
    await this.store.remove(id, true);
  }
}

const lower = (text: string) => text.toLowerCase();

function parseNames(requested: string[]): { names: string[]; errors: AccountError[] } {
  const { usernames, invalid } = parseUsernames(requested.join(","));
  const refuse = (code: AccountError["code"]) => (username: string) => ({
    username,
    ...cached(code),
  });
  return {
    names: usernames.slice(0, MAX_ACCOUNTS),
    errors: [
      ...[...new Set(invalid)].map(refuse("invalid_username")),
      ...usernames.slice(MAX_ACCOUNTS).map(refuse("too_many_accounts")),
    ],
  };
}
