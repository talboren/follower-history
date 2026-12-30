import { readdirSync, readFileSync } from "node:fs";
import type { Account, ChartState, Observation } from "@follower-history/core";
import { chartPath } from "@follower-history/core";
import { expect, test } from "@playwright/test";
import { download, mockHistory, open } from "./helpers";

// QA's hand-calculated answers, checked through the page's own CSV download.
const folder = new URL("../../../docs/qa/datasets/", import.meta.url);

interface Dataset {
  now: string;
  accounts: { account: Account; observations: Observation[] }[];
  cases: (Pick<ChartState, "range" | "mode"> & {
    expected: Record<string, [string | number, number | null, "estimated"?][]>;
  })[];
}

const COLUMN = { growth: "net_growth", percent: "growth_percent", daily: "daily_change" } as const;

for (const file of readdirSync(folder).filter((name) => /^\d\d-.*\.json$/.test(name))) {
  test(`numbers match ${file}`, async ({ page, isMobile }) => {
    test.skip(isMobile, "The same code makes the CSV at every size");
    const data = JSON.parse(readFileSync(new URL(file, folder), "utf8")) as Dataset;
    await page.clock.setFixedTime(data.now);
    await mockHistory(page, data);
    const usernames = data.accounts.map(({ account }) => account.username);

    for (const { range, mode, expected } of data.cases) {
      await open(page, chartPath({ usernames, range, mode, hidden: [] }));
      // A lone first observation has its own page without a download.
      if (await page.locator(".first").count()) continue;
      const [header = "", ...lines] = (await download(page, "CSV")).toString().trim().split("\r\n");
      const names = header.split(",");
      const rows = lines.map((line) => {
        const cells = line.split(",");
        const get = (name: string) => cells[names.indexOf(name)] ?? "";
        const value = Number(
          get(mode === "total" || mode === "aligned" ? "followers" : COLUMN[mode]),
        );
        return { username: get("username"), value, kind: get("kind") };
      });
      for (const { account, observations } of data.accounts) {
        const answers = (expected[account.username] ?? []).filter((row) => row[1] !== null);
        const own = rows.filter((row) => row.username === account.username);
        expect(own.map((row) => row.kind)).toEqual(answers.map((row) => row[2] ?? "observed"));
        // The CSV of an aligned chart has the count and the day. Growth is one step away.
        const base = mode === "aligned" ? (own[0]?.value ?? 0) : 0;
        own.forEach((row, i) => {
          expect(row.value - base).toBeCloseTo(answers[i]?.[1] ?? Number.NaN, 5);
        });
        expect(observations.length).toBeGreaterThan(0);
      }
    }
  });
}
