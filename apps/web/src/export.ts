import {
  type ChartModel,
  type ChartState,
  type ChartTheme,
  chartCsv,
  chartSearch,
  renderChartSvg,
  toDateString,
} from "@follower-history/core";
import sans from "@fontsource-variable/geist/files/geist-latin-wght-normal.woff2?url";
import mono from "@fontsource-variable/geist-mono/files/geist-mono-latin-wght-normal.woff2?url";
import { nameList } from "./messages";

/** The size of the social image. */
const WIDTH = 1200;
const HEIGHT = 630;

let fontCss: Promise<string> | undefined;

/** Fonts as data, because an SVG file has to work without the network. */
function loadFontCss(): Promise<string> {
  const face = async (family: string, url: string) => {
    const bytes = new Uint8Array(await (await fetch(url)).arrayBuffer());
    let binary = "";
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return `@font-face{font-family:"${family}";font-weight:100 900;src:url(data:font/woff2;base64,${btoa(binary)}) format("woff2")}`;
  };
  fontCss ??= Promise.all([face("Geist Variable", sans), face("Geist Mono Variable", mono)]).then(
    (faces) => faces.join(""),
    () => {
      // The image still works with the system's fonts. Try again next time.
      fontCss = undefined;
      return "";
    },
  );
  return fontCss;
}

export async function chartImage(model: ChartModel, theme: ChartTheme): Promise<string> {
  return renderChartSvg(model, {
    width: WIDTH,
    height: HEIGHT,
    fontSize: 18,
    frame: true,
    theme,
    credit: location.host,
    css: await loadFontCss(),
  });
}

async function toPng(svg: string): Promise<Blob> {
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = WIDTH;
    canvas.height = HEIGHT;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas is not available");
    // WebKit reports an image as ready before the fonts inside it are. The first
    // drawing makes it load them, the second has them.
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    await new Promise((resolve) => setTimeout(resolve, 100));
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return await new Promise((resolve, reject) =>
      canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("No image"))), "image/png"),
    );
  } finally {
    URL.revokeObjectURL(url);
  }
}

export type Format = "png" | "svg" | "csv";

export async function download(
  format: Format,
  model: ChartModel,
  theme: ChartTheme,
  now: number,
): Promise<void> {
  const blob =
    format === "csv"
      ? new Blob([chartCsv(model)], { type: "text/csv;charset=utf-8" })
      : format === "svg"
        ? new Blob([await chartImage(model, theme)], { type: "image/svg+xml" })
        : await toPng(await chartImage(model, theme));
  const names = model.series.filter((s) => !s.hidden).map((s) => s.account.username);
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `follower-history-${names.slice(0, 3).join("-")}${names.length > 3 ? "-and-more" : ""}-${toDateString(now)}.${format}`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
}

const attribute = (text: string) => text.replace(/&/g, "&amp;");

/** HTML for a README. Usernames are limited to letters, digits and _. */
export function embedCode(
  view: ChartState,
  origin: string,
): { code: string; preview: { light: string; dark: string } } {
  const accounts = view.usernames.join(",");
  const search = chartSearch(view);
  const image = (theme: string) =>
    `${origin}/embed/${accounts}.svg${search}${search ? "&" : "?"}theme=${theme}`;
  const preview = { light: image("light"), dark: image("dark") };
  return {
    preview,
    code: `<a href="${attribute(`${origin}/${accounts}${search}`)}">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="${attribute(preview.dark)}">
    <img alt="Follower history for ${nameList(view.usernames)}" src="${attribute(preview.light)}">
  </picture>
</a>`,
  };
}

/** Opens a draft on X. States no growth, which would need shared dates to be fair. */
export function shareUrl(view: ChartState, url: string): string {
  const text = `Follower history for ${nameList(view.usernames)}`;
  return `https://x.com/intent/post?${new URLSearchParams({ text, url })}`;
}
