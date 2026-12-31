# MVP definition

One page: enter X usernames, see follower counts over time, share the chart.
What is deferred is in the [roadmap](roadmap.md). The technical contract is
[architecture.md](../architecture.md).

**First milestone:** the criteria marked ★. Together they are: look up
@talboren, add @shaharglazner, see both on one chart, keep real observations,
reopen the chart from its URL, and get a good preview image.

## The hard part

GitHub records when each star was given, so Star History can draw the past on
the first visit. X exposes only today's follower count. Past counts exist only
where somebody recorded them, so most accounts will start with **one point**.

That makes two states as important as the full chart: *one observation* and
*sparse history*. Design and test them first.

## What we learn from Star History

Used in desktop and phone-size Chromium on 30 December 2026.

| Area | What it does | What we do |
| --- | --- | --- |
| Input | Accepts a full URL or short name. Enter draws the chart, the box empties and asks for the next one. Chips with a remove button, plus "Clear all" | Copy it |
| First view | The chart shares the page with a leaderboard, newsletter form and sponsor column | Only search, chart and a few comparisons |
| Controls | Log scale, align timeline, legend position. No range picker or zoom seen; clicking a legend entry did nothing | Ranges, zoom and legend toggles |
| Tooltip | Exact date and count for one series at one point | All visible accounts at that date, with how each number was obtained |
| URL | State is in the address: `/?repos=a%2Fb%2Cc%2Fd&type=date&legend=top-left`. Old `#a/b&c/d&Timeline` links still redirect | Shorter path: `/talboren,shaharglazner`. Links never stop working |
| Share | Image, CSV, Link and Share sit directly under the chart | Same place, plus SVG |
| Social image | A link to two repositories gets a card showing **only the first**, as a radar chart instead of the star chart | The image is the chart in the link, with every account |
| README embed | Ready-to-paste `<picture>` with light and dark versions. Images are cached for a day | Copy both |
| Missing item | A repository that does not exist still gets a legend entry, an empty chart with one dot, and share buttons | Name the problem; never draw a point for it |
| Rate limit | After the anonymous GitHub limit: a blank page and "Add an access token" | Never ask visitors for a token. Show stored data and its age |

## Other X follower-history products

Checked 30 December 2026. "Vendor" means the product's own claim, not tested.

