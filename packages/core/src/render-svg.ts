import type { ChartMode } from "./contract";
import {
  formatCount,
  formatDate,
  formatDateTime,
  formatRange,
  formatTick,
  formatValue,
  MODE_LABELS,
} from "./format";
import { dayTicks, timeTicks, valueTicks } from "./scale";
import {
  type ChartModel,
  drawnSeries,
  isGap,
  type Series,
  type SeriesNote,
  type SeriesPoint,
} from "./series";
import { escapeXml, num, svgDocument, svgMark, svgText, type TextStyle, textWidth } from "./svg";
import { type ChartTheme, LIGHT_THEME, seriesColor } from "./theme";

export interface RenderOptions {
  width: number;
  height: number;
  theme?: ChartTheme;
}

export interface ChartLayout {
  width: number;
  height: number;
  /** The area lines are drawn in. */
  plot: { x: number; y: number; width: number; height: number };
  xDomain: [number, number];
  yDomain: [number, number];
}

type PlotLayout = Pick<ChartLayout, "plot" | "xDomain" | "yDomain">;

export function toX(layout: PlotLayout, value: number): number {
  const [min, max] = layout.xDomain;
  return layout.plot.x + ((value - min) / (max - min)) * layout.plot.width;
}

export function toY(layout: PlotLayout, value: number): number {
  const [min, max] = layout.yDomain;
  return layout.plot.y + (1 - (value - min) / (max - min)) * layout.plot.height;
}

/** The inverse of `toX`, limited to the visible domain. */
export function fromX(layout: PlotLayout, px: number): number {
  const [min, max] = layout.xDomain;
  const share = (px - layout.plot.x) / layout.plot.width;
  return min + Math.min(1, Math.max(0, share)) * (max - min);
}

/** Shown with any account that has a single count on record. */
export const FIRST_OBSERVATION = "First observation \u00b7 no trend yet";

const NOTES: Record<SeriesNote, string> = {
  no_observations: "No follower counts yet",
  none_in_range: "No data in this range",
  zero_baseline: "Not available from 0",
  one_reading: "Needs more history",
  no_consecutive_days: "Needs more history",
};

/** Why an account has no line in this view, in a few words without a full stop. */
export function noteText(note: SeriesNote): string {
  return NOTES[note];
}

/** The latest value of a series, or null when it has none to show. */
export function latestValue(series: Series, mode: ChartMode): string | null {
  const last = series.points.at(-1);
  return last && series.note === null ? formatValue(last.value, mode) : null;
}

/** A one-sentence description, for `aria-label` and the SVG's own title. */
export function describeChart(model: ChartModel): string {
  const accounts = model.series
    .filter((series) => !series.hidden)
    .map((series) => {
      const value = latestValue(series, model.mode);
      const first = series.isFirstObservation ? FIRST_OBSERVATION.toLowerCase() : null;
      const words = value ? [value, first] : [first ?? noteText(series.note ?? "none_in_range")];
      return `@${series.account.username} ${words.filter(Boolean).join(", ")}`;
    });
  return `${model.fixture ? "Sample data. " : ""}${describeView(model)}: ${accounts.join(", ") || "no accounts"}`;
}

/** "Net growth, last 90 days" */
export function describeView({ mode, range }: Pick<ChartModel, "mode" | "range">): string {
  // Only the first letter: a custom range has the names of months in it.
  const words = formatRange(range).replace(/^./, (letter) => letter.toLowerCase());
  return `${MODE_LABELS[mode]}, ${words}`;
}

/** What the reader has to be told about the lines in view. */
export interface ChartKey {
  observed: boolean;
  estimated: boolean;
  gaps: boolean;
}

export function chartKey(model: ChartModel): ChartKey {
  const drawn = drawnSeries(model);
  const kinds = new Set(drawn.flatMap((series) => series.points.map((p) => p.kind)));
  return {
    observed: kinds.has("observed"),
    estimated: kinds.has("estimated"),
    gaps: drawn.some((series) => pairs(series.points).some(([a, b]) => isGap(a, b))),
  };
}

