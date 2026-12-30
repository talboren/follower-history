import { buildChart, DARK_THEME, LIGHT_THEME, renderReadmeImage } from "@follower-history/core";
import { reply } from "./api";
import { isSettled, parseChartPath, requestChart } from "./chart-request";
import { clientKey } from "./client";
import { appPage, FRAMEABLE } from "./page";
import { allow, type Env, setup } from "./service";
import { IMAGE_HEADERS } from "./social-image";

/**
 * `/embed/:accounts.svg` and `/embed/:accounts`. Off unless EMBEDS is "true", because
 * X's agreement bans iframes and may ban the image: docs/architecture.md, X data rules, 8.
 */
export async function handleEmbed(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const isImage = url.pathname.endsWith(".svg");
  const chart = parseChartPath(url, "/embed/", isImage ? ".svg" : "");
  if (env.EMBEDS !== "true" || !chart) return reply({ error: "not_found" }, 404);
  if (request.method !== "GET" && request.method !== "HEAD") {
    return reply({ error: "method_not_allowed" }, 405, { allow: "GET, HEAD" });
  }

  const { tracker, now, dev, fixture } = setup(env);
  if (!isImage) {
    // Whatever the settings, an iframe never shows real counts.
    if (!fixture) return reply({ error: "not_found" }, 404);
    const page = await appPage(request, env);
    page.headers.set("content-security-policy", FRAMEABLE);
    return page;
  }

  const client = await clientKey(request, now());
  if (!(await allow(env, `embed:${client}`))) {
    return reply({ error: "rate_limited" }, 429, { "retry-after": "60" });
  }
  const requested = await requestChart(tracker, chart, client);
  const svg = renderReadmeImage(buildChart(requested.response, requested.view, now()), {
    theme: url.searchParams.get("theme") === "dark" ? DARK_THEME : LIGHT_THEME,
    errors: requested.errors,
  });
  return new Response(svg, {
    headers: {
      ...IMAGE_HEADERS,
      "content-type": "image/svg+xml; charset=utf-8",
      "content-security-policy": "default-src 'none'; frame-ancestors 'none'",
      "cache-control": dev ? "no-store" : `public, max-age=${isSettled(requested) ? 3600 : 60}`,
    },
  });
}
