import type { RecentResponse } from "@follower-history/core";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { fetchRecent } from "./api";
import { Avatar } from "./avatar";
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
  const [accounts, setAccounts] = useState<RecentResponse["results"]>([]);

  useEffect(() => {
    let latest = 0;
    const load = async () => {
      latest += 1;
      const turn = latest;
      await recorded();
      const results = await fetchRecent();
      if (results && turn === latest) setAccounts(results);
    };
    void load();
    const stop = onRecorded(() => void load());
    return () => {
      latest = -1;
      stop();
    };
  }, []);

  return (
    <section className="recent" aria-label={accounts.length > 0 ? "Recent searches" : undefined}>
      {accounts.length > 0 && (
        <>
          <h2 className="muted">Recent searches</h2>
          <ul>
            {accounts.map(({ id, username, displayName, avatarUrl }) => (
              <li key={id}>
                <ChartLink usernames={[username]} onOpen={onOpen}>
                  <Avatar size={20} name={displayName || username} url={avatarUrl} />
                  <span>@{username}</span>
                </ChartLink>
              </li>
            ))}
          </ul>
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
