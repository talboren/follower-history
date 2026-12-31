import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { download, field, mockHistory, open, plot, tries } from "./helpers";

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
      if (path === "/") await page.goto(path);
      else await open(page, path);
      const content = page.locator(".plot [data-series], .plot .blank, .try a").first();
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

/** Every suggested account, with this many readings each. */
const suggested = (readings: Record<string, number>) =>
  Object.entries(readings).map(([username, count]) => ({
    account: {
      id: username,
      username,
      displayName: username,
      avatarUrl: null,
      status: "active" as const,
      trackingStartedAt: "2026-01-01T12:00:00.000Z",
      lastObservedAt: null,
    },
    observations: Array.from({ length: count }, (_, i) => ({
      at: `2026-01-0${i + 1}T12:00:00.000Z`,
      followers: 100 + i,
      kind: "observed" as const,
      source: "fixture",
    })),
  }));

/** Anything that is a chart, stands in for one, or belongs to one. */
const CHART = ".plot, .chart-head, .controls, .key, .actions, .skeleton";

/** Notes if a chart was ever on the page, even for a moment. */
const watchForChart = (page: Page) =>
  page.addInitScript((selector) => {
    new MutationObserver(() => {
      if (document.querySelector(selector)) Object.assign(window, { sawChart: true });
    }).observe(document, { childList: true, subtree: true });
  }, CHART);
const sawChart = (page: Page) => page.evaluate(() => "sawChart" in window);

test("home shows no chart even when every suggested pair is ready", async ({ page }) => {
  await mockHistory(page, {
    accounts: suggested({
      talboren: 3,
      shaharglazner: 3,
      github: 3,
      gitlab: 3,
      vercel: 3,
      cloudflare: 3,
    }),
  });
  await watchForChart(page);
  await page.goto("/");
  await expect(page.locator(".try a")).toHaveText([
    "github vs gitlab",
    "vercel vs cloudflare",
    "talboren vs shaharglazner",
  ]);
  await expect(page.locator(CHART)).toHaveCount(0);
  expect(await sawChart(page)).toBe(false);

  await page.getByRole("link", { name: "vercel vs cloudflare" }).click();
  await expect(page).toHaveURL("/vercel,cloudflare");
  await expect(plot(page)).toBeVisible();
  // The observer does notice a chart.
  expect(await sawChart(page)).toBe(true);
});

test("home offers a pair only when both accounts are ready", async ({ page }) => {
  await mockHistory(page, {
    accounts: suggested({ talboren: 1, shaharglazner: 2, github: 3, gitlab: 2 }),
  });
  await page.goto("/");
  await expect(page.locator(".try a")).toHaveText(["github vs gitlab"]);
});

test("nothing on home moves when the links arrive", async ({ page, isMobile }) => {
  let answer = () => {};
  const held = new Promise<void>((resolve) => {
    answer = resolve;
  });
  await page.route("**/api/ready?*", async (route) => {
    await held;
    await route.continue();
  });
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready);
  const places = () =>
    page.evaluate(() =>
      ["h1", ".search", ".recent", ".site-foot"].map((selector) => {
        const box = document.querySelector(selector)?.getBoundingClientRect();
        return box && [box.x, box.y, box.width, box.height];
      }),
    );
  // On a phone the space for ten recent searches is taller than the window.
  if (!isMobile) await expect(page.locator(".site-foot")).toBeInViewport({ ratio: 1 });
  const before = await places();
  answer();
  await expect(page.locator(".try a")).toHaveCount(3);
  expect(await places()).toEqual(before);
});

