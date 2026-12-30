import { readFileSync } from "node:fs";
import { DARK_THEME, LIGHT_THEME } from "@follower-history/core";
import { describe, expect, it } from "vitest";

// SVG files carry their own colours, so core repeats some of the design tokens.
const css = readFileSync(new URL("../../../docs/design/tokens.css", import.meta.url), "utf8");
const [light = "", dark = ""] = css.split(/^\.dark \{/m);
const token = (block: string, name: string) =>
  new RegExp(`--${name}:\\s*([^;]+);`).exec(block)?.[1];

describe.each([
  ["light", light, LIGHT_THEME],
  ["dark", dark, DARK_THEME],
])("%s theme", (_, block, theme) => {
  it("matches the design tokens", () => {
    expect(theme.background).toBe(token(block, "background"));
    expect(theme.text).toBe(token(block, "foreground"));
    expect(theme.label).toBe(token(block, "chart-label"));
    expect(theme.grid).toBe(token(block, "chart-grid"));
    expect(theme.axis).toBe(token(block, "chart-axis"));
    expect(theme.border).toBe(token(block, "border"));
    expect(theme.gap).toBe(token(block, "chart-gap"));
    expect(theme.series).toEqual(
      Array.from({ length: 10 }, (_, i) => token(block, `chart-${i + 1}`)),
    );
  });
});
