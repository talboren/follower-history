import type { RecentResponse } from "@follower-history/core";
import { expect, type Page, test } from "@playwright/test";
import { field, open, tries } from "./helpers";

/** Every page of the list. */
const RECENT = /\/api\/recent(\?|$)/;
const TODAY = "2026-12-30";
/** Each day's count, oldest first: up 7 in the week. */
const WEEK = [48_206, 48_207, 48_207, 48_208, 48_210, 48_211, 48_212, 48_213];

/** A list like the server's, for one test. The page's own requests fill it. */
async function mockRecent(page: Page, usernames: string[] = []) {
  const list = [...usernames];
  const posts: string[][] = [];
  await page.route(RECENT, (route) => {
    if (route.request().method() === "POST") {
      const { ids } = route.request().postDataJSON() as { ids: string[] };
      posts.push(ids);
      const names = ids.map((id) => id.replace("fixture-", ""));
      list.splice(0, list.length, ...names, ...list.filter((name) => !names.includes(name)));
      return route.fulfill({ json: { ok: true } });
    }
    const after = new URL(route.request().url()).searchParams.get("after");
    const start = after ? list.indexOf(after.replace("fixture-", "")) + 1 : 0;
    const names = list.slice(start, start + 20);
    const next = names.length === 20 ? `fixture-${names.at(-1)}` : null;
    const results = names.map((username) => ({
      id: `fixture-${username}`,
      username,
      displayName: username,
      avatarUrl: null,
      followers: 48_213,
      trend: WEEK,
    }));
    const json = { results, next, today: TODAY, fixture: false } satisfies RecentResponse;
    return route.fulfill({ json });
  });
  return posts;
}

type Row = Partial<RecentResponse["results"][number]> & { username: string };
const row = (over: Row) => ({
  id: over.username,
  displayName: over.username,
  avatarUrl: null,
  followers: 1000,
  trend: Array(8).fill(null),
  ...over,
});
const answerRecent = (page: Page, body: unknown) =>
  page.route("**/api/recent", (route) => route.fulfill({ json: body }));

const links = (page: Page) =>
  page.getByRole("region", { name: "Recent searches" }).getByRole("link");
