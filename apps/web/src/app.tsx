import {
  type AccountHistory,
  buildChart,
  type ChartState,
  DARK_THEME,
  LIGHT_THEME,
} from "@follower-history/core";
import { useEffect, useMemo, useRef, useState } from "react";
import { ChartSection } from "./chart-section";
import { ChartThemeContext } from "./chart-theme";
import { Chips } from "./chips";
import { FirstPoint } from "./first-point";
import { Home } from "./home";
import { Icon, Mark, ThemeIcon } from "./icons";
import { lastReadings } from "./last-reading";
import { findHistory } from "./legend";
import { BACKFILL_TEXT, CHIP_TEXT, nameList } from "./messages";
import { Search } from "./search";
import { Actions, ShareButtons } from "./share";
import { assignSlots } from "./slots";
import { Blank, LoadingChart, Notice } from "./states";
import { type HistoryData, useHistory } from "./use-history";
import { useTheme } from "./use-theme";
import { useView } from "./use-view";

const REPOSITORY = "https://github.com/talboren/follower-history";
/**
 * X data rules, 3: the site has to show how to ask for an account to be removed. Where
 * this goes is still to be decided (docs/design/design.md, "Footer"): change it here.
 */
const REMOVAL = `${REPOSITORY}/issues/new?title=${encodeURIComponent("Remove an account: @")}`;

export function App() {
  const { theme, toggle } = useTheme();
  const { view, invalid, dropped, navigate } = useView();
  const search = useRef<HTMLInputElement>(null);
  const isHome = view.usernames.length === 0;

  // Phones would open the keyboard over the page.
  useEffect(() => {
    if (isHome && matchMedia("(pointer: fine)").matches) {
      search.current?.focus({ preventScroll: true });
    }
  }, [isHome]);

  const names = nameList(view.usernames);
  useEffect(() => {
    document.title = names ? `${names} · Follower History` : "Follower History";
  }, [names]);

  const add = (usernames: string[]) =>
    navigate({ ...view, usernames: [...view.usernames, ...usernames] });

  return (
    <ChartThemeContext value={theme === "dark" ? DARK_THEME : LIGHT_THEME}>
      <header className="site-head">
        <div className="wrap">
          <a className="brand" href="/">
            <Mark />
            Follower History
          </a>
          <div className="tools">
            <a className="btn quiet" href={REPOSITORY} aria-label="Star Follower History on GitHub">
              <Icon name="star" />
              Star
            </a>
            <button
              type="button"
              className="btn quiet icon-only"
              aria-label="Switch theme"
              onClick={toggle}
            >
              <ThemeIcon />
            </button>
          </div>
        </div>
      </header>
      <main className="wrap">
        <h1 className={isHome ? undefined : "sr-only"}>
          {isHome ? "See and compare X follower counts over time" : `Follower history for ${names}`}
        </h1>
        <Search usernames={view.usernames} onAdd={add} inputRef={search} />
        {isHome ? (
          <>
            <Notice problems={[]} invalid={invalid} dropped={dropped} onRetry={() => {}} />
            <Home onOpen={(usernames) => navigate({ ...view, usernames })} />
          </>
        ) : (
          <ChartPage
            view={view}
            invalid={invalid}
            dropped={dropped}
            onChange={navigate}
            onSearch={() => search.current?.focus()}
          />
        )}
      </main>
      <footer className="site-foot">
        <div className="wrap">
          <span>Open source under the MIT license. Not affiliated with X Corp.</span>
          <span className="links">
            <a href={REMOVAL}>Remove an account</a>
            <a href={REPOSITORY}>Source on GitHub</a>
          </span>
        </div>
      </footer>
    </ChartThemeContext>
  );
}