function pairs(points: SeriesPoint[]): [SeriesPoint, SeriesPoint][] {
  const result: [SeriesPoint, SeriesPoint][] = [];
  let previous: SeriesPoint | undefined;
  for (const p of points) {
    if (previous) result.push([previous, p]);
    previous = p;
  }
  return result;
}

/** Everything the drawing helpers share. */
interface Pen {
  model: ChartModel;
  drawn: Series[];
  theme: ChartTheme;
  layout: PlotLayout;
  /** Text size. */
  size: number;
  /** Size of lines and points relative to the page. */
  scale: number;
  label: TextStyle;
  caption: TextStyle;
}

/** Where and how a chart is drawn inside an image. */
export interface PlotOptions {
  theme: ChartTheme;
  /** Text size in pixels. */
  size: number;
  /** Size of lines and points relative to the page. */
  scale: number;
  /** The space for the axis labels and everything between them. */
  left: number;
  right: number;
  /** Top and bottom of the area lines are drawn in. */
  top: number;
  bottom: number;
  /** Writes each name at the end of its line where there is room. */
  hasNames: boolean;
  /** Marks when tracking started. */
  hasTracking: boolean;
}

/** Under this height the value axis gets fewer steps. */
const SHORT_PLOT = 288;

/** Axes, lines and points, to be placed inside an SVG document. */
export function drawPlot(
  model: ChartModel,
  { theme, size, scale, left: edgeLeft, right: edge, top, bottom, ...show }: PlotOptions,
): { svg: string; plot: ChartLayout["plot"]; yDomain: ChartLayout["yDomain"] } {
  const drawn = drawnSeries(model);
  const only = drawn.length === 1 ? drawn[0] : undefined;
  const isLone = only?.points.length === 1;
  const label: TextStyle = { size, fill: theme.label, font: theme.fontMono };
  const caption: TextStyle = { size, fill: theme.label, font: theme.fontSans };
  const plotHeight = Math.max(1, bottom - top);

  const { ticks, step } = valueTicks(
    drawn.flatMap((series) => series.points.map((p) => p.value)),
    model.mode,
    plotHeight < SHORT_PLOT ? 4 : 5,
  );
  const largest = Math.max(...ticks.map(Math.abs));
  // A lone point gets its own value on the axis and nothing else.
  const lone = isLone ? only?.points[0] : undefined;
  const yLabels = lone
    ? [{ value: lone.value, label: formatValue(lone.value, model.mode) }]
    : ticks.map((value) => ({ value, label: formatTick(value, step, largest, model.mode) }));

  const left = edgeLeft + Math.max(...yLabels.map((t) => textWidth(t.label, size))) + size;
  const hasEndLabels =
    show.hasNames &&
    !isLone &&
    drawn.length > 0 &&
    drawn.length <= 4 &&
    edge - edgeLeft >= size * 50;
  // Names are cut off if this is too small, so allow for wide letters.
  const names = drawn.map((series) => textWidth(`@${series.account.username}`, size * 1.12));
  const right = edge - (hasEndLabels ? Math.max(...names) + size * 1.5 : size * 0.8);

  const layout: PlotLayout = {
    plot: { x: left, y: top, width: Math.max(1, right - left), height: plotHeight },
    xDomain: model.domain,
    yDomain: [ticks[0] ?? 0, ticks.at(-1) ?? 1],
  };
  const pen: Pen = { model, drawn, theme, layout, size, scale, label, caption };

  const parts: string[] = [];
  if (drawn.length === 0) {
    parts.push(drawEmpty(pen));
  } else {
    parts.push(drawYAxis(pen, yLabels, !isLone), drawXAxis(pen, edgeLeft, edge, lone));
    if (show.hasTracking) parts.push(drawTrackingStarted(pen, edge));
    parts.push(...drawn.map((series) => drawLine(pen, series)));
    parts.push(...drawn.map((series) => drawPoints(pen, series, isLone)));
    if (hasEndLabels) parts.push(drawEndLabels(pen));
  }
  return { svg: parts.join(""), plot: layout.plot, yDomain: layout.yDomain };
}

/**
 * Draws the page's chart as a complete SVG document. The page around it has to say
 * when the data is sample data and which lines are estimates; for a chart that stands
 * on its own see image.ts. Pure: the same input always gives the same string, in a
 * browser, a Worker or a test. Every name is escaped.
 */
