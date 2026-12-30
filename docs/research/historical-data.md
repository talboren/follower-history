# Historical follower data: what we can use, and what it costs

Checked 30 December 2026. This is a product reading of public terms, not legal advice.

**Labels.** *Verified*: read in the original source, or measured by us. *Reported*: a
vendor, the press or a search summary says so. *Estimate*: our arithmetic or judgement.

## Recommendation

1. **Collect from today with the official X API, polling adaptively under a hard
   cap.** No source we found sells licensed past counts for any X account. History
   exists only where someone recorded it.
2. **Ask X in writing before growing.** Its terms do not clearly allow a public site
   that stores count history. Social Blade, the closest precedent, was told in 2025 to
   move to an Enterprise plan and dropped X instead (reported).
3. **Fill in the past through account owners**, who upload their X Analytics export.
4. **Hold Wayback Machine imports.** The data is good up to about early 2023, but two
   permissions are missing (below).
5. **Do not build on scraping resellers, Social Blade, or a public dataset.**

**Spending to approve: at most $55 a month.** $50 of X API credits as a fixed limit
with auto-recharge off, plus $5 for Cloudflare Workers Paid, before tax. The $50 buys
5,000 account reads: about 1,700 accounts polled adaptively, or 166 polled daily.
Nothing has been bought.

**The main risk is permission.** X can end access for any reason, and we must then
delete everything we got from it. The archive cannot be our moat on these terms.

## What X's terms allow

