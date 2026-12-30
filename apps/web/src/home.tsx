import { buildChart, type ChartState, usernameKey } from "@follower-history/core";
import { useEffect, useMemo, useState } from "react";
import { ChartSection } from "./chart-section";
import { lastReadings } from "./last-reading";
import { LoadingChart } from "./states";
import { SUGGESTIONS } from "./suggestions";
import { Swatch } from "./swatch";
import { useHistory } from "./use-history";

const EXAMPLE = SUGGESTIONS[0] ?? [];
const EVERYONE = [...new Set(SUGGESTIONS.flat())];

/** Suggested comparisons and an example chart, both only from accounts with real history. */
export function Home({ onOpen }: { onOpen: (usernames: string[]) => void }) {
  // The example comes first. The rest only decides which links to offer, so it can wait.
  const [wanted, setWanted] = useState<string[]>([...EXAMPLE]);
  const data = useHistory(wanted);
  const isExampleReady = EXAMPLE.every((name) => !data.loading.includes(name));
  useEffect(() => {
    if (isExampleReady) setWanted(EVERYONE);
  }, [isExampleReady]);

  const ready = useMemo(
    () =>
      new Set(
        data.response.accounts
          .filter((item) => item.observations.length >= 2)
          .flatMap((item) => item.requestedAs.map(usernameKey)),
      ),
    [data.response],
  );
  const isReady = (name: string) => ready.has(usernameKey(name));
  const offers = SUGGESTIONS.filter((names) => names.every(isReady));

  const [view, setView] = useState<ChartState>({
    usernames: [...EXAMPLE],
    range: "all",
    mode: "total",
    hidden: [],
  });
  const model = useMemo(() => {
    const example = new Set(EXAMPLE.map(usernameKey));
    const accounts = data.response.accounts.filter(
      (item) =>
        item.observations.length >= 2 &&
        item.requestedAs.some((name) => example.has(usernameKey(name))),
    );
    return buildChart({ ...data.response, accounts }, view, data.now);
  }, [data.response, data.now, view]);

  const readings = lastReadings(data.response.accounts, model, data.now);

  return (
    <>
      <div className="try">
        {offers.length > 0 && <span className="muted">Try</span>}
        {offers.map((names) => (
          <a
            key={names.join()}
            href={`/${names.join(",")}`}
            onClick={(event) => {
              if (event.metaKey || event.ctrlKey || event.shiftKey) return;
              event.preventDefault();
              onOpen([...names]);
            }}
          >
            {names.join(" vs ")}
          </a>
        ))}
      </div>
      {model.series.length > 0 ? (
        <ChartSection
          model={model}
          view={view}
          now={data.now}
          readings={readings}
          onChange={setView}
          heading={model.series.map(({ account, slot }) => (
            <span key={account.id} className="line-name">
              <Swatch slot={slot} />@{account.username}
              {readings.isDated && <span className="muted">{readings.count(account.id)}</span>}
            </span>
          ))}
        />
      ) : (
        !isExampleReady && <LoadingChart view={view} />
      )}
    </>
  );
}
