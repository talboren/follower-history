export interface ChartTheme {
  background: string;
  text: string;
  /** Axis labels, captions and notes. */
  label: string;
  grid: string;
  axis: string;
  /** Outline of an image that is placed on somebody else's page. */
  border: string;
  /** The join across days without a reading, and the "Tracking started" line. */
  gap: string;
  /** One colour per slot. Slot 0 is the first account in the URL. */
  series: readonly string[];
  fontSans: string;
  fontMono: string;
}

const FONTS = {
  fontSans: '"Geist Variable", Geist, ui-sans-serif, system-ui, sans-serif',
  fontMono: '"Geist Mono Variable", "Geist Mono", ui-monospace, SFMono-Regular, Menlo, monospace',
};

// Values from docs/design/tokens.css. They are repeated here because an SVG file
// has to carry its own colours; apps/web checks that the two stay the same.
export const LIGHT_THEME: ChartTheme = {
  background: "#ffffff",
  text: "#171717",
  label: "#666666",
  grid: "#eaeaea",
  axis: "#c9c9c9",
  border: "#eaeaea",
  gap: "#8f8f8f",
  series: [
    "#2867ff",
    "#ff43a9",
    "#00846a",
    "#ad5407",
    "#6519ce",
    "#9a9600",
    "#0f9dd5",
    "#8e0560",
    "#00508c",
    "#5e4507",
  ],
  ...FONTS,
};

export const DARK_THEME: ChartTheme = {
  background: "#000000",
  text: "#ededed",
  label: "#a1a1a1",
  grid: "#1f1f1f",
  axis: "#454545",
  border: "#2a2a2a",
  gap: "#6e6e6e",
  series: [
    "#43a4fc",
    "#cd187c",
    "#01da9a",
    "#a26100",
    "#7e57f1",
    "#eedc2d",
    "#9ddcfd",
    "#bd84b1",
    "#0574a5",
    "#d19e03",
  ],
  ...FONTS,
};

export function seriesColor(theme: ChartTheme, slot: number): string {
  return theme.series[slot % theme.series.length] ?? theme.text;
}
