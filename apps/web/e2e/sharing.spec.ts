import { expect, type Page, test } from "@playwright/test";
import { chips, download, mockHistory, open, plot, toggle } from "./helpers";

const PATH = "/talboren,shaharglazner?range=90d&mode=growth";

test("copies the link, or shows it when the browser refuses", async ({ page }) => {
  await page.addInitScript(() => {
    const calls: string[] = [];
    Object.assign(window, { copied: calls });
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: async (text: string) => {
          if (calls.length > 0) throw new Error("refused");
          calls.push(text);
        },
      },
    });
  });
  await open(page, PATH);
  await page.getByRole("button", { name: "Copy link" }).click();
  await expect(page.locator(".toast")).toHaveText("Link copied");
  const copied = await page.evaluate(() => (window as unknown as { copied: string[] }).copied);
  expect(copied).toEqual([page.url()]);

  await page.getByRole("button", { name: "Copy link" }).click();
  const link = page.getByRole("dialog").getByLabel("Link to this chart");
  await expect(link).toHaveValue(page.url());
  const selected = await link.evaluate((input: HTMLInputElement) =>
    input.value.slice(input.selectionStart ?? 0, input.selectionEnd ?? 0),
  );
  expect(selected).toBe(page.url());
});

test("Share to X drafts a post with this exact address", async ({ page }) => {
  await open(page, PATH);
  const link = page.getByRole("link", { name: "Share to X" });
  const url = new URL((await link.getAttribute("href")) ?? "");
  expect(url.origin + url.pathname).toBe("https://x.com/intent/post");
  expect(url.searchParams.get("url")).toBe(page.url());
  expect(url.searchParams.get("text")).toBe("Follower history for @talboren and @shaharglazner");
});

test("SVG is a labelled image of this chart that loads nothing", async ({ page }) => {
  await open(page, `${PATH}&hide=talboren`);
  const svg = (await download(page, "SVG")).toString();
  const problems = await page.evaluate((text) => {
    const doc = new DOMParser().parseFromString(text, "image/svg+xml");
    return doc.querySelector("parsererror")?.textContent ?? null;
  }, svg);
  expect(problems).toBeNull();
  expect(svg).toContain("@shaharglazner");
  expect(svg).not.toContain("@talboren");
  expect(svg).toMatch(/<text [^>]*>Sample data/);
  expect(svg).toContain("Net growth, last 90 days");
  expect(svg).toContain("url(data:font/woff2");
  expect(svg.replace('xmlns="http://www.w3.org/2000/svg"', "")).not.toMatch(
    /https?:|<image|<script/,
  );
});

test("a download dates every account when they were last read on different days", async ({
  page,
}) => {
  await open(page, "/talboren,stale_demo");
  const differing = (await download(page, "SVG")).toString();
  expect(differing.match(/>Read \d+ [A-Z][a-z]{2} \d{4}</g)).toHaveLength(2);
  expect(differing).not.toContain("Last reading");
  // Only the accounts in the image are compared.
  await open(page, "/talboren,stale_demo?hide=stale_demo");
  const same = (await download(page, "SVG")).toString();
  expect(same).toMatch(/Last reading \d+ [A-Z][a-z]{2} \d{4}</);
  expect(same).not.toContain(">Read ");
  expect(same).not.toContain("stale_demo");
});

for (const [name, path] of [
  ["a chart", PATH],
  ["a first count", "/new_demo?range=7d&mode=daily"],
] as const) {
  test(`one click saves ${name} as a full-size PNG`, async ({ page }) => {
    await open(page, path);
    const png = await download(page, "PNG");
    expect(png.subarray(1, 4).toString()).toBe("PNG");
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
    await expect(page.locator(".panel, dialog, .toast, .error:not(:empty)")).toHaveCount(0);
  });
}

test("a second click while the image is being made does nothing", async ({ page }) => {
  await open(page, PATH);
  let files = 0;
  page.on("download", () => {
    files += 1;
  });
  await page.getByRole("button", { name: "Save image" }).dblclick();
  await expect.poll(() => files).toBe(1);
  await page.waitForTimeout(500);
  expect(files).toBe(1);
  // Then it works again.
  await download(page, "PNG");
});

test("says what to do when the image cannot be made", async ({ page }) => {
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.toBlob = (done) => done(null);
  });
  await open(page, PATH);
  const alert = page.locator(".actions .error");
  await page.getByRole("button", { name: "Save image" }).click();
  await expect(alert).toHaveText("Couldn’t make the image. Try SVG under Other formats.");
  await download(page, "SVG");
  await expect(alert).toBeEmpty();
  await open(page, "/new_demo");
  await page.getByRole("button", { name: "Save image" }).click();
  await expect(alert).toHaveText("Couldn’t make the image. Try again.");
  await expect(page.getByRole("button", { name: "Other formats" })).toHaveCount(0);
});

