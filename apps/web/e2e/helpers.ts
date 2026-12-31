import { readFile } from "node:fs/promises";
import type { AccountHistory, HistoryResponse, ReadyResponse } from "@follower-history/core";
import { expect, type Page } from "@playwright/test";

export const field = (page: Page) => page.getByRole("combobox", { name: /X usernames/ });
export const plot = (page: Page) => page.getByRole("group", { name: "Chart" });
export const chips = (page: Page) =>
  page.getByRole("list", { name: "Accounts on the chart" }).locator(".chip");
/** The part of an account's chip that switches its line on and off. */
export const toggle = (page: Page, username: string) =>
  chips(page)
    .locator("button.chip-toggle")
    .filter({ hasText: `@${username}` });
/** The examples under the search that a visitor can see and use. */
export const tries = (page: Page) => page.locator(".try").getByRole("link");
export const tooltip = (page: Page) => page.locator(".tooltip");

/** Waits until every account has settled and the chart, if there is one, is drawn. */
export async function open(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await expect(page.locator(".plot").first()).toBeVisible();
  await expect(page.locator(".skeleton")).toHaveCount(0);
}

type Reply = Partial<Omit<HistoryResponse, "accounts">> & {
  accounts: (Omit<AccountHistory, "requestedAs" | "backfill"> &
    Partial<Pick<AccountHistory, "requestedAs" | "backfill">>)[];
};

/** Answers `/api/history` and `/api/ready` with these accounts instead of the sample data. */
export async function mockHistory(page: Page, reply: Reply): Promise<void> {
  await page.route("**/api/ready?*", (route) => {
    const ready = reply.accounts
      .filter(({ observations }) => observations.length >= 2)
      .map(({ account }) => account.username);
    return route.fulfill({ json: { ready } satisfies ReadyResponse });
  });
  await page.route("**/api/history?*", (route) => {
    const asked = (new URL(route.request().url()).searchParams.get("accounts") ?? "").split(",");
    const accounts = reply.accounts
      .map((item) => ({
        requestedAs: [item.account.username],
        backfill: "done" as const,
        ...item,
      }))
      .filter((item) => item.requestedAs.some((name) => asked.includes(name)));
    const errors = (reply.errors ?? []).filter((error) => asked.includes(error.username));
    const body: HistoryResponse = {
      errors,
      accounts,
      fixture: reply.fixture ?? true,
      generatedAt: new Date().toISOString(),
    };
    return route.fulfill({ json: body });
  });
}

export async function download(page: Page, format: "PNG" | "SVG" | "CSV"): Promise<Buffer> {
  if (format !== "PNG") await page.getByRole("button", { name: "Other formats" }).click();
  const name = format === "PNG" ? "Save image" : new RegExp(`^${format} `);
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name }).click(),
  ]);
  return readFile(await file.path());
}
