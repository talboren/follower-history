import type { ChartMode } from "./contract";
import type { ChartModel } from "./series";

const VALUE_COLUMNS: Partial<Record<ChartMode, string>> = {
  growth: "net_growth",
  percent: "growth_percent",
  daily: "daily_change",
  aligned: "day",
};

function cell(value: string | number): string {
  if (typeof value === "number") return String(value);
  // A leading =, +, - or @ would run as a formula in a spreadsheet.
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** The points on the chart, one per row. Hidden accounts are left out. */
export function chartCsv(model: ChartModel): string {
  const extra = VALUE_COLUMNS[model.mode];
  const header = ["username", "account_id", "observed_at", "followers"];
  if (extra) header.push(extra);
  header.push("kind", "source", "source_url", "sample_data");
  const rows: (string | number)[][] = [];
  for (const { account, hidden, points } of model.series) {
    if (hidden) continue;
    for (const point of points) {
      const row: (string | number)[] = [account.username, account.id, point.at, point.followers];
      if (extra) row.push(model.mode === "aligned" ? point.x : Number(point.value.toFixed(6)));
      row.push(point.kind, point.source, point.sourceUrl ?? "", String(model.fixture));
      rows.push(row);
    }
  }
  return `${[header, ...rows].map((row) => row.map(cell).join(",")).join("\r\n")}\r\n`;
}
