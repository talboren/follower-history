<h1 align="center">Follower History</h1>

<p align="center">Star History, but for X followers.<br>
See how accounts grow, compare up to ten, and share the chart with a link.</p>

<p align="center"><a href="https://followerhistory.tal.bo"><b>followerhistory.tal.bo</b></a></p>

<p align="center">
<a href="https://github.com/talboren/follower-history/actions/workflows/ci.yml"><img src="https://github.com/talboren/follower-history/actions/workflows/ci.yml/badge.svg" alt="CI status"></a>
<a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
</p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/chart-dark.png">
  <img src="docs/images/chart-light.png" alt="A line chart comparing two sample accounts, with the exact counts for one day">
</picture>

<sub>Sample data: the accounts and numbers in these pictures are invented.</sub>

- **No signup.** Type `talboren`, `@talboren` or a profile link.
- **The address is the chart.** `/talboren,shaharglazner?range=90d&mode=growth` opens the
  same accounts, range and mode for everyone.
- **Five ways to compare.** Totals, net growth, percentage, daily change, or all lines from
  day zero.
- **Links that show the chart.** Every address has its own preview image.
- **Take it with you.** PNG, SVG and CSV.
- **Honest numbers.** Gaps stay gaps, estimates are marked, and nothing is made up.

<img src="docs/images/social.png" width="600" alt="The preview image of a shared link: two sample accounts, their lines and the date of the last reading">

> X does not offer past counts, so a history starts on the day an account is first looked
> up.

## Run it

You need Node 24 and pnpm (`corepack enable`). No account, key or configuration.

```sh
git clone https://github.com/talboren/follower-history && cd follower-history
pnpm install
pnpm dev
```

Open <http://localhost:8787>. Every username works, with invented counts marked "Sample
data". <http://localhost:5173> is the same page with instant reload, for working on the
interface.

## How it works

```mermaid
flowchart LR
  B[Browser] --> W
  X[Link previews] --> W
  subgraph Cloudflare
    W[Worker<br>page, API, images] --> D[(D1<br>counts)]
    C[Cron and queue] --> D
  end
  W --> P{{Provider}}
  C --> P
  P --> A[X API]
  P --> F[Sample data]
```

An account is read when somebody first looks it up, stored under its permanent X id, and
read again on a schedule. Every paid read passes one hard daily budget. When that is used
up, the site shows stored counts and says how old they are.

| | |
| --- | --- |
| [`apps/web`](apps/web) | The page. React and Vite |
| [`apps/worker`](apps/worker) | API, storage, schedule, link previews. Cloudflare Workers |
| [`packages/core`](packages/core) | Chart maths, links and the SVG renderer, shared by both |
| [`packages/providers`](packages/providers) | Where counts come from |

[Architecture](docs/architecture.md) has the rules everything follows.

## Host it yourself

It runs on Cloudflare's free plan, with D1 or a Durable Object for storage. Real counts
need your own X API key, and X charges for each read. **Read what X's terms allow first:**
parts of them are unclear for a tool like this.

→ [Self-hosting guide](docs/deployment/self-hosting.md)

## Add a data source

One file and one line. → [Writing a provider](docs/providers.md)

## Contribute

Bug reports, ideas and pull requests are welcome. Start with
[CONTRIBUTING.md](CONTRIBUTING.md), or pick something from the
[roadmap](docs/product/roadmap.md). Report security problems [privately](SECURITY.md).

## License

[MIT](LICENSE). Not affiliated with X Corp.
