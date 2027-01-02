# Follower History design

Follower History answers one question: how has this X account's follower count
changed, and how does that compare with others? The chart is the answer, so it
is the largest thing on every page and everything else stays quiet.

- Tokens: [`tokens.css`](./tokens.css)
- Mark and favicon: [`mark.svg`](./mark.svg), [`favicon.svg`](./favicon.svg)
- Mockups: open any file in [`mockups/`](./mockups/) in a browser. Add
  `?theme=dark` or `?theme=light` to fix the theme. Names and numbers in them
  are invented and labelled as sample data.

`mockups/assets/chart.js` is a working reference for the geometry described
here, and its values match every case in `docs/qa/datasets`. What a number means is
defined in [architecture.md](../architecture.md) and
[mvp.md](../product/mvp.md); this page says how it looks. If they disagree, those
win.

## 1. Principles

1. **Chart first.** No marketing section, sidebar or card sits above it.
2. **Never draw a number we do not have.** No smoothing, no value inside a gap,
   no invented starting point.
3. **Colour belongs to data.** Controls are black, white and grey. The only other
   colours are focus, warning and error.
4. **One screen, shareable as it stands.** What you see is in the URL.
5. **Plain words.** Sentence case, no exclamation marks, no hype.

## 2. Identity

**Name.** "Follower History": two words, both capitalised, in full. Do not
shorten it to FH in the interface.

**Mark.** Three points rising left to right, each larger than the last. Each
point is one reading and the newest is the largest. It is one colour, always the
text colour: never a data colour, a gradient or a container.

**Wordmark.** Mark, 8px gap, then the name in Geist Sans 600, 16px,
letter-spacing -0.02em. The mark is 18px beside 16px type (1.1 times the type
size elsewhere). Keep clear space of one mark width around it. Use the mark
alone only for the favicon and avatars.

**Favicon.** `favicon.svg` follows the system theme. Also export a 180x180
`apple-touch-icon.png`: the `#171717` mark, 96px, centred on white.

**Affiliation.** The footer always says "Not affiliated with X Corp." Do not use
the X or Twitter logo, or X blue as an interface colour.

## 3. Foundations

Import `tokens.css` once, before Tailwind's theme mapping. The names are
shadcn/ui's, so components need no restyling:

```css
@import "tailwindcss";
@import "../../../docs/design/tokens.css"; /* or copy the file into apps/web */
@custom-variant dark (&:is(.dark *));
@theme inline {
  --color-background: var(--background);
  --color-foreground: var(--foreground);
  --color-popover: var(--popover);
  --color-popover-foreground: var(--popover-foreground);
  --color-primary: var(--primary);
  --color-primary-foreground: var(--primary-foreground);
  --color-secondary: var(--secondary);
  --color-secondary-foreground: var(--secondary-foreground);
  --color-muted: var(--muted);
  --color-muted-foreground: var(--muted-foreground);
  --color-accent: var(--accent);
  --color-accent-foreground: var(--accent-foreground);
  --color-destructive: var(--destructive);
  --color-border: var(--border);
  --color-input: var(--input);
  --color-ring: var(--ring);
  --font-sans: var(--font-sans);
  --font-mono: var(--font-mono);
  --radius-sm: 4px;
  --radius-md: var(--radius);
  --radius-lg: var(--radius-surface);
}
```

**Theme.** Follow the system until the reader chooses, then store `light` or
`dark` in `localStorage`. Set the class from a small inline script in `<head>`
so the page never flashes.

**Type.** Geist Sans for everything except chart axis labels and code, which use
Geist Mono. Self-host with `@fontsource-variable/geist` and
`@fontsource-variable/geist-mono`; make no request to a font CDN. Use tabular
numerals wherever numbers can change in place.

| Role | Size / line | Weight |
| --- | --- | --- |
| Page heading | 20/28, 24/32 from 640px, -0.02em | 450 |
| Chart heading | 16/24 | 450 |
| Input, first-point text | 16/24 | 400 |
| Controls, chips | 14/20 | 500, values 400 |
| Axis, chart key, footer | 12/16 | 400 |
| First-point figure | 48/52, -0.04em | 600 |

**Space.** 8px inside a group, 12px from search to chips, 16px from controls to
plot, 24px from chart key to actions, 32px above the chart heading.

**Shape.** 6px on controls, 8px on popovers and dialogs. Hairlines are 1px. Only
floating things have a shadow.

## 4. Page layout

