# Follower History

Star History, but for X followers. Enter a username, see the follower count over
time, compare accounts, share the chart.

> Early development. There is no hosted version yet.

- [Architecture and shared contract](docs/architecture.md)
- [MIT license](LICENSE)

## Run it locally

You need Node 24 and pnpm (`corepack enable`). No accounts or credentials.

```sh
pnpm install && pnpm dev
```

The API is on <http://localhost:8787>, for example
<http://localhost:8787/api/history?accounts=talboren>. It serves invented sample
data until you set `X_BEARER_TOKEN`; see [.env.example](.env.example). Before opening a pull request, run
`pnpm check`: lint, types, tests and build, the same as CI.
