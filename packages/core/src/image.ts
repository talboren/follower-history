import type { AccountError } from "./contract";
import { formatCount, formatDate } from "./format";
import { errorText, type Message } from "./messages";
import {
  axisNote,
  chartKey,
  describeChart,
  describeView,
  drawPlot,
  FIRST_OBSERVATION,
  noteText,
} from "./render-svg";
import {
  type ChartModel,
  drawnSeries,
  lastReadingDays,
  loneDomain,
  type Series,
  type SeriesPoint,
} from "./series";
import { geistWidth, num, svgDocument, svgMark, svgText, type TextStyle } from "./svg";
import { type ChartTheme, LIGHT_THEME, seriesColor } from "./theme";
import { dayIndex } from "./time";

/*
 * Charts that stand on their own: the social image, which is also the download, and
 * the README image. Sizes are from docs/design/design.md, section 8. Both say
 * everything the page says around its chart: names, dates, what the lines mean and
 * whether the data is sample data.
 */

export const SOCIAL_WIDTH = 1200;
export const SOCIAL_HEIGHT = 630;
export const README_WIDTH = 800;
export const README_HEIGHT = 420;

export interface ImageOptions {
  theme?: ChartTheme;
  /** `errors` of the response. They are the answer when no account can be drawn. */
  errors?: readonly AccountError[];
}

export interface SocialImageOptions extends ImageOptions {
  /** CSS placed inside the image, for embedded fonts. Must come from the caller's own code. */
  css?: string;
  /** The site's address, beside the name. */
  credit?: string;
}

/** What takes the chart's place in an image. */
interface ImageMessage extends Message {
  /** The answer came from sample data. */
  fixture?: boolean;
}

const BRAND = "Follower History";
const SAMPLE = "Sample data";

type Measure = (text: string, size: number) => number;

/** An SVG in an `<img>` cannot load fonts, so the README image uses the reader's own. */
const SYSTEM_FONTS = {
  fontSans: "ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Helvetica, Arial, sans-serif",
  fontMono: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
};
/** Their widths are unknown: allow 15% more than Geist needs. */
const systemWidth: Measure = (text, size) => geistWidth(text, size) * 1.15;

/** Text made smaller when it would be wider than the space for it. */
function fitted(
  x: number,
  y: number,
  text: string,
  style: TextStyle,
  space: number,
  measure: Measure,
): string {
  const size = Math.min(style.size, (style.size * space) / measure(text, style.size));
  return svgText(x, y, text, { ...style, size });
}

/** What an image says instead of a chart, or null when there are accounts to name. */
function emptyMessage(
  model: ChartModel,
  errors: readonly AccountError[] = [],
): ImageMessage | null {
  if (model.series.some((series) => !series.hidden)) return null;
  const { fixture } = model;
  if (model.series.length > 0) return { title: "All accounts are hidden", fixture };
  const [error] = errors;
  if (!error) return { title: "No accounts to show", fixture };
  if (errors.length > 1) {
    const names = errors.slice(0, MAX_NAMED).map(({ username }) => `@${username}`);
    const rest = errors.length - names.length;
    const detail = names.join(", ") + (rest > 0 ? ` and ${rest} more` : "");
    return { title: "None of these accounts can be shown", detail, fixture };
  }
  // The usual words are for the visitor who used up an allowance, not for whoever sees the image.
  if (error.code === "rate_limited") {
    return { title: `No counts for @${error.username} yet`, fixture };
  }
  return { ...errorText(error.code, error.username), fixture };
}

/** How many failed accounts an image names. */
const MAX_NAMED = 3;

/** The latest count of the only account, when it is the only count on record. */
function loneReading(visible: Series[]): { series: Series; reading: SeriesPoint } | null {
  const [series] = visible;
  const isLone =
    visible.length === 1 && series?.isFirstObservation && series.note !== "none_in_range";
  return isLone && series.latest ? { series, reading: series.latest } : null;
}

