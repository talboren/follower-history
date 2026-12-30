import { expect, test, vi } from "vitest";
import { createXApi, ProviderFailure } from "../src";

const NOW = Date.parse("2026-12-30T12:00:00Z");
const TOKEN = "test-token-not-real";

/** Shapes follow https://api.x.com/2/openapi.json. Accounts and numbers are made up. */
function setup(...responses: (Response | Error)[]) {
  const fetch = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) => {
    const next = responses.shift();
    if (!next) throw new Error("Unexpected request");
    if (next instanceof Error) throw next;
    return next;
  });
  const sleep = vi.fn(async (_ms: number) => {});
  return { fetch, sleep, api: createXApi(TOKEN, { fetch, sleep, now: () => NOW }) };
}

const user = (over = {}) => ({
  id: "9007199254740993",
  username: "Example",
  name: "Example Person",
  profile_image_url: "https://pbs.twimg.com/a.jpg",
  protected: false,
  public_metrics: { followers_count: 1234 },
  ...over,
});

const problem = (type: string, over = {}) => ({
  type: `https://api.x.com/2/problems/${type}`,
  title: "Problem",
  detail: "Problem",
  ...over,
});

const failure = (promise: Promise<unknown>) =>
  promise.then(
    () => expect.unreachable(),
    (error: ProviderFailure) => {
      expect(error).toBeInstanceOf(ProviderFailure);
      return error;
    },
  );

test("reads profiles by username with one request", async () => {
  const { api, fetch } = setup(Response.json({ data: [user()] }));
  expect(await api.lookup(["example"])).toEqual({
    profiles: [
      {
        id: "9007199254740993",
        username: "Example",
        displayName: "Example Person",
        avatarUrl: "https://pbs.twimg.com/a.jpg",
        status: "active",
        observation: {
          at: "2026-12-30T12:00:00.000Z",
          followers: 1234,
          kind: "observed",
          source: "x-api",
        },
      },
    ],
    errors: [],
  });
  const [url, init] = fetch.mock.calls[0] as [string, RequestInit];
  expect(new URL(url).searchParams.get("usernames")).toBe("example");
  expect(init.headers).toMatchObject({ authorization: `Bearer ${TOKEN}` });
});

test("refreshes by immutable id", async () => {
  const { api, fetch } = setup(Response.json({ data: [user({ username: "renamed" })] }));
  const result = await api.refresh?.(["9007199254740993"]);
  expect(result?.profiles[0]?.username).toBe("renamed");
  expect(result?.errors).toEqual([]);
  expect(new URL(fetch.mock.calls[0]?.[0] as string).pathname).toBe("/2/users");
});

test("reports each account that could not be read", async () => {
  const { api } = setup(
    Response.json({
      data: [user({ protected: true })],
      errors: [
        problem("resource-not-found", { value: "gone", resource_type: "user" }),
        problem("user-suspended", { detail: "User has been suspended: [Banned]." }),
        problem("user-deactivated", { detail: "Deactivated: [left]." }),
      ],
    }),
  );
  const result = await api.lookup(["example", "gone", "banned", "left", "silent"]);
  expect(result.profiles[0]?.status).toBe("protected");
  expect(result.errors.map(({ username, code }) => [username, code])).toEqual([
    ["gone", "not_found"],
    ["banned", "suspended"],
    ["left", "not_found"],
    ["silent", "provider_unavailable"],
  ]);
});

test("a missing count is not reported as zero", async () => {
  const { api } = setup(Response.json({ data: [user({ public_metrics: undefined })] }));
  expect((await api.lookup(["example"])).profiles[0]?.observation).toBeNull();
});

test("retries server errors with growing delays", async () => {
  const { api, sleep } = setup(
    new Response("", { status: 503 }),
    new Response("", { status: 500 }),
    Response.json({ data: [user()] }),
  );
  expect((await api.lookup(["example"])).profiles).toHaveLength(1);
  const [first, second] = sleep.mock.calls.map(([ms]) => ms) as [number, number];
  expect(first).toBeGreaterThanOrEqual(250);
  expect(second).toBeGreaterThanOrEqual(500);
});

test("leaves a long rate limit to the caller", async () => {
  const reset = String(NOW / 1000 + 600);
  const { api, fetch } = setup(
    new Response("", { status: 429, headers: { "x-rate-limit-reset": reset } }),
  );
  const error = await failure(api.lookup(["example"]));
  expect(error.options).toEqual({ retryable: true, unbilled: true, retryAfterSeconds: 600 });
  expect(fetch).toHaveBeenCalledTimes(1);
});

test.each([401, 402, 403])("does not retry HTTP %i", async (status) => {
  const { api, fetch } = setup(new Response("", { status }));
  const error = await failure(api.lookup(["example"]));
  expect(error.options).toEqual({ retryable: false, unbilled: true });
  expect(fetch).toHaveBeenCalledTimes(1);
});

test("a request with no answer may have been billed, and never leaks the token", async () => {
  const lost = new Error(`socket closed for ${TOKEN}`);
  const { api } = setup(lost, lost, new Response("", { status: 500 }));
  const error = await failure(api.lookup(["example"]));
  expect(error.options.unbilled).toBe(false);
  expect(`${error.stack} ${JSON.stringify(error)}`).not.toContain(TOKEN);
});
