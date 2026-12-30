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
): string {
  const color = seriesColor(theme, slot);
  const paint = hollow
    ? `fill="${theme.background}" stroke="${color}" stroke-width="1.5"`
    : `fill="${color}" stroke="${theme.background}" stroke-width="1.5" paint-order="stroke"`;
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
