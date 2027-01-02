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
| `/api/ready?accounts=a,b` | `ReadyResponse`: which of these have two stored counts, for "Try" on the homepage |
| `/api/search?q=` | `SearchResponse` |
| `/api/recent` | `RecentResponse`: every account searched for, in pages of 20 (`?after=<next>`), with their latest stored count and the last 7 days. `POST` records a search |
| `/og/:accounts.png` | 1200x630 social image; accepts `range`, `from`, `to`, `mode`, `hide` |
| `/embed/:accounts.svg` | Chart for READMEs; accepts the same, plus `theme`. Off by default: X data rules, 8 |
| `/embed/:accounts` | Chart for an iframe; accepts the same, plus `theme`. Off by default, sample data only: X data rules, 8 |

`api`, `og`, `embed` and `assets` are lower-case first segments with something
after them; a bare `/api` is still a username.

- **Link previews** are made from the address alone, so opening a link reads nothing.
  Drawing its image has the same limits as opening the page.
- **Social images** are drawn in a Durable Object, one per chart. Drawing takes 30 to
  100 ms of processor time, and Cloudflare's free plan allows a Worker 10 ms. The object
  keeps its image for up to a day, but answers with it only while the stored counts,
  accounts and errors are the same, so a withdrawn account is gone at once.
- **Fonts.** The image converter leaves out text it has no font for, without an error.
  Geist and Geist Mono are bundled, and tests check that the words are in the PNG.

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

## Tracking

- **Lookups.** An account we do not know is read once, stored, and tracked from
  then on. A name that X does not know is remembered for 6 hours.
- **Schedule.** Cron runs every 10 minutes and queues the accounts that are due:
  every 2 hours for accounts viewed in the last week, and once per UTC day for the rest.
  X charges once per account per UTC day, so the extra reads are free (X calls this a
  soft guarantee). Every 2 hours is 4,380 readings a year for an account, and its chart
  loads all of them: thin out old readings before reading more often.
- **Budget.** `DAILY_BUDGET_USD` is split in half between visitors and scheduled
  reads. Withdrawn accounts (X data rules, 2) are read first, and other reads leave
  room for them. If the rest cannot cover every account, the most recently viewed are
  read. One not read for a week leaves autocomplete; opening its chart reads it again.
- **Locks and limits** are single SQL statements, so they hold across Workers on
  either storage option.

## "Try" on the homepage

The homepage offers a pair from `apps/web/src/suggestions.ts` once both accounts have two
stored counts. It asks `/api/ready` for all of them at once.

- **Cost.** At most two counts of each account are looked up, so the cost does not grow
  with the history: about 36 rows of D1 for six accounts, and 54 when it also notes the
  view, at most once an hour. A test holds these to 40 and 60. `/api/history` reads every
  stored count.
- **Staying read.** The request sets `last_requested_at`, as opening the chart does. So
  visits to the homepage keep these accounts on the schedule of viewed accounts, and among
  the first when the budget is short. Those reads are cron's, within the scheduled half of
  the budget.
- **It never reads from X itself**, so it starts tracking nothing. An account that is not
  stored is not ready. After adding a pair, open its chart once. The same goes for a new
  copy of the site, and for an account in the list that changes its username.
- The page shows no pairs when the answer is missing or not understood, for example from
  an older Worker during a deployment.

## Recent searches

The homepage lists every account that anyone searched for, the latest search first. It asks
for 20 at a time, and for the next 20 when the visitor scrolls near the end.

- **What counts.** Only a username submitted in the search field, on the homepage or on a
  chart, including one picked from its suggestions. The page reports it with
  `POST /api/recent` once `/api/history` has found the account. Nothing else calls that:
  not "Try", the list itself, links, reloads, images, crawlers or scheduled reads.
  `last_requested_at` is a different thing: it is set by every chart, and by the
  homepage for its "Try" accounts.
- **What is stored.** One time per account, `accounts.searched_at`. Nothing about who
  searched, and no text that was typed. Deleting an account deletes it.
