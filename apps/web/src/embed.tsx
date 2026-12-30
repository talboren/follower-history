import {
  buildChart,
  chartPath,
  DARK_THEME,
  errorText,
  LIGHT_THEME,
  parseChart,
} from "@follower-history/core";
import { useEffect, useMemo, useState } from "react";
import { Key, SampleBadge } from "./chart-section";
import { ChartThemeContext } from "./chart-theme";
import { Mark } from "./icons";
import { lastReadings } from "./last-reading";
import { Plot } from "./plot";
import { Swatch } from "./swatch";
import { useHistory } from "./use-history";

/**
 * The chart in an iframe: it can be read, not changed. The Worker serves this page only
 * where embeds are switched on, and only with sample data. No interface links to it.
 */
export function Embed() {
  const params = new URLSearchParams(location.search);
  const [{ view }] = useState(() => parseChart(location.pathname.slice("/embed/".length), params));
  const isDark = useIsDark(params.get("theme"));
  const data = useHistory(view.usernames);
  // X's agreement bans real counts in an iframe: docs/architecture.md, X data rules, 8.
  const isAllowed = data.response.fixture;
  const model = useMemo(
    () => buildChart(isAllowed ? data.response : { accounts: [], fixture: false }, view, data.now),
    [data.response, data.now, view, isAllowed],
  );
  const [axisNote, setAxisNote] = useState<string | null>(null);
  const visible = model.series.filter((series) => !series.hidden);
  const [problem] = data.errors;

  return (
    <ChartThemeContext value={isDark ? DARK_THEME : LIGHT_THEME}>
      <main className="embed">
        <div className="embed-names">
          {visible.map(({ account, slot }) => (
            <span key={account.id} className="line-name">
              <Swatch slot={slot} />@{account.username}
            </span>
          ))}
        </div>
        {visible.length > 0 ? (
          <Plot model={model} now={data.now} onAxisNote={setAxisNote} />
        ) : (
          <div className="plot">
            <p className="plot-message">
              {data.loading.length > 0
                ? ""
                : problem && problem.code !== "offline" && problem.code !== "busy"
                  ? errorText(problem.code, problem.username).title
                  : "No accounts to show"}
            </p>
          </div>
        )}
        <Key model={model} axisNote={axisNote} lastReading={lastReadings(model, data.now).key} />
        <div className="embed-foot">
          {model.fixture && <SampleBadge />}
          <a href={chartPath(view)} target="_blank" rel="noopener">
            <Mark />
            Open in Follower History
          </a>
        </div>
      </main>
    </ChartThemeContext>
  );
}

/** The system's theme, unless the address chooses one. */
function useIsDark(theme: string | null): boolean {
  const [isSystemDark, setSystemDark] = useState(
    () => matchMedia("(prefers-color-scheme: dark)").matches,
  );
  useEffect(() => {
    const query = matchMedia("(prefers-color-scheme: dark)");
    const update = () => setSystemDark(query.matches);
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  const isDark = theme === "dark" || (theme !== "light" && isSystemDark);
  useEffect(() => {
    document.documentElement.classList.toggle("dark", isDark);
  }, [isDark]);
  return isDark;
}
