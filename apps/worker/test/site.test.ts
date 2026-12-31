import { geistWidth, type HistoryResponse } from "@follower-history/core";
import { PNG } from "pngjs";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { createTestHarness } from "wrangler";
import type { Env } from "../src/index";
import { configPath, secrets } from "./runtime";

/** The whole site as it is deployed, and once more with the test controls and embeds on. */
const site = createTestHarness({ workers: [{ configPath, secrets }] });
const local = createTestHarness({
  workers: [{ configPath, secrets, vars: { DEV_CONTROLS: "true", EMBEDS: "true" } }],
});
beforeAll(async () => {
  await Promise.all([site.listen(), local.listen()]);
  await Promise.all([site, local].map((it) => it.getWorker().applyD1Migrations("DB")));
}, 30_000);
afterAll(() => Promise.all([site.close(), local.close()]));

const get = (path: string) => local.fetch(path);
const control = async (method: string, path: string, body?: unknown) => {
  const init = body === undefined ? { method } : { method, body: JSON.stringify(body) };
  const response = await local.fetch(`/api/dev/${path}`, init);
  expect(response.status).toBe(200);
};

async function image(path: string): Promise<PNG> {
  const response = await get(path);
  expect([response.status, response.headers.get("content-type")]).toEqual([200, "image/png"]);
  const png = PNG.sync.read(Buffer.from(await response.arrayBuffer()));
  expect([png.width, png.height]).toEqual([1200, 630]);
  return png;
}

interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** How many pixels in a box are not background. */
function ink(png: PNG, { left, right, top, bottom }: Box): number {
  let count = 0;
  for (let y = Math.floor(top); y < bottom; y++) {
    for (let x = Math.floor(left); x < right; x++) {
      if ((png.data[(y * png.width + x) * 4] as number) < 200) count++;
    }
  }
  return count;
}

/** Fails when text is missing, or wider or narrower than Geist would be. */
function expectText(png: PNG, x: number, baseline: number, text: string, size: number): void {
  const right = x + geistWidth(text, size);
  const box = { top: baseline - size * 0.8, bottom: baseline + size * 0.3 };
  expect(ink(png, { ...box, left: x, right }), text).toBeGreaterThan(text.length * size * 0.6);
  // Its last letters are there, and nothing runs on beyond them.
  expect(ink(png, { ...box, left: right - size, right: right + 4 }), text).toBeGreaterThan(5);
  expect(ink(png, { ...box, left: right + 6, right: right + 14 }), text).toBe(0);
}

const FOOTER = 577;
const footerEnd = (text: string) => 1144 - geistWidth(text, 24);