| Product | What it offers | Gap |
| --- | --- | --- |
| [Social Blade](https://x.com/SocialBlade/status/1900589770671071518) | Was the usual answer. Removed X in March 2025, and confirmed the removal itself | No X data now |
| [Soarlytics](https://twelvefold.co/soarlytics) | **Closest.** Free, no login, a chart per tracked account from daily snapshots, leaderboards (vendor) | Its page mentions no multi-account chart, sharing, embeds or export. The site blocked our test browser |
| [Social Fetch](https://www.socialfetch.dev/tools/twitter-follower-tracker) | Tracks any public account; free preview without signup. Marks missed checks "never smoothed over" (vendor) | Built around follower lists and alerts, not a shareable chart |
| [twtData](https://twtdata.com/blog/social-blade-alternative-twitter/) | Daily snapshots, several accounts on one timeline (search summary; the site blocked us) | Needs an account |
| [Circleboom](https://circleboom.com/blog/can-you-see-your-twitter-follower-count-history/) | Daily counts, zoom, PNG/JPG/PDF. Says past counts cannot be recovered (vendor) | Starts when you connect your X account |
| [Fedica](https://fedica.com/en/twitter/follower-history) | History by date and place. Dates before you connect are its estimates (vendor) | Paid: [$29 a month, or $19 billed yearly](https://fedica.com/pricing) |
| [TwitterScore](https://twitterscore.io/twitter/SocialBlade/) | Public profile pages with a follower chart | The chart is locked: "Upgrade to see this data" |
| [FollowerCountHistory](https://github.com/oduwsdl/FollowerCountHistory) | Open source, reads counts from web archives | Command line; last pushed August 2022 |

Follower charts for X already exist, including a free one. We found none that
combines several accounts, no login, a link that reproduces the chart, a true
preview image and README embeds. That combination, being open source, and being
plain about where numbers come from are the reasons to use this one. Whether
people want it enough to share charts is **unproven**; the roadmap says what
would show it.

## Definitions

QA and engineering use these, so that numbers match.

- **Day**: a UTC day.
- **Range**: presets count back from now in 24-hour days (1Y is 365). Custom
  ranges are whole UTC days and include both end dates.
- **Observed**: an exact count read from a source at a known time.
- **Estimated**: anything else, including a rounded archived figure such as
  "12.3K". A rounded figure is never presented as exact. A value calculated
  from an estimate is an estimate.
- **Gap**: a UTC day with no observation. No value exists for that day.
- **Baseline**: an account's first point inside the selected range. Never
  interpolated or carried in from outside it. For All, that is the earliest
  count on record, including backfill.

| Mode | URL value | Value plotted |
| --- | --- | --- |
| Total | omitted | Follower count |
| Net growth | `growth` | Count minus baseline |
| Percentage growth | `percent` | Net growth ÷ baseline. "Not available" if the baseline is 0 |
| Daily change | `daily` | Last count of a day minus last count of the day before. Within a day, an observed count beats a later estimate. Only when both days have one; never spread across a gap. The day before the range may be used for the first day |
| Aligned | `aligned` | Net growth against days since each account's baseline (day 0) |

## Acceptance criteria

Detailed checks and hand-calculated answers are in the QA test plan. Run on
fixtures unless marked **live**, which needs a deployed site and a real
data source. Fixtures must cover: long history, sparse history with gaps, one
observation, estimates, a renamed account, suspended, protected, missing,
decreasing count, 0 followers, and over 100 million followers. "Phone" is 390 px wide.

### Input

- **IN-1 ★** `talboren`, `@talboren`, `https://x.com/talboren` and
  `https://twitter.com/talboren` each produce the same chart and the URL `/talboren`.
- **IN-2** So do surrounding spaces, `www.` or `mobile.`, no `https://`, a
  trailing slash, `?s=20`, `/status/123` and different letter case.
- **IN-3** Pasting `talboren, @shaharglazner` adds both.
- **IN-4** `not a user!`, a 16-character name and `https://example.com/talboren`
  show a message beside the input. No request is sent and the chart stays.
- **IN-5 ★** After adding, the input is empty and focused, ready for the next account.
- **IN-6 ★** Each account shows avatar, display name, @username and a remove
  button. A failed avatar falls back to a placeholder.
- **IN-7** Removing an account updates chart and URL. Removing the last one
  returns to `/`.
- **IN-8** Adding an account already shown changes nothing and says so.
- **IN-9** An 11th account is refused with "Up to 10 accounts". A URL with 11
  draws the first 10 and names the one left out.
- **IN-10** Typing 2 letters suggests accounts already tracked, usable by arrow
  keys, Enter, Escape and touch. If suggestions fail, typing a name still works.

### Chart

- **CH-1 ★** Two accounts appear on one chart, with the same colour for each
  account in line, legend, tooltip and exports.
- **CH-2** Ten accounts remain distinguishable without relying on colour alone,
  on desktop and phone.
- **CH-3 ★** The tooltip shows the exact date and full count (`12,345`, not
  `12.3K`) and whether it was observed or estimated. It matches the API value.
- **CH-4** Where an account has no point at the hovered date, the tooltip says
  so or shows its nearest point with that point's own date.
- **CH-5** Tooltips work by hover, touch and keyboard.
- **CH-6** Clicking a legend entry hides or shows its line and rescales the
  axis. Hidden lines are written to the URL as `hide`, so a shared link, its
  preview image and embeds hide them too.
- **CH-7** Dragging across the chart selects that range and writes it to the
  URL as `from` and `to`. One click resets it. On a phone, dragging vertically
  still scrolls the page.
- **CH-8** 7D, 30D, 90D, 1Y, All and custom each show only points inside the
  range. All is the default.
- **CH-9** A custom range that is reversed, or wholly in the future, is refused
  with a message.
- **CH-10** All five modes match the definitions above on a hand-checked
  fixture, including a decrease, a gap and a baseline of 0. Total is the default.
- **CH-11 ★** An account with one count on record shows a dated dot labelled
  "First observation · no trend yet", with no line, change or percentage. It can
  be shared, and its preview image and embeds say the same.
- **CH-13** If the selected range holds one point of a longer history, Total shows
  the point. The other modes say more history is needed, not a flat line or a 0.
- **CH-12** An account with no points in the range stays in the legend, marked
  "No data in this range".

### Honest data

- **DA-1 ★** Observations, estimates and gaps look different in the chart,
  the preview image and embeds, and a visible key explains them.
- **DA-2** No solid line crosses a gap. If the two sides are joined, the join is
  visibly different and has no tooltip value.
- **DA-3 ★ (live)** The first lookup of an untracked account shows its current
  count, "Tracking since *date*", and that earlier counts are unknown. It does
  not wait for backfill.
- **DA-4 ★ (live)** Lookups on two UTC days leave two stored observations, each
  with time and source. The first is unchanged. Both survive a redeploy.
- **DA-5 (live)** A tracked account gains one observation per UTC day with
  nobody visiting. A missed day stays a gap.
- **DA-6** The page distinguishes: looking for past counts, none found, the
  archive could not be reached (it will be tried again), and no search made
  because backfill is off. The last is never shown as "none found".
- **DA-7** Backfill is off on the public site. Where it is on, backfilled points carry the date the count was true and link to
  their source.
- **DA-8** Any screen, image, embed or export made from fixtures says it is sample data.
- **DA-9** For any chart, every plotted number can be traced to an observation
  in the API response, or calculated from them by the definitions above.
- **DA-10** Any statement comparing accounts' growth, such as share text or a
  chart summary, uses only dates on which every named account has an observed
  count, and gives those dates. With fewer than two such dates it makes no
  growth claim. Lines in the growth modes still start at each account's own baseline.
- **DA-11 ★** The page and the preview image show the date of the latest count. If
  accounts differ, each account's date is clear.

### URL and sharing

- **SH-1 ★** `/talboren,shaharglazner?range=90d&mode=growth` opened in a
  private window shows those accounts, in that order, range and mode.
- **SH-2** Every change to accounts, range, mode or hidden lines updates the URL. Defaults are
  omitted. Back, forward and reload restore the chart.
- **SH-3** In a URL, an unknown range, mode or invalid date falls back to the
  default. Invalid usernames are named and the valid ones still draw.
- **SH-4** `/api`, `/og` and `/embed` alone open the X accounts with those names.
- **SH-5 ★** Copy link copies the current URL and confirms it. If the browser
  refuses, the link is shown for manual copying.
- **SH-6** Share to X opens a draft with a short text and the current URL.
  Nothing is posted automatically.
- **SH-7** PNG and SVG match the chart on screen: accounts, range, mode, theme
  and hidden lines. They include names, dates, the data key and the site
  address, and open correctly outside the browser.
- **SH-8** CSV has one row per observation in range: username, X user id, UTC
  time, followers, observed/estimated, source, source URL. No row for a gap.
  A display name starting with `=` cannot run as a formula.
- **SH-9 ★** The page's HTML, fetched without JavaScript, has a title and an
  `og:image` for that exact chart: accounts, range (including custom), mode and
  hidden lines.
- **SH-10 ★** The image is 1200×630, shows every visible account's name and line, is
  readable at 600 px wide, and looks deliberate with only one point per account.
- **SH-11 (live)** A link posted in a real X draft shows the large image.
- **SH-12** An unknown account or a provider failure still returns a valid image
  that says so, never a broken one.
- **SH-13 (on hold)** The README snippet shows the chart in a GitHub README, in light and
  dark, and links to the full chart. It stays off on the public site, which
  offers no iframe snippet either: see [X data rules](../architecture.md#x-data-rules), 8.
- **SH-14** Embeds state the date of their latest data and are cached for at most
  24 hours. Loading
  one repeatedly does not cause repeated paid reads.

### Homepage

- **HO-1** `/` shows a working search first, focused on desktop.
- **HO-2** `/` starts empty. It never draws a chart, a loading chart or space for
  one, only the search, links to comparisons and recent searches.
- **HO-3 (live)** Three to five comparisons each open a working chart at their own
  address. One is offered only when every account in it has at least two readings.
- **HO-4** There is no signup, onboarding, marketing section, feature card or sidebar.
- **HO-5** With the data provider down, the homepage still loads.
- **HO-6** Under the comparisons are the last 10 different accounts anyone searched for,
  newest first, never saying who. Each opens its chart. Before the first there is nothing.

### Accounts and failures

One failing account never hides the others (**ER-1 ★**).

| ID | Situation | What the visitor sees |
| --- | --- | --- |
| ER-2 | Renamed | An old link still works, shows the current name and "formerly @old", and keeps one continuous history |
| ER-3 | Old name now belongs to someone else | The current owner is shown. The two people's histories are never joined |
| ER-4 | Suspended | "@name is suspended on X". No display name, avatar, count or line, here or in images, embeds and exports. Never shown as 0 followers |
| ER-5 | Protected | "@name is protected on X". Otherwise as ER-4, even though X still gives the count |
| ER-6 | Never existed or deleted | "No X account called @name". Otherwise as ER-4 |
| ER-7 | Provider down or rate limited | Stored history and "Last updated *time*". With nothing stored: "Can't reach X right now" and a retry. Never "account not found" |
| ER-8 | Daily budget spent | As ER-7, saying new counts resume tomorrow. No request for a token |

- **ER-9** After ER-4, ER-5 or a deletion, stored data is deleted once a second
  read at least 24 hours later confirms it. If that read is normal, the history
  returns. An outage, rate limit or spent budget never triggers this.
- **ER-10 (live)** The site shows how to ask for an account's removal. Requests
  are completed within 24 hours and the account is not tracked again. Looking it
  up then shows "@name isn't available here", without the reason. Otherwise as ER-4.

### Quality

- **QA-1** Works in current Chrome, Safari and Firefox, and on a phone, without
  sideways scrolling or console errors.
- **QA-2** Everything works by keyboard with visible focus. Text meets WCAG AA
  contrast in light and dark. The chart has a text summary for screen readers.
- **QA-3 (live)** A chart from stored data appears within 2.5 seconds on a
  mid-range phone profile, the target in the QA test plan.
- **QA-4** `pnpm install && pnpm dev` on a clean checkout with no credentials
  gives a working app on sample data.

## Limits to plan for

- **Cost.** X lists [$0.010 per user read](https://docs.x.com/x-api/getting-started/pricing.md),
  charged at most once per user per UTC day (X calls that a soft guarantee).
  Reading each account daily is about $0.30 a month per account: 100 accounts
  is about $30 and 1,000 about $300. Because any visitor can start tracking,
  the budget guard must cover scheduled reads too. When it cannot cover
  everyone, read the most recently viewed accounts first and leave gaps for the rest.
- **Backfill is off by default**, and stays off on the public site until a
  maintainer accepts the policy risk. It may also find little: the Wayback Machine refused our server
  with "429 Too Many Requests" on 30 December 2026, so we could not check what it
  holds for the two milestone accounts. The first milestone must not depend on it.
- **X's rules.** The [X data rules](../architecture.md#x-data-rules) set out our
  cautious reading of X's policy. ER-4 to ER-6, ER-9, ER-10 and DA-7 follow them.