- **What is listed.** Stored, active accounts, by X user id, under their current name. An
  account is left out while its username has gone to someone else and we do not know the
  new one. One that the budget has not reached for a week stays, unlike in autocomplete.
- **Pages** start after an account id, not after a number of rows. So a page reads the same
  number of rows however far down it is, and nothing tells when a search was made. A search
  between two pages can repeat rows, which the page skips. Returning to the homepage starts
  at the top again.
- **What is shown.** The profile and the latest stored count, `accounts.followers`. A count
  over 48 hours old is `null`, because the list has no room for its date. The time of a
  search is never returned.
- **The last 7 days.** `trend` has one value for each of 8 UTC days, oldest first: that
  day's last observed count, or `null`. It is never an estimate or a guess between two
  days, and all of it is `null` when the count is. `today` is the date of the last value,
  chosen by the Worker, so that the page does not depend on the visitor's clock. The page
  still shows the list when an answer has neither field.
- **Cost.** Neither request ever reads from X. D1's free plan allows 5 million rows read a
  day and every visit to the homepage reads the list, so each day's last reading is one
  lookup by primary key: about 180 rows for a page of 20, about 27,000 pages a day. A
  test holds it to 200. Reading every reading of those days would take up to 1,980.
- **Abuse.** A search is accepted only from our own page (`Sec-Fetch-Site`, or `Origin` in
  old browsers), within the client's rate limit, and only for accounts already stored.
  A script can still forge those headers and reorder the list, but not put anything else
  in it.
- The list is not cached, so a visitor's own search is there when they return.

## Chart and URL rules

The page, social images, embeds, exports and tests all follow these.

1. **Baseline.** Net growth, percentage growth and day zero start at the account's
   first reading inside the selected range. For `all` that is the earliest reading
   on record, including backfill, not `trackingStartedAt`. Percentage growth from
   zero has no value.
2. **Ranges.** `7d`, `30d`, `90d` and `1y` (365 days) are rolling 24-hour days back
   from now, both ends included. They do not snap to midnight. Custom dates are
   whole UTC days, both included.
3. **Daily change** is the last reading of a UTC day minus the last reading of the
   day before. If either day has no reading there is no value. The day before the
   range may be used for the first visible day.
   For a day's last reading, an observed one beats a later estimate. Any value
   worked out from an estimate is an estimate, in every mode.
4. **Aligned** plots net growth, not the total, against elapsed 24-hour days since
   the baseline reading. Elapsed days can be fractional.
5. **Gaps.** A gap is one or more whole UTC days without a reading. Accounts polled
   less than daily show gaps.
6. **Zoom** writes `from` and `to` to the URL in whole UTC days. **Hidden lines** are
   written to `hide`. Social images and embeds honour both. A renamed account has one
   line, hidden if `hide` holds any name in its `requestedAs`: with `/old,new?hide=old`
   the line is hidden. Showing it again removes all its names from `hide`.
7. **Names.** If an old username now belongs to someone else, show the current
   owner. Never merge the two histories. An old name leads to the renamed account
   only when X says nobody has the name now. If its owner cannot be shown, or X could
   not be asked, show only the error. `requestedAs` links a renamed account to
   the name in the URL.
8. **Failures.** An account with stored data appears in `accounts`, and the reason
   it could not be refreshed in `errors`. The page shows both. The exception is an
   account that is suspended, protected, deleted or removed on request: see X data
   rules, 1 and 3.
9. **Bad URLs.** Draw the valid accounts. The page names the invalid ones, including
   any past the tenth; an image names them only when it has nothing to draw. A bad range or mode uses the default. `from` and `to` win over
   `range`, but only when both are real dates in order; otherwise they are ignored.
   Names in `hide` that are not in the chart are ignored.

## X data rules

