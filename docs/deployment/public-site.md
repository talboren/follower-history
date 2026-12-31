# Deploying the public site

<https://follower-history.com> is one Worker and one D1 database on Cloudflare's free
plan. It shows real counts only, search engines may list it, and embeds are off. To run
your own copy, read [Self-hosting](self-hosting.md) instead.

Both are called `follower-history-preview`, because the site began as the preview. Its
history and its X credential are there, and Cloudflare never shows a secret again, so
they stayed. Three addresses redirect to the site: `www.follower-history.com`, its first
address `followerhistory.tal.bo`, and the preview's `workers.dev` one. Keep the last two:
links to them have been shared.

The Worker answers `follower-history.com` and `www` through routes, in front of the DNS
records the domain came with. Don't delete those records or turn off their proxy: the
site would go down.

Run everything from a clean checkout of `main`, in the repository root.

```sh
git status --short          # must print nothing
pnpm install --frozen-lockfile
alias wr='pnpm --filter ./apps/worker exec wrangler'
```

## Deploy

```sh
env -u CLOUDFLARE_API_TOKEN pnpm --filter ./apps/worker live:check
```

This changes nothing. The bindings must be exactly `DB`, `IMAGES`, `API_LIMITER` and
`ASSETS`. The warning that `queues` "exists at the top level, but not on" the environment
is expected. Then, with `CLOUDFLARE_API_TOKEN` set:

```sh
wr d1 time-travel info DB --env live           # note the bookmark: it restores the data
wr d1 migrations apply DB --env live --remote  # only if apps/worker/migrations has a new file
pnpm --filter ./apps/worker live:deploy
pnpm --filter ./apps/worker check-site https://follower-history.com --data real --index
```

The check asks for two accounts that are already stored. It can cost two paid reads.

## Paid reads

`DAILY_BUDGET_USD` is $1.60, which is 160 reads a day and at most $49.60 a month. The
approved budget is $50. A second deployment with the X credential would have a limit of
its own, so lower this one first.

## Secrets

| Name | Does |
| --- | --- |
| `X_BEARER_TOKEN` | Real counts. Without it the site shows stored counts only, never sample data |
| `ADMIN_TOKEN` | Allows removing an account on request |

Never put one in a file here.

## Removing an account

Within 24 hours of a request. Nobody keeps the `ADMIN_TOKEN`: set a new one each time,
which also ends the old one.

```sh
ADMIN_TOKEN=$(openssl rand -hex 32)
printf %s "$ADMIN_TOKEN" | wr secret put ADMIN_TOKEN --env live
curl -X DELETE -H "Authorization: Bearer $ADMIN_TOKEN" \
  https://follower-history.com/api/accounts/<X user id>
unset ADMIN_TOKEN
```

The X user id is `accounts[0].account.id` in `/api/history?accounts=<username>`. Removal
cannot be undone from the site, and the account is not tracked again.

## Rolling back

| To | Run |
| --- | --- |
| Return to the previous version | `wr rollback --env live`. The data stays |
| Hide the site from search engines | Add `"NOINDEX": "true"` to its `vars` and deploy |
| Stop all paid reads | `wr secret delete X_BEARER_TOKEN --env live` |
| Undo a change to the data | `wr d1 time-travel restore DB --env live --timestamp=<time>`, up to 7 days back |

- Cloudflare refuses to roll back past a change to `migrations` in `wrangler.jsonc`.
  Deploy the older code again.
- **Never run `wr delete` or `wr d1 delete` here.** X does not sell past counts, so a
  deleted history is gone for good.
- The free plan allows 10 ms of CPU a request. In the Worker's metrics, "Exceeded CPU
  time limit" should stay at zero.