/** Everything in a row, spaces included. */
const says = (name: string) =>
  `${name[0]?.toUpperCase()}${name} @${name} +748.2K followers, up 7 since 23 Dec`;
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
  await expect(links(page)).toHaveCount(11);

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
    trend: [100, 100, null, 200, null, null, 999_000, 999_900],
  }),
);
for (const width of [320, 359, 374, 375, 390, 639, 640, 768, 1440]) {
  test(`nothing moves when the longest rows arrive at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 700 });
    let answer = () => {};
    const held = new Promise<void>((resolve) => {
      answer = resolve;
    });
    await page.route("**/api/recent", async (route) => {
      await held;
      await route.fulfill({ json: { results: WIDEST, today: TODAY, fixture: true } });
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
    // The name gives way. Everything else is whole, 8px apart and inside the row.
    const wrong = await links(page).evaluateAll((all) =>
      all
        .filter((link) => {
          const part = (name: string) => link.querySelector(name) as HTMLElement;
          const [name, handle, count, change, graph] = [
            ".recent-name",
            ".recent-handle",
            ".recent-count",
            ".recent-change",
            ".trend",
          ].map((selector) => part(selector).getBoundingClientRect()) as [
            DOMRect,
            DOMRect,
            DOMRect,
            DOMRect,
            DOMRect,
          ];
          const box = link.getBoundingClientRect();
          // Below 375px there is no graph.
          const end = graph.width ? graph.left : Math.min(count.left, change.left);
          const inline = change.right < count.left;
          const whole = [".recent-count", ".recent-change"].every(
            (selector) => part(selector).scrollWidth <= part(selector).clientWidth,
          );
          return !(
            whole &&
            graph.width === (innerWidth < 375 ? 0 : innerWidth < 640 ? 48 : 96) &&
            inline === innerWidth >= 640 &&
            (inline || change.top >= count.bottom - 0.5) &&
            change.bottom <= box.bottom &&
            (!graph.width || graph.right <= Math.min(count.left, change.left) - 7.5) &&
            name.right <= (name.top === handle.top ? handle.left : end) - 7.5 &&
            part(".recent-handle").scrollWidth <= Math.ceil(handle.width) &&
            handle.height <= 20 &&
            Math.abs(name.left - box.left - 40) < 0.5 &&
            handle.right <= end - 7.5 &&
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
  await answerRecent(page, { results, today: TODAY, fixture: false });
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

test("an answer from before the graphs were added still makes a list", async ({ page }) => {
  const { trend, ...old } = row({ username: "a" });
  await answerRecent(page, { results: [old], fixture: false });
  await page.goto("/");
  await expect(links(page)).toHaveText(["Aa @a 1,000 followers"]);
  await expect(page.locator(".recent-head")).toHaveText("Recent searchesFollowers");
  await expect(page.locator(".trend svg")).toHaveCount(0);
});

test("an answer from before the counts were added still makes a list", async ({ page }) => {
  const { followers, trend, ...old } = row({ username: "a" });
  await answerRecent(page, { results: [old] });
  await page.goto("/");
  await expect(links(page)).toHaveText(["Aa @a"]);
  await expect(page.locator(".recent-head")).toHaveText("Recent searches");
});

const N = null;
test("graphs with every length of history say only what was observed", async ({ page }) => {
  await answerRecent(page, {
    results: [
      row({ username: "none", followers: 20 }),
      row({ username: "one", followers: 39, trend: [N, N, N, N, N, N, N, 39] }),
      row({ username: "two", followers: 41, trend: [N, N, N, N, N, N, 100, 41] }),
      row({ username: "eight", followers: 48_213, trend: WEEK }),
      row({ username: "gap", followers: 314, trend: [311, 312, N, 312, N, 313, 314, 314] }),
      row({ username: "flat", followers: 39, trend: Array(8).fill(39) }),
      row({ username: "old", followers: null }),
    ],
    today: TODAY,
    fixture: false,
  });
  await page.goto("/");
  await expect(links(page)).toHaveCount(7);
  const names = [
    "none @none 20 followers",
    "one @one 39 followers",
    "two @two 41 followers, down 59 since 29 Dec",
    "eight @eight 48.2K followers, up 7 since 23 Dec",
    "gap @gap 314 followers, up 3 since 23 Dec",
    "flat @flat 39 followers, no change since 23 Dec",
    "old @old",
  ];
  for (const [i, name] of names.entries()) {
    await expect(links(page).nth(i)).toHaveAccessibleName(name);
  }
  await page.evaluate(() => document.fonts.ready);
  const rows = await links(page).evaluateAll((all) =>
    all.map((link) => {
      const graph = [...link.querySelectorAll("svg")].filter((svg) => svg.checkVisibility());
      const middle = (box?: DOMRect) => (box ? box.y + box.height / 2 : 0);
      const count = link.querySelector(".recent-count")?.getBoundingClientRect();
      return {
        graphs: graph.length,
        line: graph[0]?.querySelector(".trend-line")?.getAttribute("d")?.split("M").length ?? 0,
        gaps: graph[0]?.querySelector(".trend-gap")?.getAttribute("d")?.split("M").length ?? 0,
        dots: graph[0]?.querySelectorAll("circle").length ?? 0,
        change: link.querySelector(".recent-change")?.textContent ?? "",
        centred: Math.abs(middle(count) - middle(link.getBoundingClientRect())) <= 1,
      };
    }),
  );
  const wide = (page.viewportSize()?.width ?? 0) >= 640;
  const centred = { change: "", centred: true };
  // `line` and `gaps` are one more than their parts.
  expect(rows).toEqual([
    { graphs: 0, line: 0, gaps: 0, dots: 0, ...centred },
    { graphs: 1, line: 0, gaps: 0, dots: 1, ...centred },
    { graphs: 1, line: 2, gaps: 0, dots: 1, change: "−59", centred: wide },
    { graphs: 1, line: 8, gaps: 0, dots: 1, change: "+7", centred: wide },
    { graphs: 1, line: 4, gaps: 3, dots: 2, change: "+3", centred: wide },
    { graphs: 1, line: 8, gaps: 0, dots: 1, change: "0", centred: wide },
    { graphs: 0, line: 0, gaps: 0, dots: 0, change: "", centred: false },
  ]);
});

for (const [width, fixture, text] of [
  [374, false, "Recent searches Followers, 7 days"],
  [374, true, "Recent searches Sample data Followers"],
  [375, false, "Recent searches Last 7 days Followers"],
  [320, true, "Recent searches Sample data Followers"],
  [1440, true, "Recent searches Sample data Last 7 days Followers"],
] as const) {
  test(`the header names the columns at ${width}px${fixture ? ", with sample data" : ""}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 });
    const results = [row({ username: "a", followers: 48_213, trend: WEEK })];
    await answerRecent(page, { results, today: TODAY, fixture });
    await page.goto("/");
    await expect(links(page)).toHaveCount(1);
    const head = page.locator(".recent-head");
    expect((await head.innerText()).replace(/\s+/g, " ").replace(" ,", ",")).toBe(text);
    expect(await head.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
    await expect(head).toHaveCSS("height", "32px");
  });
}

