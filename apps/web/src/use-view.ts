import {
  type ChartState,
  chartPath,
  type ParsedChart,
  parseChartUrl,
} from "@follower-history/core";
import { useCallback, useEffect, useState } from "react";

/** The chart in the address bar. Every change is a history entry, so Back undoes it. */
export function useView(): ParsedChart & { navigate: (next: ChartState) => void } {
  const [parsed, setParsed] = useState<ParsedChart>(() => parseChartUrl(location));

  useEffect(() => {
    // A link may arrive with repeats, unknown options or tracking parameters.
    history.replaceState(null, "", chartPath(parseChartUrl(location).view));
    const read = () => setParsed(parseChartUrl(location));
    addEventListener("popstate", read);
    return () => removeEventListener("popstate", read);
  }, []);

  const navigate = useCallback((view: ChartState) => {
    const path = chartPath(view);
    if (path !== location.pathname + location.search) history.pushState(null, "", path);
    setParsed({ view, invalid: [], dropped: [] });
  }, []);

  return { ...parsed, navigate };
}
