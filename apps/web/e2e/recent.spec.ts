import type { RecentResponse } from "@follower-history/core";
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
      followers: 48_213,
    }));
    return route.fulfill({ json: { results, fixture: false } satisfies RecentResponse });
  });
  return posts;
}

type Row = Partial<RecentResponse["results"][number]> & { username: string };
const row = (over: Row) => ({
  id: over.username,
  displayName: over.username,
  avatarUrl: null,
  followers: 1000,
  ...over,
});
const answerRecent = (page: Page, body: unknown) =>
  page.route("**/api/recent", (route) => route.fulfill({ json: body }));

const links = (page: Page) =>
  page.getByRole("region", { name: "Recent searches" }).getByRole("link");
/** Everything a row says, spaces included. */
const says = (name: string) => `${name[0]?.toUpperCase()}${name} @${name} 48.2K followers`;
const TEN = Array.from({ length: 10 }, (_, i) => `user_${i}`);

async function search(page: Page, text: string) {
  await field(page).fill(text);
  await field(page).press("Enter");
}

test("a search is first in the list when the visitor returns", async ({ page }) => {
  await mockRecent(page, TEN);
  await page.goto("/");
  await expect(links(page)).toHaveText(TEN.map(says));
  await search(page, "github");
  await expect(page).toHaveURL("/github");
  await expect(page.locator(".plot").first()).toBeVisible();
  await page.goBack();
  await expect(links(page).first()).toHaveText(says("github"));
  await expect(links(page)).toHaveCount(10);

  // Already listed, and its counts are in the browser's cache.
  await search(page, "@USER_5");
  await expect(page).toHaveURL("/USER_5");
  await page.goBack();
  await expect(links(page).nth(1)).toHaveText(says("github"));
  await expect(links(page).first()).toHaveText(says("user_5"), { ignoreCase: true });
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
  await expect(links(page)).toHaveText([says("gap_demo")]);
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

const places = (page: Page) =>
  page.evaluate(() =>
    ["h1", ".search", ".try", ".recent", ".site-foot"].map((selector) => {
      const box = document.querySelector(selector)?.getBoundingClientRect();
      return box && [box.x, box.y, box.width, box.height];
    }),
  );
const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test("with no list there is no label, and its space is kept", async ({ page }) => {
  await mockRecent(page, TEN);
  await page.goto("/");
  await expect(page.locator(".try a")).toHaveCount(3);
  await expect(links(page)).toHaveCount(10);
  await page.evaluate(() => document.fonts.ready);
  const full = await places(page);
  for (const answer of [{ json: { results: [], fixture: true } }, { status: 500 }]) {
    await page.unrouteAll();
    await page.route("**/api/recent", (route) => route.fulfill(answer));
    const answered = page.waitForResponse("**/api/recent");
    await page.reload();
    await answered;
    await expect(page.locator(".try a")).toHaveCount(3);
    await expect(page.locator(".recent")).toHaveText("");
    await page.evaluate(() => document.fonts.ready);
    expect(await places(page)).toEqual(full);
  }
});

const WIDEST = Array.from({ length: 10 }, (_, i) =>
  row({
    username: `WWWWWWWWWWWWWW${i}`,
    // Some names are written from right to left.
    displayName: (i % 2 ? "W" : "\u05E9").repeat(50),
    followers: 999_900,
  }),
);
for (const width of [320, 359, 360, 390, 639, 640, 768, 1440]) {
  test(`nothing moves when the longest rows arrive at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 700 });
    let answer = () => {};
    const held = new Promise<void>((resolve) => {
      answer = resolve;
    });
    await page.route("**/api/recent", async (route) => {
      await held;
      await route.fulfill({ json: { results: WIDEST, fixture: true } });
    });
    await page.goto("/");
    await page.evaluate(() => document.fonts.ready);
    await expect(page.locator(".try a")).toHaveCount(3);
    const before = await places(page);
    answer();
    await expect(links(page)).toHaveCount(10);
    expect(await places(page)).toEqual(before);
    expect(await overflow(page)).toBe(0);

    const touch = await page.evaluate(() => matchMedia("(pointer: coarse)").matches);
    const heights = await links(page).evaluateAll((all) =>
      all.map((link) => link.getBoundingClientRect().height),
    );
    expect(new Set(heights)).toEqual(new Set([width < 640 || touch ? 44 : 36]));
    // The name gives way. The username and the count are whole, apart and inside the row.
    // At 320px in WebKit, the widest username takes 1px of the 16px gap.
    const wrong = await links(page).evaluateAll((all) =>
      all
        .filter((link) => {
          const part = (name: string) => link.querySelector(name) as HTMLElement;
          const [name, handle, count] = [".recent-name", ".recent-handle", ".recent-count"].map(
            (selector) => part(selector).getBoundingClientRect(),
          ) as [DOMRect, DOMRect, DOMRect];
          const box = link.getBoundingClientRect();
          return !(
            name.right <= (name.top === handle.top ? handle.left - 7.5 : count.left - 14) &&
            part(".recent-handle").scrollWidth <= Math.ceil(handle.width) &&
            handle.height <= 20 &&
            Math.abs(name.left - box.left - 40) < 0.5 &&
            handle.right <= count.left - 14 &&
            Math.abs(box.right - count.right - 12) < 0.5
          );
        })
        .map((link) => link.textContent),
    );
    expect(wrong).toEqual([]);
  });
}

test("the search stays where it was", async ({ page, isMobile }) => {
  await mockRecent(page, TEN);
  await page.goto("/");
  await expect(links(page)).toHaveCount(10);
  await page.evaluate(() => document.fonts.ready);
  const top = await page.locator(".search").evaluate((el) => el.getBoundingClientRect().top);
  expect(Math.round(top)).toBe(isMobile ? 263 : 248);
});

test("a count that is not known is blank, and zero is a count", async ({ page }) => {
  const results = [
    row({ username: "old", followers: null }),
    row({ username: "none", followers: 0 }),
    row({ username: "nameless", displayName: "", followers: 2_310_000 }),
  ];
  await answerRecent(page, { results, fixture: false });
  await page.goto("/");
  await expect(links(page)).toHaveText([
    "Oold @old",
    "Nnone @none 0 followers",
    "Nnameless @nameless 2.31M followers",
  ]);
  await expect(links(page).last()).toHaveAccessibleName("nameless @nameless 2.31M followers");
  await expect(page.locator(".recent-head")).toHaveText("Recent searchesFollowers");
});

test("the followers label goes when no count is known", async ({ page }) => {
  await answerRecent(page, { results: [row({ username: "a", followers: null })], fixture: true });
  await page.goto("/");
  await expect(links(page)).toHaveText(["Aa @a"]);
  await expect(page.locator(".recent-head")).toHaveText("Recent searchesSample data");
});

test("an answer from before the counts were added still makes a list", async ({ page }) => {
  const { followers, ...old } = row({ username: "a" });
  await answerRecent(page, { results: [old] });
  await page.goto("/");
  await expect(links(page)).toHaveText(["Aa @a"]);
  await expect(page.locator(".recent-head")).toHaveText("Recent searches");
});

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

const SCREENS = [
  { name: 'a 13.3" laptop', width: 1440, height: 789, rows: 8 },
  { name: 'a small 13.3" laptop window', width: 1280, height: 620, rows: 5 },
  { name: "an iPhone with Safari's bars", width: 390, height: 664, rows: 4 },
  { name: "an iPhone SE with Safari's bars", width: 375, height: 548, rows: 2 },
];
for (const { name, width, height, rows } of SCREENS) {
  test(`only the rows scroll on ${name}`, async ({ page, isMobile }) => {
    await page.setViewportSize({ width, height });
    await mockRecent(page, TEN);
    await page.goto("/");
    await expect(links(page)).toHaveCount(10);
    await expect(page.locator(".try a")).toHaveCount(3);
    await page.evaluate(() => document.fonts.ready);
    const still = await places(page);
    const list = page.locator(".recent ol");
    const look = () =>
      list.evaluate((el) => {
        const root = document.documentElement;
        const foot = document.querySelector(".site-foot") as HTMLElement;
        return {
          page: root.scrollHeight - root.clientHeight,
          shown: el.clientHeight / (el.firstElementChild as HTMLElement).offsetHeight,
          foot: Math.round(foot.getBoundingClientRect().bottom) - innerHeight,
          apart: el.getBoundingClientRect().bottom <= foot.getBoundingClientRect().top,
        };
      });
    const before = await look();
    expect(before).toMatchObject({ page: 0, foot: 0, apart: true });
    // Rows are higher on a wide touch screen, which these laptops are not.
    if (!isMobile || width < 640) expect(before.shown).toBeGreaterThan(rows);

    if (isMobile) await list.evaluate((el) => el.scrollTo(0, el.scrollHeight));
    else {
      await list.hover();
      await page.mouse.wheel(0, 2000);
    }
    // Not 1: the list may end inside a pixel.
    await expect(links(page).last()).toBeInViewport({ ratio: 0.98 });
    expect(await page.evaluate(() => scrollY)).toBe(0);
    expect(await places(page)).toEqual(still);
  });
}

test("the page scrolls when there is no room for rows", async ({ page }) => {
  await page.setViewportSize({ width: 740, height: 340 });
  await mockRecent(page, TEN);
  await page.goto("/");
  await links(page).last().scrollIntoViewIfNeeded();
  await expect(links(page).last()).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => scrollY)).toBeGreaterThan(0);
});

test("a message above the rows takes their space, never covers them", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 548 });
  await mockRecent(page, TEN);
  await page.goto("/not-a-name!");
  await expect(links(page)).toHaveCount(10);
  const [list, foot] = await Promise.all(
    [".recent ol", ".site-foot"].map((selector) => page.locator(selector).boundingBox()),
  );
  expect(list?.height).toBeGreaterThanOrEqual(80);
  expect((list?.y ?? 0) + (list?.height ?? 0)).toBeLessThanOrEqual(foot?.y ?? 0);
});
