import { type ChartTheme, LIGHT_THEME } from "@follower-history/core";
import { createContext, useContext } from "react";

export const ChartThemeContext = createContext<ChartTheme>(LIGHT_THEME);

export function useChartTheme(): ChartTheme {
  return useContext(ChartThemeContext);
}
