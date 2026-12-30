import { svgSwatch } from "@follower-history/core";
import { useChartTheme } from "./chart-theme";

/** The account's line and point, as drawn on the chart. */
export function Swatch({ slot }: { slot: number }) {
  const theme = useChartTheme();
  return (
    <svg
      className="swatch"
      viewBox="0 0 16 12"
      width="16"
      height="12"
      aria-hidden="true"
      // biome-ignore lint/security/noDangerouslySetInnerHtml: built from numbers and theme colours
      dangerouslySetInnerHTML={{ __html: svgSwatch(theme, slot) }}
    />
  );
}
