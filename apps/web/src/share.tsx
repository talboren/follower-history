import { type ChartModel, type ChartState, chartPath, DARK_THEME } from "@follower-history/core";
import { useCallback, useId, useState } from "react";
import { useChartTheme } from "./chart-theme";
import { download, embedCode, type Format, shareUrl } from "./export";
import { Icon } from "./icons";
import { Dialog, Popover } from "./overlay";
import { ReadingsTable } from "./table";
import { Toast } from "./toast";

/**
 * Off unless the site is built with VITE_EMBEDS=true. X's agreement may not allow
 * embeds, so the public site does not offer them: docs/architecture.md, X data rules, 8.
 */
const EMBEDS = import.meta.env.VITE_EMBEDS === "true";

const FORMATS: [Format, string, string][] = [
  ["png", "PNG", "1200 x 630 image"],
  ["svg", "SVG", "Scalable image"],
  ["csv", "CSV", "Every reading in range"],
];

/** Copy link and Share to X, which every chart has. */
export function ShareButtons({ view }: { view: ChartState }) {
  const url = location.origin + chartPath(view);
  const [state, setState] = useState<"idle" | "copied" | "refused">("idle");
  const reset = useCallback(() => setState("idle"), []);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setState("copied");
    } catch {
      setState("refused");
    }
  };
  return (
    <>
      <button type="button" className="btn primary" onClick={copy}>
        <Icon name="link" />
        Copy link
      </button>
      <a className="btn outline" href={shareUrl(view, url)} target="_blank" rel="noopener">
        Share to X
      </a>
      <Toast onDone={reset}>{state === "copied" && "Link copied"}</Toast>
      {state === "refused" && (
        <Dialog title="Copy this link" onClose={reset}>
          <p className="muted">Your browser didn’t let us copy it for you.</p>
          <input
            className="copy-field"
            aria-label="Link to this chart"
            readOnly
            value={url}
            ref={(input) => {
              input?.focus();
              input?.select();
            }}
          />
        </Dialog>
      )}
    </>
  );
}

export function Actions({
  view,
  model,
  now,
}: {
  view: ChartState;
  model: ChartModel;
  now: number;
}) {
  const theme = useChartTheme();
  const tableId = useId();
  const [isEmbedOpen, setEmbedOpen] = useState(false);
  const [isTableOpen, setTableOpen] = useState(false);
  const [error, setError] = useState("");

  const save = async (format: Format) => {
    setError("");
    try {
      await download(format, model, theme, now);
    } catch {
      setError(`Couldn’t make the ${format.toUpperCase()} file. Try another format.`);
    }
  };

  return (
    <>
      <div className="actions">
        <ShareButtons view={view} />
        {EMBEDS && (
          <button type="button" className="btn outline" onClick={() => setEmbedOpen(true)}>
            Embed
          </button>
        )}
        <Popover label="Download" title="Download" className="btn outline has-arrow">
          {(close) => (
            <ul className="menu">
              {FORMATS.map(([format, name, hint]) => (
                <li key={format}>
                  <button
                    type="button"
                    onClick={() => {
                      close();
                      void save(format);
                    }}
                  >
                    {name} <span className="muted">{hint}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Popover>
        <button
          type="button"
          className="btn quiet"
          aria-expanded={isTableOpen}
          aria-controls={isTableOpen ? tableId : undefined}
          onClick={() => setTableOpen(!isTableOpen)}
        >
          <Icon name="table" />
          {isTableOpen ? "Hide table" : "View as table"}
        </button>
        <p className="error" role="alert">
          {error}
        </p>
      </div>
      {isTableOpen && <ReadingsTable id={tableId} model={model} />}
      {isEmbedOpen && <EmbedDialog view={view} onClose={() => setEmbedOpen(false)} />}
    </>
  );
}

function EmbedDialog({ view, onClose }: { view: ChartState; onClose: () => void }) {
  const theme = useChartTheme();
  const { code, preview } = embedCode(view, location.origin);
  const [isCopied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // The code is on screen to select by hand.
    }
  };
  return (
    <Dialog title="Embed this chart" onClose={onClose}>
      <p className="muted">An image for a GitHub README.</p>
      <img
        className="embed-preview"
        src={preview[theme === DARK_THEME ? "dark" : "light"]}
        alt="Preview for a README"
      />
      {/* biome-ignore lint/a11y/noNoninteractiveTabindex: scrolls by keyboard */}
      <pre className="code" tabIndex={0}>
        {code}
      </pre>
      <div className="dialog-foot">
        <span className="muted">Follows the reader’s light or dark theme.</span>
        <button type="button" className="btn primary" onClick={copy}>
          {isCopied ? "Copied" : "Copy code"}
        </button>
      </div>
      <span className="sr-only" role="status">
        {isCopied ? "Code copied" : ""}
      </span>
    </Dialog>
  );
}