test("the other formats open in view, and give the focus back", async ({ page }) => {
  await open(page, PATH);
  const arrow = page.getByRole("button", { name: "Other formats" });
  await arrow.click();
  const menu = page.getByRole("region", { name: "Other formats" });
  await expect(menu.getByRole("button")).toHaveText([
    "SVG Scalable image",
    "CSV Every reading in range",
  ]);
  await expect(menu).toBeInViewport({ ratio: 1 });
  const box = await menu.boundingBox();
  const above = await arrow.boundingBox();
  const isPhone = (page.viewportSize()?.width ?? 0) < 640;
  if (isPhone) {
    const actions = await page.locator(".actions").boundingBox();
    expect([box?.x, box?.width]).toEqual([actions?.x, actions?.width]);
    expect(box?.y).toBeGreaterThan((above?.y ?? 0) + (above?.height ?? 0));
  } else expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThan(above?.y ?? 0);
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await expect(arrow).toBeFocused();
});

for (const width of [320, 390]) {
  test(`the actions take two lines at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await open(page, PATH);
    await page.evaluate(() => document.fonts.ready);
    const box = await page.locator(".actions").boundingBox();
    expect(box?.height).toBe(44 + 8 + 44);
  });
}

const profiles = (page: Page) => chips(page).getByRole("link");

test("View on X opens the profile in a new tab and leaves the chart alone", async ({
  page,
  context,
}) => {
  await context.route("https://x.com/**", (route) => route.fulfill({ body: "profile" }));
  await open(page, "/talboren");
  const link = page.getByRole("link", { name: "View on X: @talboren (opens in a new tab)" });
  await expect(link).toHaveText("View on X");
  await expect(link).toHaveAttribute("rel", "noopener");
  const [tab] = await Promise.all([context.waitForEvent("page"), link.click()]);
  await tab.waitForURL("https://x.com/talboren");
  await expect(page).toHaveURL("/talboren");
  await expect(toggle(page, "talboren")).toHaveAttribute("aria-pressed", "true");
});

test("each account with a count links to its current profile", async ({ page }) => {
  await open(
    page,
    "/github,gitlab,stored_demo,renamed_demo,missing_demo,suspended_demo,removed_demo?hide=gitlab",
  );
  const addresses = await profiles(page).evaluateAll((all) =>
    all.map((link) => [link.getAttribute("href"), link.getAttribute("target")]),
  );
  expect(addresses).toEqual(
    ["github", "gitlab", "stored_demo", "new_name_demo"].map((name) => [
      `https://x.com/${name}`,
      "_blank",
    ]),
  );
  // Only the arrow, as large as the remove button.
  await expect(profiles(page).first().getByText("View on X")).toBeHidden();
  const [link, remove] = await Promise.all([
    profiles(page).first().boundingBox(),
    page.locator(".chip-remove").first().boundingBox(),
  ]);
  expect([link?.width, link?.height]).toEqual([remove?.width, remove?.height]);
  expect(link?.height).toBeGreaterThanOrEqual(44);
});

test("the words of View on X give way below 375px", async ({ page }) => {
  await page.setViewportSize({ width: 374, height: 700 });
  await open(page, "/talboren");
  await expect(profiles(page).getByText("View on X")).toBeHidden();
  await expect(profiles(page)).toHaveAccessibleName(/^View on X: @talboren/);
  await page.setViewportSize({ width: 375, height: 700 });
  await expect(profiles(page).getByText("View on X")).toBeVisible();
});

test("the longest username is whole in its chip on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  const username = "W".repeat(15);
  await mockHistory(page, {
    accounts: [
      {
        account: {
          id: "1",
          username,
          displayName: "W".repeat(50),
          avatarUrl: null,
          status: "active",
          trackingStartedAt: "2026-01-01T12:00:00.000Z",
          lastObservedAt: "2026-01-02T12:00:00.000Z",
        },
        observations: [1, 2].map((day) => ({
          at: `2026-01-0${day}T12:00:00.000Z`,
          followers: 999_900,
          kind: "observed",
          source: "fixture",
        })),
      },
    ],
  });
  await open(page, `/${username}`);
  const fits = await chips(page)
    .first()
    .evaluate((chip) => {
      const button = chip.querySelector(".chip-toggle") as HTMLElement;
      const outer = button.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(chip.querySelector(".chip-username") as HTMLElement);
      const text = range.getBoundingClientRect();
      const page = document.documentElement;
      return {
        inside: text.right <= outer.right && text.bottom <= outer.bottom,
        chip: chip.getBoundingClientRect().right <= page.clientWidth,
      };
    });
  expect(fits).toEqual({ inside: true, chip: true });
});

test("the table lists every reading, newest first", async ({ page }) => {
  await open(page, "/estimate_demo");
  await expect(plot(page)).toHaveAccessibleDescription(/View as table lists them all\.$/);
  await page.getByRole("button", { name: "View as table" }).click();
  const table = page.getByRole("region", { name: "Readings Sample data" });
  await expect(table.getByRole("columnheader")).toHaveText([
    "Date (UTC)",
    "Account",
    "Followers",
    "Type",
    "Source",
  ]);
  await expect(table.getByRole("link", { name: "wayback" }).first()).toHaveAttribute(
    "href",
    "https://example.com/archived-page",
  );
  await page.getByRole("button", { name: "Hide table" }).click();
  await expect(table).toBeHidden();
});

test("embeds are not offered: X data rules, 8", async ({ page }) => {
  await open(page, PATH);
  await expect(page.getByRole("button", { name: "Embed" })).toHaveCount(0);
});