for (const width of [320, 375, 390, 393, 412, 430, 639, 640]) {
  test(`nothing on home moves when the font loads at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    let load = () => {};
    const held = new Promise<void>((resolve) => {
      load = resolve;
    });
    await page.route("**/*.woff2", async (route) => {
      await held;
      await route.continue();
    });
    // The load event waits for the font.
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await expect(page.locator(".try a")).toHaveCount(3);
    const fontLoaded = () => page.evaluate(() => document.fonts.check('450 20px "Geist Variable"'));
    // Words differ in width between fonts, so only the vertical places can be the same, and
    // the last link may fit in one font only. Two links fit in both.
    await expect(tries(page).nth(1)).toBeVisible();
    const places = () =>
      page.evaluate(() =>
        [...document.querySelectorAll("h1, .search, .try, .try li:nth-child(-n + 2) a")].map(
          (element) => {
            const box = element.getBoundingClientRect();
            return [box.y, box.height];
          },
        ),
      );
    expect(await fontLoaded()).toBe(false);
    const before = await places();
    load();
    await expect.poll(fontLoaded).toBe(true);
    expect(await places()).toEqual(before);
  });
}

const PAIRS = [
  ["github", "gitlab"],
  ["vercel", "cloudflare"],
  ["talboren", "shaharglazner"],
];
/** For each number of links on offer, how many fit. */
const FIT: Record<number, [number, number, number]> = {
  320: [1, 2, 2],
  375: [1, 2, 2],
  390: [1, 2, 2],
  430: [1, 2, 2],
  640: [1, 2, 3],
  1440: [1, 2, 3],
};
for (const [width, fit] of Object.entries(FIT)) {
  for (const [i, expected] of fit.entries()) {
    test(`${i + 1} of the "Try" links on one line at ${width}px`, async ({ page, browserName }) => {
      await page.setViewportSize({ width: Number(width), height: 844 });
      const offered = PAIRS.slice(0, i + 1);
      await mockHistory(page, {
        accounts: suggested(Object.fromEntries(offered.flat().map((name) => [name, 2]))),
      });
      await page.goto("/");
      await expect(tries(page)).toHaveText(
        offered.slice(0, expected).map((names) => names.join(" vs ")),
      );
      await page.evaluate(() => document.fonts.ready);
      const row = await page.locator(".try").boundingBox();
      const search = await page.locator(".search").boundingBox();
      const touch = await page.evaluate(() => matchMedia("(pointer: coarse)").matches);
      expect(row?.height).toBe(Number(width) < 640 || touch ? 44 : 36);
      expect([row?.x, row?.width]).toEqual([search?.x, search?.width]);
      const word = await page.locator(".try .muted").boundingBox();
      const links = await tries(page).evaluateAll((all) =>
        all.map((link) => link.getBoundingClientRect().toJSON()),
      );
      // Whole, 16px apart, on one line and in the middle.
      let end = (word?.x ?? 0) + (word?.width ?? 0);
      for (const link of links) {
        expect(link.x - end).toBeCloseTo(16, 0);
        expect([link.y, link.height]).toEqual([row?.y, row?.height]);
        end = link.right;
      }
      const left = (word?.x ?? 0) - (row?.x ?? 0);
      const right = (row?.x ?? 0) + (row?.width ?? 0) - end;
      expect(left).toBeGreaterThanOrEqual(0);
      expect(Math.abs(left - right)).toBeLessThan(1);

      // Links that do not fit cannot be reached. Safari skips links unless a setting is on.
      if (browserName === "webkit") return;
      await tries(page).last().focus();
      await page.keyboard.press("Tab");
      await expect(page.locator(".try :focus")).toHaveCount(0);
    });
  }
}

test('"Try" follows the width of the window', async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 844 });
  await page.goto("/");
  await expect(tries(page)).toHaveCount(3);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(tries(page)).toHaveCount(2);
  await page.setViewportSize({ width: 200, height: 844 });
  // The first one always shows.
  await expect(tries(page)).toHaveText(["github vs gitlab"]);
  await page.setViewportSize({ width: 1000, height: 844 });
  await expect(tries(page)).toHaveCount(3);
});

test("home works when no pair is ready", async ({ page }) => {
  await mockHistory(page, { accounts: suggested({ talboren: 1, shaharglazner: 2, github: 3 }) });
  const answered = page.waitForResponse("**/api/ready?*");
  await watchForChart(page);
  await page.goto("/");
  await answered;
  await expect(page.getByRole("button", { name: "Show history" })).toBeVisible();
  await expect(page.locator(".try")).toHaveText("");
  expect(await sawChart(page)).toBe(false);
});

test("home works when the API is down", async ({ page }) => {
  await page.route("**/api/**", (route) => route.fulfill({ status: 500, body: "" }));
  const answered = page.waitForResponse("**/api/ready?*");
  await watchForChart(page);
  await page.goto("/");
  await answered;
  await expect(page.locator(".try")).toHaveText("");
  await expect(page.locator(".notice")).toHaveCount(0);
  expect(await sawChart(page)).toBe(false);
  await field(page).fill("github");
  await page.getByRole("button", { name: "Show history" }).click();
  await expect(page).toHaveURL("/github");
});

test("home asks for no history, and works with a server that cannot say what is ready", async ({
  page,
}) => {
  const asked: string[] = [];
  page.on("request", (request) => asked.push(new URL(request.url()).pathname));
  await page.route("**/api/ready?*", (route) =>
    route.fulfill({ status: 404, json: { error: "not_found" } }),
  );
  const answered = page.waitForResponse("**/api/ready?*");
  await page.goto("/");
  await answered;
  await expect(page.locator(".recent a")).toHaveCount(10);
  await expect(page.locator(".try")).toHaveText("");
  expect(asked).not.toContain("/api/history");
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
