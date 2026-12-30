import {
  type ChartModel,
  formatCount,
  formatDateTime,
  formatValue,
  MODE_LABELS,
} from "@follower-history/core";
import { useMemo, useState } from "react";
import { SampleBadge } from "./chart-section";

const PAGE = 200;

/** Every reading in view, newest first: the text alternative to the chart. */
export function ReadingsTable({ model, id }: { model: ChartModel; id: string }) {
  const [count, setCount] = useState(PAGE);
  const rows = useMemo(
    () =>
      model.series
        .filter((series) => !series.hidden)
        .flatMap((series) => series.points.map((point) => ({ series, point })))
        .sort((a, b) => b.point.t - a.point.t),
    [model],
  );
  const hasValue = model.mode !== "total";
  return (
    <section id={id} className="readings" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`}>
        Readings
        {model.fixture && <SampleBadge />}
      </h2>
      {/* biome-ignore lint/a11y/noNoninteractiveTabindex: scrolls by keyboard */}
      <section className="table" tabIndex={0} aria-label="All readings">
        <table>
          <thead>
            <tr>
              <th scope="col">Date (UTC)</th>
              <th scope="col">Account</th>
              <th scope="col" className="number">
                Followers
              </th>
              {hasValue && (
                <th scope="col" className="number">
                  {model.mode === "aligned" ? "Net growth" : MODE_LABELS[model.mode]}
                </th>
              )}
              <th scope="col">Type</th>
              <th scope="col">Source</th>
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, count).map(({ series, point }) => (
              <tr key={`${series.account.id} ${point.at}`}>
                <td>{formatDateTime(point.t).replace(" UTC", "")}</td>
                <td>@{series.account.username}</td>
                <td className="number">{formatCount(point.followers)}</td>
                {hasValue && (
                  <td className="number">
                    {series.note === null ? formatValue(point.value, model.mode) : "—"}
                  </td>
                )}
                <td>{point.kind === "estimated" ? "Estimated" : "Observed"}</td>
                <td>
                  {point.sourceUrl && /^https?:\/\//i.test(point.sourceUrl) ? (
                    <a href={point.sourceUrl} target="_blank" rel="noopener noreferrer nofollow">
                      {point.source}
                    </a>
                  ) : (
                    point.source
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && <p>No readings in this view.</p>}
      </section>
      {rows.length > count && (
        <button type="button" className="btn outline" onClick={() => setCount(count + PAGE * 5)}>
          Show more ({formatCount(rows.length - count)} left)
        </button>
      )}
    </section>
  );
}
