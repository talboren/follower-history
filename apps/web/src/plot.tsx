import {
  axisNote,
  type ChartModel,
  dayIndex,
  drawnSeries,
  formatDate,
  formatDateTime,
  formatValue,
  fromX,
  renderChart,
  svgMark,
  toDateString,
  toX,
  toY,
} from "@follower-history/core";
import {
  type KeyboardEvent,
  type PointerEvent,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useChartTheme } from "./chart-theme";
import { nearestIndex, nearestPoint, readingStops } from "./readings";
import { Swatch } from "./swatch";

/** A reading further than this from the crosshair is not shown as being on it. */
const REACH = 8;
const MIN_DRAG = 12;
const KEY_STEPS: Record<string, number> = {
  ArrowLeft: -1,
  ArrowRight: 1,
  PageUp: -10,
  PageDown: 10,
  Home: Number.NEGATIVE_INFINITY,
  End: Number.POSITIVE_INFINITY,
};

export function Plot({
  model,
  now,
  emphasis = null,
  onZoom,
  onAxisNote,
}: {
  model: ChartModel;
  now: number;
  emphasis?: string | null;
  /** Without it, the chart can only be read. */
  onZoom?: (range: { from: string; to: string }) => void;
  /**
   * Told what the key has to say about the axis as drawn. The size of the chart decides
   * its ticks, and so where the axis starts. Must keep its identity between renders.
   */
  onAxisNote?: (note: string | null) => void;
}) {
  const theme = useChartTheme();
  const helpId = useId();
  const root = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  /** Index into `stops`, or null when nothing is being read. */
  const [stop, setStop] = useState<number | null>(null);
  const [drag, setDrag] = useState<{ from: number; to: number } | null>(null);

  useLayoutEffect(() => {
    const element = root.current;
    if (!element) return;
    const measure = () => setSize({ width: element.clientWidth, height: element.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const chart = useMemo(
    () => (size.width > 0 ? renderChart(model, { ...size, theme }) : null),
    [model, size, theme],
  );
  // Before the browser paints, so the key never disagrees with the chart.
  useLayoutEffect(() => {
    onAxisNote?.(chart && axisNote(model, chart.layout));
  }, [chart, model, onAxisNote]);
  const { stops, tracks } = useMemo(() => readingStops(drawnSeries(model)), [model]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new chart has different stops
  useEffect(() => {
    setStop(null);
    setDrag(null);
  }, [model]);

  // On touch the tooltip stays until the next tap elsewhere.
  useEffect(() => {
    if (stop === null) return;
    const onPointer = (event: globalThis.PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setStop(null);
    };
    document.addEventListener("pointerdown", onPointer);
    return () => document.removeEventListener("pointerdown", onPointer);
  }, [stop]);

  // Lines draw themselves once, the first time there is something to draw.
  const hasDrawn = useRef(false);
  const canDraw = chart !== null && stops.length > 0;
  useLayoutEffect(() => {
    const element = root.current;
    if (!canDraw || hasDrawn.current || !element) return;
    hasDrawn.current = true;
    for (const line of element.querySelectorAll('[data-line="observed"]')) {
      line.setAttribute("pathLength", "1");
    }
    element.classList.add("drawing");
    const timer = setTimeout(() => element.classList.remove("drawing"), 600);
    return () => {
      clearTimeout(timer);
      element.classList.remove("drawing");
    };
  }, [canDraw]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new drawing starts without fading
  useLayoutEffect(() => {
    for (const group of root.current?.querySelectorAll<SVGElement>("[data-series]") ?? []) {
      const isFaded = emphasis !== null && group.dataset.series !== emphasis;
      group.classList.toggle("faded", isFaded);
    }
  }, [emphasis, chart]);

  const isAligned = model.mode === "aligned";
  const canZoom = onZoom !== undefined && !isAligned && stops.length > 1;
  const at = stop === null ? undefined : stops[stop];
  const layout = chart?.layout;

  const position = (event: PointerEvent) =>
    event.clientX - (root.current?.getBoundingClientRect().left ?? 0);
  const readAt = (px: number) => {
    if (layout && stops.length > 0) setStop(nearestIndex(stops, fromX(layout, px)));
  };

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    readAt(position(event));
    if (event.pointerType === "mouse" && event.button === 0 && canZoom) {
      event.currentTarget.setPointerCapture(event.pointerId);
      setDrag({ from: position(event), to: position(event) });
    }
  }

  function onPointerMove(event: PointerEvent) {
    readAt(position(event));
    if (drag) setDrag({ ...drag, to: position(event) });
  }

  function onPointerUp(event: PointerEvent) {
    if (!drag || !layout) return;
    setDrag(null);
    const edges = [drag.from, position(event)].sort((a, b) => a - b);
    const [from = 0, to = 0] = edges;
    if (to - from < MIN_DRAG) return;
    // Whole UTC days, snapping outwards, and never past today.
    const start = Math.min(fromX(layout, from), now);
    const end = Math.min(fromX(layout, to), now);
    onZoom?.({ from: toDateString(start), to: toDateString(end) });
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === "Escape") {
      setStop(null);
      return;
    }
    const step = KEY_STEPS[event.key];
    if (step === undefined || stops.length === 0) return;
    event.preventDefault();
    const from = stop ?? (step > 0 ? -1 : stops.length);
    setStop(Math.min(stops.length - 1, Math.max(0, from + step)));
  }

  const rows =
    at === undefined || !layout
      ? []
      : tracks
          .map((track) => {
            const nearest = nearestPoint(track, at);
            const isHit = nearest && Math.abs(toX(layout, nearest.x) - toX(layout, at)) <= REACH;
            return { series: track.series, point: isHit ? nearest : null };
          })
          .sort(
            (a, b) =>
              (b.point?.value ?? Number.NEGATIVE_INFINITY) -
              (a.point?.value ?? Number.NEGATIVE_INFINITY),
          );
  const own = rows.find((row) => row.point?.x === at)?.point;
  const heading =
    at === undefined
      ? ""
      : isAligned
        ? `Day ${formatElapsed(at)}`
        : model.mode === "daily"
          ? formatDate(at)
          : formatDateTime(own?.t ?? at);

  /** The reading's own date, when it is not the one in the heading. */
  const ownDate = (t: number) =>
    isAligned || (own && dayIndex(t) !== dayIndex(own.t)) ? formatDate(t) : null;
  const detail = (point: NonNullable<(typeof rows)[number]["point"]>) =>
    [
      point.kind === "estimated" ? "Estimated" : "Observed",
      point.source === "wayback" ? "web archive" : null,
      ownDate(point.t),
    ]
      .filter(Boolean)
      .join(", ");

  const x = at !== undefined && layout ? toX(layout, at) : 0;
  const isAllHidden = model.series.length > 0 && model.series.every((series) => series.hidden);

  return (
    // biome-ignore lint/a11y/useSemanticElements: a fieldset is for form controls
    <div
      ref={root}
      className="plot"
      role="group"
      aria-label="Chart"
      aria-describedby={helpId}
      // biome-ignore lint/a11y/noNoninteractiveTabindex: arrow keys read the points
      tabIndex={0}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={() => {
        // The browser took over, for example to scroll the page.
        setDrag(null);
        setStop(null);
      }}
      onPointerLeave={(event) => {
        if (event.pointerType === "mouse" && !drag) setStop(null);
      }}
      onBlur={() => setStop(null)}
      onKeyDown={onKeyDown}
    >
      <p id={helpId} className="sr-only">
        Use the left and right arrow keys to read points.
        {onZoom && " View as table lists them all."}
      </p>
      {isAllHidden ? (
        <p className="plot-message">All accounts are hidden. Select one above to show it.</p>
      ) : (
        chart && (
          // biome-ignore lint/security/noDangerouslySetInnerHtml: core escapes every name
          <div className="drawing-area" dangerouslySetInnerHTML={{ __html: chart.svg }} />
        )
      )}
      {layout && at !== undefined && !isAllHidden && (
        <>
          <svg className="crosshair" width={size.width} height={size.height} aria-hidden="true">
            <path className="crosshair-line" d={`M${x} ${layout.plot.y}v${layout.plot.height}`} />
            {drag && Math.abs(drag.to - drag.from) >= MIN_DRAG && (
              <rect
                className="selection"
                x={Math.max(layout.plot.x, Math.min(drag.from, drag.to))}
                y={layout.plot.y}
                width={Math.abs(drag.to - drag.from)}
                height={layout.plot.height}
              />
            )}
            <g
              // biome-ignore lint/security/noDangerouslySetInnerHtml: built from numbers and theme colours
              dangerouslySetInnerHTML={{
                __html: rows
                  .map(({ series, point }) =>
                    point
                      ? svgMark(
                          theme,
                          series.slot,
                          toX(layout, point.x),
                          toY(layout, point.value),
                          4.5,
                          point.kind === "estimated",
                        )
                      : "",
                  )
                  .join(""),
              }}
            />
          </svg>
          <Tooltip x={x} top={layout.plot.y} width={size.width}>
            <p className="tooltip-date">{heading}</p>
            <ul>
              {rows.map(({ series, point }) => (
                <li key={series.account.id}>
                  <Swatch slot={series.slot} />
                  <span>@{series.account.username}</span>
                  <b>{point ? formatValue(point.value, model.mode) : "No data"}</b>
                  {point && <small>{detail(point)}</small>}
                </li>
              ))}
            </ul>
          </Tooltip>
        </>
      )}
      <p className="sr-only" aria-live="polite">
        {at === undefined
          ? ""
          : `${heading}. ${rows
              .map(({ series, point }) =>
                point
                  ? `@${series.account.username} ${formatValue(point.value, model.mode)}, ${detail(point).toLowerCase()}`
                  : `@${series.account.username} no data`,
              )
              .join(". ")}`}
      </p>
    </div>
  );
}

function formatElapsed(days: number): string {
  return days.toLocaleString("en-US", { maximumFractionDigits: 1 });
}

/** Sits beside the crosshair, on whichever side has room, and never leaves the plot. */
function Tooltip({
  x,
  top,
  width,
  children,
}: {
  x: number;
  top: number;
  width: number;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [own, setOwn] = useState(184);
  // Runs after every render, because the content decides the width.
  useLayoutEffect(() => {
    const measured = ref.current?.offsetWidth;
    if (measured && measured !== own) setOwn(measured);
  });
  const beside = x + 14 + own > width ? x - 14 - own : x + 14;
  const left = Math.max(0, Math.min(width - own, beside));
  return (
    <div ref={ref} className="tooltip" style={{ left, top }} aria-hidden="true">
      {children}
    </div>
  );
}
