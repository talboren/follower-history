import { expect, type Page, test } from "@playwright/test";
import { field, open } from "./helpers";

/** A list like the server's, for one test. The page's own requests fill it. */
async function mockRecent(page: Page, usernames: string[] = []) {
  const list = [...usernames];
  const posts: string[][] = [];
  await page.route("**/api/recent", (route) => {
    if (route.request().method() === "POST") {
      const { ids } = route.request().postDataJSON() as { ids: string[] };
      posts.push(ids);
      const names = ids.map((id) => id.replace("fixture-", ""));
      list.splice(0, list.length, ...names, ...list.filter((name) => !names.includes(name)));
      return route.fulfill({ json: { ok: true } });
    }
    const results = list.slice(0, 10).map((username) => ({
      id: `fixture-${username}`,
      username,
      displayName: username,
      avatarUrl: null,
    }));
    return route.fulfill({ json: { results } });
  });
  return posts;
}

const links = (page: Page) =>
  page.getByRole("region", { name: "Recent searches" }).getByRole("link");
const TEN = Array.from({ length: 10 }, (_, i) => `user_${i}`);

async function search(page: Page, text: string) {
  await field(page).fill(text);
  await field(page).press("Enter");
}

test("a search is first in the list when the visitor returns", async ({ page }) => {
  await mockRecent(page, TEN);
  await page.goto("/");
  await expect(links(page)).toHaveText(TEN.map((name) => `U@${name}`));
  await search(page, "github");
  await expect(page).toHaveURL("/github");
  await expect(page.locator(".plot").first()).toBeVisible();
  await page.goBack();
  await expect(links(page).first()).toHaveText("G@github");
  await expect(links(page)).toHaveCount(10);

  // Already listed, and its counts are in the browser's cache.
  await search(page, "@USER_5");
  await expect(page).toHaveURL("/USER_5");
  await page.goBack();
  await expect(links(page).nth(1)).toHaveText("G@github");
  await expect(links(page).first()).toHaveText("U@user_5", { ignoreCase: true });
});

test("the list has a search whose answer came after the visitor went back", async ({ page }) => {
  await mockRecent(page);
  let answer = () => {};
  const held = new Promise<void>((resolve) => {
    answer = resolve;
  });
  await page.route("**/api/history?accounts=gap_demo", async (route) => {
    await held;
    await route.continue();
  });
  await page.goto("/");
  await search(page, "gap_demo");
  await expect(page).toHaveURL("/gap_demo");
  await page.goBack();
  await expect(page.locator(".try a")).toHaveCount(3);
  await expect(links(page)).toHaveCount(0);
  answer();
  await expect(links(page)).toHaveText(["G@gap_demo"]);
});

test("adding an account to a chart is a search, for that account only", async ({ page }) => {
  const posts = await mockRecent(page);
  await open(page, "/talboren");
  await search(page, "github, gitlab");
  await expect.poll(() => posts).toEqual([["fixture-github", "fixture-gitlab"]]);
});

test("an account suggested while typing is a search when it is chosen", async ({ page }) => {
  const posts = await mockRecent(page);
  await page.goto("/");
  await field(page).fill("shah");
  await page.getByRole("option", { name: /@shaharglazner/ }).click();
  await expect.poll(() => posts).toEqual([["fixture-shaharglazner"]]);
});

test("nothing but the search field counts as a search", async ({ page }) => {
  const posts = await mockRecent(page, ["gap_demo"]);
  await page.goto("/");
  await page.getByRole("link", { name: "github vs gitlab" }).click();
  await expect(page).toHaveURL("/github,gitlab");
  await expect(page.locator(".plot").first()).toBeVisible();
  await page.goBack();
  await links(page).first().click();
  await expect(page).toHaveURL("/gap_demo");
  await expect(page.locator(".plot").first()).toBeVisible();
  await page.reload();
  await open(page, "/talboren,vercel?range=90d");
  // Names without an account.
  await search(page, "missing_demo, suspended_demo, removed_demo");
  await expect(page.locator(".chip.empty .icon").first()).toBeVisible();
  await expect(page.locator(".skeleton")).toHaveCount(0);
  await page.waitForTimeout(300);
  expect(posts).toEqual([]);
});

test("there is no list, and no label, before the first search", async ({ page }) => {
  await mockRecent(page);
  const answered = page.waitForResponse("**/api/recent");
  await page.goto("/");
  await answered;
  await expect(page.locator(".try a")).toHaveCount(3);
  await expect(page.locator(".recent")).toHaveText("");
});

const WIDEST = Array.from({ length: 10 }, (_, i) => `WWWWWWWWWWWWWW${i}`);
for (const width of [320, 390, 639, 640, 1440]) {
  test(`nothing moves when the longest names arrive at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 700 });
    await mockRecent(page, WIDEST);
    let answer = () => {};
    const held = new Promise<void>((resolve) => {
      answer = resolve;
    });
    await page.route("**/api/recent", async (route) => {
      await held;
      await route.fallback();
    });
    await page.goto("/");
    await page.evaluate(() => document.fonts.ready);
    await expect(page.locator(".try a")).toHaveCount(3);
    const places = () =>
      page.evaluate(() =>
        ["h1", ".search", ".try", ".recent", ".site-foot"].map((selector) => {
          const box = document.querySelector(selector)?.getBoundingClientRect();
          return box && [box.x, box.y, box.width, box.height];
        }),
      );
    const before = await places();
    answer();
    await expect(links(page)).toHaveCount(10);
    expect(await places()).toEqual(before);
    // Every name is whole and inside its own link.
    const cut = await links(page).evaluateAll((all) =>
      all
        .filter((link) => {
          const name = link.lastElementChild?.getBoundingClientRect();
          const box = link.getBoundingClientRect();
          return !name || name.height > box.height || name.right > box.right + 0.5;
        })
        .map((link) => link.textContent),
    );
    expect(cut).toEqual([]);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBe(0);
  });
}

test("the list is reached and opened with the keyboard", async ({ page, browserName }) => {
  test.skip(browserName === "webkit", "Safari skips links unless a setting is on");
  await mockRecent(page, ["gap_demo", "talboren"]);
  await page.goto("/");
  await expect(links(page)).toHaveCount(2);
  await page.locator(".try a").last().focus();
  await page.keyboard.press("Tab");
  await expect(links(page).first()).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL("/gap_demo");
});
