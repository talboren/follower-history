import { expect, test } from "@playwright/test";
import { chips, mockHistory, open, plot, toggle, tooltip } from "./helpers";

const account = (username: string) => ({
  id: `id-${username}`,
  username,
  displayName: username,
  avatarUrl: null,
  status: "active" as const,
  trackingStartedAt: "2026-01-01T12:00:00.000Z",
  lastObservedAt: "2026-01-06T12:00:00.000Z",
});
const reading = (day: number, followers: number, kind: "observed" | "estimated" = "observed") => ({
  at: `2026-01-0${day}T12:00:00.000Z`,
  followers,
  kind,
  source: "fixture",
});
const NOW = "2026-01-08T18:00:00.000Z";
const gapped = {
  account: account("gapped"),
  observations: [
    reading(1, 12_340, "estimated"),
    reading(2, 12_345),
    reading(5, 12_400),
    reading(6, 12_390),
  ],
};

test("ranges and modes are in the address, and it reproduces the chart", async ({ page }) => {
  await open(page, "/talboren,shaharglazner");
  await page.getByRole("radio", { name: "Last 90 days" }).click();
  await page.getByRole("combobox", { name: "Show", exact: true }).selectOption("growth");
  await expect(page).toHaveURL("/talboren,shaharglazner?range=90d&mode=growth");
  const drawing = await plot(page)
    .locator(".drawing-area path[data-line]")
    .first()
    .getAttribute("d");

  await page.reload();
  await expect(page.getByRole("radio", { name: "Last 90 days" })).toHaveAttribute(
    "aria-checked",
    "true",
  );
  const lines = plot(page).locator(".drawing-area path[data-line]");
  // The end of the axis is "now", so allow the line a hair's movement.
  expect((await lines.first().getAttribute("d"))?.slice(0, 5)).toBe(drawing?.slice(0, 5));

  await page.goBack();
  await expect(page).toHaveURL("/talboren,shaharglazner?range=90d");
  await page.goBack();
  await expect(page).toHaveURL("/talboren,shaharglazner");
});

test("custom dates: refuses impossible ones and applies whole days", async ({ page }) => {
  await open(page, "/talboren");
  await page.getByRole("button", { name: "Custom dates" }).click();
  const from = page.getByLabel("From");
  const to = page.getByLabel("To", { exact: true });
  const apply = page.getByRole("button", { name: "Show dates" });
  await from.fill("2026-03-02");
  await to.fill("2026-03-01");
  await apply.click();
  await expect(page.getByText("Choose an end date after the start date")).toBeVisible();
  await to.fill("2099-01-01");
  await apply.click();
  await expect(page.getByText("Choose dates up to today")).toBeVisible();
  await to.fill("2026-03-31");
  await apply.click();
  await expect(page).toHaveURL("/talboren?from=2026-03-02&to=2026-03-31");
  await expect(page.getByText("2 Mar 2026 to 31 Mar 2026")).toBeVisible();
  await page.getByRole("button", { name: "Reset zoom" }).click();
  await expect(page).toHaveURL("/talboren");
});

test("the panel closes on Escape and gives focus back", async ({ page }) => {
  await open(page, "/talboren");
  const button = page.getByRole("button", { name: "Custom dates" });
  await button.click();
  await expect(page.getByLabel("From")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByLabel("From")).toBeHidden();
  await expect(button).toBeFocused();
});

test("tooltip gives exact dates, counts and how they were obtained", async ({ page, isMobile }) => {
  await page.clock.setFixedTime(NOW);
  await mockHistory(page, { accounts: [gapped] });
  await open(page, "/gapped");

  // By keyboard: every reading, and nothing in between.
  await plot(page).focus();
  const seen: string[] = [];
  for (let i = 0; i < 5; i += 1) {
    await page.keyboard.press("ArrowRight");
    seen.push((await tooltip(page).innerText()).replace(/\s+/g, " "));
  }
  expect(seen).toEqual([
    "1 Jan 2026, 12:00 UTC @gapped 12,340 Estimated",
    "2 Jan 2026, 12:00 UTC @gapped 12,345 Observed",
    "5 Jan 2026, 12:00 UTC @gapped 12,400 Observed",
    "6 Jan 2026, 12:00 UTC @gapped 12,390 Observed",
    "6 Jan 2026, 12:00 UTC @gapped 12,390 Observed",
  ]);
  await page.keyboard.press("Escape");
  await expect(tooltip(page)).toBeHidden();

  // By pointer: snaps to the nearest reading.
  const box = await plot(page).boundingBox();
  if (!box) throw new Error("No chart");
  const [x, y] = [box.x + box.width - 5, box.y + box.height / 2];
  if (isMobile) await page.touchscreen.tap(x, y);
  else await page.mouse.move(x, y);
  await expect(tooltip(page)).toContainText("6 Jan 2026");
  const tip = await tooltip(page).boundingBox();
  expect(tip && tip.x >= box.x && tip.x + tip.width <= box.x + box.width + 1).toBe(true);
  // It stays after a tap, until the next one elsewhere.
  if (isMobile) {
    await page.locator(".site-foot").tap({ position: { x: 5, y: 5 } });
    await expect(tooltip(page)).toBeHidden();
  }
});