describe("social images", () => {
  beforeEach(() => control("POST", "reset"));

  test("have their words, in Geist, with no fonts on the machine", async () => {
    await control("PUT", "clock", { now: "2026-12-30T12:00:00Z" });
    const png = await image("/og/talboren,shaharglazner.png");
    expectText(png, 56 + 27 * (32 / 14), 86, "@talboren", 32);
    expectText(png, 56 + 362 + 27 * (32 / 14), 86, "@shaharglazner", 32);
    expectText(png, 98, FOOTER, "Follower History", 26);
    const notes = "Sample data. Last reading 30 Dec 2026";
    expectText(png, footerEnd(notes), FOOTER, notes, 24);
    // The axis is in Geist Mono, whose digits are wider than Geist's.
    expect(ink(png, { left: 56, right: 135, top: 120, bottom: 460 })).toBeGreaterThan(300);
  });

  test("leave the site's address clear of the name", async () => {
    const png = await image("/og/talboren.png");
    const start = 98 + geistWidth("Follower History", 26);
    const row = { top: FOOTER - 20, bottom: FOOTER + 7 };
    expect(ink(png, { ...row, left: start + 5, right: start + 14 })).toBe(0);
    expect(ink(png, { ...row, left: start + 16, right: start + 80 })).toBeGreaterThan(80);
  });

  test("have room for ten accounts with the widest names", async () => {
    const names = Array.from({ length: 10 }, (_, i) => `m${"mw".repeat(6)}_${i}`);
    const png = await image(`/og/${names.join(",")}.png?range=90d&mode=growth`);
    for (let i = 0; i < 10; i++) {
      const left = 56 + (i % 4) * 272;
      const y = 68 + Math.floor(i / 4) * 34;
      const row = { top: y - 18, bottom: y + 6 };
      expect(ink(png, { ...row, left: left + 42, right: left + 262 }), names[i]).toBeGreaterThan(
        300,
      );
      expect(ink(png, { ...row, left: left + 264, right: left + 271 }), names[i]).toBe(0);
    }
  });

  test("follow the address: hidden lines, range and mode", async () => {
    const paths = [
      "/og/talboren,github.png",
      "/og/talboren,github.png?hide=github",
      "/og/talboren,github.png?range=90d",
      "/og/talboren,github.png?from=2026-01-01&to=2026-02-01",
      "/og/talboren,github.png?mode=growth",
    ];
    const pictures = await Promise.all(paths.map(async (path) => (await image(path)).data));
    expect(new Set(pictures.map((data) => data.toString("base64"))).size).toBe(paths.length);
  });

  test("are one line for a renamed account, hidden under any of its names", async () => {
    await control("PUT", "clock", { now: "2027-01-10T12:00:00Z" });
    await image("/og/oldname_demo.png");
    await control("PUT", "clock", { now: "2027-01-20T12:00:00Z" });
    const second = { left: 418, right: 800, top: 50, bottom: 100 };
    const both = await image("/og/oldname_demo,newname_demo.png");
    expect(ink(both, second)).toBe(0);
    const hidden = await image("/og/oldname_demo,newname_demo.png?hide=oldname_demo");
    // "All accounts are hidden", where the chart would be.
    expectText(hidden, 56, 300, "All accounts are hidden", 56);
  });

  test("answer for one count, no account and names that are not usernames", async () => {
    const lone = await image("/og/new_demo.png");
    expectText(lone, 56, 346, "First observation \u00b7 no trend yet", 30);
    const cases: [path: string, title: string][] = [
      ["missing_demo", "No X account called @missing_demo"],
      ["suspended_demo", "@suspended_demo is suspended on X"],
      ["protected_demo", "@protected_demo is a protected account"],
      ["outage_demo", "Can\u2019t reach X right now"],
      ["missing_demo,suspended_demo", "None of these accounts can be shown"],
      ["user!", "\u201cuser!\u201d isn\u2019t an X username"],
      ["%E6%97%A5%E6%9C%AC", "\u201c??\u201d isn\u2019t an X username"],
      ["%3Cscript%3E", "\u201c<script>\u201d isn\u2019t an X username"],
    ];
    for (const [path, title] of cases) {
      const png = await image(`/og/${path}.png`);
      const size = Math.min(56, (56 * 1088) / geistWidth(title, 56));
      const box = { left: 56, top: 300 - size, bottom: 300 + size * 0.3 };
      expect(ink(png, { ...box, right: 1144 }), title).toBeGreaterThan(title.length * 60);
    }
  });

  test("leave out an account that cannot be drawn when others can", async () => {
    await control("PUT", "clock", { now: "2026-12-30T12:00:00Z" });
    const alone = await image("/og/talboren.png");
    const mixed = await image("/og/talboren,suspended_demo.png");
    expect(mixed.data.equals(alone.data)).toBe(true);
  });

  test("are drawn again when there is something new to show", async () => {
    await control("PUT", "clock", { now: "2026-12-30T12:00:00Z" });
    const before = await image("/og/talboren.png");
    expect((await image("/og/talboren.png")).data.equals(before.data)).toBe(true);
    await control("PUT", "clock", { now: "2027-01-02T12:00:00Z" });
    expect((await image("/og/talboren.png")).data.equals(before.data)).toBe(false);
  });

  test("cost no more reads than the page, and may be cached for an hour", async () => {
    const first = await site.fetch("/og/github.png");
    expect(first.headers.get("cache-control")).toBe("public, max-age=3600");
    const missing = await site.fetch("/og/missing_demo.png");
    expect(missing.headers.get("cache-control")).toBe("public, max-age=60");
    for (let i = 0; i < 3; i++) await image("/og/vercel.png");
    const stats = (await (await get("/api/dev/stats")).json()) as { calls: number };
    expect(stats.calls).toBe(1);
  });

  test("refuse other paths and methods", async () => {
    for (const path of ["/og/talboren", "/og/.png", `/og/${"a,".repeat(600)}a.png`]) {
      expect((await get(path)).status, path).toBe(404);
    }
    expect((await local.fetch("/og/talboren.png", { method: "POST" })).status).toBe(405);
  });
});

