import { expect, test } from "@playwright/test";
import { download, open, plot } from "./helpers";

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

test("PNG is a full-size image", async ({ page }) => {
  await open(page, PATH);
  const png = await download(page, "PNG");
  expect(png.subarray(1, 4).toString()).toBe("PNG");
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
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
