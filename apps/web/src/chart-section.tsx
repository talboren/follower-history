import {
  axisNote,
  type ChartModel,
  type ChartState,
  chartKey,
  DAY_MS,
  drawnSeries,
  formatDate,
  renderChart,
  toDateString,
} from "@follower-history/core";
import { type ReactNode, useMemo } from "react";
import { useChartTheme } from "./chart-theme";
import { Controls } from "./controls";
import type { LastReadings } from "./last-reading";
import { Plot } from "./plot";

export function SampleBadge() {
  return <span className="badge">Sample data</span>;
}

/** The dates on show: from the first reading in view to now, or the custom range. */
export function chartSpan(model: ChartModel, now: number): [from: number, to: number] {
  const [start, end] = model.domain;
  if (typeof model.range === "object" || model.mode === "aligned") {
    return [start, Math.min(end, Math.max(now, start))];
  }
  const firsts = drawnSeries(model).map((series) => series.points[0]?.t ?? now);
  return [Math.min(now, ...firsts), now];
}

function spanText(model: ChartModel, now: number): string {
  if (model.mode === "aligned") {
    const days = Math.max(1, Math.round(model.domain[1]));
    return days === 1 ? "First day" : `First ${days.toLocaleString("en-US")} days`;
  }
  const [from, to] = chartSpan(model, now).map(formatDate);
  return from === to ? `${from}` : `${from} to ${to}`;
}

/** Heading, controls, chart and key. Used by the chart page and the homepage example. */
export function ChartSection({
  model,
  view,
  now,
  heading,
  emphasis = null,
  readings,
  onChange,
}: {
  model: ChartModel;
  view: ChartState;
  now: number;
  /** Replaces the dates. */
  heading?: ReactNode;
  emphasis?: string | null;
  readings: LastReadings;
  onChange: (view: ChartState) => void;
}) {
  const [from, to] = model.mode === "aligned" ? [now - 30 * DAY_MS, now] : chartSpan(model, now);
  return (
    <section aria-label="Follower chart">
      <div className="chart-head">
        <h2>
          {heading ?? <span className="numbers">{spanText(model, now)}</span>}
          {model.fixture && <SampleBadge />}
        </h2>
        <Controls
          view={view}
          onChange={onChange}
          span={{ from: toDateString(from), to: toDateString(to) }}
          now={now}
        />
      </div>
      <Plot
        model={model}
        now={now}
        emphasis={emphasis}
        onZoom={(range) => onChange({ ...view, range })}
      />
      <Key model={model} lastReading={readings.key} />
    </section>
  );
}

const KEY_LINE = "M1 4H21";

/** Only the treatments in view, then how fresh the numbers are. */
function Key({ model, lastReading }: { model: ChartModel; lastReading: string | null }) {
  const theme = useChartTheme();
  const drawn = drawnSeries(model);
  const key = useMemo(() => chartKey(model), [model]);
  // The axis is the same at any size, so any size will do.
  const note = useMemo(
    () => axisNote(model, renderChart(model, { width: 800, height: 420, theme }).layout),
    [model, theme],
  );
  if (key.lastReading === null) return null;
  const [start, end] = model.domain;
  const hasTriangles =
    drawn.length > 1 &&
    model.mode !== "aligned" &&
    drawn.some(({ account }) => {
      const started = Date.parse(account.trackingStartedAt);
      return started >= start && started <= end;
    });
  const kinds = new Set(drawn.flatMap((series) => series.points.map((point) => point.kind)));

  return (
    <div className="key">
      {kinds.has("observed") && (
        <span>
          <svg width="22" height="8" aria-hidden="true">
            <path d={KEY_LINE} stroke="currentColor" strokeWidth="2" />
            <circle cx="11" cy="4" r="3" fill="currentColor" />
          </svg>
          Observed
        </span>
      )}
      {key.estimated && (
        <span>
          <svg width="22" height="8" aria-hidden="true">
            <path
              d={KEY_LINE}
              stroke="currentColor"
              strokeWidth="1.5"
              strokeDasharray="2 5"
              strokeLinecap="round"
            />
            <circle
              cx="11"
              cy="4"
              r="3"
              fill="var(--background)"
              stroke="currentColor"
              strokeWidth="1.5"
            />
          </svg>
          Estimated
        </span>
      )}
      {key.gaps && (
        <span>
          <svg width="22" height="8" aria-hidden="true">
            {model.mode !== "daily" && (
              <path d={KEY_LINE} stroke="var(--chart-gap)" strokeDasharray="4 4" />
            )}
          </svg>
          {model.mode === "daily" ? "Empty: no data" : "No data"}
        </span>
      )}
      {hasTriangles && (
        <span>
          <svg width="10" height="8" aria-hidden="true">
            <path d="M1 7h8L5 0z" fill="currentColor" />
          </svg>
          Tracking started
        </span>
      )}
      {note && <span>{note}</span>}
      {lastReading && <span>{lastReading}</span>}
    </div>
  );
}