describe("pages", () => {
  const html = async (path: string) => (await site.fetch(path)).text();
  const tag = (page: string, name: string) =>
    new RegExp(`<meta (?:name|property)="${name}" content="([^"]*)"`).exec(page)?.[1];

  test("carry a title and an image for that exact chart", async () => {
    const page = await html("/talboren,github?mode=growth&hide=github&range=90d");
    expect(page).toContain("<title>@talboren and @github \u00b7 Follower History</title>");
    expect(page.match(/<title>/g)).toHaveLength(1);
    expect(page.match(/name="description"/g)).toHaveLength(1);
    const search = "?range=90d&amp;mode=growth&amp;hide=github";
    expect(tag(page, "og:image")).toMatch(/^http.*\/og\/talboren,github\.png\?/);
    for (const name of ["og:image", "twitter:image", "og:url"]) {
      expect(tag(page, name)?.endsWith(search), name).toBe(true);
    }
    expect(tag(page, "twitter:card")).toBe("summary_large_image");
    expect(tag(page, "og:description")).toMatch(/^Net growth, last 90 days\. /);
    expect(page).toContain('<div id="root">');
  });

  test("say nothing about an account that is not in the address", async () => {
    const page = await html("/suspended_demo?from=2026-01-01&to=2026-02-01");
    expect(tag(page, "og:title")).toBe("@suspended_demo \u00b7 Follower History");
    expect(tag(page, "og:description")).toMatch(/^Total followers, 1 Jan 2026 to 1 Feb 2026\. /);
  });

  test.each([
    "/%22%3E%3Cscript%3Ealert(1)%3C%2Fscript%3E",
    '/talboren?range="><script>alert(1)</script>',
    "/talboren,%3Cimg%20src=x%20onerror=alert(1)%3E?hide=%22%3E%3Cb%3E",
  ])("never repeat markup from the address: %s", async (path) => {
    const page = await html(path);
    expect(page).not.toMatch(/alert|onerror|<b>/);
  });

  test("open for usernames that look like routes, and share the name from home", async () => {
    for (const name of ["api", "og", "embed", "assets"]) {
      expect(await html(`/${name}`)).toContain(`<title>@${name} \u00b7`);
    }
    const home = await html("/");
    expect(tag(home, "og:image")).toMatch(/^http[^?]*[^/]\/social\.png$/);
    expect(tag(home, "twitter:image")).toBe(tag(home, "og:image"));
    expect(tag(home, "og:image:alt")).toBe("Follower History");
    const picture = await site.fetch("/social.png");
    expect(picture.headers.get("content-type")).toBe("image/png");
    const { width, height } = PNG.sync.read(Buffer.from(await picture.arrayBuffer()));
    expect([width, height]).toEqual([1200, 630]);
  });

  test("serve the app's own files", async () => {
    const script = /src="(\/assets\/[^"]+\.js)"/.exec(await html("/"))?.[1] ?? "";
    const file = await site.fetch(script);
    expect(file.status).toBe(200);
    expect(file.headers.get("cache-control")).toContain("immutable");
    expect((await site.fetch("/assets/missing.js")).status).toBe(404);
    expect((await site.fetch("/favicon.svg")).headers.get("content-type")).toContain("svg");
  });
});

describe("headers", () => {
  const paths = ["/", "/talboren", "/og/github.png", "/api/health", "/favicon.svg", "/embed/a"];

  test("no site may frame anything", async () => {
    for (const path of paths) {
      const { headers } = await site.fetch(path);
      expect(headers.get("content-security-policy"), path).toContain("frame-ancestors 'none'");
      expect(headers.get("x-frame-options"), path).toBe("DENY");
      expect(headers.get("x-robots-tag"), path).toBeNull();
    }
  });
});

describe("embeds", () => {
  test("do not exist by default", async () => {
    for (const path of ["/embed/talboren", "/embed/talboren.svg"]) {
      expect((await site.fetch(path)).status, path).toBe(404);
    }
  });

  test("the image is a labelled chart in either theme", async () => {
    const light = await get("/embed/talboren,github.svg");
    expect(light.headers.get("content-type")).toContain("image/svg+xml");
    const svg = await light.text();
    expect(svg).toMatch(/^<svg [^>]*width="800" height="420"/);
    expect(svg).toContain("Sample data. Last reading");
    expect(svg).toContain("@github");
    expect(await (await get("/embed/talboren.svg?theme=dark")).text()).toContain("#000000");
  });

  test("hostile names stay text", async () => {
    for (let i = 1; i <= 7; i++) {
      const svg = await (await get(`/embed/hostile${i}_demo.svg`)).text();
      expect(svg).not.toMatch(/<script|<img|onerror=|onload=/i);
    }
    const svg = await (await get("/embed/%3Cscript%3E.svg")).text();
    expect(svg).toContain("&lt;script&gt;");
  });

  test("only the iframe page may be framed", async () => {
    const frame = await get("/embed/talboren");
    expect(frame.status).toBe(200);
    expect(frame.headers.get("content-security-policy")).toContain("frame-ancestors *");
    expect(frame.headers.get("x-frame-options")).toBeNull();
    expect((await get("/talboren")).headers.get("x-frame-options")).toBe("DENY");
  });
});

/** A budget of zero, so nothing is ever asked of X. */
test("with a credential, sample data is gone and the iframe refuses", async () => {
  const worker = (secrets: Record<string, string>) => ({
    workers: [{ configPath, secrets, vars: { EMBEDS: "true", DAILY_BUDGET_USD: "0" } }],
  });
  const server = createTestHarness(worker(secrets));
  const read = async () =>
    (await (await server.fetch("/api/history?accounts=talboren")).json()) as HistoryResponse;
  try {
    await server.listen();
    await server.getWorker().applyD1Migrations("DB");
    expect(await read()).toMatchObject({
      fixture: true,
      accounts: [{ requestedAs: ["talboren"] }],
    });
    expect((await server.fetch("/embed/talboren")).status).toBe(200);

    await server.update(worker({ X_BEARER_TOKEN: "not-a-real-token", DATA_PROVIDER: "" }));
    const { DB } = await server.getWorker<Required<Env>>().getEnv();
    const kept = await DB.prepare("SELECT COUNT(*) AS n FROM accounts WHERE fixture = 1").first();
    expect(kept).toEqual({ n: 1 });
    expect(await read()).toMatchObject({
      fixture: false,
      accounts: [],
      errors: [{ code: "budget_exhausted" }],
    });
    expect((await server.fetch("/embed/talboren")).status).toBe(404);
  } finally {
    await server.close();
  }
}, 30_000);