/** A line under each name: its own date when the dates differ, and why it has no line. */
function subtitles(visible: Series[], differ: boolean): (string | null)[] | null {
  const texts = visible.map((series) => {
    if (series.note !== null) {
      const isFirst = series.isFirstObservation && series.note !== "none_in_range";
      return isFirst ? "First observation" : noteText(series.note);
    }
    return differ && series.latest ? `Read ${formatDate(series.latest.t)}` : null;
  });
  return texts.some((text) => text !== null) ? texts : null;
}

/** Sentences for the footer: sample data, a view other than the default, and the date. */
function footerNotes(model: ChartModel, lastReading: number | null): string[] {
  const notes: string[] = [];
  if (model.fixture) notes.push(SAMPLE);
  if (model.mode !== "total" || model.range !== "all") notes.push(describeView(model));
  if (lastReading !== null) notes.push(`Last reading ${formatDate(lastReading)}`);
  return notes;
}

interface Names {
  x: number;
  /** Baseline of the first row. */
  y: number;
  columns: number;
  columnWidth: number;
  /** Distance between rows. */
  pitch: number;
  size: number;
  subtitles: (string | null)[] | null;
  subtitleSize: number;
  /** From a name down to its second line. */
  subtitleGap: number;
}

function drawNames(visible: Series[], theme: ChartTheme, at: Names, measure: Measure): string {
  const k = at.size / 14;
  const space = at.columnWidth - 27 * k - at.size / 2;
  return visible
    .map((series, i) => {
      const x = at.x + (i % at.columns) * at.columnWidth;
      const y = at.y + Math.floor(i / at.columns) * at.pitch;
      const middle = y - at.size * 0.33;
      const subtitle = at.subtitles?.[i];
      const name = { size: at.size, fill: theme.text, font: theme.fontSans, weight: 500 };
      const second = { size: at.subtitleSize, fill: theme.label, font: theme.fontSans };
      return [
        `<path d="M${num(x)} ${num(middle)}h${num(20 * k)}" stroke="${seriesColor(theme, series.slot)}" stroke-width="${num(2.5 * k)}"/>`,
        svgMark(theme, series.slot, x + 10 * k, middle, 4.2 * k),
        fitted(x + 27 * k, y, `@${series.account.username}`, name, space, measure),
        subtitle ? fitted(x + 27 * k, y + at.subtitleGap, subtitle, second, space, measure) : "",
      ].join("");
    })
    .join("");
}

/** What the lines in view mean. Returns its right edge too. */
function drawKey(
  model: ChartModel,
  theme: ChartTheme,
  at: { x: number; y: number; size: number; notes: string[] },
  measure: Measure,
): { svg: string; right: number } {
  const { y, size } = at;
  const k = size / 12;
  const middle = y - size * 0.35;
  const style = { size, fill: theme.label, font: theme.fontSans };
  const parts: string[] = [];
  let x = at.x;
  let right = at.x;
  const add = (text: string, symbol?: (x: number) => string) => {
    if (symbol) {
      parts.push(symbol(x));
      x += 28 * k;
    }
    parts.push(svgText(x, y, text, style));
    right = x + measure(text, size);
    x = right + 16 * k;
  };
  const line = (from: number, width: number, dash = "") =>
    `<path d="M${num(from)} ${num(middle)}h${num(22 * k)}" stroke="${theme.label}" stroke-width="${num(width * k)}"${dash}/>`;
  const dot = (from: number, paint: string) =>
    `<circle cx="${num(from + 11 * k)}" cy="${num(middle)}" r="${num(3 * k)}" ${paint}/>`;

  const key = chartKey(model);
  if (key.observed) {
    add("Observed", (from) => line(from, 2) + dot(from, `fill="${theme.label}"`));
  }
  if (key.estimated) {
    const dash = ` stroke-dasharray="${num(2 * k)} ${num(5 * k)}" stroke-linecap="round"`;
    const hollow = `fill="${theme.background}" stroke="${theme.label}" stroke-width="${num(1.5 * k)}"`;
    add("Estimated", (from) => line(from, 1.5, dash) + dot(from, hollow));
  }
  // Daily change leaves the space empty, so there is no line to show.
  if (key.gaps && model.mode === "daily") add("Empty: no data");
  else if (key.gaps) {
    add(
      "No data",
      (from) =>
        `<path d="M${num(from)} ${num(middle)}h${num(22 * k)}" stroke="${theme.gap}" stroke-width="${num(k)}" stroke-dasharray="${num(4 * k)} ${num(4 * k)}"/>`,
    );
  }
  for (const note of at.notes) add(note);
  return { svg: parts.join(""), right };
}

