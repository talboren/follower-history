# Contributing

Thank you for helping. Small fixes can go straight to a pull request. For anything larger,
open an issue first, so nobody builds something that cannot be merged.

## Set up

Node 24 and pnpm (`corepack enable`).

```sh
pnpm install
pnpm dev         # the site on http://localhost:8787, the page alone on http://localhost:5173
pnpm check       # lint, types, tests and build: the same as CI
pnpm format      # fixes formatting
```

`pnpm dev:test` adds controls for tests: usernames that act out a state, such as
`gap_demo` or `suspended_demo`, and a clock you can set. They are listed in
[the architecture](docs/architecture.md#local-test-controls).

Browser tests:

```sh
pnpm --filter ./apps/web exec playwright install
pnpm --filter ./apps/web e2e
```

## Where things are

| To change | Look in |
| --- | --- |
| The page | `apps/web`, following [the design](docs/design/design.md) |
| Chart maths, or how a chart is drawn anywhere | `packages/core` |
| The API, storage, schedule or link previews | `apps/worker` |
| Where counts come from | [Writing a provider](docs/providers.md) |

`packages/core/src/contract.ts` is what the page and the Worker agree on. Change it in a
pull request of its own.

## What we hold to

- **Never invent a number.** Sample data, estimates and gaps are always labelled.
- **No real account data in the repository,** in tests and screenshots too.
- **No secrets,** in code, logs or issues.
- **[X data rules](docs/architecture.md#x-data-rules).** They rule out scraping, and hold
  back a few features that would otherwise be easy.
- **Few dependencies.** Say in the pull request why a new one is worth it.

## Pull requests

- One change each, with a test that fails without it.
- For anything visible, add screenshots in light and dark, and at phone width.
- By contributing you agree that your work is under the [MIT license](LICENSE).
