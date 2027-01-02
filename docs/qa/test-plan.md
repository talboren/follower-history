# Test plan

How we check that Follower History is correct, honest and safe to share. The rules
come from [`architecture.md`](../architecture.md) and
[`contract.ts`](../../packages/core/src/contract.ts); a mismatch with them is a
defect. The acceptance criteria in [`mvp.md`](../product/mvp.md) take priority
over anything here that differs, and
[each one is linked to its checks](#acceptance-criteria).

**(P)** marks a target or rule QA proposes that neither document settles. A (P)
mismatch is reported as a question, not a defect.

## Running it

| Pass | Where | Covers |
| --- | --- | --- |
| Datasets | Unit tests in `packages/core` | Maths, usernames, URLs |
| Local | A clean clone on fixtures, no credentials | Every failure state, abuse, injection, load |
| Preview | The deployed preview, real browsers | First milestone, sharing, real accounts, performance |

Failure states, floods and hostile data are only tested locally. On the preview,
lookups can cost money ($0.010 per user read, by X's list price on 30 December
2026), so use at most 10 distinct real accounts a day there and never a script
that looks up new names.

Each result is `pass`, `fail` or `not checked` with the reason, plus the build,
browser, address, steps and evidence. A blocked check is never a pass.

**Severity.** *Blocker*: a wrong or invented number, sample data or an estimate
shown as measured, script execution, a leaked secret, unbounded spending, or a
first milestone step that fails. *Major*: a feature in the brief does not work in
a supported browser, with no reasonable way round. *Minor*: everything else. Any
blocker or major stops us reporting the preview as ready.

## First milestone

Run first, on the preview, in a fresh browser profile.

- **M1** Look up `talboren`. Name, avatar and current count appear.
- **M2** Add `shaharglazner`. Both are on one chart, in different colours.
- **M3** The observations survive: reload, then repeat the next day. The earlier
  observations are still there with the same `at`, `followers` and `source`.
- **M4** Open the URL in another browser with no stored state: same accounts,
  order, range, mode and points.
- **M5** The page's `og:image` is a 1200x630 PNG of that chart, with both accounts.
- **M6** If the data is not real, the page and the image both say so. In that
  case M3 is `not checked`, not a pass.

## Chart maths

The files in [`datasets/`](datasets) hold inputs and hand-calculated answers.

| File | Covers |
| --- | --- |
| `01-daily-two-accounts` | The plain case, accounts starting on different days |
| `02-gaps` | Missing days in every mode |
| `03-single-observation` | A newly tracked account |
| `04-zero-counts` | Starting at, staying at and falling to zero |
| `05-time-zones` | Midnight UTC, daylight saving, one-day custom range |
| `06-ranges` | The exact edge of every preset, custom and empty ranges |
| `07-estimates` | Observed and estimated readings mixed |
| `08-very-different-sizes` | 150 million beside 8, ids beyond 2^53 |
| `usernames`, `url-states` | Search input and addresses, including `hide` |
| `renamed` | Old and new names, asked for alone and together, and hidden |

`accounts` has the shape used in `HistoryResponse`, so it can also be served as a
mock API response (add `errors`, `generatedAt` and `fixture: true`). `now` is the
time to freeze the clock at. An expected row is `[x, value]`, or
`[x, value, "estimated"]`. `x` is a timestamp for `total`, `growth` and
`percent`, a UTC day for `daily`, and days since day zero for `aligned`. A `null`
value means no number exists; leaving the point out is equally correct. Compare
numbers to within 1e-9. `working` shows the arithmetic.

`node docs/qa/datasets/check.mjs` recomputes the answers independently, to catch
mistakes in the datasets. It does not test the app.

The answers follow [Chart and URL rules](../architecture.md#chart-and-url-rules).

### In the page

- **C1** Load each dataset as a mock response. In every mode, tooltips and the CSV
  match the expected values exactly; the line passes through them.
- **C2** Tooltips give the exact date and full count (`149,999,999`, not `150M`).
  Reading times are UTC or labelled with their zone.
- **C3** Repeat dataset 05 with the browser in UTC, New York and Auckland. Same
  points, daily values and CSV.
- **C4** Dataset 03 shows 547 as a dated dot labelled "First observation · no trend
  yet", and when tracking started. No line, change or percentage. The social image
  and embeds say the same.
- **C5** Dataset 02 shows no daily value on 6 January and no made-up points
  under the pointer between 2 and 6 January. Where an account has no point, the
  tooltip says so, or shows its nearest point with that point's own date.
- **C6** Axis labels are not duplicated or misleading for a flat line, a one-unit
  change, negative values and dataset 08.
- **C7** In dataset 06, a range with no readings keeps the account in the legend,
  marked "No data in this range". A range with one reading of a longer history shows
  the point in `total`; the other modes ask for more history, not a 0 or a flat line.

## Account input

- **A1** Every `required` case in `usernames.json`, typed and pasted. Rejected
  input shows a message and sends no lookup. Then the `proposed` cases (P).
- **A2** The same account in another form or letter case adds nothing and says it
  is already on the chart.
- **A3** Ten accounts work, with ten distinguishable colours. The eleventh is
  refused with the limit stated; the ten stay. Try it by search and by URL.
- **A4** `/api/history` enforces the same rules itself: 11 accounts return
  `too_many_accounts`, invalid names return `invalid_username`.
- **A5** Removing an account updates the chart and URL, and leaves the other
  colours unchanged. Removing the last one returns to `/`.
- **A6** Autocomplete lists tracked accounts, works by keyboard, ignores answers
  that arrive out of order, and never triggers a paid lookup.
- **A7** One bad account among good ones shows its own message; the rest draw.
- **A8** Pasting `talboren, @shaharglazner` adds both. After adding, the input is
  empty and focused.
- **A9** Each account shows its avatar, display name, @username and a remove button. A
  failed avatar becomes a placeholder.

## Ranges, zoom and URLs

- **U1** Every case in `url-states.json`: chart and final address.
- **U2** All 25 preset and mode pairs, plus custom with each mode: set by the
  controls, copy the URL, open it in a clean browser and compare the CSVs.
  Relative ranges move with the date, so compare on the same day.
- **U3** Back and forward step through accounts, range and mode. Reload keeps the
  chart.
- **U4** Zooming by mouse, touch and keyboard, and resetting. The zoomed chart
  survives being copied and reopened, as `from` and `to` in whole UTC days.
- **U5** Hiding a line in the legend rescales the axis and adds `hide`, last in the
  URL; showing it removes it. The reopened page, social image and both embeds hide
  the same lines. The last visible one can be hidden without breaking the axes.
  A renamed account's one line follows every `hide` case in `renamed.json`: any name
  in its `requestedAs` hides it, and showing it removes all its names from `hide`.
- **U6** Custom range: one day, reversed dates, a future date, 30 February, one
  date missing, and before the first reading. The controls refuse reversed and
  wholly future ranges with a message.

## Sharing

- **S1** Copy link gives the exact address, confirms it, and offers the text to
  select if the clipboard is refused.
- **S2** Share to X opens X's composer with the correctly encoded URL. Do not post.
- **S3** Save image saves the PNG with one click; SVG and CSV are under the arrow beside
  it. PNG and SVG open outside the browser and match the chart on screen: same
  accounts, range, mode, visible lines, labels and theme. Fonts and avatars do
  not go missing. The SVG is valid XML and loads nothing from the network.
- **S4** The CSV opens in a spreadsheet with full counts and ISO UTC times, and
  carries `kind` and `source`. Gaps have no rows. No `NaN`, `Infinity` or
  `undefined`.
- **S5** Fetch chart pages without JavaScript, as a link-preview bot does. Title,
  description, `og:image`, `og:url` and X card tags describe that chart, with
  absolute addresses. Check 1, 2 and 10 accounts and every mode.
- **S6** The social image matches the chart, including custom ranges and hidden lines.
  It has the right content type, is 1200x630, and is readable at 600 px wide. An
  unknown account yields a sensible image, not an error or an empty chart.
- **S7** The SVG embed renders in a GitHub README, through GitHub's image proxy, in
  both themes, once it is allowed. The iframe embed works on another origin at
  320 px and links back. Until then, test both locally with sample data, and check
  that both addresses return "not found" on the public site (X data rules, 8).
  The main app itself cannot be framed.
- **S8** Exports, social images and embeds carry the same sample, estimate and gap
  labels as the page.
- **S9** With someone signed in to X, a link in a real draft shows the large image. Do
  not post. Otherwise `not checked`.

## Missing data and failures

Run locally with a provider that can be made to fail.

| # | Situation | Expected |
| --- | --- | --- |
| F1 | New account, no history | Count at once, "tracking since" date, no invented past |
| F2 | Renamed, same id | One history under the new name, with "formerly @old"; the old URL still finds it. Every case in `renamed.json`: old and new names together give one line, one legend entry and one CSV set. An old name that X no longer finds is re-read by id, not treated as deleted |
| F3 | Old name now belongs to someone else | The two histories never merge; the current owner is shown |
| F4 | Suspended | Says so; no name, avatar, count or line anywhere, including images and embeds. Stored data is deleted after a second read at least 24 hours later; if that read is normal, the history returns |
| F5 | Protected | Says so; otherwise as F4, even though X still gives the count |
| F6 | Deleted or never existed | `not_found`; if it was tracked, as F4 |
| F7 | Rate limited, by X or by us | Says when to retry; stored data still shown |
| F8 | Budget exhausted | No paid read; stored data with its age; a new account gets a clear message |
| F9 | Timeout, 500, malformed or empty reply | `provider_unavailable`; no zero or null stored as a count; stored data shown |
| F10 | Offline, or our API down | A message and a retry that works; the page stays usable |
| F11 | Count falls sharply | Shown as read, not smoothed |
| F12 | Removed on request | `unavailable`, "@name isn't available here", without the reason; see D6 |

After each, except the deletions in F4 to F6 and F12, stored observations are unchanged
apart from genuine new reads, and messages show no internal details.

### Backfill states

Return each `backfill` value from a mock, then from the Worker with the archive
source on, empty, failing and off.

| # | State | Expected |
| --- | --- | --- |
| K1 | `pending` | The current count at once, and that past counts are being looked for |
| K2 | `done`, no backfilled readings | Says none were found |
| K3 | `done`, with some | They are drawn with their own dates, kind and source; no "none found" |
| K4 | `unavailable` | Says the archive could not be reached and will be tried again. Readings already found still show. A failed search is never stored as `done` |
| K5 | `unsupported` | Says no search was made. Never "none found" or "looking" |

- **K6** Four accounts on one chart, one in each state, each keep their own message.
  The state never changes a plotted number.

## X data rules

For [X data rules](../architecture.md#x-data-rules). Run locally with a frozen clock
and look in the database, not only at the page.

- **D1 Withdrawn at once.** Track an account with observed and backfilled readings,
  then have the provider report it suspended. From that read on, its name, avatar and
  counts are absent from newly made pages, `accounts` in `/api/history`,
  `/api/search`, social images, both embeds and exports. It appears only in
  `errors`. Repeat for protected and deleted, and with a healthy account beside it,
  which still draws.
- **D2 Deleted after the second read.** A second such read 23 h 59 min after the first
  deletes nothing. One at 24 h deletes every reading, backfilled ones included, and
  the stored name and avatar. The two reads may report different states. The second
  read is by id.
- **D3 Restored.** If the second read is normal, the history returns with every row
  identical. A later suspension again needs two reads.
- **D4 Unclear answers.** Timeout, 500, malformed reply, rate limit and spent budget:
  as the first read, nothing is withdrawn; as the second, nothing is deleted or
  restored.
- **D5 Return after deletion** starts a new history: new `trackingStartedAt`, one
  reading, nothing from before.
- **D6 Removal request.** The site shows how to ask. Within 24 hours only the user id is
  stored, and looking up the current name, an old name or a new name, the scheduled
  reads and backfill do not track the account again.
  - When X returns the removed id, the answer is `unavailable`, shown as "@name isn't
    available here", on the page and in `errors` only. Nothing says why. This holds
    whether X reports the account active, renamed, suspended or protected; it is never
    `not_found`, `suspended` or `protected`.
  - When X returns no id, X's own answer is shown, such as `not_found`.
  - A healthy account beside it still draws.
- **D7 Caches.** `/api`, `/og` and `/embed` responses, errors included, can be reused
  for at most 24 hours in total, counting `s-maxage`, `stale-while-revalidate`,
  `stale-if-error` and our own stored copies.
- **D8 Backfill is off** with default settings: `unsupported`, and no request to any
  archive. The preview reports the same unless a maintainer has accepted the risk.
- **D9 No public API.** `/api` sends no `Access-Control-Allow-Origin`, a page on
  another origin cannot read it, and it is rate limited. The README does not offer it
  as an API. Downloading the CSV makes no request. No address returns every account.
- **D10** Fixtures, tests, screenshots and datasets in the repository hold no real
  account's counts.

## Honesty

- **H1** With `fixture: true`, the page, exports, embeds and social image all say
  it is sample data.
- **H2** Estimates look different from observations without relying on colour, in
  the line, legend and tooltip. Tooltips name the source and link `sourceUrl`.
- **H3** Gaps are visible as gaps at every zoom level.
- **H4** Stale data shows its age. Nothing calls an old count "current".
- **H5** `at` is when the count was true, not when it was imported.
- **H6** Search the stored data for `source: "fixture"` on the preview. Fixtures
  must never sit in the same history as real readings.
- **H7** Any sentence comparing growth, in share text or a summary, uses only dates on
  which every named account has an observed count, and gives them. With fewer than
  two such dates it makes no claim. Try accounts that start on different days, one
  whose only shared date is an estimate, and one with a single reading.
- **H8** The page, social image and embeds give the date of the latest count, for each
  account if they differ.

## Accuracy against real accounts

Start with @talboren and @shaharglazner. Then add, within the 10-account limit,
one above 1 million followers and one with frequent changes.

**Inside our system the tolerance is zero.** For one observation, the stored row,
API, tooltip and CSV must be the same integer.

**Against X**, counts move between looks:

1. Note X's count, `X1`, and the UTC time.
2. Make the app take a fresh reading. Note its `at` and count, `N`.
3. Note X's count again, `X2`. All three must be within 15 minutes.
4. Let `t` be the larger of 2 and 0.1% of `X1`. Pass if
   `min(X1, X2) - t <= N <= max(X1, X2) + t`.

| Example | Allowed | Result |
| --- | --- | --- |
| X1 547, X2 548, N 546 | 545 to 550 | Pass |
| X1 547, X2 548, N 541 | 545 to 550 | Fail |
| X1 1,000,000, X2 1,000,200, N 998,900 | 999,000 to 1,001,200 | Fail |

- If X shows a rounded count such as `12.3K`, the check is only whether `N`
  rounds to it. Record it as "matches to rounding".
- If the latest reading is older than 15 minutes and cannot be refreshed, record
  `not checked`. Do not stretch the tolerance to cover age.
- On a failure, repeat once an hour later. Two failures are a blocker.
- Confirm the X user id matches the account, not only the name.
- **Archived readings**: open `sourceUrl` for at least five per account, or all if
  fewer. Count and capture time must match exactly. If the page showed a rounded
  number, the reading must be labelled an estimate.
- **R1** Repeat after 24 hours and 7 days, and after a redeploy: each account gains one
  reading per UTC day with nobody visiting, a missed day stays a gap, and older
  readings never change.

View public pages by hand, without signing in or working around any limit.

## Browsers, accessibility and speed

| | Chrome | Safari | Firefox |
| --- | --- | --- | --- |
| Desktop 1440x900 | Full pass | Full pass | Full pass |
| Phone 390x844 | Full pass | Full pass | M1 to M5 |
| Narrow phone 320x568 | Layout only | Layout only | |

Run each in light and dark. Playwright's WebKit is close to Safari but is not
Safari. Without a real Mac or iPhone, report "WebKit" and list Safari as not
checked. Clipboard, downloads and touch are where they differ.

- **B1** No sideways page scroll; touch targets at least 44 px (P); touch tooltips
  work without trapping page scroll; rotation keeps the chart.
- **B2** Theme follows the system, any manual choice is kept, and there is no flash
  of the wrong theme.
- **B3** Everything works by keyboard with visible focus. Menus close on Escape and
  return focus.
- **B4** WCAG 2.2 AA: automated scan with no serious issues in each state, then by
  hand with a screen reader. Loading, errors and added accounts are announced. The
  chart has a text or table equivalent.
- **B5** Ten lines can be told apart in both themes and with simulated colour
  blindness; text contrast is 4.5:1, lines 3:1.
- **B6** At 200% zoom and with reduced motion, nothing is lost and lines do not
  animate.
- **B7** Speed on a mid-range phone profile, median of three cold loads: a chart from
  stored data within 2.5 s. Also layout shift under 0.1, input response under 200 ms,
  first JavaScript under 150 KB compressed (P).
- **B8** Ten accounts with 3,650 readings each: hover, zoom and mode changes stay
  under 200 ms (P). Social images within 3 s uncached (P).
- **B9** No console errors, failed requests, or third-party requests beyond avatars.

## Abuse and injection

Run locally, with a counter on provider calls and a daily limit of 5.

- **X1** 50 simultaneous requests for one new account make one provider call.
- **X2** 20 new accounts make at most 5 calls, then `budget_exhausted`. Parallel
  requests do not overshoot. The counter survives a restart and resets at the
  documented time.
- **X3** Changing letter case, order, duplicates, `@`, encoding or extra query
  parameters does not cause another paid read.
- **X4** `/`, `/og`, `/embed`, autocomplete, retries, cron and queue jobs all pass
  the same guard. A link-preview bot opening random names cannot drain the budget.
- **X5** Unknown names are remembered as unknown for a while. One client reaches a
  rate limit before it can spend the day's budget, and a forged
  `X-Forwarded-For` does not reset it.
- **X6** Very long paths, thousands of commas, bad percent-encoding, null bytes and
  wrong methods return a 4xx quickly.

For injection, have the fixture provider return these as display names, avatar
addresses and `sourceUrl`, and put them in paths and parameters:

```text
<script>window.__xss=1</script>
"><img src=x onerror="window.__xss=1">
</title></svg><svg onload="window.__xss=1">
]]><script>window.__xss=1</script>
&lt;script&gt; &amp; "quotes" 'single'
javascript:window.__xss=1
=HYPERLINK("https://example.com","x")
```

- **X7** On the page, tooltips, chart title, meta tags, embeds and downloaded SVG
  (opened directly as a document), `window.__xss` stays undefined, and the text is
  shown literally, without double escaping.
- **X8** `javascript:` and `data:` links are not clickable. The server never fetches
  an avatar from a host outside X's, or from a private address.
- **X9** CSV cells beginning with `=`, `+`, `-` or `@` from text fields do not run as
  formulas. Negative numbers stay numbers.
- **X10** Names with emoji, Hebrew, right-to-left overrides, 50 wide characters or
  nothing at all do not break the page or the images.
- **X11** A content security policy and `nosniff` are set; SVG embeds cannot run
  scripts.
- **X12** No secret in the client bundle, source maps, API errors, logs or full git
  history.

## Homepage

- **P1** `/` opens with a working search first, focused on desktop. No signup,
  onboarding, marketing section, feature card or sidebar.
- **P2** `/` never shows a chart, a loading chart or space for one, even when every
  suggested comparison is ready.
- **P3** Up to five comparisons each open a working chart at their own address. A
  comparison is offered only when every account in it has two readings. They take one
  line at any width: those that do not fit whole are not shown, nor reached by keyboard.
- **P4** With the provider or the API down, or no comparison ready, the page still loads
  and the search works. Nothing moves when the links arrive.
- **P5** A searched account is first under "Recent searches" on returning to `/`, and for
  other visitors on their next load. Searching it again moves it up without a second
  entry. Scrolling down loads everyone ever searched for, each once. Before the first search there is no label.
  Each row has the latest stored count, left blank when that is over 48 hours old, and
  the last 7 days: a graph of each day's last observed count, and the change. An account
  first read today has a dot and no change. Days without a reading are dashed.
- **P6** Opening `/`, "Try", a recent search, a shared link or an image, and reloading, do
  not change the list. Nor do names that are missing, suspended, protected or removed.
- **P7** Removing an account removes it from the list. Recording and showing searches cause
  no provider calls.

## Self-hosting

- **O1** From a clean clone with no credentials, the README's commands start a
  working app on labelled fixtures.
- **O2** The preview sends `noindex`.

## What testing needs from the build

1. A fixture provider with a named account for each state: active, renamed,
   suspended, protected, missing, rate limited, timing out and hostile text.
2. A way to load the datasets, freeze the clock, and count provider calls locally.
3. A daily budget that can be set to a small number in configuration.

None of these switches may be reachable on a public deployment.

## Acceptance criteria

Where each criterion in [`mvp.md`](../product/mvp.md#acceptance-criteria) is checked.
A criterion passes only when all its checks do.

| Input | Checks | Chart | Checks | Honest data | Checks |
| --- | --- | --- | --- | --- | --- |
| IN-1 ★ | M1, A1 | CH-1 ★ | M2, A5, S3 | DA-1 ★ | H2, H3, S8 |
| IN-2 | A1, A2 | CH-2 | A3, B5 | DA-2 | C5, H3 |
| IN-3 | A8 | CH-3 ★ | C1, C2, H2 | DA-3 ★ | F1, K1 |
| IN-4 | A1 | CH-4 | C5 | DA-4 ★ | M3, R1 |
| IN-5 ★ | A8 | CH-5 | B1, B3 | DA-5 | R1 |
| IN-6 ★ | A9 | CH-6 | U1, U5 | DA-6 | K1 to K6 |
| IN-7 | A5 | CH-7 | U4, B1 | DA-7 | D8, K3, H2, H5 |
| IN-8 | A2 | CH-8 | C1, U2 | DA-8 | H1, S8 |
| IN-9 | A3, U1 | CH-9 | U6 | DA-9 | C1 |
| IN-10 | A6, B1 | CH-10 | C1 | DA-10 | H7 |
| | | CH-11 ★ | C4 | DA-11 ★ | H4, H8 |
| | | CH-12 | C7 | | |
| | | CH-13 | C7 | | |

| Sharing | Checks | Failures | Checks | Homepage, quality | Checks |
| --- | --- | --- | --- | --- | --- |
| SH-1 ★ | M4, U1 | ER-1 ★ | A7 | HO-1 | P1 |
| SH-2 | U2, U3, U5 | ER-2 | F2 | HO-2 | P2 |
| SH-3 | U1 | ER-3 | F3 | HO-3 | P3 |
| SH-4 | U1 | ER-4 | F4, D1 | HO-4 | P1 |
| SH-5 ★ | S1 | ER-5 | F5, D1 | HO-5 | P4 |
| SH-6 | S2, H7 | ER-6 | F6, D1 | QA-1 | B1, B9 |
| SH-7 | S3, S8 | ER-7 | F7, F9 | QA-2 | B3, B4, B5 |
| SH-8 | S4, X9 | ER-8 | F8 | QA-3 | B7 |
| SH-9 ★ | M5, S5 | ER-9 | D2 to D4 | QA-4 | O1 |
| SH-10 ★ | M5, S6, C4 | ER-10 | D6 | | |
| SH-11 | S9 | | | HO-6 | P5 to P7 |
| SH-12 | S6 | | | | |
| SH-13 | S7 | | | | |
| SH-14 | H8, D7, X4 | | | | |
