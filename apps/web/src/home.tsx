import { useMemo } from "react";
import { readySuggestions, SUGGESTIONS } from "./suggestions";
import { useHistory } from "./use-history";

const EVERYONE = [...new Set(SUGGESTIONS.flat())];

/** Comparisons to try, below the search. The homepage itself never draws a chart. */
export function Home({ onOpen }: { onOpen: (usernames: string[]) => void }) {
  // All in one request, so the links arrive together.
  const { response } = useHistory(EVERYONE);
  const offers = useMemo(() => readySuggestions(response.accounts), [response]);

  return (
    <div className="try">
      {offers.length > 0 && <span className="muted">Try</span>}
      {offers.map((names) => (
        <a
          key={names.join()}
          href={`/${names.join(",")}`}
          onClick={(event) => {
            if (event.metaKey || event.ctrlKey || event.shiftKey) return;
            event.preventDefault();
            onOpen([...names]);
          }}
        >
          {names.join(" vs ")}
        </a>
      ))}
    </div>
  );
}
