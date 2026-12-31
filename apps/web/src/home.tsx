import { formatCompact, type RecentResponse } from "@follower-history/core";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { fetchRecent } from "./api";
import { Avatar } from "./avatar";
import { SampleBadge } from "./chart-section";
import { onRecorded, recorded } from "./recent-searches";
import { readySuggestions, SUGGESTIONS } from "./suggestions";
import { useHistory } from "./use-history";

const EVERYONE = [...new Set(SUGGESTIONS.flat())];

type Open = (usernames: string[]) => void;

/** Links to charts, below the search. The homepage itself never draws a chart. */
export function Home({ onOpen }: { onOpen: Open }) {
  // All in one request, so the links arrive together.
  const { response } = useHistory(EVERYONE);
  const offers = useMemo(() => readySuggestions(response.accounts), [response]);

  return (
    <>
      <div className="try">
        {offers.length > 0 && <span className="muted">Try</span>}
        {offers.map((names) => (
          <ChartLink key={names.join()} usernames={names} onOpen={onOpen}>
            {names.join(" vs ")}
          </ChartLink>
        ))}
      </div>
      <Recent onOpen={onOpen} />
    </>
  );
}

/** What anyone searched for last. Its space is kept, so nothing moves when it arrives. */
function Recent({ onOpen }: { onOpen: Open }) {
  const [{ results, fixture }, setRecent] = useState<RecentResponse>({
    results: [],
    fixture: false,
  });

  useEffect(() => {
    let latest = 0;
    const load = async () => {
      latest += 1;
      const turn = latest;
      await recorded();
      const recent = await fetchRecent();
      if (recent && turn === latest) setRecent(recent);
    };
    void load();
    const stop = onRecorded(() => void load());
    return () => {
      latest = -1;
      stop();
    };
  }, []);

  return (
    <section className="recent" aria-labelledby={results.length > 0 ? "recent-title" : undefined}>
      {results.length > 0 && (
        <>
          <div className="recent-head">
            <h2 id="recent-title">Recent searches</h2>
            {fixture && <SampleBadge />}
            {results.some(({ followers }) => followers !== null) && (
              <span className="recent-unit" aria-hidden="true">
                Followers
              </span>
            )}
          </div>
          <ol>
            {results.map(({ id, username, displayName, avatarUrl, followers }) => (
              <li key={id}>
                <ChartLink usernames={[username]} onOpen={onOpen}>
                  <Avatar size={20} name={displayName || username} url={avatarUrl} />
                  {/* The spaces do not show, but keep the link's name in separate words. */}
                  <span className="recent-who">
                    <bdi className="recent-name">{displayName || username}</bdi>{" "}
                    <span className="recent-handle">@{username}</span>
                  </span>{" "}
                  {followers !== null && (
                    <span className="recent-count numbers">
                      {formatCompact(followers)}
                      <span className="sr-only"> followers</span>
                    </span>
                  )}
                </ChartLink>
              </li>
            ))}
          </ol>
        </>
      )}
    </section>
  );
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