/** What the key has to say in words. */
function keyNotes(model: ChartModel, yDomain: [number, number]): string[] {
  const drawn = drawnSeries(model);
  const isFirst = drawn.length > 0 && drawn.every((series) => series.isFirstObservation);
  return [axisNote(model, { yDomain }) ?? [], isFirst ? FIRST_OBSERVATION : []].flat();
}

const MARGIN = 56;
const SOCIAL_RIGHT = SOCIAL_WIDTH - MARGIN;
const SOCIAL_INNER = SOCIAL_WIDTH - MARGIN * 2;
const SOCIAL_FOOTER = 577;

function socialFrame(
  label: string,
  notes: string[],
  { theme = LIGHT_THEME, css, credit }: SocialImageOptions,
  content: string,
): string {
  const text = { size: 24, fill: theme.label, font: theme.fontSans };
  const brandX = MARGIN + 42;
  const brandRight = brandX + geistWidth(BRAND, 26);
  const parts = [
    `<rect width="${SOCIAL_WIDTH}" height="${SOCIAL_HEIGHT}" fill="${theme.background}"/>`,
    content,
    `<g transform="translate(${MARGIN} 552) scale(1.875)" fill="${theme.text}"><circle cx="2.4" cy="13" r="1.4"/><circle cx="6.6" cy="9.6" r="2"/><circle cx="12" cy="4" r="3"/></g>`,
    svgText(brandX, SOCIAL_FOOTER, BRAND, { ...text, size: 26, fill: theme.text, weight: 600 }),
  ];
  let left = brandRight;
  if (credit) {
    // Always leaves room for the date.
    const space = SOCIAL_RIGHT - left - 40 - geistWidth("Last reading 30 Dec 2026", 24);
    const style = { ...text, size: 20 };
    parts.push(fitted(left + 16, SOCIAL_FOOTER, credit, style, space, geistWidth));
    left += 16 + Math.min(space, geistWidth(credit, 20));
  }

  // One line beside the name. If that is too long, all but the last sentence go above
  // it, where the full width is free.
  const fits = (line: string) => left + 24 + geistWidth(line, text.size) <= SOCIAL_RIGHT;
  const all = notes.join(". ");
  const last = notes.at(-1) ?? "";
  const [upper, lower] = fits(all)
    ? ["", all]
    : fits(last)
      ? [notes.slice(0, -1).join(". "), last]
      : [all, ""];
  const style = { ...text, anchor: "end" as const };
  if (upper) {
    parts.push(fitted(SOCIAL_RIGHT, SOCIAL_FOOTER - 29, upper, style, SOCIAL_INNER, geistWidth));
  }
  if (lower) parts.push(svgText(SOCIAL_RIGHT, SOCIAL_FOOTER, lower, style));
  return svgDocument(
    {
      width: SOCIAL_WIDTH,
      height: SOCIAL_HEIGHT,
      label,
      hasTitle: true,
      ...(css === undefined ? {} : { css }),
    },
    parts.join(""),
  );
}

