import { expect, test } from "@playwright/test";
import { mockHistory, plot, tooltip } from "./helpers";

/** The iframe page. Whether it may be opened at all is up to the Worker. */
test("can be read but not changed", async ({ page }) => {
  await page.goto("/embed/talboren,shaharglazner?theme=dark");
  await expect(page.getByText("Sample data")).toBeVisible();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await plot(page).focus();
  await page.keyboard.press("End");
  await expect(tooltip(page)).toContainText("@shaharglazner");

  const link = page.getByRole("link", { name: "Open in Follower History" });
  await expect(link).toHaveAttribute("href", "/talboren,shaharglazner");
  await expect(link).toHaveAttribute("target", "_blank");
  await expect(page.getByRole("combobox")).toHaveCount(0);
  await expect(page.getByRole("button")).toHaveCount(0);
});

test("fits a small frame", async ({ page }) => {
  await page.setViewportSize({ width: 280, height: 280 });
  await page.goto("/embed/talboren,shaharglazner");
  await expect(plot(page).locator("svg").first()).toBeVisible();
  const size = await page.evaluate(() => {
    const { scrollWidth, scrollHeight } = document.documentElement;
    return [scrollWidth, scrollHeight];
  });
  expect(size).toEqual([280, 280]);
});

test("the key gives the start of the axis as drawn, at any height", async ({ page }) => {
  const account = (username: string) => ({
    id: username,
    username,
    displayName: username,
    avatarUrl: null,
    status: "active" as const,
    trackingStartedAt: "2026-01-01T12:00:00.000Z",
    lastObservedAt: "2026-01-06T12:00:00.000Z",
  });
  const observations = (followers: number) =>
    [5, 6].map((day) => ({
      at: `2026-01-0${day}T12:00:00.000Z`,
      followers,
      kind: "observed" as const,
      source: "fixture",
    }));
  await mockHistory(page, {
    accounts: [
      { account: account("smaller"), observations: observations(949) },
      { account: account("larger"), observations: observations(1361) },
    ],
  });
  await page.goto("/embed/smaller,larger");
  for (const [height, start] of [
    [360, "800"],
    [700, "900"],
    [360, "800"],
  ] as const) {
    await page.setViewportSize({ width: 390, height });
    await expect(plot(page).locator(".drawing-area text").first()).toHaveText(start);
    await expect(page.locator(".key")).toContainText(`Axis starts at ${start}`);
  }
});

test("never shows real counts", async ({ page }) => {
  const at = new Date().toISOString();
  const account = {
    id: "1",
    username: "talboren",
    displayName: "Tal",
    avatarUrl: null,
    status: "active" as const,
    trackingStartedAt: at,
    lastObservedAt: at,
  };
  const observations = [{ at, followers: 4321, kind: "observed" as const, source: "x-api" }];
  await mockHistory(page, { fixture: false, accounts: [{ account, observations }] });
  await page.goto("/embed/talboren");
  await expect(page.getByText("No accounts to show")).toBeVisible();
  await expect(page.locator("body")).not.toContainText("4,321");
});