test("the list is reached and opened with the keyboard", async ({ page, browserName }) => {
  test.skip(browserName === "webkit", "Safari skips links unless a setting is on");
  await mockRecent(page, ["gap_demo", "talboren"]);
  await page.goto("/");
  await expect(links(page)).toHaveCount(2);
  await tries(page).last().focus();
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

const MANY = Array.from({ length: 65 }, (_, i) => `user_${i}`);
const toEnd = (page: Page) =>
  page.locator(".recent ol").evaluate((el) => {
    el.scrollTo(0, el.scrollHeight);
    if (el.scrollHeight === el.clientHeight) scrollTo(0, document.body.scrollHeight);
  });

for (const height of [844, 340]) {
  test(`scrolling loads everyone ever searched for, in a window ${height}px high`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 740, height });
    const asked: string[] = [];
    page.on("request", (request) => {
      if (RECENT.test(request.url())) asked.push(new URL(request.url()).search);
    });
    await mockRecent(page, MANY);
    await page.goto("/");
    await expect(links(page)).toHaveCount(20);
    await page.waitForTimeout(300);
    // Nothing more until someone scrolls.
    expect(asked).toEqual([""]);
    for (const count of [40, 60, 65]) {
      await toEnd(page);
      await expect(links(page)).toHaveCount(count);
    }
    await expect(links(page)).toHaveText(MANY.map(says));
    await expect(page.locator(".recent-more")).toHaveCount(0);
    expect(asked).toEqual([
      "",
      "?after=fixture-user_19",
      "?after=fixture-user_39",
      "?after=fixture-user_59",
    ]);
  });
}

test("a search made while scrolling repeats nobody", async ({ page }) => {
  await mockRecent(page, MANY);
  await page.goto("/");
  await expect(links(page)).toHaveCount(20);
  // Someone else searches for the account the next page starts after.
  await page.evaluate(() =>
    fetch("/api/recent", { method: "POST", body: JSON.stringify({ ids: ["fixture-user_19"] }) }),
  );
  for (let i = 0; i < 6; i++) {
    await toEnd(page);
    await page.waitForTimeout(150);
  }
  await expect(links(page)).toHaveText(MANY.map(says));
});

test("when more rows fail to load, the visitor can try again", async ({ page }) => {
  await mockRecent(page, MANY);
  await page.goto("/");
  await expect(links(page)).toHaveCount(20);
  const broken = /\/api\/recent\?after/;
  await page.route(broken, (route) => route.fulfill({ status: 429, json: { error: "x" } }));
  await toEnd(page);
  await expect(page.locator(".recent-more")).toHaveText("Couldn’t load more.Try again");
  await expect(links(page)).toHaveCount(20);
  await page.unroute(broken);
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(links(page)).toHaveCount(40);
});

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