Our reading of X's [developer policy](https://docs.x.com/developer-terms/policy)
and [agreement](https://docs.x.com/developer-terms/agreement) on 30 December 2026.
Neither names follower counts, but the agreement counts profile information and
anything derived from it as X Content. Where the text is unclear we take the
cautious reading. This is not legal advice.

1. **Suspended, protected and deleted accounts are withdrawn.** As soon as X
   reports one of these states for a tracked id, stop showing its name, avatar and
   counts everywhere: page, API, search, recent searches, social images, embeds and exports. It
   appears only in `errors`.
2. **Then the stored data is deleted.** Delete it, including backfilled counts,
   once a second read by id at least 24 hours later gives any of these states. If
   that read is normal, show the history again. An outage, a rate limit, a spent
   budget or an unclear answer is never treated as one of these states.
   After deletion, an account that returns starts a new history.
3. **Removal requests** from the account owner or X are completed within 24 hours.
   Keep only the user id, so that the account is not tracked again. The public site
   needs a visible way to ask before it launches.
   When a lookup returns a removed id, whatever its state on X, the error code is
   `unavailable`, shown as "@name isn't available here". Do not give the reason, and do
   not use `not_found`: the account exists. If X returns no id we cannot recognise the
   account, so X's own answer is shown.
4. **Caches** of the API, images and embeds last at most 24 hours.
5. **Backfill from web archives is off by default** and stays off on the public
   site until a maintainer accepts the risk: the policy asks for consent before
   republishing content obtained outside X's own tools. Private testing is fine.
6. **No public API.** `/api` serves our own page: no cross-origin access, no
   documentation as a public API, and rate limited. CSV is made in the browser from
   the chart on screen. There is no bulk export.
7. **No real account data in the repository.** Fixtures are invented.
8. **No iframes.** The agreement (III.K) bans showing X Content in an iframe or "any
   similar embedding mechanism", on any site. The iframe route may only ever serve
   sample data, and other sites may not frame the rest of the app. The SVG embed may
   count as similar, so it stays off until X agrees or the founder accepts the risk.
   Both are off by default, and neither is offered on the public site or in the README.
   `EMBEDS=true` switches them on for local use.
9. **If X ends our access, everything from its API is deleted**, copies included
   (agreement, VII.I): profiles, every polled count, and every estimate worked out
   from one, in storage, caches, images and backups. X can ask for proof, due within
   10 business days. So every reading keeps its source, and every estimate also keeps
   the source of the count it was worked out from. Never promise that a history is
   permanent.

## Local test controls

`pnpm dev:test` starts the whole site on <http://localhost:8787> with these and the embeds. They answer only on localhost, only with
the fixture provider, and only with `DEV_CONTROLS=true`, which no deployment sets.
In this mode a fixture read costs $0.01, as X does, so budgets can be tested. Set
limits with `pnpm dev:test --var DAILY_BUDGET_USD:0.05 --var CLIENT_DAILY_READS:100`.

| Request | Does |
| --- | --- |
| `PUT /api/dev/clock` `{"now": "2027-01-16T00:00:00Z"}` | Freezes the clock; `null` releases it |
| `PUT /api/dev/dataset` with a file from `docs/qa/datasets` | Loads its accounts and freezes the clock at its `now` |
| `POST /api/dev/tick` | Runs the scheduled job and everything it queues |
| `GET /api/dev/stats` | Provider calls and accounts read since the last reset |
| `POST /api/dev/reset` | Forgets all fixtures, limits, statistics and the frozen clock |

Any username works as a fixture: an active account with 800 days of history. These
act out a state:

| Username | State |
| --- | --- |
| `oldname_demo`, `newname_demo` | One account, renamed on 15 January 2027. Freeze the clock before and after |
| `suspended_demo`, `protected_demo`, `missing_demo` | As named |
| `limited_demo` | X is rate limiting us |
| `slow_demo` | No answer; fails after 6 seconds |
| `outage_demo` | X is down |
| `hostile1_demo` to `hostile7_demo` | The hostile texts from the QA test plan, in names and links |
| `new_demo`, `gap_demo`, `estimate_demo` | One reading; a two-month gap; older counts estimated |
| `zero_demo`, `huge_demo`, `falling_demo` | Starts at zero; over 100 million; falls sharply |

A failing name fails the whole request to the provider, as a real outage would.
Failures are remembered for 30 seconds, and `limited_demo` for 10 minutes.
`POST /api/dev/reset` clears that.