One column, 1080px maximum, 16px gutters on phones and 24px from 640px. The same
order at every width:

```text
Header      wordmark                              Star   theme
Search      [ @ username, username          Show history ]
Try / chips suggestions and recent searches on home, account chips on a chart page
Heading     dates               Sample data   range  mode  calendar
Chart       300px tall on phones, 420px from 640px
Key         Observed  Estimated  No data  ...  Last reading
Actions     Copy link  Share to X  Save image  View as table
Footer      license, affiliation, remove an account, source
```

The homepage has only the header, search, "Try", recent searches and footer.

### Header

56px tall, no border, not sticky. **Star** is a ghost `Button` with a 16px
outline star and the word "Star", linking to the repository. If a real count is
available and at least 10, add it after the word (`Star 1.2K`). Never show a
placeholder, and never hold up rendering for it. The theme button is icon only,
labelled "Switch theme".

### Footer

12px muted text above a hairline. Left: "Open source under the MIT license. Not
affiliated with X Corp." Right: "Remove an account", then "Source on GitHub".
"Remove an account" opens an email to me@tal.bo with the subject "Remove an account: @",
so that requests stay private.

### Homepage: [`home.html`](./mockups/home.html)

- Heading: "See and compare X follower counts over time". It is the only
  introduction.
- Search takes focus on load only on devices with a fine pointer, so phones do
  not open the keyboard.
- The page always starts empty: no chart, no loading chart, no space for one and no
  Share actions. Under the search there are only links.
- "Try" has up to five text links, from a config file. Offer a comparison only
  when every account in it has at least two stored observations. With none, the row
  is blank. A link opens the comparison at its own address.
- "Try" is always one line: 44px tall under 640px and on touch screens, 36px otherwise,
  centred, as wide as the search field, 16px between items. It shows the links that fit
  whole, in the config's order, and stops at the first that does not; the first always
  shows. A link that does not fit is out of the page for keyboards and screen readers too.
  Nothing wraps, scrolls sideways or is cut off, and the line keeps its height with no
  links. Put short pairs first, so that a phone has room for two.
- "Recent searches" lists everyone ever searched for, the latest search first, as wide as the search
  field: a 20px avatar, display name, @username, a graph of the last 7 days, the change
  in that time and the latest stored count, under a 12px muted header. A 1px `--border` line sits above each row. The whole row is the
  link. Rows are 36px, or 44px under 640px and on touch screens; under 640px the
  username goes below the name. The username is never cut off; the name is. A count over
  48 hours old is left out. We do not show when a search was made. With no entries there
  is no header. The rows have no link to X: the chart they open has it, and a second
  target would compete with the row. The space for the rows is always kept, so nothing moves when they
  arrive.
- Only the rows scroll. The header, search and footer stay where they are, and the list
  takes the height left in the window, up to ten rows at once. More load before the end is
  reached. Until they arrive the last row says "Loading…", or "Couldn’t load more." with a
  "Try again" button. In a window too low for that (under
  480px, or 540px when narrower than 640px) the whole page scrolls.
- Heading, search and links share a centred column, 640px at most, that starts 16% of
  the window's height below the header, or less in a low window to leave room for rows.
  The footer sits at the bottom of the window. The position does not depend on the links,
  so nothing moves when they arrive.
- Below 640px the heading is at most 300px wide, so it takes two lines in Geist and in
  the fallback font. Nothing moves when Geist loads.

#### The 7-day graph

A small line in each row says which way the count is going; the number beside it says by
how much. `mockups/assets/trend.js` is a working reference. Add `?data=start` (the second
day of tracking), `widest` or `none`, and `?try=1` to `3`, to the mockup.

| | From 640px | 375 to 639px | Below 375px |
| --- | --- | --- | --- |
| Graph | 96 x 20px | 48 x 24px | None: the username needs the room |
| Change | 56px column, 14/20 | Under the count, 12/16 | Under the count, 12/16 |
| Count | 56px column | 50px column | 50px column |
| Header | "Last 7 days", "Followers" | "Last 7 days", "Followers" | "Followers, 7 days" |

Columns are 8px apart and the same in every row. If the "Sample data" badge leaves no room
below 375px, the header says only "Followers".

- **Time:** the same 8 UTC days for every row, from 7 days ago on the left to today on the
  right, one point a day: that day's last observed count. A short history is a short line
  at the right. It is never stretched to fill the space. Estimates are left out.
