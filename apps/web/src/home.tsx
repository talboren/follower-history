import { formatCompact, type RecentResponse } from "@follower-history/core";
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { fetchReady, fetchRecent } from "./api";
import { Avatar } from "./avatar";
import { SampleBadge } from "./chart-section";
import { onRecorded, recorded } from "./recent-searches";
import { readySuggestions, SUGGESTIONS } from "./suggestions";
import { readTrend, TrendCells } from "./trend";

const EVERYONE = [...new Set(SUGGESTIONS.flat())];

type Open = (usernames: string[]) => void;

/** Links to charts, below the search. The homepage itself never draws a chart. */
export function Home({ onOpen }: { onOpen: Open }) {
  const [offers, setOffers] = useState<(readonly string[])[]>([]);

  useEffect(() => {
    let here = true;
    // All in one request, so the links arrive together.
    void fetchReady(EVERYONE).then((ready) => {
      if (here) setOffers(readySuggestions(ready));
    });
    return () => {
      here = false;
    };
  }, []);

  return (
    <>
      <Try offers={offers} onOpen={onOpen} />
      <Recent onOpen={onOpen} />
    </>
  );
}

/**
 * One line of examples: those that fit whole. The others wrap onto lines below it, which
 * the row cuts off, so the browser keeps this right by itself. All that is left to do
 * here is to take them away from keyboards and screen readers as well.
 */
function Try({ offers, onOpen }: { offers: (readonly string[])[]; onOpen: Open }) {
  const row = useRef<HTMLUListElement>(null);
  const [fitting, setFitting] = useState(offers.length);

  // biome-ignore lint/correctness/useExhaustiveDependencies: measures the links on the page
  useLayoutEffect(() => {
    const items = [...(row.current?.children ?? [])] as HTMLElement[];
    const measure = () => {
      const top = items[0]?.offsetTop;
      setFitting(items.filter((item) => item.offsetTop === top).length);
    };
    measure();
    // The links change size when the font loads.
    const observer = new ResizeObserver(measure);
    for (const element of [row.current, ...items]) if (element) observer.observe(element);
    return () => observer.disconnect();
  }, [offers]);

  return (
    <ul ref={row} className="try">
      {offers.map((names, i) => (
        <li key={names.join()} className={i < fitting ? undefined : "over"}>
          {i === 0 && <span className="muted">Try</span>}
          <ChartLink usernames={names} onOpen={onOpen}>
            {names.join(" vs ")}
          </ChartLink>
        </li>
      ))}
    </ul>
  );
}

/** The next page is fetched when one of this many last rows comes into view. */
const ROWS_AHEAD = 8;

/**
 * Everyone who was ever searched for, the latest search first. More rows come as the
 * visitor scrolls. Its space is kept, so nothing moves when the first ones arrive.
 */
function Recent({ onOpen }: { onOpen: Open }) {
  const [{ results, next, today, fixture }, setRecent] = useState<RecentResponse>({
    results: [],
    next: null,
    today: "",
    fixture: false,
  });
  const [failed, setFailed] = useState(false);
  const list = useRef<HTMLOListElement>(null);
  const more = useRef<(() => Promise<void>) | null>(null);
  const cursor = useRef(next);
  cursor.current = next;
  const rows = results.map((account) => ({ ...account, trend: readTrend(account, today) }));
  const hasTrend = rows.some(({ trend }) => trend !== null);

  useEffect(() => {
    let latest = 0;
    let busy = false;
    const load = async () => {
      latest += 1;
      const turn = latest;
      await recorded();
      const recent = await fetchRecent();
      if (!recent || turn !== latest) return;
      setRecent(recent);
      setFailed(false);
    };
    more.current = async () => {
      if (!cursor.current || busy) return;
      busy = true;
      const turn = latest;
      const page = await fetchRecent(cursor.current);
      busy = false;
      if (turn !== latest) return;
      setFailed(!page);
      if (page) setRecent((recent) => append(recent, page));
    };
    void load();
    const stop = onRecorded(() => void load());
    return () => {
      latest = -1;
      stop();
    };
  }, []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: watches the rows on the page
  useEffect(() => {
    if (next === null || failed) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some(({ isIntersecting }) => isIntersecting)) void more.current?.();
    });
    for (const row of [...(list.current?.children ?? [])].slice(-ROWS_AHEAD)) observer.observe(row);
    return () => observer.disconnect();
  }, [results, next, failed]);

  return (
    <section className="recent" aria-labelledby={results.length > 0 ? "recent-title" : undefined}>
      {results.length > 0 && (
        <>
          <div className="recent-head">
            <h2 id="recent-title">Recent searches</h2>
            {fixture && <SampleBadge />}
            {results.some(({ followers }) => followers !== null) && (
              <span className="recent-units" aria-hidden="true">
                {hasTrend && <span className="recent-week">Last 7 days</span>}
                <span className="recent-unit">
                  Followers
                  {hasTrend && !fixture && <span className="recent-brief">, 7 days</span>}
                </span>
              </span>
            )}
          </div>
          <ol ref={list}>
            {rows.map(({ id, username, displayName, avatarUrl, followers, trend }) => (
              <li key={id}>
                <ChartLink usernames={[username]} onOpen={onOpen}>
                  <Avatar size={20} name={displayName || username} url={avatarUrl} />
                  {/* The spaces do not show, but keep the link's name in separate words. */}
                  <span className="recent-who">
                    <bdi className="recent-name">{displayName || username}</bdi>{" "}
                    <span className="recent-handle">@{username}</span>
                  </span>{" "}
                  <TrendCells trend={trend} />
                  {followers !== null && (
                    <span className="recent-count numbers">
                      {formatCompact(followers)}
                      <span className="sr-only"> followers{trend?.words}</span>
                    </span>
                  )}
                </ChartLink>
              </li>
            ))}
            {next !== null && (
              <li className="recent-more muted">
                {failed ? (
                  <>
                    Couldn’t load more.
                    <button
                      type="button"
                      className="btn link"
                      onClick={() => void more.current?.()}
                    >
                      Try again
                    </button>
                  </>
                ) : (
                  "Loading…"
                )}
              </li>
            )}
          </ol>
        </>
      )}
    </section>
  );
}

/** A search made between two pages moves the rows, so a page can repeat some. */
function append(recent: RecentResponse, page: RecentResponse): RecentResponse {
  const known = new Set(recent.results.map(({ id }) => id));
  const added = page.results.filter(({ id }) => !known.has(id));
  return { ...page, results: [...recent.results, ...added] };
}

function ChartLink({
  usernames,
  onOpen,
  children,
}: {
  usernames: readonly string[];
  onOpen: Open;
  children: ReactNode;
}) {
  return (
    <a
      href={`/${usernames.join(",")}`}
      onClick={(event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey) return;
        event.preventDefault();
        onOpen([...usernames]);
      }}
    >
      {children}
    </a>
  );
}
