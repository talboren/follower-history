# Test plan

How we check that Follower History is correct, honest and safe to share. It is
written before the app exists, from the founder's brief,
[`architecture.md`](../architecture.md) and
[`contract.ts`](../../packages/core/src/contract.ts). Once
`docs/product/mvp.md` lands, its acceptance criteria take priority over anything
here that differs, and each criterion gets linked to a check below.

**(P)** marks a rule QA proposes because the contract does not settle it. The
open ones are listed in [Rules to confirm](#rules-to-confirm). Until confirmed, a
(P) mismatch is reported as a question, not a defect.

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
| `usernames`, `url-states` | Search input and addresses |

`accounts` has the shape used in `HistoryResponse`, so it can also be served as a
mock API response (add `errors`, `generatedAt` and `fixture: true`). `now` is the
time to freeze the clock at. An expected row is `[x, value]`, or
`[x, value, "estimated"]`. `x` is a timestamp for `total`, `growth` and
`percent`, a UTC day for `daily`, and days since day zero for `aligned`. A `null`
value means no number exists; leaving the point out is equally correct. Compare
numbers to within 1e-9. `working` shows the arithmetic.

`node docs/qa/datasets/check.mjs` recomputes the answers independently, to catch
mistakes in the datasets. It does not test the app.

### Rules the answers follow

1. **Range.** `7d`, `30d`, `90d` and `1y` (365 days) are that many 24-hour days
   back from now, both ends included (P). Custom dates are whole UTC days, both
   included (P).
2. **Net and percentage growth** start from the account's first reading inside
   the range (P). Nothing is carried in from before it.
3. **Percentage from zero** does not exist. Show no number and say why (P).
4. **Daily change** is the last reading of a UTC day minus the last reading of
   the day before (P). If either day has no reading there is no value. The day
   before the range may be used for the first visible day (P).
5. **Aligned** is net growth against elapsed 24-hour days since the account's
   first reading inside the range (P).
6. **A gap** is one or more whole UTC days without a reading (P). It is drawn
   differently from measured data, or left empty.
7. **Estimates spread.** A value using an estimate is an estimate (P). For a
   day's last reading, an observed one beats a later estimate (P).

### In the page

- **C1** Load each dataset as a mock response. In every mode, tooltips and the CSV
  match the expected values exactly; the line passes through them.
- **C2** Tooltips give the exact date and full count (`149,999,999`, not `150M`).
  Reading times are UTC or labelled with their zone.
- **C3** Repeat dataset 05 with the browser in UTC, New York and Auckland. Same
  points, daily values and CSV.
- **C4** Dataset 03 shows 547, one point and when tracking started. Growth modes
  say there is not enough history.
- **C5** Dataset 02 shows no daily value on 6 January and no made-up points
  under the pointer between 2 and 6 January.
- **C6** Axis labels are not duplicated or misleading for a flat line, a one-unit
  change, negative values and dataset 08.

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
  colours unchanged. Removing the last one returns to the start state.
- **A6** Autocomplete lists tracked accounts, works by keyboard, ignores answers
  that arrive out of order, and never triggers a paid lookup.
- **A7** One bad account among good ones shows its own message; the rest draw.

## Ranges, zoom and URLs

- **U1** Every case in `url-states.json`: chart and final address.
- **U2** All 25 preset and mode pairs, plus custom with each mode: set by the
  controls, copy the URL, open it in a clean browser and compare the CSVs.
  Relative ranges move with the date, so compare on the same day.
- **U3** Back and forward step through accounts, range and mode. Reload keeps the
  chart.
- **U4** Zooming by mouse, touch and keyboard, and resetting. The zoomed chart
  survives being copied and reopened (P).
- **U5** Hidden legend entries: same after reopening (P). The last visible one can
  be hidden without breaking the axes.
- **U6** Custom range: one day, reversed dates, a future date, 30 February, one
  date missing, and before the first reading.

## Sharing

- **S1** Copy link gives the exact address, confirms it, and offers the text to
  select if the clipboard is refused.
- **S2** Share to X opens X's composer with the correctly encoded URL. Do not post.
- **S3** PNG and SVG open outside the browser and match the chart on screen: same
  accounts, range, mode, visible lines, labels and theme. Fonts and avatars do
  not go missing. The SVG is valid XML and loads nothing from the network.
- **S4** The CSV opens in a spreadsheet with full counts and ISO UTC times, and
  carries `kind` and `source`. Gaps have no rows. No `NaN`, `Infinity` or
  `undefined`.
- **S5** Fetch chart pages without JavaScript, as a link-preview bot does. Title,
  description, `og:image`, `og:url` and X card tags describe that chart, with
  absolute addresses. Check 1, 2 and 10 accounts and every mode.
- **S6** The social image matches the chart, including custom ranges (P). It has
  the right content type, is 1200x630, and is readable at 600 px wide. An unknown
  account yields a sensible image, not an error or an empty chart.
- **S7** The SVG embed renders in a GitHub README, through GitHub's image proxy, in
  both themes, once it is allowed. The iframe embed works on another origin at
  320 px and links back. Until then, test both locally with sample data, and check
  that both addresses return "not found" on the public site (X data rules, 8).
  The main app itself cannot be framed.
- **S8** Exports, social images and embeds carry the same sample, estimate and gap
  labels as the page.

## Missing data and failures

Run locally with a provider that can be made to fail.

| # | Situation | Expected |
| --- | --- | --- |
| F1 | New account, no history | Count at once, "tracking since" date, no invented past |
| F2 | Renamed, same id | One history under the new name; the old URL still finds it |
| F3 | Old name now belongs to someone else | The two histories never merge; the current owner is shown (P) |
| F4 | Suspended | Says so; no name, avatar, count or line anywhere, including images and embeds. Stored data is deleted after a second read at least 24 hours later; if that read is normal, the history returns |
| F5 | Protected | Says so; otherwise as F4, even though X still gives the count |
| F6 | Deleted or never existed | `not_found`; if it was tracked, as F4 |
| F7 | Rate limited, by X or by us | Says when to retry; stored data still shown |
| F8 | Budget exhausted | No paid read; stored data with its age; a new account gets a clear message |
| F9 | Timeout, 500, malformed or empty reply | `provider_unavailable`; no zero or null stored as a count; stored data shown |
| F10 | Offline, or our API down | A message and a retry that works; the page stays usable |
| F11 | Count falls sharply | Shown as read, not smoothed |

After each, except the deletions in F4 to F6, the stored observations are unchanged
apart from genuine new reads, and messages show no internal details.

## Honesty

- **H1** With `fixture: true`, the page, exports, embeds and social image all say
  it is sample data. The homepage example does too, unless it is real.
- **H2** Estimates look different from observations without relying on colour, in
  the line, legend and tooltip. Tooltips name the source and link `sourceUrl`.
- **H3** Gaps are visible as gaps at every zoom level.
- **H4** Stale data shows its age. Nothing calls an old count "current".
- **H5** `at` is when the count was true, not when it was imported.
- **H6** Search the stored data for `source: "fixture"` on the preview. Fixtures
  must never sit in the same history as real readings.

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
  number, the reading must be labelled an estimate (P).
- Repeat after 24 hours and 7 days: readings arrive at the promised pace and older
  ones never change.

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
- **B7** Speed on a mid-range phone profile, median of three cold loads (P): largest
  paint within 2.5 s, layout shift under 0.1, input response under 200 ms, first
  JavaScript under 150 KB compressed.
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

## Rules to confirm

The contract leaves these open, and two implementations could reasonably differ.

| # | Question | Proposed answer |
| --- | --- | --- |
| Q1 | Baseline for growth, percent and day zero | First reading inside the selected range. For `all`, the earliest on record, including backfill, rather than `trackingStartedAt` |
| Q2 | What counts as a gap | Any whole UTC day without a reading. Accounts polled less than daily will then show gaps, which is accurate |
| Q3 | Range edges, and the day used for daily change | As rules 1 and 4: rolling 24-hour days for presets, UTC days otherwise |
| Q4 | Custom ranges in social images and embeds | Accept `from` and `to`. `/og` and `/embed` currently list only `range` and `mode`, so a custom chart shares the wrong picture |
| Q5 | Zoom and hidden lines in the URL | Zoom writes `from` and `to`, in whole days. Hidden lines need a new field in `ChartState`, or are documented as not shared |
| Q6 | An old username now used by someone else | Show the current owner. Never merge |
| Q7 | Stored data served during a failure | Return the account in `accounts` and also its reason in `errors`, so the page can show both |
| Q8 | Matching a renamed account to the name in the URL | `AccountHistory` returns only the new name; include the requested one |
| Q9 | Bad parts in a URL | As `proposed` in `url-states.json`: draw what is valid, name what is not, fall back to defaults |
