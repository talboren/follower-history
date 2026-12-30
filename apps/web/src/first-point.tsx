import {
  type AccountHistory,
  type ChartModel,
  FIRST_OBSERVATION,
  formatCount,
  formatDate,
} from "@follower-history/core";
import { SampleBadge } from "./chart-section";
import { BACKFILL_TEXT } from "./messages";
import { Plot } from "./plot";
import { Swatch } from "./swatch";

/** An account with one count on record: the number is the result, the chart has begun. */
export function FirstPoint({
  model,
  history,
  now,
}: {
  model: ChartModel;
  history: AccountHistory;
  now: number;
}) {
  const { account } = history;
  const [series] = model.series;
  const point = series?.points[0];
  return (
    <>
      <section className="first" aria-label="First observation">
        <div className="first-name">
          <Swatch slot={series?.slot ?? 0} />
          <span>@{account.username}</span>
          {model.fixture && <SampleBadge />}
        </div>
        {point && (
          <p className="first-count">
            {formatCount(point.followers)}
            <span className="sr-only">
              {point.kind === "estimated" ? " followers, estimated" : " followers"}
            </span>
          </p>
        )}
        <p className="first-note">
          {FIRST_OBSERVATION}
          {point?.kind === "estimated" && " · estimated"}
        </p>
        <p className="muted">
          Tracking since {formatDate(Date.parse(account.trackingStartedAt))}.{" "}
          {BACKFILL_TEXT[history.backfill]}
        </p>
      </section>
      <Plot model={model} now={now} emphasis={null} onZoom={() => {}} />
    </>
  );
}
