# Architecture and shared contract

Starting decisions, so that design, frontend and backend can move at the same
time. Types live in [`packages/core/src/contract.ts`](../packages/core/src/contract.ts).

## Layout

| Path | Contents |
| --- | --- |
| `apps/web` | Vite + React + TypeScript single-page app |
| `apps/worker` | Cloudflare Worker: API, static assets, social images, embeds, cron and queue handlers |
| `packages/core` | Contract, username parsing, URL state, series maths. No I/O |
| `packages/providers` | Data sources behind `FollowerProvider`, including fixtures |

pnpm workspaces, Node 24, strict TypeScript, Vitest, Playwright.

## Routes

| Route | Returns |
| --- | --- |
| `/` and `/:accounts` | The app, with Open Graph tags for that exact chart |
| `/api/history?accounts=a,b` | `HistoryResponse` |
| `/api/search?q=` | `SearchResponse` |
| `/og/:accounts.png` | 1200x630 social image; accepts `range`, `mode` |
| `/embed/:accounts.svg` | Chart for READMEs; accepts `range`, `mode`, `theme` |
| `/embed/:accounts` | Chart for an iframe |

`api`, `og`, `embed` and `assets` are lower-case first segments with something
after them; a bare `/api` is still a username.

## Rules

1. Accounts are keyed by immutable X user id. Usernames are a lookup with history.
2. An observation is unique per account, time and source, and keeps its provenance.
3. Never invent a number. Fixtures, estimates and gaps are labelled in the API and the UI.
4. Every paid read passes one budget guard with a hard daily limit. When it is
   spent, serve stored data and say how old it is.
5. One request per account at a time, whoever asked. Reads are cached.
6. Storage sits behind an interface over SQLite-compatible SQL. D1 is the target;
   a SQLite-backed Durable Object is the fallback where D1 is not available.
7. It must run locally and self-hosted with no paid credentials, using fixtures.
8. No secrets in the repository, logs or client bundle.
