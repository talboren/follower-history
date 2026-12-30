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

The API is on <http://localhost:8787>. Before opening a pull request, run
`pnpm check`: lint, types, tests and build, the same as CI.
