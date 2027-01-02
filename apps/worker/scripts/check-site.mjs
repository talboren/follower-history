/*
 * Checks a running site from the outside, as a browser or X would see it:
 *   pnpm --filter ./apps/worker check-site https://example.workers.dev [--data real] [--index]
 * Expects sample data, and a site hidden from search engines, unless told otherwise.
 * Asks for two accounts. With --data real, that can cost two paid reads.
 */
import { parseArgs } from "node:util";
import { PNG } from "pngjs";

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    data: { type: "string", default: "sample" },
    index: { type: "boolean", default: false },
  },
});
const base = positionals[0];
if (!base) {
  console.error("Give the site's address.");
  process.exit(2);
}
const origin = new URL(base).origin;
const isSample = values.data !== "real";
const names = ["talboren", "shaharglazner"];
const chart = `/${names.join(",")}?range=90d&mode=growth`;

let failures = 0;
function check(what, passed, detail = "") {
  if (!passed) failures++;
  console.log(
    `${passed ? "pass" : "FAIL"}  ${what}${passed || detail === "" ? "" : `: ${detail}`}`,
  );
}
const get = (path) => fetch(origin + path, { redirect: "manual" });
const history = async () => (await get(`/api/history?accounts=${names.join(",")}`)).json();

/** Dark pixels in a box. */
function ink(png, left, right, top, bottom) {
  let count = 0;
  for (let y = top; y < bottom; y++) {
    for (let x = left; x < right; x++) if (png.data[(y * png.width + x) * 4] < 200) count++;
  }
  return count;
}

async function image(path) {
  const started = Date.now();
  const response = await get(path);
  const bytes = Buffer.from(await response.arrayBuffer());
  const type = response.headers.get("content-type");
  if (response.status !== 200 || type !== "image/png") {
    return { problem: `${response.status} ${type}`, ms: Date.now() - started };
  }
  return { png: PNG.sync.read(bytes), ms: Date.now() - started };
}

const health = await get("/api/health");
check("the service answers", health.status === 200, `status ${health.status}`);

const first = await history();
const found = (first.accounts ?? []).map(({ account }) => account.username.toLowerCase());
check(
  "both accounts are on one chart",
  names.every((name) => found.includes(name)),
  `${found}`,
);
check(`the data is ${values.data}`, first.fixture === isSample, `fixture is ${first.fixture}`);
const again = await history();
const readings = (answer) =>
  JSON.stringify(answer.accounts?.map(({ account, observations }) => [account.id, observations]));
check("counts are stored, not made up again", readings(first) === readings(again));

const html = await (await get(chart)).text();
const tag = (name) =>
  new RegExp(`(?:name|property)="${name}" content="([^"]*)"`)
    .exec(html)?.[1]
    ?.replaceAll("&amp;", "&");
check(
  "the title names the accounts",
  names.every((name) => tag("og:title")?.includes(`@${name}`)),
);
check("the link shows a large image on X", tag("twitter:card") === "summary_large_image");
const picture = tag("og:image") ?? "";
check(
  "the image is for this chart",
  picture === `${origin}/og/${names.join(",")}.png?range=90d&mode=growth`,
  picture,
);

const { png, problem, ms } = await image(`/og/${names.join(",")}.png?range=90d&mode=growth`);
check(`the image is a PNG (${ms} ms)`, png !== undefined, problem);
if (png) {
  check("it is 1200 by 630", png.width === 1200 && png.height === 630);
  check("it has the accounts' names", ink(png, 118, 270, 55, 95) > 400);
  check("it has the product's name", ink(png, 98, 300, 555, 585) > 400);
  check("it has its date, and says if it is sample data", ink(png, 860, 1144, 528, 585) > 400);
  check("it has axis labels", ink(png, 56, 130, 120, 455) > 150);
}
const home = await (await get("/")).text();
const logo = await image("/social.png");
check(
  "the homepage's image is the name, not a chart",
  home.includes(`property="og:image" content="${origin}/social.png"`) &&
    logo.png?.width === 1200 &&
    logo.png.height === 630,
  logo.problem,
);
const others = await Promise.all(
  ["7d", "30d", "1y"].map((range) => image(`/og/${names.join(",")}.png?range=${range}`)),
);
check(
  `new images draw every time (${others.map((item) => `${item.ms} ms`).join(", ")})`,
  others.every((item) => item.png),
  others.map((item) => item.problem).join(", "),
);

for (const path of [`/embed/${names[0]}.svg`, `/embed/${names[0]}`]) {
  const { status } = await get(path);
  check(`${path} does not exist`, status === 404, `status ${status}`);
}
const recent = await (await get("/api/recent")).json();
check(
  "recent searches come in pages of at most twenty",
  Array.isArray(recent.results) && recent.results.length <= 20,
  JSON.stringify(recent).slice(0, 100),
);
const outsider = await fetch(`${origin}/api/recent`, { method: "POST", body: "{}" });
check(
  "only the site's own page can record a search",
  outsider.status === 403,
  `status ${outsider.status}`,
);
const dev = await get("/api/dev/stats");
check("test controls are off", dev.status === 404, `status ${dev.status}`);

const script = /src="(\/assets\/[^"]+)"/.exec(html)?.[1] ?? "/assets/none";
for (const path of ["/", chart, script, "/favicon.svg", "/api/health", `/og/${names[0]}.png`]) {
  const { headers, status } = await get(path);
  const robots = headers.get("x-robots-tag");
  check(`${path} is served`, status === 200, `status ${status}`);
  check(
    `${path} may ${values.index ? "" : "not "}be indexed`,
    (robots === "noindex") !== values.index,
    `${robots}`,
  );
  check(`${path} cannot be framed`, headers.get("x-frame-options") === "DENY");
}

console.log(failures === 0 ? "\nEverything passed." : `\n${failures} failed.`);
process.exit(failures === 0 ? 0 : 1);