- **Height:** each row has its own scale. The full height is the largest of: the difference
  between the highest and lowest point, 1% of the latest count, and 10 followers. The line
  is centred in it. So +1 on 39 followers stays almost flat, and only a change of 1% or
  more in the week uses the full height.
- **Line:** 1.5px, straight segments, `--chart-1`, the colour the account has on its own
  chart, with a 2.25px-radius dot on the newest point. No fill, axis, tooltip or animation.
- **Direction is not coloured.** Green and red would call a loss bad, and the sign says it
  without colour.
- **Change:** newest point minus the oldest point in the graph, muted, with its sign: "+7",
  "−59", "0". Same number format as the count.

| Days with a reading | Graph | Change |
| --- | --- | --- |
| None, or the count is over 48 hours old | Blank, like the count | Blank |
| 1 | The dot alone | Blank. On phones the count is centred in the row |
| 2 or more | Line | Number |
| All the same | Level line in the middle | "0" |
| A day or more missing | 1px `--chart-gap` dashes, `2 2`, across the missing days. A lone day between gaps is a 1px-radius dot | Number |

The graph is hidden from screen readers. The row's link says it in words: "Sample Ada
@sample_ada 949 followers, up 7 since 23 Dec", "down 59 since", or "no change since", with
the date of the oldest point. With one reading it stops after "followers". This is the same
at every width.

### Chart page: [`compare.html`](./mockups/compare.html)

- The visible heading is replaced by a screen-reader-only `h1`: "Follower history
  for @a and @b". Search moves up and its button becomes "Add".
- Chips replace "Try" in the same position.
- The chart heading is the date range on show, for example "10 Jan 2025 to 30 Dec
  2026", or "First 719 days" when aligned.

### Search field

`InputGroup` with an `@` prefix, 44px tall at every width, with the button inside
the outline. Accept pasted lists separated by commas, spaces or new lines, with
or without `@`, and `x.com` or `twitter.com` profile links. After adding, clear the
field and keep focus in it. For an account already shown, say "@name is already on
the chart" under the field. Suggestions from `/api/search` open under the field in a `Command`
list after 2 characters and a 150ms pause: avatar 20px, name, then `@username` in
muted text. Enter submits what was typed unless a suggestion is highlighted.

### Account chips

The chips are the chart's legend. Each is one 48px outline group with three parts:

1. **Toggle**: line key, 28px round avatar, then two lines: display name (14/16,
   500), and `@username` (12/16, muted) with the latest count (12/16, 500).
   `aria-pressed` is true while the line is on the chart. Off: name struck through
   and muted, key at 30%.
2. **View on X**: a link to `https://x.com/<username>` in a new tab, with
   `rel="noopener"`. See below.
3. **Remove**: 16px cross in a target 32px wide, 40px on phones and touch screens,
   labelled "Remove @username".

**View on X.** A 1px `--border` line separates the link from the toggle, which has 8px
of padding before it. The link never changes the chart.

- **One chip:** the words "View on X" (14/20, 500, text colour), a 4px gap and a 16px
  arrow pointing up and right, with 8px at each side. Below 375px only the arrow fits.
- **Several chips:** only the arrow, muted, in a target as wide as the remove button.
  Its tooltip says "View on X". Every chip has it, so the order is always toggle, link,
  remove.
- **Accessible name**, with or without the words: "View on X: @username (opens in a new
  tab)".
- Do not use X's logo. Beside the remove cross it would look like a second one.
- **Which accounts:** those with a toggle, hidden ones included, so also stored accounts
  while X cannot be reached. A renamed account links to its current username, never the
  old one. A chip that is loading or has a reason instead of a count (suspended,
  protected, not found, not available here, not read yet) has no link, and neither has
  the message in the plot's place.

If an avatar is missing or fails, show the first letter on `--muted`. Truncate the
display name at 20 characters; never truncate a username: the count goes below it, and a
name wider than the chip breaks onto a second line. Isolate display names
with `<bdi>`, since they may be right-to-left.

Hovering or focusing a toggle fades the other lines to 20%. Toggling writes `hide`
to the URL and rescales the axis. With every line hidden, the plot says "All
accounts are hidden. Select one above to show it." "Clear all" appears from two
accounts. Under 640px, four or more chips become one sideways-scrolling row, so
ten accounts never push the chart off the screen.

### Controls

