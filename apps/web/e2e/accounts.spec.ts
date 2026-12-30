import { expect, test } from "@playwright/test";
import { chips, field, mockHistory, open, plot, toggle } from "./helpers";

test("every accepted form of a username opens the same chart", async ({ page }) => {
  for (const input of [
    "talboren",
    "@talboren",
    "https://x.com/talboren",
    "https://twitter.com/talboren",
    " x.com/talboren/status/1?s=20 ",
  ]) {
    await page.goto("/");
    await field(page).fill(input);
    await field(page).press("Enter");
    await expect(page).toHaveURL("/talboren");
    await expect(chips(page)).toHaveCount(1);
  }
});

test("compares two accounts, then Back and Forward retrace the steps", async ({ page }) => {
  await page.goto("/");
  await field(page).fill("talboren");
  await page.getByRole("button", { name: "Show history" }).click();
  await expect(field(page)).toBeFocused();
  await expect(field(page)).toHaveValue("");
  await page.keyboard.type("shaharglazner");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL("/talboren,shaharglazner");
  await expect(plot(page).locator('[data-series="shaharglazner"]').first()).toBeAttached();

  await page.goBack();
  await expect(chips(page)).toHaveCount(1);
  await page.goBack();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("See and compare");
  await page.goForward();
  await page.goForward();
  await expect(chips(page)).toHaveCount(2);
});

test("adds a pasted list, and refuses one with a bad name without a request", async ({ page }) => {
  await open(page, "/github");
  await field(page).fill("talboren, @shaharglazner");
  await field(page).press("Enter");
  await expect(page).toHaveURL("/github,talboren,shaharglazner");

  const requests: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/api/history")) requests.push(request.url());
  });
  for (const input of ["not a user!", "user_name_123456", "https://example.com/talboren"]) {
    await field(page).fill(input);
    await field(page).press("Enter");
    await expect(page.getByText("isn’t an X username. Use letters, numbers")).toBeVisible();
    // It stays, to be corrected.
    await expect(field(page)).toHaveValue(input);
    await expect(field(page)).toBeFocused();
  }
  await expect(page).toHaveURL("/github,talboren,shaharglazner");
  expect(requests).toEqual([]);
});

test("says when an account is already on the chart", async ({ page }) => {
  await open(page, "/talboren");
  await field(page).fill("@TalBoren");
  await field(page).press("Enter");
  await expect(page.getByText("@TalBoren is already on the chart")).toBeVisible();
  await expect(page).toHaveURL("/talboren");
});

test("holds ten accounts and names the eleventh it leaves out", async ({ page }) => {
  const ten = Array.from({ length: 10 }, (_, i) => `user_${i + 1}`);
  await open(page, `/${ten.join(",")}`);
  await expect(chips(page)).toHaveCount(10);
  const colors = await plot(page)
    .locator("[data-series] [data-line=observed]")
    .evaluateAll((lines) => lines.map((line) => line.getAttribute("stroke")));
  expect(new Set(colors).size).toBe(10);

  await field(page).fill("user_11");
  await field(page).press("Enter");
  await expect(page.getByText("Up to 10 accounts. Remove one to add another.")).toBeVisible();

  await open(page, `/${ten.join(",")},user_11`);
  await expect(
    page.getByText("This link has 11 accounts. Showing the first 10. Left out: @user_11."),
  ).toBeVisible();
  await expect(page).toHaveURL(`/${ten.join(",")}`);
});

test("removing an account keeps the other colours, removing the last goes home", async ({
  page,
}) => {
  await open(page, "/talboren,shaharglazner");
  const line = plot(page).locator('[data-series="shaharglazner"] [data-line=observed]').first();
  const before = await line.getAttribute("stroke");
  await page.getByRole("button", { name: "Remove @talboren" }).click();
  await expect(page).toHaveURL("/shaharglazner");
  await expect(chips(page)).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Remove @shaharglazner" })).toBeFocused();
  expect(await line.getAttribute("stroke")).toBe(before);
  await page.getByRole("button", { name: "Remove @shaharglazner" }).click();
  await expect(page).toHaveURL("/");
  await expect(field(page)).toBeFocused();
});

test("suggests tracked accounts by keyboard and by touch or click", async ({ page }) => {
  await page.goto("/");
  await field(page).fill("shah");
  const option = page.getByRole("option", { name: /@shaharglazner/ });
  await expect(option).toBeVisible();
  await field(page).press("ArrowDown");
  await expect(option).toHaveAttribute("aria-selected", "true");
  await field(page).press("Escape");
  await expect(option).toBeHidden();
  await field(page).fill("talboren, shaha");
  await option.click();
  await expect(page).toHaveURL("/talboren,shaharglazner");
});