test("an account read less often keeps its last count, with its own time", async ({
  page,
  isMobile,
}) => {
  await page.clock.setFixedTime("2026-01-02T08:30:00.000Z");
  const at = (time: string, followers: number) => ({
    ...reading(1, followers),
    at: `2026-01-${time}:00.000Z`,
  });
  const often = [at("01T12:00", 900), at("01T20:00", 910), at("02T06:00", 920)];
  const seldom = [at("01T12:00", 500), at("01T15:00", 505)];
  await mockHistory(page, {
    accounts: [
      { account: account("often"), observations: often },
      { account: account("seldom"), observations: seldom },
    ],
  });
  await open(page, "/often,seldom");

  await plot(page).focus();
  await page.keyboard.press("End");
  const text = async () => (await tooltip(page).innerText()).replace(/\s+/g, " ");
  const last =
    "2 Jan 2026, 06:00 UTC @often 920 Observed @seldom 505 Observed, read 1 Jan, 15:00 UTC";
  expect(await text()).toBe(last);
  await expect(plot(page).locator("[aria-live]")).toHaveText(
    "2 Jan 2026, 06:00 UTC. @often 920, Observed. @seldom 505, Observed, read 1 Jan, 15:00 UTC",
  );
  // Its marker is at its own reading, left of the crosshair.
  const line = await page.locator(".crosshair-line").boundingBox();
  const marks = await page
    .locator(".crosshair g > *")
    .evaluateAll((all) => all.map((mark) => mark.getBoundingClientRect().right));
  expect(marks).toHaveLength(2);
  expect(Math.min(...marks)).toBeLessThan((line?.x ?? 0) - 5);
  await page.keyboard.press("Escape");

  const box = await plot(page).boundingBox();
  if (!box) throw new Error("No chart");
  const [x, y] = [box.x + box.width - 5, box.y + box.height / 2];
  if (isMobile) await page.touchscreen.tap(x, y);
  else await page.mouse.move(x, y);
  await expect(tooltip(page)).toBeVisible();
  expect(await text()).toBe(last);
});

/** As many accounts as a chart takes, each with the longest name and last read on its own day. */
const readApart = Array.from({ length: 10 }, (_, index) => ({
  account: account(`longest_name_${String(index).padStart(2, "0")}`),
  observations: [1, 20 - index].map((day) => ({
    at: `2026-01-${String(day).padStart(2, "0")}T12:00:00.000Z`,
    followers: 12_345_678 - index * 1000 + day,
    kind: index % 3 === 1 ? ("estimated" as const) : ("observed" as const),
    source: index % 3 === 1 ? "wayback" : "fixture",
  })),
}));

for (const mode of ["total", "aligned"]) {
  test(`the tooltip stays inside the plot, with every account readable: ${mode}`, async ({
    page,
    isMobile,
  }) => {
    await page.clock.setFixedTime("2026-02-20T18:00:00.000Z");
    await mockHistory(page, { accounts: readApart });
    for (const count of [4, 5, 6, 8, 10]) {
      const names = readApart.slice(0, count).map((item) => item.account.username);
      await open(page, `/${names.join(",")}?mode=${mode}`);
      await plot(page).scrollIntoViewIfNeeded();
      const box = await plot(page).boundingBox();
      if (!box) throw new Error("No chart");
      // The end of the lines, the middle and the start.
      for (const part of [0.98, 0.5, 0.15]) {
        const [x, y] = [box.x + box.width * part, box.y + box.height / 2];
        if (isMobile) await page.touchscreen.tap(x, y);
        else await page.mouse.move(x, y);
        const at = `${count} accounts at ${part}`;
        await expect(tooltip(page).locator("li"), at).toHaveCount(count);
        const tip = await tooltip(page).boundingBox();
        if (!tip) throw new Error("No tooltip");
        expect(tip.x, at).toBeGreaterThanOrEqual(box.x - 0.5);
        expect(tip.y, at).toBeGreaterThanOrEqual(box.y - 0.5);
        expect(tip.x + tip.width, at).toBeLessThanOrEqual(box.x + box.width + 0.5);
        expect(tip.y + tip.height, at).toBeLessThanOrEqual(box.y + box.height + 0.5);
        // Nothing is cut off, inside the tooltip or by it.
        const cut = await tooltip(page).evaluate((element) =>
          [element, ...element.querySelectorAll<HTMLElement>("li, li *:not(svg, svg *)")]
            .filter((part) => part.scrollWidth > part.clientWidth && part.clientWidth > 0)
            .map((part) => part.textContent),
        );
        expect(cut, at).toEqual([]);
      }
    }
  });
}