| Control | Component | Notes |
| --- | --- | --- |
| Range | `ToggleGroup type="single"` | 7D, 30D, 90D, 1Y, All. Full width on phones |
| Mode | `Select` | Labels in the table below |
| Custom dates | `Button` opening `Popover` with range `Calendar` | `Sheet` under 640px |
| Reset zoom | Ghost `Button` | Only while a custom range is set |

A custom range leaves every preset unselected. Every change updates the URL, and
Back steps through them. Reversed or future dates are refused under the calendar:
"Choose an end date after the start date" or "Choose dates up to today".

| `mode` | Label | Y axis |
| --- | --- | --- |
| `total` | Total followers | see "Where the Y axis starts" |
| `growth` | Net growth | signed, includes 0 |
| `percent` | Percentage growth | signed, includes 0 |
| `daily` | Daily change | signed, includes 0 |
| `aligned` | Aligned at day 0 | net growth, signed, includes 0; X is "Day 0", 100, 200 |

When an account cannot be drawn in the current view its chip stays, and the reason
replaces the count:

| Case | Chip text |
| --- | --- |
| No reading in the range | "No data in this range" |
| One reading, any mode but Total | "Needs more history" |
| Percentage growth from 0 | "Not available from 0" |

If no account can be drawn, keep the axes' space and centre the same sentence in
the plot.

## 5. Chart

Hand-drawn SVG is enough here, and lets `apps/web`, the social image and the
README embed share one drawing function in `packages/core`. If a library is used
instead, all three outputs must still match these rules.

### Frame and axes

- Horizontal gridlines only: 1px `--chart-grid`. Baseline and zero line: 1px
  `--chart-axis`. No vertical axis line, border or background.
- Y labels: left, 12px Geist Mono, `--chart-label`, 10px from the plot, about
  5 steps (4 under 340px tall) on 1, 2, 2.5 or 5 times a power of ten. Compact
  format: `950`, `12.5K`, `1.25M`; exact counts such as `12,512` go in tooltips. Never two equal
  labels.
- X labels: centred under 4px ticks. Months over 100 days, days below. January
  shows the year instead of "Jan", and the first label carries the year if it is
  not January. Drop a label rather than rotate or overlap it.
- **Where the Y axis starts.** Totals start at 0 when the lowest visible value is
  under half the highest. Otherwise the axis fits the data and the key adds "Axis
  starts at 10,000". No log scale.
- The X domain ends now, not at the last reading, so staleness is visible.

### Lines and points

