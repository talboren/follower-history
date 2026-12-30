# Deploying the preview

One Worker, `follower-history-preview`, on a `workers.dev` address and Cloudflare's free
plan. It is hidden from search engines, and embeds are off. Without an X credential it
shows sample data and says so.

Run everything from a clean checkout of the commit to deploy, in the repository root.

```sh
git status --short          # must print nothing
pnpm install --frozen-lockfile
alias wr='pnpm --filter ./apps/worker exec wrangler'
```

## 1. Dry run, without credentials

```sh
env -u CLOUDFLARE_API_TOKEN pnpm --filter ./apps/worker preview:check
```

It should end with `--dry-run: exiting now.` twice, once for each kind of storage. The
warnings that `queues` and `d1_databases` "exist at the top level, but not on" an
environment are expected: leaving them out is deliberate.

The bindings must be exactly `DB`, `IMAGES`, `API_LIMITER` and `ASSETS`. With the
fallback, `STORE` replaces `DB`.

## 2. Look before creating anything

From here on, `CLOUDFLARE_API_TOKEN` must be set. If the token can reach several
accounts, set `CLOUDFLARE_ACCOUNT_ID` too.

```sh
wr whoami                                                # the right account?
wr deployments list --name follower-history-preview      # should fail: no such Worker
wr d1 list                                               # should not list follower-history-preview
```

- If the Worker or database already exists, stop and find out what it is.
- If `d1 list` is refused, the token does not allow D1. Skip to [Without D1](#without-d1).
- The free plan allows 5 cron triggers per account, and this uses one.
- If the account is on Workers Paid, usage counts towards its bill.

## 3. Create the database

```sh
wr d1 create follower-history-preview
```

Answer no if it offers to change the configuration. Copy the id it prints into
`apps/worker/wrangler.jsonc`, in `env.preview`:

```jsonc
"d1_databases": [
  { "binding": "DB", "database_name": "follower-history-preview", "database_id": "<id>" }
],
```

The id is not a secret. Commit it by pull request afterwards, so the next deployment uses
the same database.

```sh
wr d1 migrations apply DB --env preview --remote
```

When updating a site that has accounts, run it for each new file in
`apps/worker/migrations`. `0002_tracking_started.sql` only repairs data, so run it right
after step 4: accounts that the old version adds after the repair would be missed.

## 4. Deploy

```sh
pnpm --filter ./apps/worker preview:deploy
```

This builds the web app, then uploads both. It prints the address.

## 5. Check it

```sh
pnpm --filter ./apps/worker check-site https://follower-history-preview.<subdomain>.workers.dev
```

It checks both first accounts on one chart, stored counts, link previews, that the words
are in the image, `noindex` on every response, and that embeds and test controls are off.

By hand:

- Open `/talboren,shaharglazner?range=90d&mode=growth` on a phone. It should be the same
  chart, labelled "Sample data".
- Post the link in an X draft, without publishing it, and look at the preview image.
- In the dashboard, open the Worker's metrics. **"Exceeded CPU time limit" should stay at
  zero.** The free plan allows 10 ms a request. Images are drawn in a Durable Object,
  which allows 30 seconds, but large charts and the cron job run in the Worker, and their
  time on Cloudflare has not been measured.

## Without D1

The same Worker with its data in a SQLite-backed Durable Object. There is nothing to
create or migrate.

```sh
pnpm --filter ./apps/worker preview:deploy-durable-object
```

Then step 5. Moving to D1 later starts with an empty history.

## Secrets

None is needed for sample data. Wrangler asks for the value, so it stays out of the shell
history. Never put one in a file here.

| Name | Does |
| --- | --- |
| `X_BEARER_TOKEN` | Switches to real counts at once, up to 160 paid reads a day. **Not before the budget is approved.** Set a spending limit in X's console as well |
| `ADMIN_TOKEN` | Allows removing an account on request. A long random value |

```sh
wr secret put ADMIN_TOKEN --env preview
```

Real and sample accounts are stored apart, so no sample count can turn up in a real
history. After adding the X credential, run the check with `--data real`; it can cost two
paid reads. To go back to sample data, delete the secret.

## Rolling back

| To | Run |
| --- | --- |
| Return to the previous version | `wr rollback --env preview`. The data stays |
| Stop all paid reads | `wr secret delete X_BEARER_TOKEN --env preview` |
| Take the site down | `wr delete --env preview`. This also deletes its images and, without D1, all its counts |
| Delete the counts too | `wr d1 delete follower-history-preview`, after the Worker |

- Cloudflare refuses to roll back past a change to `migrations` in `wrangler.jsonc`, or to
  before the first deployment. Deploy the older code again, or take the site down.
- The free plan can restore D1 to any minute of the last 7 days:
  `wr d1 time-travel restore follower-history-preview --timestamp=<time>`.
- The deployed names are `follower-history-preview` and nothing else. No command here
  should ever name another Worker or database.
