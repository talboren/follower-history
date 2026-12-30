# Self-hosting

You need a Cloudflare account, Node 24 and pnpm. The free plan is enough to start.

> **Read X's terms first.** They do not clearly allow storing and showing past counts, and
> they may not allow others to run an app like this with their own key. We have not had an
> answer from X. [What we found](../research/historical-data.md#what-xs-terms-allow) is a
> product reading, not legal advice. Without a key you get sample data.

## Set up

```sh
git clone https://github.com/talboren/follower-history && cd follower-history
pnpm install
alias wr='pnpm --filter ./apps/worker exec wrangler'
wr login
wr d1 create follower-history
wr queues create follower-history-jobs
```

Add the `database_id` that the second-last command prints to the first `d1_databases` in
`apps/worker/wrangler.jsonc`. Then:

```sh
wr d1 migrations apply DB --env="" --remote
pnpm --filter ./apps/worker deploy:production
pnpm --filter ./apps/worker check-site https://<your address> --index
```

To use your own domain, add
[`routes`](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/)
to `wrangler.jsonc`.

No D1? `wr deploy --env durable-object` keeps everything in a SQLite-backed Durable
Object instead. Run `pnpm build` first.

## Real counts

```sh
wr secret put X_BEARER_TOKEN --env=""
```

X charges $0.010 for each account read, at most once per account per UTC day (checked 30
December 2026). `DAILY_BUDGET_USD` is a hard limit. The default, 1, is 100 reads a day, or
about $30 a month if it is all used. **Also set a spending limit in X's console.**

| Variable | Default | Does |
| --- | --- | --- |
| `DAILY_BUDGET_USD` | `1` | Most to spend on reads in one UTC day. Missing or mistyped means 0 |
| `CLIENT_DAILY_READS` | `20` | New accounts one visitor can look up in a day |
| `DATA_PROVIDER` | not set | `x-api` means stored counts only, never sample data, if the credential goes missing. Use it in production |
| `NOINDEX` | not set | `true` hides the site from search engines |
| `ADMIN_TOKEN` (secret) | not set | Allows removing an account on request |

## What you take on

- **History starts when you do.** X does not offer past counts.
- **Removals.** Delete an account when its owner or X asks, within 24 hours:

  ```sh
  curl -X DELETE -H "Authorization: Bearer $ADMIN_TOKEN" https://<your address>/api/accounts/<X user id>
  ```

  The footer's "Remove an account" link emails this project's maintainer, who cannot
  remove anything from your copy. Put your own address in `apps/web/src/app.tsx`.
- **If X ends your access,** you have to delete everything that came from its API.
- The full list is in [X data rules](../architecture.md#x-data-rules).

## Updating

```sh
git pull && pnpm install
wr d1 migrations apply DB --env="" --remote
pnpm --filter ./apps/worker deploy:production
```

`wr rollback --env=""` returns to the version before. It leaves the data as it is.