test("typing a name works when suggestions fail", async ({ page }) => {
  await page.route("**/api/search?*", (route) => route.abort());
  await page.goto("/");
  await field(page).fill("talboren");
  await field(page).press("Enter");
  await expect(page).toHaveURL("/talboren");
});

test("one failing account never hides the others", async ({ page }) => {
  await open(
    page,
    "/talboren,missing_demo,suspended_demo,protected_demo,removed_demo,outage_demo,limited_demo,budget_demo,renamed_demo,no-pe",
  );
  for (const [name, reason] of [
    ["missing_demo", "No X account with this name"],
    ["suspended_demo", "Suspended on X"],
    ["protected_demo", "Protected account"],
    ["removed_demo", "Not available here"],
    ["outage_demo", "Not read yet"],
    ["limited_demo", "Not read yet"],
  ]) {
    const chip = chips(page).filter({ hasText: `@${name}` });
    await expect(chip).toHaveClass("chip empty");
    // Only the name asked for: no picture, name or count.
    expect((await chip.innerText()).split(/\s*\n\s*/)).toEqual([`@${name}`, reason]);
    await expect(chip.locator(".avatar, .swatch")).toHaveCount(0);
    await expect(plot(page).locator(`[data-series="${name}"]`)).toHaveCount(0);
  }
  for (const name of ["talboren", "budget_demo", "new_name_demo"]) {
    await expect(plot(page).locator(`[data-series="${name}"]`).first()).toBeAttached();
  }
  // One row at a time, the most fundamental problem first.
  await expect(page.locator(".notice")).toHaveText(
    /Can’t reach X right now\. No counts for @outage_demo yet\.\s*Try again/,
  );
});

for (const [name, title, detail] of [
  [
    "missing_demo",
    "No X account called @missing_demo",
    "Check the spelling. It may also have been renamed or deleted.",
  ],
  [
    "suspended_demo",
    "@suspended_demo is suspended on X",
    "We don’t show follower history for suspended accounts.",
  ],
  [
    "protected_demo",
    "@protected_demo is a protected account",
    "We only show follower history for public accounts.",
  ],
  ["outage_demo", "Can’t reach X right now", "We have no stored counts for @outage_demo yet."],
] as const) {
  test(`${name} alone: the reason takes the chart's place`, async ({ page }) => {
    await open(page, `/${name}`);
    await expect(plot(page)).toHaveCount(0);
    await expect(page.locator(".blank h2")).toHaveText(title);
    await expect(page.locator(".blank p")).toHaveText(detail);
    for (const hidden of [".controls", ".key", ".actions", ".notice"]) {
      await expect(page.locator(hidden)).toHaveCount(0);
    }
  });
}

test("an account removed on request: not available, and nothing else", async ({ page }) => {
  await open(page, "/Removed_Demo");
  await expect(page.locator(".blank")).toHaveText("@Removed_Demo isn’t available here");
  await expect(chips(page)).toHaveText("@Removed_DemoNot available here");
  await expect(page.locator(".avatar, .swatch, [data-series]")).toHaveCount(0);
  await expect(page.locator("main")).not.toContainText(
    /removed on|request|No X account|suspended/i,
  );

  await open(page, "/talboren,removed_demo");
  await expect(plot(page).locator('[data-series="talboren"]').first()).toBeAttached();
  await expect(plot(page).locator('[data-series="removed_demo"]')).toHaveCount(0);
  await expect(page.locator(".notice")).toHaveCount(0);
});

test("stored counts stay when X or our budget fails, and say so", async ({ page }) => {
  await open(page, "/stored_demo");
  await expect(page.locator(".notice")).toContainText(
    "Can’t reach X right now. Showing stored counts.",
  );
  const line = plot(page).locator('[data-series="stored_demo"]').first();
  await expect(line).toBeAttached();
  // Trying again never takes them away, even when that fails too.
  await page.route("**/api/history?*", (route) => route.abort());
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.locator(".notice")).toContainText("Can’t load follower history.");
  await expect(line).toBeAttached();
  await page.unroute("**/api/history?*");

  await open(page, "/budget_demo");
  await expect(page.locator(".notice")).toHaveText(
    "Today’s limit for new readings is used up. Showing stored counts. New counts resume tomorrow.",
  );
  await expect(page.getByRole("button", { name: "Try again" })).toHaveCount(0);
});

