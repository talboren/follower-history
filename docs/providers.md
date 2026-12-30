# Writing a provider

A provider is where follower counts come from. Adding one takes a file and one line.

Use only sources that allow it. We do not accept scrapers or resellers of scraped data:
X's terms forbid both.

## 1. The file

`packages/providers/src/my-source.ts`:

```ts
import type { FollowerProvider } from "@follower-history/core";
import { getWithRetry } from "./http";
import type { ProviderDefinition } from "./provider";

export const mySource: ProviderDefinition = {
  id: "my-source", // stored with every count, so never change it
  fixture: false,
  batchSize: 50, // most accounts in one call
  // Millionths of a US dollar. Charged to the daily budget before each call.
  cost: { perAccount: 5_000, oncePerDay: false, perBackfill: 0 },
  // Null without its credential, and then the next provider is tried.
  create: ({ MY_SOURCE_KEY: key }) =>
    typeof key === "string" && key !== "" ? createMySource(key) : null,
};

function createMySource(key: string): FollowerProvider {
  return {
    id: mySource.id,
    async lookup(usernames) {
      const url = `https://api.example.com/users?names=${usernames.map(encodeURIComponent)}`;
      const response = await getWithRetry(url, { authorization: `Bearer ${key}` });
      const users = (await response.json()) as { id: string; name: string; followers: number }[];
      const at = new Date().toISOString();
      const found = new Set(users.map(({ name }) => name.toLowerCase()));
      return {
        profiles: users.map((user) => ({
          id: user.id, // X's own numeric id, never the username
          username: user.name,
          displayName: user.name,
          avatarUrl: null,
          status: "active",
          observation: { at, followers: user.followers, kind: "observed", source: mySource.id },
        })),
        errors: usernames
          .filter((name) => !found.has(name.toLowerCase()))
          .map((username) => ({ username, code: "not_found", message: "No such account." })),
      };
    },
  };
}
```

Two more methods:

- `refresh(ids)` reads again by id, so that renames are followed. The type calls it
  optional, but without it each account is read only once and its line never grows.
- `backfill(account)`, optional, returns counts from before tracking began.

The types are in [`contract.ts`](../packages/core/src/contract.ts) and
[`provider.ts`](../packages/providers/src/provider.ts).

## 2. The line

Add it to `PROVIDERS` in `packages/providers/src/index.ts`. The first provider with its
credential present is used, unless `DATA_PROVIDER` names one. Describe the credential in
`.env.example`.

## Rules

- **Never guess.** A number the source worked out is `kind: "estimated"`. `at` is when the
  count was true, not when you fetched it.
- **Answer for every account asked for,** in `profiles` or in `errors`. Say `not_found`,
  `suspended` or `protected` only when the source says so: these remove the account's data.
- **Throw `ProviderFailure`** when the whole call fails. `getWithRetry` does this, with a
  timeout and retries. Set `unbilled` only if you know that nothing was charged.
- **Keep credentials out of errors and logs,** including those inside a URL.
- **Test with canned responses.** `packages/providers/test/x-api.test.ts` is a good model.
  No test may reach the network, and no real account data belongs in the repository.