- 2px (1.5px in the homepage's small graphs), straight segments, round joins. No curves, fills or shadows.
- Points have a 3px radius and a 1.5px background-colour ring. Draw them where
  neighbours on both sides are at least 16px away. Always draw a point at both
  ends of every unbroken run, at 2px radius if a neighbour is within 8px. Always
  draw the newest one at 4.5px.
- Direct labels: from 600px wide with up to four visible accounts, put
  `@username` 10px right of each line's last point, 12px/500, in text colour with
  a 3px background-colour outline. Push labels apart to at least 17px.

### Ten account colours

Each colour has a fixed point shape. Accounts take slots 1 to 10 in URL order, so
slot 1 is always blue with a circle. On the page, removing or hiding an account
does not repaint the others, and a new account takes the lowest free slot.
Downloads use the colours on screen. A link carries only the order, so after a
removal a reopened link, its social image and its embed number the slots afresh.

| Slot | Shape | Light | Contrast on white | Dark | Contrast on black |
| --- | --- | --- | --- | --- | --- |
| 1 | circle | `#2867ff` | 4.7 | `#43a4fc` | 8.0 |
| 2 | square | `#ff43a9` | 3.2 | `#cd187c` | 4.0 |
| 3 | triangle up | `#00846a` | 4.7 | `#01da9a` | 11.5 |
| 4 | diamond | `#ad5407` | 5.2 | `#a26100` | 4.3 |
| 5 | triangle down | `#6519ce` | 8.1 | `#7e57f1` | 4.5 |
| 6 | circle | `#9a9600` | 3.1 | `#eedc2d` | 14.9 |
| 7 | square | `#0f9dd5` | 3.1 | `#9ddcfd` | 14.1 |
| 8 | triangle up | `#8e0560` | 9.0 | `#bd84b1` | 7.1 |
| 9 | diamond | `#00508c` | 8.3 | `#0574a5` | 4.1 |
| 10 | triangle down | `#5e4507` | 9.0 | `#d19e03` | 8.6 |

The set was found by search, not picked by eye. Every one of the 45 pairs, not
only neighbours, was measured in OKLab (x100) with full protanopia and
deuteranopia simulated: the closest pair is 10.0 apart in light and 10.2 in dark,
against a target of 8. With typical vision the closest is 16.1 and 16.5, against
15. Under tritanopia, which is much rarer, the closest is 6.9 and 6.5, below the
target; the shapes, direct labels and tooltip carry identity there. Some colours
are unusually dark or pale because that spread in lightness is what separates
ten lines. Do not tune one alone.

Series colour is for marks only. Text beside a mark uses a text colour.

### Observed, estimated, no data

| Data | Line | Point | Words |
| --- | --- | --- | --- |
| `observed` | 2px solid, account colour | filled | "Observed" |
| `estimated` | 1.5px dotted, dash `2 5`, round caps, account colour | hollow, 1.5px outline | "Estimated" |
| gap | 1px dashed `4 4`, neutral `--chart-gap` | none | "No data" |

- A segment is dotted if either end is estimated. In every other mode, a value
  worked out from an estimate is an estimate, so a line whose baseline was
  estimated is dotted throughout.
- Estimates keep the full account colour. Fading them would drop below 3:1.
- **A gap** is one or more whole UTC days without a reading. The dashed join only
  helps the eye follow one account between readings. It is grey because it is not
  data, and it has no tooltip. Daily change leaves the space empty instead.
- Sparse archive history therefore looks like separate points on a grey thread,
  and daily tracking like a solid line. That contrast is intended.

**Tracking started.** With one visible account: a 1px dotted vertical line in
`--chart-event` at `trackingStartedAt`, labelled "Tracking started 3 Aug 2026" at
the top, flipped to the left when it would not fit. With several: a 7px triangle
on the baseline in each account's colour. Omit it when aligned.

The key under the chart lists only the treatments in view, then the last reading.

### Reading the chart

- **Pointer:** a 1px crosshair snaps to the nearest reading. One tooltip lists
  every visible account, highest first: line key, `@username`, exact value.
  A second line says "Observed" or "Estimated", plus "web archive" for that source.
  Dates are UTC. Never interpolate.
- **Accounts read at other times:** accounts are not all read at once. The row shows
  the account's nearest reading within 8px of the crosshair, or else its latest
  earlier one. Unless that was read in the minute in the heading, its value is muted
  and regular weight, and the second line gives its own time: "Observed, read 30 Dec,
  21:40 UTC", with the year when it is not the heading's. From a day apart it adds
  the distance: ", 4 days earlier". The marker sits on the reading itself, not on the
  crosshair. Net growth and percentage growth work the same way.
  - *Before the first reading:* "Not tracked yet", then "Tracking started 30 Dec,
    15:30 UTC". When tracking had started but the range has no reading so far: "No
    reading yet", then "First in this range 2 Jan, 12:00 UTC".
  - *Daily change* belongs to one day and is never carried to another, however close.
    A day without one says "No daily change", then "Needs a reading on this day and
    the day before", or "Not tracked yet" before the day tracking started.
  - *Aligned* gives the day as well: "read on day 3, 2 Jan 2026, 12:00 UTC". A day the
    account is too young to have says "Not reached yet", then "Last reading on day 3".
- **Tooltip:** 184 to 260px wide, 10px 12px padding, 14px from the crosshair,
  flipping sides at the edge, never outside the plot. It ignores the pointer.
  With too many accounts for the height of the plot, it moves up, then grows as wide as
  its longest line, up to the plot, so second lines need not wrap. If that is not enough,
  as on a phone with 7 to 10 accounts, each account gets one line. Between name
  and value it then keeps only what must not be missed: "Est." for an estimate, and
  for a reading away from the crosshair its date ("30 Dec"), its time on the same day
  ("21:40"), or its day when aligned ("day 3"). The live region and the table keep the rest.
- **Touch:** press or drag sideways to read; vertical drags scroll the page. The
  tooltip stays until the next tap elsewhere.
- **Zoom:** drag across the plot with a mouse to select dates (minimum 12px,
  `--chart-selection`). It snaps outwards to whole UTC days and sets a custom range. On touch, use
  presets or custom dates. The wheel always scrolls the page.
- **Keyboard:** the plot is one tab stop. Left and Right move one reading, Page Up
  and Page Down ten, Home and End to the ends, Escape closes the tooltip.
  Announce the tooltip text, always with its second lines in full, through a polite live region. Custom dates is the
  keyboard route to zoom.
- **Table:** "View as table" opens every visible reading as date, account,
  followers, type and source, with source links, newest first. It is the text
  alternative to the chart. The SVG's own label is one sentence: accounts, mode,
  range and each latest count.

### Motion

On first load lines draw left to right once, over 480ms. Tooltips and dimming take
120ms. Range and mode changes redraw at once: moving lines through values that
were never recorded would be misleading. While new data loads, keep the old chart
at 50% opacity. With reduced motion every duration is 0.

## 6. The first point

Mockup: [`first-point.html`](./mockups/first-point.html). A new account has one
reading, and this is the first thing most people will see. Present the count as
the result and the chart as something that has begun.

- The number leads: line key and `@username`, the exact count at 48px, then
  "First observation · no trend yet" (16/24, 500).
- Below, muted: "Tracking since 30 Dec 2026." followed by one sentence about the
  past, which depends on the search for earlier counts:

  | Search | Sentence |
  | --- | --- |
  | Still running | "Looking for earlier counts." |
  | Finished, nothing found | "No earlier counts were found." |
  | Source unreachable | "We couldn't check for earlier counts. We'll try again later." |
  | Not switched on | "Earlier counts are unknown." |

  Under a chart with several accounts, each state gets one line that names its
  accounts: "Earlier counts are unknown for @a and @b." Once a finished or
  switched-off account's line shows earlier counts, it needs no sentence.

- Show the count at once. When earlier counts arrive, replace this view with the
  normal chart without moving search or chips.
- Promise no schedule for the next reading.
- The plot is shorter: 220px on phones, 260px from 640px. It shows one 6px point
  with a 13px ring at 35% opacity, near the left of a 30-day axis, on the
  "Tracking started" line. One Y label (the exact count), one X label (the
  date), a baseline and no gridlines.
- Hide range and mode: they have nothing to act on.
- Actions: "Copy link", "Share to X", "Save image", then "Compare with another account",
  which focuses search. "Save image" has no other formats here: there is one number.
- One new account beside others with history uses the normal chart; it is simply a
  point at the right with its label.

## 7. States

Mockup: [`states.html`](./mockups/states.html), with a menu for every state below.

Put a message where its cause is. A typing mistake is explained under the field, a
problem with one account on that account's chip, and a problem with the service
above the chart. Never use a full-width banner or hide a working chart.

Use the `warning` triangle for account and service messages and `destructive` for
input errors, always with words. Messages about input use `role="alert"`; the rest
use `role="status"`.

### Under the field

| State | Copy |
| --- | --- |
| Not a username | "“not a user!” isn’t an X username. Use letters, numbers and underscores, up to 15 characters." |
| Already shown | "@name is already on the chart." |
| Eleventh account | "Up to 10 accounts. Remove one to add another." |

Keep what was typed so it can be corrected.

### On the chip

An account that cannot be drawn keeps a chip so it can be removed. It has a dashed
`--input` outline, the warning icon instead of line key and avatar, `@username`,
and the reason. It uses no colour slot, and the others still draw. If it is the
only account, a message takes the plot's place and the controls, key and actions
are hidden.

| State | Chip | Message when alone |
| --- | --- | --- |
| `not_found` | "No X account with this name" | **No X account called @name**. Check the spelling. It may also have been renamed or deleted. |
| `suspended` | "Suspended on X" | **@name is suspended on X**. We don’t show follower history for suspended accounts. |
| `protected` | "Protected account" | **@name is a protected account**. We only show follower history for public accounts. |
| `unavailable` | "Not available here" | **@name isn’t available here** |
| Provider down, nothing stored | "Not read yet" | **Can’t reach X right now**. We have no stored counts for @name yet. [Try again] |
| Budget spent, nothing stored | "Not read yet" | **No new accounts today**. Today’s limit for new readings is used up. Try again tomorrow. |
| `rate_limited`, nothing stored | "Not read yet" | **No more new accounts for you today**. You have looked up many new accounts today. Try again tomorrow. |

`unavailable` means the account was removed on request. Give no reason and no second
sentence, and do not hint at one elsewhere.

For suspended, protected, missing and `unavailable` accounts show only the username
that was requested: no display name, avatar, count or date, even if we once stored
them. This holds on the page and in every image and export.

**Renamed.** A normal chip, with "formerly @old" in place of the count. The
history is one unbroken account. If its date must be shown (see "Last reading"), put
the count and date on a third line and let the chip grow to 64px.

### Above the chart

A bordered row, 16px under the chips: icon, sentence, and at most one text button.

| State | Copy | Button |
| --- | --- | --- |
| `provider_unavailable`, stored data | "Can’t reach X right now. Showing stored counts." | Try again |
| `rate_limited`, stored data: the visitor's daily allowance is used up | "You have looked up many new accounts today. Showing stored counts. Try again tomorrow." | None |
| HTTP 429 from our API, stored data | "Too many requests. Showing stored counts. Try again in a minute." | Try again, once the wait is over |
| `budget_exhausted`, stored data | "Today’s limit for new readings is used up. Showing stored counts. New counts resume tomorrow." | None |
| Our own API fails or the reader is offline | "Can’t load follower history. Check your connection." | Try again |
| Link with more than ten accounts | "This link has 11 accounts. Showing the first 10. Left out: @name." | None |
| Link with invalid names | "Left out of this link: “name!”. That isn’t an X username." | None |

Show one row at a time, in this order: our API, provider, budget, link problems.
Combine link problems into one row.

### In the chart

- **Loading.** The frame appears at once: chip with the typed username, gridlines,
  disabled controls. No spinner, and no placeholder line that looks like data.
  Fade `--muted` blocks in only after 200ms. When adding to an existing chart, keep
  the chart as it is and show only the new chip as loading.
- **Last reading.** This is the latest reading on record, even if the range ends
  earlier. Compare the UTC days of all accounts with a line, hidden ones included:

  | Last readings | Chips | Key |
  | --- | --- | --- |
  | Same day, within 48 hours | Count: "18.5K" | "Last reading 30 Dec 2026, 09:00 UTC" |
  | Same day, over 48 hours ago | Count and date: "17.8K on 12 Dec" | "Last reading 12 Dec 2026, 09:00 UTC, 18 days ago" |
  | Different days | Count and date on **every** chip, recent ones too | "Last reading dates are shown on each account" |

  With several accounts read on the same day, the key gives the earliest time. Add
  the year on a chip when it is not the current year: "17.8K on 12 Dec 2025". The
  toggle's accessible name includes the count and date. With ten accounts on a phone
  the dates scroll with the chips; the table lists them all.
- **Stale line.** The line simply ends; the empty space to the right is the message.
  Never extend it.
- **Nothing to draw.** See the chip reasons in section 4.
- **Everything hidden.** "All accounts are hidden. Select one above to show it."

**Sample data.** Whenever `fixture` is true, the outlined **Sample data** badge
sits beside the chart heading, and the words "Sample data" appear in every image,
embed and export. It cannot be dismissed.

## 8. Sharing

Mockup: [`share.html`](./mockups/share.html), with `?open=download` (the other formats),
`copied` or `readme`.

| Control | Component | Behaviour |
| --- | --- | --- |
| Copy link | Primary `Button` | Copies the address, then a `Sonner` toast: "Link copied". If refused, a `Dialog` shows the link selected |
| Share to X | Outline `Button`, words only, no logo | Opens a draft: "Follower history for @a and @b" and the link. It makes no claim about growth |
| Save image | Outline `Button` with a download icon | One click saves the PNG. No menu, dialog or toast: the browser shows the download |
| Other formats | `DropdownMenu` on an arrow `Button`, joined to Save image in a `ButtonGroup` | "SVG Scalable image" and "CSV Every reading in range" |
| View as table | Ghost `Button` | Opens the table below the chart |

**Save image.** The two buttons share one outline with a 1px line between them. The arrow
is 36px wide, 44px on phones and touch screens, and named "Other formats". Its menu opens
above it. Under 640px it opens below the row at full width. A second click while the PNG is
being made does nothing. If it fails: "Couldn’t make the image. Try SVG under Other
formats." On the first point, where there is no menu: "Couldn’t make the image. Try again."
Below 375px the action buttons lose their icons, except the arrow, so the row takes two
lines at 320px as it does at 390px.

**Embeds are on hold.** The [X data rules](../architecture.md#x-data-rules) keep both
embeds off the public site. Do not show an Embed button, a disabled one or a
"coming soon" note there. The two designs below are for builds where they are
switched on.

### Social image: [`social.html`](./mockups/social.html)

1200x630, 56px margins, no border. Add `?case=one`, `ten`, `two-dates`,
`ten-dates`, `missing` or `removed`, and `&theme=dark`.

- **Homepage:** it has no chart, so its image is only the mark and the name, centred on
  white: `apps/web/public/social.png`, drawn from [`social-home.svg`](./social-home.svg)
  in Geist. The rest of this section is about charts.
- **Order:** accounts, chart, key, then mark and name on the left with the last
  reading on the right. There is no headline; the chart is the statement.
- **Type:** Geist, embedded in the renderer. Account names 32px for up to three
  accounts in 362px columns; 22px in four columns of 272px beyond that. Axis 22px
  mono, key 20px, wordmark 26px, last reading 24px. At 600px wide the smallest text
  is still 10px.
- **Different last-reading days:** put "Read 12 Dec 2026" in muted text under every
  account name, always with the year, and leave the date out of the bottom right.
  Compare only the accounts drawn in the image. Up to three accounts: 22px, 29px
  below the name. Four to ten: 20px, 26px below, in rows 60px apart. The first name's
  baseline is at 68px and the chart starts 46px (up to three) or 40px below the last
  name's baseline, so ten accounts leave a 256px chart.
- **Marks:** exactly twice the page: 4px lines, 9px newest point, 2px gap dashes.
  No direct labels and no tracking marker.
- **One observation:** the count at 160px and 600 weight, "First observation · no
  trend yet" at 30px, "Tracking since" at 28px, and the single ringed point on an
  open baseline to the right.
- **Nothing to show:** the message from section 7 at 56px with its explanation at
  28px, if it has one. Always return an image.
- **Some accounts fail:** draw the others and say nothing about the failure. The page
  names them.
- **An account in view without a line** has the reason under its name, for example "No
  data in this range".
- **Address:** the site's address stands beside the name, at 20px in muted text.
- **Several accounts fail and none draws:** "None of these accounts can be shown",
  naming up to three, then "and 2 more". For `rate_limited`: "No counts for @name yet",
  because the visitor who used up the allowance is not the one who sees the image.
- **Theme:** link previews are always light, because the reader's theme is
  unknown. "Save image" uses this same frame in the theme on screen.
- For a mode other than Total or a range other than All, add it before the date:
  "Net growth, last 90 days. Last reading 30 Dec 2026". If the dates are under the
  names, it stands alone.

### README image: [`embeds.html`](./mockups/embeds.html)

`/embed/:accounts.svg`: 800x420 viewBox, 8px corners, 1px `--border` outline and a
solid background, so it stays readable on any page. Page-sized marks. An SVG in an
`<img>` cannot load fonts, so use system font stacks and leave 15% spare width for
text. Write literal colours, not CSS variables. Include `role="img"`, a label and a
`<title>`. Different last-reading days follow the social image's rule, with 12px dates.
The files in `mockups/assets/embed-*.svg` are examples of the output.

Where this embed is switched on, an outline **Embed** button follows "Share to X". It
opens a `Dialog` (a `Sheet` from the bottom under 640px) with a preview, the code
and "Copy code", which reads "Copied" for 2 seconds. The code links to the full
chart and uses `<picture>` for both themes. Use the site's real address;
`example.com` in the mockup is a placeholder.

### Iframe: [`iframe.html`](./mockups/iframe.html)

Sample data only, for local use. No interface offers its code. Fills its frame, from 280x280 up; the suggested height is 400px. It keeps the
tooltip, touch and keyboard reading. It has no search, controls, zoom or legend
toggles. Line keys sit above, the data key and last reading below, and "Open in
Follower History" at the bottom right opens a new tab. It follows
`prefers-color-scheme` unless `theme` is set.

## 9. Accessibility

- Text is at least 4.5:1, and chart lines and control outlines that identify a
  control at least 3:1. The faint `--border` on chips, range and mode controls is
  decoration: their text identifies them. Do not use it for the search field.
- Focus is a 2px `--ring` outline, 2px away, on everything that can take it.
- Tab order: wordmark, Star, theme, search, chips (toggle, View on X, remove), controls,
  chart, actions, footer. Range is one stop with arrow keys inside, as `ToggleGroup`
  does. Removing a chip moves focus to the next chip, or to search if none is left.
- Under 640px every target is at least 44px tall; chip remove buttons and
  View on X arrows are 40px wide by 48px tall.
- Announce politely: account added, loading finished, link copied.
- At 200% zoom and at 320px nothing scrolls sideways except the chip row.

## 10. Before calling a screen done

1. Looks right at 320, 390 and 1280px, in light and dark.
2. Works with only a keyboard, and with reduced motion.
3. One, two and ten accounts; one observation; a gap; an estimate.
4. Nothing on it is an invented number, and sample data says so.
