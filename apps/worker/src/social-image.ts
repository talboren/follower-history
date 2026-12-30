import { DurableObject } from "cloudflare:workers";
import {
  buildChart,
  chartPath,
  LIGHT_THEME,
  type ParsedChart,
  renderSocialImage,
} from "@follower-history/core";
import regular from "@fontsource/geist/files/geist-latin-400-normal.woff2";
import medium from "@fontsource/geist/files/geist-latin-500-normal.woff2";
import semibold from "@fontsource/geist/files/geist-latin-600-normal.woff2";
import mono from "@fontsource/geist-mono/files/geist-mono-latin-400-normal.woff2";
import { initWasm, Resvg } from "@resvg/resvg-wasm";
import wasm from "@resvg/resvg-wasm/index_bg.wasm";
import { reply } from "./api";
import { isSettled, parseChartPath, requestChart } from "./chart-request";
import { clientKey } from "./client";
import { allow, type Env, setup } from "./service";

const HOUR = 3_600_000;
/** X data rules, 4: nothing is cached for longer. */
const KEEP_MS = 24 * HOUR;

export const IMAGE_HEADERS = {
  "access-control-allow-origin": "*",
  "cross-origin-resource-policy": "cross-origin",
};

/** `/og/:accounts.png` */
export async function handleSocialImage(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const chart = parseChartPath(url, "/og/", ".png");
  if (!chart) return reply({ error: "not_found" }, 404);
  if (request.method !== "GET" && request.method !== "HEAD") {
    return reply({ error: "method_not_allowed" }, 405, { allow: "GET, HEAD" });
  }
  const { now, dev } = setup(env);
  const client = await clientKey(request, now());
  // Counted apart from the page's own requests, which often come from the same place.
  if (!(await allow(env, `og:${client}`))) {
    return reply({ error: "rate_limited" }, 429, { "retry-after": "60" });
  }
  if (!env.IMAGES) throw new Error("No IMAGES binding");
  const name = `${url.host}${chartPath(chart.view).toLowerCase()} ${chart.invalid.join()}`;
  const { png, settled } = await env.IMAGES.get(env.IMAGES.idFromName(name)).draw(
    chart,
    url.host,
    client,
  );
  return new Response(png, {
    headers: {
      ...IMAGE_HEADERS,
      "content-type": "image/png",
      "cache-control": dev ? "no-store" : `public, max-age=${settled ? 3600 : 60}`,
    },
  });
}

interface Drawing {
  key: string;
  png: Uint8Array<ArrayBuffer>;
}

/**
 * Draws one chart's social image and keeps it for a day. A Durable Object, because
 * drawing takes 30 to 100 ms of processor time: Cloudflare's free plan allows a Worker
 * 10 ms per request, and a Durable Object 30 seconds.
 */
export class ChartImage extends DurableObject<Env> {
  async draw(
    chart: ParsedChart,
    host: string,
    client: string,
  ): Promise<{ png: Uint8Array<ArrayBuffer>; settled: boolean }> {
    const { tracker, now } = setup(this.env);
    const requested = await requestChart(tracker, chart, client);
    const { view, response, errors } = requested;
    const time = now();
    // The answer is part of the key, so an account that is withdrawn, or has a new
    // count, never appears in an old image. The hour moves the end of the axis.
    const { accounts, fixture } = response;
    const key = await digest([view, host, accounts, errors, fixture, Math.floor(time / HOUR)]);
    const settled = isSettled(requested);

    const kept = await this.ctx.storage.get<Drawing>("drawing");
    if (kept?.key === key) return { png: kept.png, settled };

    const svg = renderSocialImage(buildChart(response, view, time), {
      theme: IMAGE_THEME,
      errors,
      credit: host,
    });
    const png = await toPng(svg);
    await this.ctx.storage.put<Drawing>("drawing", { key, png });
    await this.ctx.storage.setAlarm(Date.now() + KEEP_MS);
    return { png, settled };
  }

  override async alarm(): Promise<void> {
    await this.ctx.storage.deleteAll();
  }
}

async function digest(value: unknown): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(hash)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

/**
 * Link previews are always light. The converter has only the fonts below and leaves
 * out, without an error, text it has no font for, so it is given their exact names.
 */
const IMAGE_THEME = { ...LIGHT_THEME, fontSans: "Geist", fontMono: "Geist Mono" };
const FONTS = [regular, medium, semibold, mono].map((font) => new Uint8Array(font));

let ready: Promise<void> | undefined;

async function toPng(svg: string): Promise<Uint8Array<ArrayBuffer>> {
  ready ??= Promise.resolve(initWasm(wasm));
  await ready;
  const converter = new Resvg(svg, {
    font: { fontBuffers: FONTS, defaultFontFamily: "Geist" },
  });
  const image = converter.render();
  try {
    return new Uint8Array(image.asPng());
  } finally {
    image.free();
    converter.free();
  }
}
