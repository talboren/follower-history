import { buildChart, type ChartState, usernameKey } from "@follower-history/core";
import { useMemo, useState } from "react";
import { ChartSection } from "./chart-section";
import { lastReadings } from "./last-reading";
import { LoadingChart } from "./states";
import { readySuggestions, SUGGESTIONS } from "./suggestions";
import { Swatch } from "./swatch";
import { useHistory } from "./use-history";

const EVERYONE = [...new Set(SUGGESTIONS.flat())];

/** Suggested comparisons and an example chart, both only from accounts with real history. */
export function Home({ onOpen }: { onOpen: (usernames: string[]) => void }) {
  // All in one request, so the example is chosen once, with everything known.
  const data = useHistory(EVERYONE);
  const isLoading = data.loading.length > 0;
  const offers = useMemo(() => readySuggestions(data.response.accounts), [data.response]);

  // Later answers can make an earlier suggestion ready. The chart on show stays,
  // unless one of its own accounts is withdrawn.
  const [shown, setShown] = useState<readonly string[] | null>(null);
  const example = isLoading ? null : shown && offers.includes(shown) ? shown : (offers[0] ?? null);
  if (example !== shown) setShown(example);

  const [settings, setSettings] = useState<ChartState>({
    usernames: [],
    range: "all",
    mode: "total",
    hidden: [],
  });
  const view = useMemo(
    () => ({ ...settings, usernames: [...(example ?? [])] }),
    [settings, example],
  );
  const model = useMemo(() => {
    const names = new Set(view.usernames.map(usernameKey));
    const accounts = data.response.accounts.filter((item) =>
      item.requestedAs.some((name) => names.has(usernameKey(name))),
    );
    return buildChart({ ...data.response, accounts }, view, data.now);
  }, [data.response, data.now, view]);

  const readings = lastReadings(model, data.now);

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
          onChange={setSettings}
          heading={model.series.map(({ account, slot }) => (
            <span key={account.id} className="line-name">
              <Swatch slot={slot} />@{account.username}
              {readings.isDated && <span className="muted">{readings.count(account.id)}</span>}
            </span>
          ))}
        />
      ) : (
        isLoading && <LoadingChart view={view} />
      )}
    </>
  );
}