/** 1200x630: link previews, and what "Download" saves. Draws every case. */
export function renderSocialImage(model: ChartModel, options: SocialImageOptions = {}): string {
  const empty = emptyMessage(model, options.errors);
  if (empty) return renderSocialMessage(empty, options);
  const theme = options.theme ?? LIGHT_THEME;
  const visible = model.series.filter((series) => !series.hidden);
  const label = describeChart(model);
  const lone = loneReading(visible);
  if (lone) return renderFirstObservation(model, lone.series, lone.reading, label, options);

  const { earliest, differ } = lastReadingDays(visible);
  const second = subtitles(visible, differ);
  const isFew = visible.length <= 3;
  const columns = isFew ? visible.length : 4;
  const y = isFew && !second ? 86 : 68;
  const pitch = second ? 60 : 34;
  const lastName = y + (Math.ceil(visible.length / columns) - 1) * pitch;
  const top = lastName + (second ? (isFew ? 46 : 40) : isFew ? 32 : 34);
  const names: Names = {
    x: MARGIN,
    y,
    columns,
    columnWidth: visible.length === 1 ? SOCIAL_INNER : isFew ? 362 : 272,
    pitch,
    size: isFew ? 32 : 22,
    subtitles: second,
    subtitleSize: isFew ? 22 : 20,
    subtitleGap: isFew ? 29 : 26,
  };
  const { svg, yDomain } = drawPlot(model, {
    theme,
    size: 22,
    scale: 2,
    left: MARGIN,
    right: SOCIAL_RIGHT,
    top: top + 14,
    bottom: 444,
    hasNames: false,
    hasTracking: false,
  });
  const key = { x: MARGIN, y: 520, size: 20, notes: keyNotes(model, yDomain) };
  return socialFrame(
    label,
    footerNotes(model, differ ? null : earliest),
    options,
    drawNames(visible, theme, names, geistWidth) + svg + drawKey(model, theme, key, geistWidth).svg,
  );
}

/** One count and nothing to compare it with: the number itself is the statement. */
function renderFirstObservation(
  model: ChartModel,
  series: Series,
  reading: SeriesPoint,
  label: string,
  options: SocialImageOptions,
): string {
  const theme = options.theme ?? LIGHT_THEME;
  const started = Date.parse(series.account.trackingStartedAt);
  const isEstimated = reading.kind === "estimated";
  const text = { size: 28, fill: theme.text, font: theme.fontSans };
  const names: Names = {
    x: MARGIN,
    y: 104,
    columns: 1,
    columnWidth: SOCIAL_INNER,
    pitch: 0,
    size: 34,
    subtitles: null,
    subtitleSize: 0,
    subtitleGap: 0,
  };
  const count = { ...text, size: 160, weight: 600 };
  const point = { x: 705, y: 280 };
  const content = [
    drawNames([series], theme, names, geistWidth),
    fitted(MARGIN - 6, 280, formatCount(reading.followers), count, 580, geistWidth),
    svgText(MARGIN, 346, FIRST_OBSERVATION, { ...text, size: 30, weight: 500 }),
    svgText(MARGIN, 388, `Tracking since ${formatDate(started)}`, { ...text, fill: theme.label }),
    `<path d="M674 428H${SOCIAL_RIGHT}" stroke="${theme.axis}"/>`,
    svgMark(theme, series.slot, point.x, point.y, 9, isEstimated, 1.5),
    `<circle cx="${point.x}" cy="${point.y}" r="19.5" fill="none" stroke="${seriesColor(theme, series.slot)}" stroke-opacity="0.35"/>`,
  ];
  const notes = model.fixture ? [SAMPLE] : [];
  if (isEstimated) notes.push("Estimated count");
  // Usually the same day, and then said once.
  if (dayIndex(reading.t) !== dayIndex(started)) {
    notes.push(`Last reading ${formatDate(reading.t)}`);
  }
  return socialFrame(label, notes, options, content.join(""));
}

/** The social image when there is nothing to draw. */
function renderSocialMessage(message: ImageMessage, options: SocialImageOptions = {}): string {
  const theme = options.theme ?? LIGHT_THEME;
  const title = { size: 56, fill: theme.text, font: theme.fontSans, weight: 500 };
  const detail = { size: 28, fill: theme.label, font: theme.fontSans };
  return socialFrame(
    [message.title, message.detail].filter(Boolean).join(". "),
    message.fixture ? [SAMPLE] : [],
    options,
    fitted(MARGIN, 300, message.title, title, SOCIAL_INNER, geistWidth) +
      (message.detail ? fitted(MARGIN, 352, message.detail, detail, SOCIAL_INNER, geistWidth) : ""),
  );
}

const README_MARGIN = 20;
const README_RIGHT = README_WIDTH - README_MARGIN;
const README_INNER = README_WIDTH - README_MARGIN * 2;
const README_FOOTER = 402;

const readmeTheme = ({ theme = LIGHT_THEME }: ImageOptions): ChartTheme => ({
  ...theme,
  ...SYSTEM_FONTS,
});

