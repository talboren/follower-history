import { type ChartTheme, seriesColor } from "./theme";

/** Makes any text safe inside SVG or HTML, in an element or a quoted attribute. */
export function escapeXml(text: string): string {
  return (
    text
      // biome-ignore lint/suspicious/noControlCharactersInRegex: XML does not allow them
      .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;")
  );
}

/** Estimated, because there is no DOM to measure with. Errs on the wide side. */
export function textWidth(text: string, size: number): number {
  return text.length * size * 0.6;
}

// Advance widths of Geist at weight 500, in hundredths of the text size.
const GEIST: Record<number, string> = {
  20: "',.!",
  25: " `i|",
  29: "Ijl():;",
  37: '"[]',
  40: "r1ft{}-",
  44: "*^",
  48: "\\/",
  53: "#~7=s",
  56: "<>yz+Z_cv?Ta",
  59: "LeYhnou6F",
  61: "9EJbdgkpqx8",
  64: "234X$5&S",
  67: "KP0RABUV",
  72: "DCGH",
  75: "NOQ",
  83: "%w",
  89: "Mm",
  97: "@W",
};
const GEIST_WIDTH = new Map(
  Object.entries(GEIST).flatMap(([width, letters]) =>
    [...letters].map((letter) => [letter, Number(width) / 100] as const),
  ),
);

/** The width of text in Geist. Close, not exact: letters of similar width share a value. */
export function geistWidth(text: string, size: number): number {
  let width = 0;
  for (const letter of text) width += GEIST_WIDTH.get(letter) ?? 0.65;
  return width * size;
}

/** A coordinate, rounded so the output stays small. */
export function num(value: number): string {
  return String(Math.round(value * 100) / 100);
}

export interface TextStyle {
  size: number;
  fill: string;
  font: string;
  anchor?: "start" | "middle" | "end";
  weight?: number;
  /** Colour drawn around the letters, so that text stays readable over a line. */
  outline?: string;
}

export function svgText(x: number, y: number, content: string, style: TextStyle): string {
  const anchor = style.anchor && style.anchor !== "start" ? ` text-anchor="${style.anchor}"` : "";
  const weight = style.weight ? ` font-weight="${style.weight}"` : "";
  const outline = style.outline
    ? ` stroke="${style.outline}" stroke-width="3" stroke-linejoin="round" paint-order="stroke"`
    : "";
  return `<text x="${num(x)}" y="${num(y)}" font-family="${escapeXml(style.font)}" font-size="${num(style.size)}" fill="${style.fill}"${anchor}${weight}${outline}>${escapeXml(content)}</text>`;
}

/**
 * The point of a series. Each slot has its own shape as well as its own colour, so
 * accounts can be told apart without colour. Estimates are hollow.
 */
export function svgMark(
  theme: ChartTheme,
  slot: number,
  x: number,
  y: number,
  radius: number,
  hollow = false,
  /** Relative to the page, for the outline. */
  scale = 1,
): string {
  const color = seriesColor(theme, slot);
  const outline = `stroke-width="${num(1.5 * scale)}"`;
  const paint = hollow
    ? `fill="${theme.background}" stroke="${color}" ${outline}`
    : `fill="${color}" stroke="${theme.background}" ${outline} paint-order="stroke"`;
  const k = radius * 1.25;
  switch (slot % 5) {
    case 0:
      return `<circle cx="${num(x)}" cy="${num(y)}" r="${num(radius)}" ${paint}/>`;
    case 1: {
      const half = radius * 0.9;
      return `<rect x="${num(x - half)}" y="${num(y - half)}" width="${num(half * 2)}" height="${num(half * 2)}" ${paint}/>`;
    }
    case 2:
      return `<path d="M${num(x)} ${num(y - k)}L${num(x + k)} ${num(y + k * 0.8)}H${num(x - k)}Z" ${paint}/>`;
    case 3:
      return `<path d="M${num(x)} ${num(y - k)}L${num(x + k)} ${num(y)}L${num(x)} ${num(y + k)}L${num(x - k)} ${num(y)}Z" ${paint}/>`;
    default:
      return `<path d="M${num(x)} ${num(y + k)}L${num(x + k)} ${num(y - k * 0.8)}H${num(x - k)}Z" ${paint}/>`;
  }
}

/** Legend key: a short line with the point of the series on it, 16 by 12. */
export function svgSwatch(theme: ChartTheme, slot: number, x = 0, y = 0): string {
  return `<path d="M${num(x)} ${num(y + 6)}h16" stroke="${seriesColor(theme, slot)}" stroke-width="2"/>${svgMark(theme, slot, x + 8, y + 6, 3.4)}`;
}

/** Wraps drawn parts in a complete document. */
export function svgDocument(
  options: { width: number; height: number; label: string; hasTitle?: boolean; css?: string },
  content: string,
): string {
  const { width, height, css } = options;
  const label = escapeXml(options.label);
  // Browsers show a title as a tooltip, which would cover the page's own.
  const title = options.hasTitle ? `<title>${label}</title>` : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${label}">${title}${css ? `<style>${css}</style>` : ""}${content}</svg>`;
}