export function renderChart(
  model: ChartModel,
  { width, height, theme = LIGHT_THEME }: RenderOptions,
): { svg: string; layout: ChartLayout } {
  const size = 12;
  const { svg, plot, yDomain } = drawPlot(model, {
    theme,
    size,
    scale: 1,
    left: 0,
    right: width,
    top: size * 2.35,
    bottom: height - size * 2.5,
    hasNames: true,
    hasTracking: true,
  });
  const drawn = drawnSeries(model);
  // Alone on the page, the words are already beside the chart.
  const saysFirst = drawn.length > 1 && drawn.every((series) => series.isFirstObservation);
  const first = saysFirst
    ? svgText(plot.x + plot.width, plot.y - size * 0.8, FIRST_OBSERVATION, {
        size,
        fill: theme.label,
        font: theme.fontSans,
        anchor: "end",
      })
    : "";
  return {
    svg: svgDocument(
      { width, height, label: describeChart(model) },
      `<rect width="${width}" height="${height}" fill="${theme.background}"/>${svg}${first}`,
    ),
    layout: { width, height, plot, xDomain: model.domain, yDomain },
  };
}

/** `renderChart` for callers that only want the image. */
export function renderChartSvg(model: ChartModel, options: RenderOptions): string {
  return renderChart(model, options).svg;
}

/** Why an account is not drawn, which for a single count on record is no fault of the view. */
function emptyText({ note, isFirstObservation }: Series): string | null {
  if (note === null) return null;
  return isFirstObservation && note !== "none_in_range" ? FIRST_OBSERVATION : noteText(note);
}

function drawEmpty({ model, layout, theme, caption, size }: Pen): string {
  const { plot } = layout;
  const reasons = new Set(
    model.series.flatMap((series) => (series.hidden ? [] : (emptyText(series) ?? []))),
  );
  const [reason] = reasons;
  const message =
    reasons.size > 1
      ? "Nothing to draw in this view"
      : (reason ?? (model.series.length > 0 ? "All accounts are hidden" : "No accounts to show"));
  const x = plot.x + plot.width / 2;
  return svgText(x, plot.y + plot.height / 2, message, {
    ...caption,
    fill: theme.text,
    size: size * 1.15,
    anchor: "middle",
  });
}

function drawYAxis(
  { layout, theme, label, size }: Pen,
  labels: { value: number; label: string }[],
  hasGrid: boolean,
): string {
  const { plot, yDomain } = layout;
  return labels
    .map((tick) => {
      const y = toY(layout, tick.value);
      const color = tick.value === 0 && yDomain[0] < 0 ? theme.axis : theme.grid;
      const line = `<path d="M${num(plot.x)} ${num(y)}h${num(plot.width)}" stroke="${color}"/>`;
      const text = svgText(plot.x - size * 0.8, y + size * 0.35, tick.label, {
        ...label,
        anchor: "end",
      });
      return (hasGrid ? line : "") + text;
    })
    .join("");
}

function drawXAxis(
  { model, layout, theme, label, size }: Pen,
  edgeLeft: number,
  edge: number,
  lone: SeriesPoint | undefined,
): string {
  const { plot, xDomain } = layout;
  const base = plot.y + plot.height;
  const count = Math.max(3, Math.floor(plot.width / (size * 6.5)));
  const ticks =
    model.mode === "aligned"
      ? dayTicks(xDomain[1], count)
      : lone
        ? [{ value: lone.x, label: formatDate(lone.x) }]
        : timeTicks(xDomain[0], xDomain[1], count);
  const parts = [
    `<path d="M${num(plot.x)} ${num(base)}h${num(plot.width)}" stroke="${theme.axis}"/>`,
  ];
  let taken = Number.NEGATIVE_INFINITY;
  for (const tick of ticks) {
    const x = toX(layout, tick.value);
    const half = textWidth(tick.label, size) / 2;
    // Labels at either end shift inwards instead of being cut off.
    const labelX = Math.max(edgeLeft + half, Math.min(edge - half, x));
    if (labelX - half < taken + size * 0.7) continue;
    taken = labelX + half;
    parts.push(
      `<path d="M${num(x)} ${num(base)}v${num(size / 3)}" stroke="${theme.axis}"/>`,
      svgText(labelX, base + size * 1.75, tick.label, { ...label, anchor: "middle" }),
    );
  }
  return parts.join("");
}

