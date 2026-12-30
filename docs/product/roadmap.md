# Roadmap

Order, not dates. Scope and test IDs are in the [MVP definition](mvp.md).

## 1. First milestone

Two real accounts on one chart, stored for good, reproducible from a link, with
a good preview image. **Done when** every criterion marked ★ passes on a deployed site.

Start daily tracking of the homepage accounts as soon as storage works. A day
not recorded usually cannot be recovered later.

## 2. MVP

The remaining criteria. Promote and polish sharing in this order: comparison
links, then social previews, then README embeds. All three stay in the MVP, and
one username still gives a chart.

If time is short, build in this order:

1. Failures, renames and staleness, because wrong data costs trust.
2. Ranges, modes, zoom and legend toggles.
3. README and website embeds, then PNG, SVG and CSV.
4. Autocomplete and homepage comparisons.

**Done when** QA passes every criterion, or a failure is listed as a known issue
and accepted by a maintainer.

**Before posting about growth:** every account in the post needs observed counts
on at least 7 shared dates. Estimates and sample data do not count. Until then,
posts may show first observations but claim no trend.

## 3. Learn before adding more

Demand is unproven. For the first 30 days after launch, count without
identifying visitors:

| Question | Signal |
| --- | --- |
| Is it useful with little history? | Share of charts with one observation; visits returning to the same chart |
| Do people compare? | Share of charts with two or more accounts |
| Do people share? | Link copies, X shares, exports, and visits arriving on a chart link |
| Do embeds spread it? | Number of sites and READMEs loading embeds |
| Can we afford it? | Paid reads per day, and accounts missed because of the budget |

No targets yet: there is no baseline, and invented ones would mislead.

## Backlog

Not in the MVP. Ordered by how well each fits a chart people share.

| Item | Why wait | Start when |
| --- | --- | --- |
| Milestones and milestone cards ("passed 10,000 on 3 March") | Needs observations on both sides of the date | Accounts have about 30 days of history |
| Posts annotated on spikes | Extra paid reads; timing is not proof of cause | Daily history is reliable |
| Milestone estimates ("20,000 by June") | A forecast, so it must look unlike data | Milestones exist, and we can test past forecasts |
| Trending accounts | Only covers accounts we track, which misleads if called "trending on X" | Enough accounts are tracked daily to rank fairly |
| Leaderboards | Same limit, and Soarlytics already does this | As above |
| Fastest growing by category | Needs trustworthy categories | Leaderboards are used |
| Browser extension | A second product to maintain | People ask for charts on X profiles |
| Public API | Ruled out for now by the [X data rules](../architecture.md#x-data-rules): X restricts redistributing its content | X's terms change, or X agrees |

Also worth considering, from the research:

- **Log scale**, for comparing small and large accounts. Percentage and aligned
  modes partly cover this.
- **CSV import of your own history**, always labelled as supplied by its owner.
  It could give people a past that no provider sells.
- **More archive sources.** Some archived Social Blade pages hold older counts,
  but coverage is patchy and reuse rights are unchecked.
  Backfill also has to be allowed on the public site first.

## Not planned

Signup, follower lists, unfollower alerts, engagement analytics, posting to X,
or filling gaps with invented numbers.