Sources, all verified in the original:
[Developer Agreement](https://docs.x.com/developer-terms/agreement) (updated 27 April 2026),
[Developer Policy](https://docs.x.com/developer-terms/policy) and
[Restricted uses](https://docs.x.com/developer-terms/restricted-use-cases) (both undated).
"X Content" includes profile information, copies and derivative works.

| We want to | Answer | Why |
| --- | --- | --- |
| Store count history | **Unclear** | Storage is allowed, but stored content must be kept "up to date with the current state of that content on X", and changed or deleted when X's copy is. The terms never mention keeping old counts |
| Show charts on our site | **Probably** | We may "copy a reasonable amount of and display" content on our service. But "tracking X users" for surveillance or intelligence is banned, and the wording is broad |
| Offer CSV download | **Limited** | Up to 50,000 user objects per person per day by non-automated means. Each person must first accept X's terms |
| Embed in an iframe | **No** | Agreement III.K bans X Content in "an iframe, inline frame, or any similar embedding mechanism" on any platform, and calls the ban "absolute" |
| Embed as SVG in READMEs | **Unclear, risky** | It may count as a "similar embedding mechanism", and it displays content outside our service |
| Offer a public data API | **No** | Third parties may receive only IDs through an API |
| Publish the dataset | **No** | Only IDs may be shared. Full data must not be made public, "for example ... in a public Github repository" |
| Keep the data if access ends | **No** | Agreement VII.I: permanently delete all of it, with proof on request |
| Serve a large audience on pay-per-use | **No** | It is for "applications with a limited number of end-users". Beyond that, X requires Enterprise. No number is given |

Three more that affect the design:

- **Deletion.** Remove an account's data when it is deleted, suspended or made
  protected, and within 24 hours of a written request from its owner or X.
- **Data from elsewhere.** The policy requires a person's express consent before
  "republishing content accessed by means other than via the X API or other X tools".
  On a plain reading this covers counts taken from web archives.
- **Self-hosting.** Requiring users to register their own X apps to use a tool "could
  result in enforcement actions". Self-hosting with one's own key needs X's answer.

### Questions for X

The founder would send these; we have contacted nobody.

> We run a website charting public follower counts over time, using GET /2/users.
> May we (1) store past counts and show them publicly, (2) serve chart images in
> GitHub READMEs and other sites, (3) offer CSV download, and (4) publish open-source
> code that people run with their own X app? At what size would we need Enterprise,
> and at what price?

## Sources compared

Scores are our judgement, from 1 (poor) to 5 (good). "Terms" is for our use: a public
site that may later earn money.

| Source | History | Accuracy | Cost | Scale | Reliability | Terms | Lasting | Use it? |
| --- | :-: | :-: | :-: | :-: | :-: | :-: | :-: | --- |
| Official X API, pay-per-use | 1 | 5 | 2 | 3 | 4 | 3 | 3 | **Yes**, capped |
| Official X API, Enterprise | 1 | 5 | 1 | 5 | 4 | 3 | 3 | Only with revenue |
| Owner's X Analytics export | 3 | 3 | 5 | 2 | 3 | 4 | 3 | **Yes**, next |
| Wayback Machine | 4 | 4 | 5 | 2 | 2 | 2 | 2 | Hold |
| Zenodo research dataset | 2 | 4 | 5 | 1 | 5 | 2 | 1 | No |
| Archive Team tweet samples | 3 | 4 | 3 | 2 | 3 | 1 | 1 | No |
| Social Blade | 1 | – | – | – | – | 1 | 1 | **No: terms forbid it** |
| Scraping resellers | 1 | 3 | 5 | 3 | 1 | 1 | 1 | **No: X forbids scraping** |
| Santiment, Quiver | 2 | 3 | – | 1 | 3 | 1 | 2 | No |

### Official X API

- **Verified.** [Pricing](https://docs.x.com/x-api/getting-started/pricing): $0.010 per
  user read. Repeat reads in the same UTC day are free, as a "soft guarantee". No
  subscription or minimum. A spending limit can be set.
- **Verified.** User lookup returns the current `followers_count`; we found no history
  field. It takes 100 accounts per request and 300 requests per 15 minutes per app.
  That is 2.9 million accounts a day, so price is the limit, not speed.
- **Verified.** There is no follower-count event. Follow and unfollow events cost
  $0.010 each, so they cost more than polling for any growing account.
- **Verified.** "Owned reads" at $0.001 do not help: they cover only the app owner's
  own account, and user lookup is not listed.
- **Reported.** Enterprise has no public price. Social Blade cited $42,000 to $210,000 a
  month in March 2025 ([via Weir](https://weirapp.io/blog/social-blade-twitter)).
- **Not verified.** Live behaviour, including whether failed lookups are charged. We
  have no credential.

### Owner's X Analytics export

- **Reported.** The daily overview CSV has "New follows" and "Unfollows" columns, and no
  username or running total
  ([developer notes, 22 October 2026](https://github.com/scott/xstats/pull/26)). It
  needs a paid X plan. Reports of the longest range vary from 90 days to a year.
- **How it would work.** Start from an observed count and subtract each day's net change.
  The result is an **estimate**: X's bulk removals of spam accounts do not always appear
  as unfollows ([guide, 2 November 2026](https://datavisuals.xyz/guides/x-follower-growth-charts/)).
- **Before building.** Get one real export. A CSV can be edited, so the uploader must sign
  in with X to prove ownership, agree to publication, and be able to delete it. Label
  the line "supplied by the account owner".

### Wayback Machine

The CEO's server got HTTP 429 earlier. Our requests on 30 December succeeded: about 40,
one at a time, roughly four seconds apart, through the documented index and replay
addresses. We used no workaround. That does not promise production access.

**Verified: many captures exist for well-known accounts.** Months with at least one
successful capture of the `twitter.com` profile page:

| Account | Months | First | | Account | Months | First |
| --- | --: | --- | --- | --- | --: | --- |
| nasa | 219 | Jan 2008 | | patio11 | 122 | Sep 2009 |
| github | 193 | Mar 2008 | | simonw | 121 | Nov 2006 |
| elonmusk | 180 | Apr 2009 | | rauchg | 111 | Dec 2008 |
| dhh | 168 | Feb 2008 | | levelsio | 99 | Aug 2014 |
| cloudflare | 168 | Jul 2010 | | swyx | 72 | Mar 2018 |
| t3dotgg | 34 | Feb 2022 | | shadcn | 25 | Nov 2022 |

We picked these accounts, so they do not represent typical users.

**Verified: a capture is not always a count.** We opened 20:

- 2015 to April 2023: 8 of 8 held an exact count.
- December 2023 to December 2026: 0 of 12 held an exact count. One showed a rounded
  figure, in millions. The rest had no count we could read.

We leave the counts out, because the repository holds no real account data.

**Verified: typical accounts have little.** In a research dataset built from the archive
([Zenodo, 2021](https://zenodo.org/records/4685973)), the median account has counts on
only 2 days. We measured 108,196 accounts in one group and 39,270 in another; 7% and 4%
had 12 or more days.

**Why hold.** X's policy asks for consent, as above. We also could not read the Internet
Archive's terms, because the page needs JavaScript; they are commonly described as
limiting use to scholarship and research. The Archive said in
[September 2026](https://blog.archive.org/2026/09/15/an-update-on-wayback-machine-access/)
that it had added protections against automated traffic, and gave no allowed rate. If
both permissions arrive, import on request, slowly, and link every point to its capture.

### Datasets and open source

- **Zenodo dataset above.** Verified: CC BY 4.0, observations from October 2007 to August
  2018, a fixed list of accounts keyed by username. The licence covers the authors' work
  and may not settle X's rights. Two of its four count files returned HTTP 429, so we
  did not measure them.
- **[Archive Team stream samples](https://archive.org/details/twitterstream).** Reported:
  samples of public tweets, about 50 GB compressed a month. Profiles inside tweets carry
  counts, but only for accounts caught in the sample. Large and tweet-based, with no
  licence that we found.
- **Common Crawl.** Two index queries for one profile found nothing; a third timed out.
  Too few to rule it out.
- **[FollowerCountHistory](https://github.com/oduwsdl/FollowerCountHistory).** Verified:
  MIT, last updated August 2022. Useful for parsing old page layouts. It supplies code,
  not data rights.

### Social Blade and other providers

- **Social Blade.** Reported: it removed X statistics on 13 March 2025, after losing the
  $200 tier ([Wikipedia](https://en.wikipedia.org/wiki/Social_Blade)). Its
  [developer terms](https://socialblade.com/info/developer-terms) reportedly bar
  reselling data, using it "as part of any other products or services", and offering "a
  service similar to Social Blade". Its site refused our requests, so we read those terms
  only through search results.
- **Scraping resellers.** Verified: X's [terms](https://x.com/en/tos) say "you cannot
  scrape the Services without X's express written permission". Two events show the risk:
  - [twitterapi.io](https://twitterapi.io) closed permanently on 19 December 2026
    (verified from its notice, which gives no reason).
  - X sent Nitter, an open-source reader, a cease-and-desist letter on 24 August 2026
    ([TechCrunch](https://techcrunch.com/2026/08/25/x-sends-cease-and-desist-to-open-source-project-nitter-over-alleged-scraping/)).
- **Weir** sells cheap lookups and says it is not licensed by X. Its own guide offers
  logging from now on, not past counts.
- **[Santiment](https://academy.santiment.net/metrics/twitter-followers/)** covers 1,888
  crypto assets, and
  **[Quiver](https://www.quantconnect.com/data/quiver-quantitative-twitter-followers)**
  2,000 US stocks since May 2020, by scraping. Both cover too few accounts, and we found
  no licence for public display.

## Monthly cost (estimate)

A month is 30 days, and each reading is a new charge. Tax and currency fees are extra.

**Adaptive polling** groups accounts by how recently someone viewed them:

| Group | Polled | Base case | Busy case |
| --- | --- | --: | --: |
| Active: viewed in the last 7 days | Daily | 5% | 20% |
| Warm: viewed in the last 30 days | Weekly | 15% | 30% |
| Quiet: everything else | Monthly | 80% | 50% |
| **Reads per account per month** | | **2.9** | **7.8** |

These shares are guesses until we have traffic. Daily polling needs 30 reads.

| Accounts | X, daily | X, adaptive base | X, adaptive busy | Cloudflare, daily | Cloudflare, adaptive |
| --: | --: | --: | --: | --: | --: |
| 1,000 | $300 | $29 | $78 | $5 | $5 |
| 10,000 | $3,000 | $294 | $779 | $5 | $5 |
| 100,000 | $30,000 | $2,943 | $7,786 | $5 | $5 |
| 1,000,000 | $300,000 | $29,429 | $77,857 | about $101 | $7 to $11 |

- **Adaptive polling cuts the X bill by 74% to 90%.** Quiet accounts get a sparser line,
  which the chart must show as gaps.
- **The larger rows assume pay-per-use still applies.** We expect X to require Enterprise
  somewhere before them. At the reported price that is at least $42,000 a month.
- **X data is almost the whole bill.** Optimising Cloudflare saves nearly nothing.

**Cloudflare assumptions.** Prices are verified:
[Workers](https://developers.cloudflare.com/workers/platform/pricing/),
[D1](https://developers.cloudflare.com/d1/platform/pricing/),
[Queues](https://developers.cloudflare.com/queues/platform/pricing/),
[R2](https://developers.cloudflare.com/r2/pricing/). Usage is estimated:

- 100 accounts per queue message, at 3 operations each. Cron only starts the work.
- 4 D1 row writes and 100 bytes stored per reading, indexes included, with 12 months of
  data kept.
- 5 dynamic requests per tracked account per month, 400 rows read each. 10 ms of CPU
  each, and a further 200 ms for the 10% that draw images.
- R2 stays within its free allowance for cached images.

At one million accounts polled daily, D1 passes its 10 GB limit per database in about
three months, so it would need splitting. A viral chart raises Workers requests at $0.30
per million, but not X reads: an account is charged at most once a UTC day.

## What to change in the product

The [X data rules](../architecture.md#x-data-rules) already cover deletion, removal
requests, a private API and web archives being off by default. This report adds:

1. Hold the iframe embed. The agreement bans it outright, and it is still in our routes.
2. Ship the SVG embed only if X agrees, or if the founder accepts the risk.
3. Ask people to accept X's terms before a CSV download.
4. Set the paid-read guard to 160 a day, which keeps a month under $50.
5. Look for the moat elsewhere: distribution, product quality, and history that owners
   choose to share.

## Still unknown

- X's answers to the questions above, and its Enterprise price.
- The Internet Archive's terms and allowed request rate.
- What a real X Analytics export contains, and how far back it goes.
- How many accounts people will view, and how often. This decides the real bill.