/** A labelled line for one account, a small triangle on the axis for each of several. */
function drawTrackingStarted(
  { model, drawn, layout, theme, caption, size }: Pen,
  edge: number,
): string {
  if (model.mode === "aligned") return "";
  const { plot, xDomain } = layout;
  const base = plot.y + plot.height;
  return drawn
    .map((series) => {
      const started = Date.parse(series.account.trackingStartedAt);
      if (!(started >= xDomain[0] && started <= xDomain[1])) return "";
      const x = toX(layout, started);
      const text = `Tracking started ${formatDate(started)}`;
      if (drawn.length > 1) {
        const title = escapeXml(`@${series.account.username}: ${text.toLowerCase()}`);
        return `<path d="M${num(x - size / 3)} ${num(base - 1)}h${num(size / 1.5)}l${num(-size / 3)} ${num(-size * 0.6)}z" fill="${seriesColor(theme, series.slot)}" stroke="${theme.background}"><title>${title}</title></path>`;
      }
      const isNearEdge = x + size + textWidth(text, size) > edge;
      return (
        `<path d="M${num(x)} ${num(plot.y - size * 1.2)}V${num(base)}" stroke="${theme.gap}" stroke-dasharray="1 3"/>` +
        svgText(x + (isNearEdge ? -size : size) * 0.7, plot.y - size / 2, text, {
          ...caption,
          anchor: isNearEdge ? "end" : "start",
        })
      );
    })
    .join("");
}

/**
 * At most four points per pixel column: first, lowest, highest and last. The line
 * looks the same and years of data stay small.
 */
function thin(points: SeriesPoint[], px: (p: SeriesPoint) => number): SeriesPoint[] {
  if (points.length < 500) return points;
  const columns = new Map<number, SeriesPoint[]>();
  for (const p of points) {
    const pixel = Math.floor(px(p));
    const column = columns.get(pixel);
    if (column) column.push(p);
    else columns.set(pixel, [p]);
  }
  return [...columns.values()].flatMap((column) => {
    if (column.length <= 4) return column;
    const low = column.reduce((a, b) => (b.value < a.value ? b : a));
    const high = column.reduce((a, b) => (b.value > a.value ? b : a));
    return column.filter((p, i) => i === 0 || i === column.length - 1 || p === low || p === high);
  });
}

/**
 * Lines between neighbouring readings. A gap gets a thin grey dashed join, which only
 * helps the eye follow one account. Daily change leaves it empty: a day without a value
 * is not on the way from one change to the next.
 */
function drawLine({ model, layout, theme, scale }: Pen, series: Series): string {
  const px = (p: SeriesPoint) => toX(layout, p.x);
  const runs: { isEstimated: boolean; points: SeriesPoint[] }[] = [];
  const joins: string[] = [];
  for (const [a, b] of pairs(series.points)) {
    if (isGap(a, b)) {
      joins.push(
        `M${num(px(a))} ${num(toY(layout, a.value))}L${num(px(b))} ${num(toY(layout, b.value))}`,
      );
      continue;
    }
    const isEstimated = a.kind === "estimated" || b.kind === "estimated";
    const run = runs.at(-1);
    if (run && run.isEstimated === isEstimated && run.points.at(-1) === a) run.points.push(b);
    else runs.push({ isEstimated, points: [a, b] });
  }
  const color = seriesColor(theme, series.slot);
  const paths = runs.map((run) => {
    const d = thin(run.points, px)
      .map((p, i) => `${i === 0 ? "M" : "L"}${num(px(p))} ${num(toY(layout, p.value))}`)
      .join("");
    const stroke = run.isEstimated
      ? `stroke-width="${num(1.5 * scale)}" stroke-dasharray="${num(2 * scale)} ${num(5 * scale)}"`
      : `stroke-width="${num(2 * scale)}"`;
    return `<path data-line="${run.isEstimated ? "estimated" : "observed"}" d="${d}" fill="none" stroke="${color}" ${stroke} stroke-linecap="round" stroke-linejoin="round"/>`;
  });
  if (joins.length > 0 && model.mode !== "daily") {
    paths.unshift(
      `<path data-line="gap" d="${joins.join("")}" fill="none" stroke="${theme.gap}" stroke-width="${num(scale)}" stroke-dasharray="${num(4 * scale)} ${num(4 * scale)}"/>`,
    );
  }
  return `<g data-series="${escapeXml(series.account.username)}">${paths.join("")}</g>`;
}