test("a full tooltip still says which counts are older or estimated", async ({
  page,
  isMobile,
}) => {
  await page.clock.setFixedTime("2026-02-20T18:00:00.000Z");
  await mockHistory(page, { accounts: readApart });
  const names = readApart.map((item) => item.account.username);
  const rows = async () =>
    (await tooltip(page).locator("li").allInnerTexts()).map((row) => row.replace(/\s+/g, " "));

  await open(page, `/${names.join(",")}`);
  await plot(page).focus();
  await page.keyboard.press("End");
  expect((await rows()).slice(0, 3)).toEqual(
    isMobile
      ? [
          "@longest_name_00 12,345,698",
          "@longest_name_01 Est. 19 Jan 12,344,697",
          "@longest_name_02 18 Jan 12,343,696",
        ]
      : [
          "@longest_name_00 12,345,698 Observed",
          "@longest_name_01 12,344,697 Estimated, web archive, read 19 Jan, 12:00 UTC, 1 day earlier",
          "@longest_name_02 12,343,696 Observed, read 18 Jan, 12:00 UTC, 2 days earlier",
        ],
  );
  // Hearing it takes no room.
  await expect(plot(page).locator("[aria-live]")).toContainText(
    "@longest_name_01 12,344,697, Estimated, web archive, read 19 Jan, 12:00 UTC, 1\u00a0day\u00a0earlier.",
  );
});

test("estimates and gaps look different and the key says which is which", async ({ page }) => {
  await page.clock.setFixedTime(NOW);
  await mockHistory(page, { accounts: [gapped] });
  await open(page, "/gapped");
  for (const line of ["observed", "estimated", "gap"]) {
    await expect(plot(page).locator(`[data-line="${line}"]`)).toHaveCount(1);
  }
  for (const text of [
    "Observed",
    "Estimated",
    "No data",
    "Last reading 6 Jan 2026, 12:00 UTC, 2 days ago",
  ]) {
    await expect(page.locator(".key").getByText(text, { exact: true })).toBeVisible();
  }
  await expect(page.locator(".key")).toContainText(["Axis starts at"]);
});

test("the key gives the start of the axis as drawn, at any size", async ({ page }) => {
  await page.clock.setFixedTime(NOW);
  await mockHistory(page, {
    accounts: [
      { account: account("smaller"), observations: [reading(5, 949), reading(6, 949)] },
      { account: account("larger"), observations: [reading(5, 1361), reading(6, 1361)] },
    ],
  });
  // The labels of the axis are drawn from the lowest up.
  const lowest = plot(page).locator(".drawing-area text").first();
  const note = page.locator(".key").getByText("Axis starts at");

  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, "/smaller,larger");
  await expect(lowest).toHaveText("800");
  await expect(note).toHaveText("Axis starts at 800");
  // Without a reload: wider, turned, and back.
  for (const [width, height, start] of [
    [1440, 900, "900"],
    [320, 700, "800"],
    [768, 1024, "900"],
    [600, 844, "800"],
  ] as const) {
    await page.setViewportSize({ width, height });
    await expect(lowest).toHaveText(start);
    await expect(note).toHaveText(`Axis starts at ${start}`);
  }

  // A chart that starts at zero has nothing to add.
  await page.getByRole("combobox", { name: "Show", exact: true }).selectOption("growth");
  await expect(note).toHaveCount(0);
});

test("switching a line off is in the address and rescales the axis", async ({ page }) => {
  await open(page, "/talboren,estimate_demo");
  const estimates = toggle(page, "estimate_demo");
  await expect(estimates).toHaveAttribute("aria-pressed", "true");
  await expect(plot(page).getByText("600K")).toBeVisible();
  await estimates.click();
  await expect(page).toHaveURL("/talboren,estimate_demo?hide=estimate_demo");
  await expect(plot(page).locator('[data-series="estimate_demo"]')).toHaveCount(0);
  await expect(plot(page).getByText("600K")).toHaveCount(0);

  await page.reload();
  await expect(estimates).toHaveAttribute("aria-pressed", "false");
  await expect(plot(page).locator('[data-series="estimate_demo"]')).toHaveCount(0);
  await toggle(page, "talboren").click();
  await expect(page.getByText("All accounts are hidden")).toBeVisible();
});

