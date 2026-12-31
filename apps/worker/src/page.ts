import {
  chartSearch,
  describeView,
  escapeXml,
  nameList,
  parseChartUrl,
  SOCIAL_HEIGHT,
  SOCIAL_WIDTH,
} from "@follower-history/core";
import { reply } from "./api";
import type { Env } from "./service";

const NAME = "Follower History";
const ABOUT = "See and compare X follower counts over time. Free, open source, no signup.";
/** The chart in the preview image of a link to the homepage, which has no chart itself. */
const HOME_IMAGE = "talboren,shaharglazner";

const POLICY = "script-src 'self'; object-src 'none'; base-uri 'none'";
const CLOSED = `${POLICY}; frame-ancestors 'none'`;
/** For the iframe embed only. */
export const FRAMEABLE = `${POLICY}; frame-ancestors *`;

/** The web app and its files. */
export async function handlePage(request: Request, env: Env): Promise<Response> {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return reply({ error: "method_not_allowed" }, 405, { allow: "GET, HEAD" });
  }
  const url = new URL(request.url);
  const isBuilt = url.pathname.startsWith("/assets/");
  if (env.ASSETS && (isBuilt || /^\/[^/]+\.\w+$/.test(url.pathname))) {
    const file = await env.ASSETS.fetch(request);
    if (file.status !== 404) {
      const response = new Response(file.body, file);
      // The names of built files change with their contents.
      if (isBuilt && file.ok) {
        response.headers.set("cache-control", "public, max-age=31536000, immutable");
      }
      return response;
    }
    if (isBuilt) return reply({ error: "not_found" }, 404);
  }

  const page = await appPage(request, env);
  const { title, description, tags } = shareTags(url);
  return new HTMLRewriter()
    .on("title", { element: (element) => void element.setInnerContent(title) })
    .on('meta[name="description"]', { element: (element) => void element.remove() })
    .on("head", {
      element: (element) => {
        const meta = `<meta name="description" content="${escapeXml(description)}">`;
        element.append(meta + tags, { html: true });
      },
    })
    .transform(page);
}

/** The app's HTML, whatever the address. */
export async function appPage(request: Request, env: Env): Promise<Response> {
  if (!env.ASSETS) throw new Error("No ASSETS binding");
  const page = await env.ASSETS.fetch(new URL("/", request.url));
  if (!page.ok) throw new Error(`The web app is missing (${page.status})`);
  const headers = { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache" };
  return new Response(page.body, { headers });
}

/**
 * What a link to this address looks like when shared. Made from the address alone: it
 * costs no read, and says nothing about an account except the name that was asked for.
 */
export function shareTags(url: URL): { title: string; description: string; tags: string } {
  const { view } = parseChartUrl(url);
  const names = nameList(view.usernames);
  const title = names ? `${names} \u00b7 ${NAME}` : NAME;
  const description = names ? `${describeView(view)}. ${ABOUT}` : ABOUT;
  const accounts = view.usernames.join(",");
  const search = chartSearch(view);
  const image = `${url.origin}/og/${accounts || HOME_IMAGE}.png${accounts ? search : ""}`;
  const address = `${url.origin}/${accounts}${accounts ? search : ""}`;
  const properties = {
    "og:type": "website",
    "og:site_name": NAME,
    "og:title": title,
    "og:description": description,
    "og:url": address,
    "og:image": image,
    "og:image:type": "image/png",
    "og:image:width": String(SOCIAL_WIDTH),
    "og:image:height": String(SOCIAL_HEIGHT),
    "og:image:alt": `Follower chart${names ? ` for ${names}` : ""}`,
  };
  const cards = {
    "twitter:card": "summary_large_image",
    "twitter:title": title,
    "twitter:description": description,
    "twitter:image": image,
  };
  const tags = [
    `<link rel="canonical" href="${escapeXml(address)}">`,
    ...Object.entries(properties).map(
      ([name, value]) => `<meta property="${name}" content="${escapeXml(value)}">`,
    ),
    ...Object.entries(cards).map(
      ([name, value]) => `<meta name="${name}" content="${escapeXml(value)}">`,
    ),
  ].join("");
  return { title, description, tags };
}

/** On every response. Other sites may not frame anything but the iframe embed. */
export function withHeaders(from: Response, env: Env): Response {
  const response = new Response(from.body, from);
  const { headers } = response;
  if (!headers.has("content-security-policy")) headers.set("content-security-policy", CLOSED);
  if (headers.get("content-security-policy") !== FRAMEABLE) headers.set("x-frame-options", "DENY");
  headers.set("x-content-type-options", "nosniff");
  headers.set("referrer-policy", "strict-origin-when-cross-origin");
  if (env.NOINDEX === "true") headers.set("x-robots-tag", "noindex");
  return response;
}
