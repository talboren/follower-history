import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { download, open, plot } from "./helpers";

const STATES = {
  home: "/",
  "one account": "/estimate_demo",
  comparison: "/talboren,gap_demo?range=1y&mode=percent",
  "ten accounts": "/user_1,user_2,user_3,user_4,user_5,user_6,user_7,user_8,user_9,user_10",
  "first point": "/new_demo",
  failures: "/talboren,missing_demo,outage_demo,budget_demo",
  "nothing to draw": "/removed_demo",
  "dates differ": "/talboren,stale_demo,renamed_demo",
};

for (const colorScheme of ["light", "dark"] as const) {
  for (const [name, path] of Object.entries(STATES)) {
    test(`${name} in ${colorScheme}: accessible, fits and logs nothing`, async ({ page }) => {
      const problems: string[] = [];
      page.on("console", (message) => {
        if (["error", "warning"].includes(message.type())) problems.push(message.text());
      });
      page.on("pageerror", (error) => problems.push(error.message));
      page.on("request", (request) => {
        if (!/^(http:\/\/localhost|data:|blob:)/.test(request.url())) problems.push(request.url());
      });
      await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
      await open(page, path);
      const content = page.locator(".plot [data-series], .plot .blank").first();
      await expect(content).toBeAttached();
      const { violations } = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
        .analyze();
      expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.html).join(" ")}`)).toEqual([]);

      for (const width of [320, page.viewportSize()?.width ?? 0]) {
        await page.setViewportSize({ width, height: 700 });
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        expect(overflow, `sideways scroll at ${width}px`).toBe(0);
      }
      expect(problems).toEqual([]);
    });
  }
}

test("home has a working example and suggestions that open a chart", async ({ page }) => {
  await open(page, "/");
  await expect(page.locator(".badge")).toHaveText("Sample data");
  await page.getByRole("radio", { name: "Last 30 days" }).click();
  await expect(page).toHaveURL("/");
  await page.getByRole("link", { name: "github vs gitlab" }).click();
  await expect(page).toHaveURL("/github,gitlab");
});

test("home still works when the API is down", async ({ page }) => {
  await page.route("**/api/**", (route) => route.fulfill({ status: 500, body: "" }));
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Show history" })).toBeVisible();
  await expect(page.locator(".plot")).toHaveCount(0);
});

test("the theme choice is kept and applied before the page is drawn", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await open(page, "/talboren");
  await page.getByRole("button", { name: "Switch theme" }).click();
  await expect(page.locator("html")).toHaveClass("dark");
  await page.route("**/assets/*.js", (route) => route.abort());
  await page.reload();
  await expect(page.locator("html")).toHaveClass("dark");
});

test("lines draw once, and not at all with reduced motion", async ({ page }) => {
  const animations = () =>
    page.evaluate(() => document.getAnimations().filter((a) => "animationName" in a).length);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/talboren");
  await expect(plot(page).locator("[data-line]").first()).toBeAttached();
  expect(await animations()).toBe(0);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/shaharglazner");
  await page.waitForFunction(() =>
    document.getAnimations().some((a) => "animationName" in a && a.animationName === "draw"),
  );
  await expect(page.locator(".plot.drawing")).toHaveCount(0);
});

test("names from X cannot run as code anywhere", async ({ page }) => {
  await open(page, "/hostile_demo,talboren");
  await expect(page.locator("bdi").first()).toContainText('"><img');
  await page.getByRole("button", { name: "View as table" }).click();
  await page.keyboard.press("Escape");
  const svg = (await download(page, "SVG")).toString();
  expect(svg).not.toContain("<img");
  expect(await page.evaluate(() => "__xss" in window)).toBe(false);
});