test("dragging with a mouse zooms to whole days", async ({ page, isMobile }) => {
  test.skip(isMobile, "Phones use presets and custom dates");
  await open(page, "/talboren");
  const box = await plot(page).boundingBox();
  if (!box) throw new Error("No chart");
  await page.mouse.move(box.x + 300, box.y + 100);
  await page.mouse.down();
  await page.mouse.move(box.x + 500, box.y + 120, { steps: 5 });
  await expect(page.locator(".selection")).toBeVisible();
  await page.mouse.up();
  await expect(page).toHaveURL(/\/talboren\?from=\d{4}-\d\d-\d\d&to=\d{4}-\d\d-\d\d$/);
  const address = page.url();
  await expect(page.getByRole("radio", { name: "All time" })).toHaveAttribute(
    "aria-checked",
    "false",
  );
  await page.getByRole("button", { name: "Reset zoom" }).click();
  await expect(page).toHaveURL("/talboren");
  await page.goBack();
  expect(page.url()).toBe(address);
});

test("a new account shows its count at once and claims no trend", async ({ page }) => {
  await open(page, "/new_demo?mode=growth&range=7d");
  await expect(page.locator(".first-count")).toContainText(/^[\d,]+/);
  await expect(page.getByText("First observation · no trend yet")).toBeVisible();
  await expect(page.getByText(/Tracking since .* No earlier counts were found\./)).toBeVisible();
  await expect(page.getByRole("radio", { name: "Last 7 days" })).toHaveCount(0);
  // There is no table to open here, so the chart's help must not offer one.
  await expect(plot(page)).toHaveAccessibleDescription(
    "Use the left and right arrow keys to read points.",
  );
  await expect(page.locator(".badge")).toHaveText("Sample data");
  await page.getByRole("button", { name: "Compare with another account" }).click();
  await expect(page.getByRole("combobox")).toBeFocused();
});

test("shows earlier counts when the search for them finishes", async ({ page }) => {
  let asked = 0;
  await page.clock.install({ time: new Date(NOW) });
  await page.route("**/api/history?*", (route) => {
    asked += 1;
    const done = asked > 1;
    return route.fulfill({
      json: {
        accounts: [
          {
            account: account("late"),
            requestedAs: ["late"],
            backfill: done ? "done" : "pending",
            observations: [...(done ? [reading(1, 5), reading(2, 6)] : []), reading(6, 9)],
          },
        ],
        errors: [],
        fixture: true,
        generatedAt: NOW,
      },
    });
  });
  await page.goto("/late");
  await expect(page.getByText("Looking for earlier counts.")).toBeVisible();
  await page.clock.runFor(5_000);
  await expect(page.getByRole("radio", { name: "Last 7 days" })).toBeVisible();
  await expect(page.getByText("Looking for earlier counts.")).toHaveCount(0);
});

test("several accounts on one chart each keep their search message", async ({ page }) => {
  await page.clock.setFixedTime(NOW);
  const states = ["pending", "done", "unavailable", "unsupported"] as const;
  await mockHistory(page, {
    accounts: states.map((backfill, index) => ({
      account: account(`${backfill}_1`),
      backfill,
      observations: [reading(2, 100 + index), reading(6, 200 + index)],
    })),
  });
  await open(page, `/${states.map((state) => `${state}_1`).join(",")}`);
  await expect(page.locator(".key[role=status] span")).toHaveText([
    "Looking for earlier counts for @pending_1.",
    "No earlier counts were found for @done_1.",
    "We couldn’t check for earlier counts for @unavailable_1. We’ll try again later.",
    "Earlier counts are unknown for @unsupported_1.",
  ]);
});

test("an account without data in the range keeps its chip and says so", async ({ page }) => {
  await page.clock.setFixedTime("2026-03-01T00:00:00.000Z");
  await mockHistory(page, { accounts: [gapped] });
  await open(page, "/gapped?range=7d");
  await expect(chips(page)).toContainText(["No data in this range"]);
  await expect(plot(page).getByText("No data in this range")).toBeVisible();
});

test("the range is one tab stop, and arrow keys move inside it", async ({ page }) => {
  await open(page, "/talboren?range=30d");
  await page.getByRole("radio", { name: "Last 30 days" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("radio", { name: "Last 90 days" })).toBeFocused();
  await expect(page).toHaveURL("/talboren?range=30d");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL("/talboren?range=90d");
  await expect(page.getByRole("radio", { name: "Last 90 days" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("combobox", { name: "Show", exact: true })).toBeFocused();
});
