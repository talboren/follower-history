import {
  type ChartState,
  MODE_LABELS,
  MODES,
  RANGES,
  type RangePreset,
  toDateString,
} from "@follower-history/core";
import { type FormEvent, type KeyboardEvent, useRef, useState } from "react";
import { Icon } from "./icons";
import { Popover } from "./overlay";

const RANGE_LABELS: Record<RangePreset, [short: string, long: string]> = {
  "7d": ["7D", "Last 7 days"],
  "30d": ["30D", "Last 30 days"],
  "90d": ["90D", "Last 90 days"],
  "1y": ["1Y", "Last year"],
  all: ["All", "All time"],
};

export function Controls({
  view,
  onChange,
  span,
  now,
  isDisabled = false,
}: {
  view: ChartState;
  onChange: (view: ChartState) => void;
  /** Dates on show, used to fill in the custom range. */
  span: { from: string; to: string };
  now: number;
  /** While there is no chart to act on. */
  isDisabled?: boolean;
}) {
  const isCustom = typeof view.range === "object";
  return (
    <div className="controls">
      <RangeChoice
        value={view.range}
        isDisabled={isDisabled}
        onChange={(range) => onChange({ ...view, range })}
      />
      <label className="select">
        <span className="sr-only">Show</span>
        <select
          value={view.mode}
          disabled={isDisabled}
          onChange={(event) => {
            const mode = MODES.find((item) => item === event.target.value);
            if (mode) onChange({ ...view, mode });
          }}
        >
          {MODES.map((mode) => (
            <option key={mode} value={mode}>
              {MODE_LABELS[mode]}
            </option>
          ))}
        </select>
        <Icon name="down" />
      </label>
      <Popover
        label={<Icon name="calendar" />}
        title="Custom dates"
        className="btn outline icon-only"
        isDisabled={isDisabled}
      >
        {(close) => (
          <CustomDates
            initial={typeof view.range === "object" ? view.range : span}
            today={toDateString(now)}
            onApply={(range) => {
              onChange({ ...view, range });
              close();
            }}
          />
        )}
      </Popover>
      {isCustom && !isDisabled && (
        <button
          type="button"
          className="btn quiet"
          onClick={() => onChange({ ...view, range: "all" })}
        >
          <Icon name="reset" />
          Reset zoom
        </button>
      )}
    </div>
  );
}

/** One tab stop. The arrow keys move between the ranges, Enter or Space chooses one. */
function RangeChoice({
  value,
  isDisabled,
  onChange,
}: {
  value: ChartState["range"];
  isDisabled: boolean;
  onChange: (range: RangePreset) => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  // With custom dates no preset is chosen, and the first one takes the focus.
  const entry = typeof value === "string" ? value : RANGES[0];

  function onKeyDown(event: KeyboardEvent) {
    const buttons = [...(root.current?.querySelectorAll("button") ?? [])];
    const from = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const to = {
      ArrowRight: (from + 1) % buttons.length,
      ArrowDown: (from + 1) % buttons.length,
      ArrowLeft: (from - 1 + buttons.length) % buttons.length,
      ArrowUp: (from - 1 + buttons.length) % buttons.length,
      Home: 0,
      End: buttons.length - 1,
    }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    buttons[to]?.focus();
  }

  return (
    <div
      ref={root}
      className="segments"
      role="radiogroup"
      aria-label="Time range"
      onKeyDown={onKeyDown}
    >
      {RANGES.map((range) => (
        // biome-ignore lint/a11y/useSemanticElements: arrow keys move the focus without choosing
        <button
          key={range}
          type="button"
          role="radio"
          aria-checked={value === range}
          aria-label={RANGE_LABELS[range][1]}
          tabIndex={range === entry ? 0 : -1}
          disabled={isDisabled}
          onClick={() => onChange(range)}
        >
          {RANGE_LABELS[range][0]}
        </button>
      ))}
    </div>
  );
}

function CustomDates({
  initial,
  today,
  onApply,
}: {
  initial: { from: string; to: string };
  today: string;
  onApply: (range: { from: string; to: string }) => void;
}) {
  const [from, setFrom] = useState(initial.from);
  const [to, setTo] = useState(initial.to);
  const [error, setError] = useState("");

  function submit(event: FormEvent) {
    event.preventDefault();
    // Dates written YYYY-MM-DD compare correctly as text.
    if (!from || !to) setError("Choose a start and an end date");
    else if (from > to) setError("Choose an end date after the start date");
    else if (to > today) setError("Choose dates up to today");
    else onApply({ from, to });
  }

  return (
    <form className="dates" onSubmit={submit} noValidate>
      <label>
        From
        <input type="date" value={from} max={today} onChange={(e) => setFrom(e.target.value)} />
      </label>
      <label>
        To
        <input type="date" value={to} max={today} onChange={(e) => setTo(e.target.value)} />
      </label>
      <p className="error" role="alert">
        {error}
      </p>
      <button type="submit" className="btn primary">
        Show dates
      </button>
      <p className="muted">Whole days in UTC, both included.</p>
    </form>
  );
}