function readmeFrame(label: string, notes: string[], theme: ChartTheme, content: string): string {
  const style = { size: 12, fill: theme.label, font: theme.fontSans, anchor: "end" as const };
  const footer = [...notes, BRAND].join(". ");
  return svgDocument(
    { width: README_WIDTH, height: README_HEIGHT, label, hasTitle: true },
    `<rect x="0.5" y="0.5" width="${README_WIDTH - 1}" height="${README_HEIGHT - 1}" rx="8" fill="${theme.background}" stroke="${theme.border}"/>${content}${fitted(README_RIGHT, README_FOOTER, footer, style, README_INNER, systemWidth)}`,
  );
}

/** 800x420 for a README, with a solid background and literal colours. Draws every case. */
export function renderReadmeImage(model: ChartModel, options: ImageOptions = {}): string {
  const empty = emptyMessage(model, options.errors);
  if (empty) return renderReadmeMessage(empty, options);
  const theme = readmeTheme(options);
  const visible = model.series.filter((series) => !series.hidden);
  const lone = loneReading(visible);
  // One count is shown as a count in every mode.
  const shown: ChartModel = lone
    ? {
        ...model,
        mode: "total",
        range: "all",
        series: [{ ...lone.series, points: [lone.reading], note: null }],
        domain: loneDomain(lone.reading.t),
      }
    : model;

  const { earliest, differ } = lastReadingDays(shown.series.filter((series) => !series.hidden));
  const second = lone ? null : subtitles(visible, differ);
  const pitch = second ? 40 : 22;
  const names: Names = {
    x: README_MARGIN,
    y: 36,
    columns: 4,
    columnWidth: 192,
    pitch,
    size: 14,
    subtitles: second,
    subtitleSize: 12,
    subtitleGap: 16,
  };
  const top = names.y + (Math.ceil(visible.length / 4) - 1) * pitch + (second ? 46 : 30);
  const notes = footerNotes(shown, differ ? null : earliest);
  const draw = (hasTwoRows: boolean) => {
    const { svg, yDomain } = drawPlot(shown, {
      theme,
      size: 12,
      scale: 1,
      left: README_MARGIN,
      right: README_RIGHT,
      top,
      bottom: hasTwoRows ? 326 : 344,
      hasNames: false,
      hasTracking: lone !== null,
    });
    const y = hasTwoRows ? README_FOOTER - 18 : README_FOOTER;
    const words = lone ? [] : keyNotes(shown, yDomain);
    const key = drawKey(shown, theme, { x: README_MARGIN, y, size: 12, notes: words }, systemWidth);
    return { svg: svg + key.svg, right: key.right };
  };
  // The key moves up a row when the footer needs its space.
  const footerWidth = systemWidth([...notes, BRAND].join(". "), 12);
  const oneRow = draw(false);
  const isTight = oneRow.right + 16 + footerWidth > README_RIGHT;
  const chart = isTight ? draw(true) : oneRow;
  const count = lone
    ? fitted(
        README_RIGHT,
        36,
        `${formatCount(lone.reading.followers)} followers. ${FIRST_OBSERVATION}`,
        { size: 14, fill: theme.text, font: theme.fontSans, anchor: "end" },
        README_INNER - names.columnWidth,
        systemWidth,
      )
    : "";
  return readmeFrame(
    describeChart(model),
    notes,
    theme,
    drawNames(visible, theme, names, systemWidth) + count + chart.svg,
  );
}

/** The README image when there is nothing to draw. */
function renderReadmeMessage(message: ImageMessage, options: ImageOptions = {}): string {
  const theme = readmeTheme(options);
  const title = { size: 28, fill: theme.text, font: theme.fontSans, weight: 500 };
  const detail = { size: 14, fill: theme.label, font: theme.fontSans };
  return readmeFrame(
    [message.title, message.detail].filter(Boolean).join(". "),
    message.fixture ? [SAMPLE] : [],
    theme,
    fitted(README_MARGIN, 204, message.title, title, README_INNER, systemWidth) +
      (message.detail
        ? fitted(README_MARGIN, 232, message.detail, detail, README_INNER, systemWidth)
        : ""),
  );
}