/**
 * The latest reading always has a point, and so do both ends of every unbroken run,
 * which is all there is to see of a reading between two gaps. The rest get one where
 * there is room.
 */
function drawPoints({ layout, theme, scale }: Pen, series: Series, isLone: boolean): string {
  const { points, slot } = series;
  const parts: string[] = [];
  points.forEach((p, i) => {
    const before = points[i - 1];
    const after = points[i + 1];
    const x = toX(layout, p.x);
    const y = toY(layout, p.value);
    const isEnd = !before || isGap(before, p) || !after || isGap(p, after);
    const space = Math.min(
      before ? x - toX(layout, before.x) : Number.POSITIVE_INFINITY,
      after ? toX(layout, after.x) - x : Number.POSITIVE_INFINITY,
    );
    if (!isEnd && space < 16 * scale) return;
    const radius = after ? (space < 8 * scale ? 2 : 3) : isLone ? 6 : 4.5;
    parts.push(svgMark(theme, slot, x, y, radius * scale, p.kind === "estimated", scale));
    if (isLone) {
      parts.push(
        `<circle cx="${num(x)}" cy="${num(y)}" r="${num(13 * scale)}" fill="none" stroke="${seriesColor(theme, slot)}" stroke-opacity="0.35"/>`,
      );
    }
  });
  return `<g data-series="${escapeXml(series.account.username)}">${parts.join("")}</g>`;
}

/** Names at the ends of the lines, spread so that none overlap. */
function drawEndLabels({ drawn, layout, theme, size }: Pen): string {
  const { plot } = layout;
  const gap = size * 1.4;
  // Beside the points when all lines end together, otherwise in a column on the right.
  const ends = drawn.map((series) => toX(layout, series.points.at(-1)?.x ?? 0));
  const last = Math.max(...ends);
  const x = last - Math.min(...ends) < size ? last : plot.x + plot.width;
  const labels = drawn
    .map((series) => ({ series, y: toY(layout, series.points.at(-1)?.value ?? 0) }))
    .sort((a, b) => a.y - b.y);
  let floor = plot.y;
  for (const item of labels) {
    item.y = Math.max(item.y, floor);
    floor = item.y + gap;
  }
  let ceiling = plot.y + plot.height;
  for (const item of labels.toReversed()) {
    item.y = Math.min(item.y, ceiling);
    ceiling = item.y - gap;
  }
  return labels
    .map(({ series, y }) => {
      const name = `@${series.account.username}`;
      const text = svgText(x + size * 0.9, y + size * 0.35, name, {
        size,
        fill: theme.text,
        font: theme.fontSans,
        weight: 500,
        outline: theme.background,
      });
      return `<g data-series="${escapeXml(series.account.username)}">${text}</g>`;
    })
    .join("");
}

/** One point in words, for tooltips and tables. */
export function describePoint(p: SeriesPoint, mode: ChartMode): { value: string; date: string } {
  return {
    value: formatValue(p.value, mode),
    date: mode === "daily" ? formatDate(p.x) : formatDateTime(p.t),
  };
}

/** The note a chart needs when its axis does not start at zero, or null. */
export function axisNote(model: ChartModel, layout: Pick<ChartLayout, "yDomain">): string | null {
  const isLone = drawnSeries(model).reduce((sum, series) => sum + series.points.length, 0) <= 1;
  const start = layout.yDomain[0];
  return model.mode === "total" && start > 0 && !isLone
    ? `Axis starts at ${formatCount(start)}`
    : null;
}
