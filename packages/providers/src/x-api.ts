import type { AccountError, FollowerProvider, ProviderLookup } from "@follower-history/core";
import { getWithRetry, type RetryOptions } from "./http";
import { type ProviderDefinition, ProviderFailure } from "./provider";

/** The official X API v2, with an app-only bearer token. Current counts only. */
export const xApi: ProviderDefinition = {
  id: "x-api",
  fixture: false,
  batchSize: 100,
  // $0.010 per user read, deduplicated within a UTC day (checked 30 Dec 2026):
  // https://docs.x.com/x-api/getting-started/pricing
  cost: { perAccount: 10_000, oncePerDay: true, perBackfill: 0 },
  create: ({ X_BEARER_TOKEN: token }) =>
    typeof token === "string" && token !== "" ? createXApi(token) : null,
};

interface XUser {
  id: string;
  username: string;
  name: string;
  profile_image_url?: string;
  protected?: boolean;
  public_metrics?: { followers_count?: number };
}

interface XProblem {
  type?: string;
  detail?: string;
  value?: string;
  resource_id?: string;
}

const FIELDS = "id,name,username,profile_image_url,protected,public_metrics";

export function createXApi(token: string, options: RetryOptions = {}): FollowerProvider {
  const now = options.now ?? Date.now;

  async function read(path: string, param: string, keys: string[]): Promise<ProviderLookup> {
    if (keys.length === 0) return { profiles: [], errors: [] };
    const url = new URL(`https://api.x.com${path}`);
    url.searchParams.set(param, keys.join(","));
    url.searchParams.set("user.fields", FIELDS);
    const response = await getWithRetry(
      url.href,
      { authorization: `Bearer ${token}`, accept: "application/json" },
      options,
    );
    const at = new Date(now()).toISOString();
    let body: { data?: XUser[]; errors?: XProblem[] };
    try {
      body = await response.json();
    } catch {
      throw new ProviderFailure("Unreadable response", { retryable: true, unbilled: false });
    }

    const profiles = (body.data ?? []).map((user) => toProfile(user, at));
    const answered = new Set(
      profiles.flatMap((profile) => [profile.id, profile.username.toLowerCase()]),
    );
    const errors = keys
      .filter((key) => !answered.has(key.toLowerCase()))
      .map((key) => toError(key, findProblem(key, keys, body.errors ?? [])));
    return { profiles, errors };
  }

  return {
    id: "x-api",
    lookup: (usernames) => read("/2/users/by", "usernames", usernames),
    refresh: (ids) => read("/2/users", "ids", ids),
  };
}

function toProfile(user: XUser, at: string): ProviderLookup["profiles"][number] {
  const followers = user.public_metrics?.followers_count;
  return {
    id: user.id,
    username: user.username,
    displayName: user.name,
    avatarUrl: user.profile_image_url ?? null,
    status: user.protected ? "protected" : "active",
    // A missing count stays missing. It is not zero.
    observation:
      typeof followers === "number" ? { at, followers, kind: "observed", source: "x-api" } : null,
  };
}

/** Some problem types carry the account only inside `detail`, as "[name]". */
function findProblem(key: string, keys: string[], problems: XProblem[]): XProblem | undefined {
  const wanted = key.toLowerCase();
  const match = problems.find(
    ({ value, resource_id, detail }) =>
      value?.toLowerCase() === wanted ||
      resource_id?.toLowerCase() === wanted ||
      detail?.toLowerCase().includes(`[${wanted}]`),
  );
  return match ?? (keys.length === 1 && problems.length === 1 ? problems[0] : undefined);
}

function toError(username: string, problem: XProblem | undefined): AccountError {
  const type = problem?.type?.split("/").pop();
  // `not-authorized-for-resource` is also how the API has reported suspended users.
  if (type === "user-suspended" || /\bsuspended\b/i.test(problem?.detail ?? "")) {
    return { username, code: "suspended", message: "X has suspended this account." };
  }
  if (type === "resource-not-found" || type === "user-deactivated") {
    return { username, code: "not_found", message: "X has no account with this name." };
  }
  return { username, code: "provider_unavailable", message: "X did not return this account." };
}