test("our own limit offers another try once the minute is over", async ({ page }) => {
  await page.clock.install();
  await page.route("**/api/history?*", (route) =>
    route.fulfill({ status: 429, json: { error: "rate_limited" } }),
  );
  await page.goto("/talboren");
  await expect(page.locator(".blank h2")).toHaveText("Too many requests");
  const again = page.getByRole("button", { name: "Try again" });
  await expect(again).toHaveCount(0);
  await page.clock.runFor(61_000);
  await page.unroute("**/api/history?*");
  await again.click();
  await expect(plot(page).locator('[data-series="talboren"]').first()).toBeAttached();
});

test("a renamed account: one chip, one line, and every name switches it", async ({ page }) => {
  await mockHistory(page, {
    accounts: [
      {
        account: {
          id: "7",
          username: "new",
          displayName: "Someone",
          avatarUrl: null,
          status: "active",
          trackingStartedAt: "2026-01-01T00:00:00Z",
          lastObservedAt: null,
        },
        requestedAs: ["old", "new"],
        observations: [1, 2].map((n) => ({
          at: new Date(Date.now() - (3 - n) * 3_600_000 * 20).toISOString(),
          followers: n * 100,
          kind: "observed" as const,
          source: "fixture",
        })),
      },
    ],
  });
  for (const hide of ["old", "new", "old,new"]) {
    await open(page, `/old,new?hide=${hide}`);
    await expect(chips(page)).toHaveCount(1);
    await expect(chips(page)).toContainText("formerly @old");
    await expect(toggle(page, "new")).toHaveAttribute("aria-pressed", "false");
    await expect(page.getByText("All accounts are hidden.")).toBeVisible();
    await toggle(page, "new").click();
    await expect(page).toHaveURL("/old,new");
    await expect(plot(page).locator('g[data-series="new"] path[data-line]')).toHaveCount(1);
  }
  await page.getByRole("button", { name: "Remove @new" }).click();
  await expect(page).toHaveURL("/");
});

test("an old reading carries its date, and differing dates are on every account", async ({
  page,
}) => {
  await open(page, "/stale_demo");
  await expect(chips(page)).toContainText(/[\d.,]+[KMB]? on \d+ [A-Z][a-z]{2}/);
  await expect(page.locator(".key").first()).toContainText(/Last reading .* UTC, \d+ days ago/);
  await open(page, "/talboren,stale_demo");
  await expect(chips(page).filter({ hasText: / on \d+ [A-Z][a-z]{2}/ })).toHaveCount(2);
  await expect(page.locator(".key").first()).toContainText(
    "Last reading dates are shown on each account",
  );
  // A renamed account keeps "formerly" and gets its date on a third line.
  await open(page, "/stale_demo,renamed_demo");
  const renamed = chips(page).filter({ hasText: "formerly @renamed_demo" });
  await expect(renamed).toContainText(/ on \d+ [A-Z][a-z]{2}/);
  // Taller only where a narrow phone wraps the names.
  expect((await renamed.boundingBox())?.height).toBeGreaterThanOrEqual(64);
});

test("a pasted column of names adds them all", async ({ page, context, browserName }) => {
  test.skip(browserName === "webkit", "Playwright cannot fill WebKit's clipboard");
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/");
  await page.evaluate(() => navigator.clipboard.writeText("talboren\n@shaharglazner\n"));
  await field(page).focus();
  await page.keyboard.press("ControlOrMeta+V");
  await expect(field(page)).toHaveValue("talboren, @shaharglazner");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL("/talboren,shaharglazner");
});

test("while loading: the frame and the name, and nothing that looks like data", async ({
  page,
}) => {
  let answer = () => {};
  const held = new Promise<void>((resolve) => {
    answer = resolve;
  });
  await page.route("**/api/history?*", async (route) => {
    await held;
    await route.continue();
  });
  await page.goto("/talboren");
  await expect(chips(page)).toHaveText("@talborenLoading");
  await expect(page.getByRole("radio", { name: "All time" })).toBeDisabled();
  await expect(page.getByText("Loading follower history for @talboren")).toBeAttached();
  await expect(page.locator(".plot path, .plot text, .actions")).toHaveCount(0);
  answer();
  await expect(plot(page).locator('[data-series="talboren"]').first()).toBeAttached();
  await expect(page.getByText("Showing @talboren.")).toBeAttached();
});

test("offline: says so, stays usable and can retry", async ({ page }) => {
  await page.route("**/api/history?*", (route) => route.abort());
  await open(page, "/talboren");
  await expect(page.locator(".blank")).toContainText("Can’t load follower history");
  await expect(page.locator(".blank")).toContainText("Check your connection.");
  await page.unroute("**/api/history?*");
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(plot(page).locator('[data-series="talboren"]').first()).toBeAttached();
});
