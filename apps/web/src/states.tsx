import type { ChartState } from "@follower-history/core";
import { useEffect, useState } from "react";
import { Controls } from "./controls";
import { Icon } from "./icons";
import {
  aloneText,
  isRetryable,
  linkNotice,
  type Problem,
  type ServiceNotice,
  serviceNotice,
} from "./messages";

const WAIT_MS = 60_000;

/** "Try again". After "in a minute" it appears once that minute is over. */
function Retry({
  hasToWait,
  className,
  onRetry,
}: {
  hasToWait: boolean;
  className: string;
  onRetry: () => void;
}) {
  const [isReady, setReady] = useState(!hasToWait);
  useEffect(() => {
    if (!hasToWait) return;
    const timer = setTimeout(() => setReady(true), WAIT_MS);
    return () => clearTimeout(timer);
  }, [hasToWait]);
  if (!isReady) return null;
  return (
    <button type="button" className={className} onClick={onRetry}>
      Try again
    </button>
  );
}

/**
 * The row between the chips and the chart. One at a time: the service first, then what
 * a link asked for and did not get.
 */
export function Notice({
  problems,
  invalid,
  dropped,
  onRetry,
}: {
  problems: Problem[];
  invalid: string[];
  dropped: string[];
  onRetry: (usernames: string[]) => void;
}) {
  const link = linkNotice(invalid, dropped);
  const notice: ServiceNotice | null =
    serviceNotice(problems) ?? (link ? { text: link, retry: [], hasToWait: false } : null);
  return (
    // Always there, because a status added together with its text is not announced.
    <div role="status">
      {notice && (
        <div className="notice">
          <Icon name="warning" />
          <p>{notice.text}</p>
          {notice.retry.length > 0 && (
            <Retry
              key={notice.text}
              hasToWait={notice.hasToWait}
              className="btn link"
              onRetry={() => onRetry(notice.retry)}
            />
          )}
        </div>
      )}
    </div>
  );
}

/** In the chart's place when there is nothing to draw. */
export function Blank({
  problems,
  onRetry,
}: {
  problems: Problem[];
  onRetry: (usernames: string[]) => void;
}) {
  const [only] = problems;
  const isAlone = only !== undefined && problems.length === 1;
  const { title, detail } = isAlone
    ? aloneText(only.code, only.username)
    : { title: "None of these accounts can be shown", detail: "Each one above says why." };
  return (
    <div className="plot">
      <div className="blank">
        <h2>{title}</h2>
        {detail && <p>{detail}</p>}
        {isAlone && isRetryable(only.code) && (
          <Retry
            key={only.code}
            hasToWait={only.code === "busy"}
            className="btn outline"
            onRetry={() => onRetry([only.username])}
          />
        )}
      </div>
    </div>
  );
}

const GRID = [7, 27, 47, 67, 87];

/** The chart's frame while the first account loads. Nothing in it looks like data. */
export function LoadingChart({ view }: { view: ChartState }) {
  return (
    <section aria-label="Follower chart" aria-busy="true">
      <div className="chart-head">
        <span className="skeleton heading" />
        <Controls view={view} onChange={() => {}} span={{ from: "", to: "" }} now={0} isDisabled />
      </div>
      <div className="plot">
        <svg width="100%" height="100%" aria-hidden="true">
          {GRID.map((y) => (
            <line key={y} x1="0" x2="100%" y1={`${y}%`} y2={`${y}%`} className="grid-line" />
          ))}
        </svg>
      </div>
    </section>
  );
}