function ChartPage({
  view,
  invalid,
  dropped,
  onChange,
  onSearch,
}: {
  view: ChartState;
  invalid: string[];
  dropped: string[];
  onChange: (view: ChartState) => void;
  /** Puts the focus in the search field. */
  onSearch: () => void;
}) {
  const data = useHistory(view.usernames);
  const [emphasis, setEmphasis] = useState<string | null>(null);

  // Accounts keep their colour while the page is open. See assignSlots.
  const held = useRef<ReadonlyMap<string, number>>(new Map());
  const list = view.usernames.join(",");
  const slots = useMemo(() => {
    held.current = assignSlots(held.current, list.split(","));
    return held.current;
  }, [list]);

  const model = useMemo(
    () => buildChart(data.response, view, data.now, slots),
    [data.response, data.now, view, slots],
  );

  const { accounts } = data.response;
  const readings = useMemo(
    () => lastReadings(accounts, model, data.now),
    [accounts, model, data.now],
  );
  const problems = data.errors.map(({ username, code }) => ({
    username,
    code,
    isStored: findHistory(accounts, username) !== undefined,
  }));

  const [only] = model.series;
  const [history] = accounts;
  const isFirstPoint = model.series.length === 1 && only?.isFirstObservation && !only.hidden;
  const isBlank = model.series.length === 0;
  // The only account's problem is explained in the chart's place, not twice.
  const isExplained = isBlank && problems.length === 1;

  return (
    <>
      <p className="sr-only" role="status">
        {progressText(data)}
      </p>
      <Chips
        view={view}
        model={model}
        data={data}
        readings={readings}
        onChange={onChange}
        onEmphasise={setEmphasis}
        onEmpty={onSearch}
      />
      <Notice
        problems={isExplained ? [] : problems}
        invalid={invalid}
        dropped={dropped}
        onRetry={data.retry}
      />
      {isBlank ? (
        data.loading.length > 0 ? (
          <LoadingChart view={view} />
        ) : (
          <Blank problems={problems} onRetry={data.retry} />
        )
      ) : isFirstPoint && history ? (
        <>
          <FirstPoint
            // Range and mode have nothing to act on, whatever the link asks for.
            model={buildChart(
              data.response,
              { ...view, range: "all", mode: "total" },
              data.now,
              slots,
            )}
            history={history}
            now={data.now}
          />
          <div className="actions">
            <ShareButtons view={view} />
            <button type="button" className="btn quiet" onClick={onSearch}>
              Compare with another account
            </button>
          </div>
        </>
      ) : (
        <>
          <ChartSection
            model={model}
            view={view}
            now={data.now}
            emphasis={emphasis}
            readings={readings}
            onChange={onChange}
          />
          <Backfill accounts={accounts} />
          <Actions view={view} model={model} now={data.now} />
        </>
      )}
    </>
  );
}

/** For screen readers: what is loading, then what is on the chart and what is not. */
function progressText({ loading, response, errors }: HistoryData): string {
  if (loading.length > 0) return `Loading follower history for ${nameList(loading)}`;
  const shown = response.accounts.map(({ account }) => account.username);
  const missing = errors.filter(({ username }) => !findHistory(response.accounts, username));
  return [
    shown.length > 0 ? `Showing ${nameList(shown)}.` : "",
    ...missing.map(({ username, code }) => `@${username}: ${CHIP_TEXT[code]}.`),
  ]
    .filter(Boolean)
    .join(" ");
}

/** What is known about the time before the lines begin. */
function Backfill({ accounts }: { accounts: AccountHistory[] }) {
  const lines = accounts.flatMap(({ account, backfill, observations }) => {
    const isSettled = backfill === "done" || backfill === "unsupported";
    const started = Date.parse(account.trackingStartedAt);
    const hasEarlier = observations.some(({ at }) => Date.parse(at) < started);
    // Several accounts would only repeat it, and their triangles already show the start.
    if (isSettled && (hasEarlier || accounts.length > 1)) return [];
    const name = accounts.length > 1 ? `@${account.username}: ` : "";
    return [{ id: account.id, text: name + BACKFILL_TEXT[backfill] }];
  });
  return (
    <div className="key" role="status">
      {lines.map((line) => (
        <span key={line.id}>{line.text}</span>
      ))}
    </div>
  );
}
