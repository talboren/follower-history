import {
  type ChartModel,
  type ChartState,
  noteText,
  type Series,
  usernameKey,
} from "@follower-history/core";
import { useLayoutEffect, useRef } from "react";
import { Avatar } from "./avatar";
import { Icon } from "./icons";
import type { LastReadings } from "./last-reading";
import { findHistory, removeAccount, toggleHidden } from "./legend";
import { CHIP_TEXT } from "./messages";
import { Swatch } from "./swatch";
import type { HistoryData } from "./use-history";

const MAX_NAME = 20;

function shorten(name: string): string {
  const letters = [...name];
  return letters.length > MAX_NAME ? `${letters.slice(0, MAX_NAME - 1).join("")}…` : name;
}

/** The accounts on the chart. Also its legend: each one switches its line on and off. */
export function Chips({
  view,
  model,
  data,
  readings,
  onChange,
  onEmphasise,
  onEmpty,
}: {
  view: ChartState;
  model: ChartModel;
  data: HistoryData;
  readings: LastReadings;
  onChange: (view: ChartState) => void;
  /** Fades every other line while an account is pointed at. */
  onEmphasise: (username: string | null) => void;
  /** The last account is about to go, and focus with it. */
  onEmpty: () => void;
}) {
  const { accounts } = data.response;
  const root = useRef<HTMLUListElement>(null);
  /** Position of the chip just removed: the next one takes its place, and the focus. */
  const removed = useRef<number | null>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: runs once the chip has gone
  useLayoutEffect(() => {
    if (removed.current === null) return;
    const buttons = root.current?.querySelectorAll<HTMLElement>(".chip-remove") ?? [];
    buttons[Math.min(removed.current, buttons.length - 1)]?.focus();
    removed.current = null;
  }, [view.usernames]);

  const remove = (username: string, position: number) => {
    onEmphasise(null);
    const next = removeAccount(view, accounts, username);
    if (next.usernames.length === 0) onEmpty();
    else removed.current = position;
    onChange(next);
  };

  // Old and new names of one account share a chip.
  const seen = new Set<string>();
  const chips = view.usernames.flatMap((username) => {
    const id = findHistory(accounts, username)?.account.id;
    const series = model.series.find((item) => item.account.id === id);
    if (series && seen.has(series.account.id)) return [];
    if (series) seen.add(series.account.id);
    return [{ username, series }];
  });

  return (
    <ul
      ref={root}
      className={chips.length > 3 ? "chips many" : "chips"}
      aria-label="Accounts on the chart"
    >
      {chips.map(({ username, series }, i) => (
        <li key={usernameKey(username)} className={series ? "chip" : "chip empty"}>
          {series ? (
            <AccountToggle
              series={series}
              readings={readings}
              onToggle={() => onChange(toggleHidden(view, accounts, username))}
              onEmphasise={onEmphasise}
            />
          ) : (
            <MissingAccount username={username} data={data} />
          )}
          {/* Without any count the chip gives a reason instead, and there is no link. */}
          {series && series.note !== "no_observations" && (
            <ProfileLink username={series.account.username} />
          )}
          <button
            type="button"
            className="chip-remove"
            aria-label={`Remove @${series?.account.username ?? username}`}
            onClick={() => remove(username, i)}
          >
            <Icon name="close" />
          </button>
        </li>
      ))}
      {chips.length > 1 && (
        <li>
          <button
            type="button"
            className="btn quiet"
            onClick={() => {
              onEmpty();
              onChange({ usernames: [], hidden: [], range: "all", mode: "total" });
            }}
          >
            Clear all
          </button>
        </li>
      )}
    </ul>
  );
}

function AccountToggle({
  series,
  readings,
  onToggle,
  onEmphasise,
}: {
  series: Series;
  readings: LastReadings;
  onToggle: () => void;
  onEmphasise: (username: string | null) => void;
}) {
  const { account, formerly, hidden, note } = series;
  const name = account.displayName.trim() || account.username;
  const count = note ? noteText(note) : (readings.count(account.id) ?? "");
  const former = formerly === null ? null : `formerly @${formerly}`;
  // "Formerly" takes the place of the count, unless the count's date has to be said.
  const lines = former ? (note || readings.isDated ? [former, count] : [former]) : [count];
  const emphasise = () => !hidden && onEmphasise(account.username);
  return (
    <button
      type="button"
      className="chip-toggle"
      aria-pressed={!hidden}
      onClick={onToggle}
      onPointerEnter={emphasise}
      onPointerLeave={() => onEmphasise(null)}
      onFocus={emphasise}
      onBlur={() => onEmphasise(null)}
    >
      <Swatch slot={series.slot} />
      <Avatar size={28} name={name} url={account.avatarUrl} />
      <span className="chip-text">
        <bdi className="chip-name">{shorten(name)}</bdi>
        <span className="chip-value">
          <span className="chip-username">@{account.username}</span> <b>{lines[0]}</b>
        </span>
        {lines[1] && (
          <span className="chip-value">
            <b>{lines[1]}</b>
          </span>
        )}
      </span>
    </button>
  );
}

/** The words only show when this is the only chip, and there is room for them. */
function ProfileLink({ username }: { username: string }) {
  return (
    <a
      className="chip-profile"
      href={`https://x.com/${encodeURIComponent(username)}`}
      target="_blank"
      rel="noopener"
      aria-label={`View on X: @${username} (opens in a new tab)`}
      title="View on X"
    >
      <span>View on X</span>
      <Icon name="out" />
    </a>
  );
}

/** Still loading, or there is a reason it cannot be drawn. Only the name asked for is shown. */
function MissingAccount({ username, data }: { username: string; data: HistoryData }) {
  const key = usernameKey(username);
  const error = data.errors.find((item) => usernameKey(item.username) === key);
  return (
    <span className="chip-toggle">
      {error ? <Icon name="warning" /> : <span className="skeleton round" />}
      <span className="chip-text">
        <span className="chip-name">@{username}</span>
        <span className="chip-value">{error ? CHIP_TEXT[error.code] : "Loading"}</span>
      </span>
    </span>
  );
}
