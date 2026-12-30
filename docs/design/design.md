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
here. Where it and this page disagree, this page is right.

## 1. Principles

1. **Chart first.** No marketing section, sidebar or card sits above it.
2. **Never draw a number we do not have.** No smoothing, no interpolation across
   gaps, no invented starting point.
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
Try / chips suggestions on home, account chips on a chart page
Heading     dates or accounts   Sample data   range  mode  calendar
Chart       300px tall on phones, 420px from 640px
Key         Observed  Estimated  No data  ...  Last reading
Actions     Copy link  Share or embed  Download PNG  View as table
Footer      license, affiliation, source
```

### Header

56px tall, no border, not sticky. **Star** is a ghost `Button` with a 16px
outline star and the word "Star", linking to the repository. If a real count is
available and at least 10, add it after the word (`Star 1.2K`). Never show a
placeholder, and never hold up rendering for it. The theme button is icon only,
labelled "Switch theme".

### Homepage: [`home.html`](./mockups/home.html)

- Heading: "See and compare X follower counts over time". It is the only
  introduction.
- Search takes focus on load only on devices with a fine pointer, so phones do
  not open the keyboard.
- "Try" has up to four text links. Offer only accounts with at least two observed
  points in our own data. The list is a config file; do not hard-code it in the
  component. With no qualifying accounts, hide the row.
- The example is a real, interactive chart from that same list, with its line
  keys as the heading. In fixture mode it carries the **Sample data** badge.
- No Share actions here: there is nothing of the reader's to share yet.

### Chart page: [`compare.html`](./mockups/compare.html)

- The visible heading is replaced by a screen-reader-only `h1`: "Follower history
  for @a and @b". Search moves up and its button becomes "Add".
- Chips replace "Try" in the same position.
- The chart heading is the date range on show, for example "10 Jan 2025 to 30 Dec
  2026", or "First 719 days" when aligned.

### Search field

`InputGroup` with an `@` prefix, 44px tall at every width, with the button inside
the outline. Accept pasted lists separated by commas, spaces or new lines, with
or without `@`, and `x.com` or `twitter.com` profile links. Drop duplicates
silently. Suggestions from `/api/search` open under the field in a `Command`
list after 2 characters and a 150ms pause: avatar 20px, name, then `@username` in
muted text. Enter submits what was typed unless a suggestion is highlighted.

### Account chips

The chips are the chart's legend. Each is one 36px outline group (44px under
640px) with two buttons:

1. **Toggle**: line key, `@username`, latest count. `aria-pressed` is true while
   the line is on the chart. Off: name struck through and muted, key at 30%.
2. **Remove**: 16px cross, labelled "Remove @username".

Hovering or focusing a toggle fades the other lines to 20%. Hidden lines are not
part of the URL. Usernames never truncate below 15 characters, X's own limit.
"Clear all" appears from two accounts. Under 640px, four or more chips become one
sideways-scrolling row, so ten accounts never push the chart off the screen.

### Controls

| Control | Component | Notes |
| --- | --- | --- |
| Range | `ToggleGroup type="single"` | 7D, 30D, 90D, 1Y, All. Full width on phones |
| Mode | `Select` | Labels in the table below |
| Custom dates | `Button` opening `Popover` with range `Calendar` | `Sheet` under 640px |
| Reset zoom | Ghost `Button` | Only while a custom range is set |

A custom range leaves every preset unselected. Changing a control updates the
URL with `replaceState`; adding or removing an account uses `pushState`, so Back
undoes it.

| `mode` | Label | Y value | Y axis |
| --- | --- | --- | --- |
| `total` | Total followers | the count | see below |
| `growth` | Net change | count minus first count in range | includes 0, signed |
| `percent` | Percent change | the same, over the first count | includes 0, signed |
| `daily` | Daily change | change since previous reading, per day | includes 0, signed |
| `aligned` | Aligned at day 0 | the count | days since first point in range |

Net and percent change start at each account's own first reading in the range,
which may differ between accounts. If a first count is 0, percent change leaves
that account out and its chip says "No percent from 0". Daily change divides by
the days between two readings and is never drawn across a gap.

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

- 2px, straight segments, round joins. No curves, fills or shadows.
- Points have a 3px radius and a 1.5px background-colour ring. Draw them where
  neighbours on both sides are at least 16px away. Always draw a point at both
  ends of every unbroken run, and always draw the newest one at 4.5px.
- Direct labels: from 600px wide with up to four visible accounts, put
  `@username` 10px right of each line's last point, 12px/500, in text colour with
  a 3px background-colour outline. Push labels apart to at least 17px.

### Ten account colours

An account's colour and point shape come from its position in the URL. Slot 1 is
always blue with a circle. The page, social image and embeds therefore always
match. Removing an account moves later ones up a slot; hiding one does not.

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
| `observed` | 2px solid | filled | "Observed" |
| `estimated` | 1.5px dotted, dash `2 5`, round caps | hollow, 1.5px outline | "Estimated" |
| gap | none | the run's end points | "No data" |

A segment is dotted if either end is estimated. Estimates keep the full series
colour; do not fade them, or they fall below 3:1.

**What counts as a gap.** Work this out per source, before applying the range:

```text
limit(source) = clamp(3 x median interval between its readings, 7 days, 120 days)
break the line when interval > max(limit(source of a), limit(source of b))
```

Monthly archive snapshots therefore join up while a missed fortnight of daily
readings shows as a break. With one visible account, a bracket labelled "No data"
sits on the baseline under any gap at least 66px wide.

**Tracking started.** With one visible account: a 1px dotted vertical line in
`--chart-event` at `trackingStartedAt`, labelled "Tracking started 3 Aug 2026" at
the top, flipped to the left when it would not fit. With several: a 7px triangle
on the baseline in each account's colour. Omit it when aligned.

The key under the chart lists only the treatments in view, then the last reading.

### Reading the chart

- **Pointer:** a 1px crosshair snaps to the nearest reading. One tooltip lists
  every visible account, highest first: line key, `@username`, exact value.
  Add a second line, "Estimated" or "Observed, web archive", when it applies. An
  account with no reading within 8px says "No data". Never interpolate.
- **Tooltip:** 184 to 260px wide, 10px 12px padding, 14px from the crosshair,
  flipping sides at the edge, never outside the plot. It ignores the pointer.
- **Touch:** press or drag sideways to read; vertical drags scroll the page. The
  tooltip stays until the next tap elsewhere.
- **Zoom:** drag across the plot with a mouse to select dates (minimum 12px,
  `--chart-selection`). This sets a custom range in the URL. On touch, use
  presets or custom dates. The wheel always scrolls the page.
- **Keyboard:** the plot is one tab stop. Left and Right move one reading, Page Up
  and Page Down ten, Home and End to the ends, Escape closes the tooltip.
  Announce the tooltip text through a polite live region. Custom dates is the
  keyboard route to zoom.
- **Table:** "View as table" opens every visible reading as date, account,
  followers, type and source, with archive links. It is the text alternative to
  the chart.

### Motion

On first load lines draw left to right once, over 480ms. Tooltips and dimming take
120ms. Range and mode changes redraw at once: moving lines through values that
were never recorded would be misleading. While new data loads, keep the old chart
at 50% opacity. With reduced motion every duration is 0.

## 6. The first point

Mockup: [`first-point.html`](./mockups/first-point.html). A new account has one
reading, and this is the first thing most people will see. Present the count as
the result and the chart as something that has begun.

- The number leads: line key and `@username`, the exact count at 48px, then:
  > First point recorded today. We found no earlier history for this account, so
  > the chart starts here. Each new reading adds a point.
- If earlier history is still being fetched, use: "First point recorded today.
  Looking for earlier history." On a later day, replace "today" with the date.
- Promise no schedule in this text unless the backend guarantees one.
- The plot is shorter: 220px on phones, 260px from 640px. It shows one 6px point
  with a 13px ring at 35% opacity, near the left of a 30-day axis, on the
  "Tracking started" line. One Y label (the exact count), one X label (the
  date), a baseline and no gridlines.
- Hide range and mode: they have nothing to act on.
- Actions: "Copy link", then "Compare with another account", which focuses search.
- One new account beside others with history uses the normal chart; it is simply a
  point at the right with its label. Net, percent and daily change need two
  readings, so there its chip says "Needs 2 points".
