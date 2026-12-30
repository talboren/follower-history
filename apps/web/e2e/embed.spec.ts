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
