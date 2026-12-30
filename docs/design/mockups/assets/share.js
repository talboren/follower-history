/* Social image and embeds. Same renderer as the page, larger type. */
const names = (A) => A.map((a) => "@" + a.username).join(", ").replace(/, ([^,]*)$/, " and $1");
const resolveVars = (s) => { const cs = getComputedStyle(document.documentElement); return s.replace(/var\((--[\w-]+)\)/g, (_, n) => cs.getPropertyValue(n).trim()); };
const SYS = "ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Helvetica, Arial, sans-serif", SYSMONO = "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";
const markSvg = (x, y, s) => `<g transform="translate(${x} ${y}) scale(${s / 16})" fill="var(--foreground)"><circle cx="2.4" cy="13" r="1.4"/><circle cx="6.6" cy="9.6" r="2"/><circle cx="12" cy="4" r="3"/></g>`;
const T = (x, y, size, s, o = {}) => `<text x="${x}" y="${y}" font-size="${size}" font-family="${o.f}" font-weight="${o.w || 400}" fill="var(--${o.c || "foreground"})" ${o.a ? `text-anchor="${o.a}"` : ""} ${o.ls ? `letter-spacing="${o.ls}"` : ""}>${esc(s)}</text>`;
/* key entries actually used by the drawn chart */
function keySvg(c, x, y, fs, f) {
  const P = c.ser.flatMap((s) => s.pts), it = [["Observed", 0]];
  if (P.some((p) => p.kind === "estimated")) it.push(["Estimated", 1]);
  if (c.ser.some((s) => s.pts.some((p, i) => i && !p.join))) it.push(["No data", 2]);
  const k = fs / 12, w = 22 * k; let g = "";
  it.forEach(([t, n]) => { const m = y - fs * 0.35, col = "var(--muted-foreground)";
    g += n === 2 ? `<path d="M${x} ${m}h${w}" stroke="var(--chart-gap)" stroke-width="${k}" stroke-dasharray="${4 * k}"/>` : `<path d="M${x} ${m}h${w}" stroke="${col}" stroke-width="${(n ? 1.5 : 2) * k}" ${n ? `stroke-dasharray="${2 * k} ${5 * k}" stroke-linecap="round"` : ""}/><circle cx="${x + w / 2}" cy="${m}" r="${3 * k}" fill="${n ? "var(--background)" : col}" stroke="${col}" stroke-width="${n ? 1.5 * k : 0}"/>`;
    g += T(x + w + 6 * k, y, fs, t, { f, c: "muted-foreground" }); x += w + 6 * k + t.length * fs * 0.56 + 16 * k; });
  return g;
}
/* dated: { fs, pitch } adds each account's own last reading under its name */
const keyRow = (A, x0, y0, colW, cols, fs, f, dated) => A.map((a, i) => { const x = x0 + (i % cols) * colW, y = y0 + Math.floor(i / cols) * (dated ? dated.pitch : fs * 1.55), k = fs / 14; return `<path d="M${x} ${y - fs * 0.33}h${20 * k}" stroke="var(--chart-${a.slot})" stroke-width="${2.5 * k}"/>${mark(a.slot, x + 10 * k, y - fs * 0.33, 4.2 * k)}${T(x + 27 * k, y, fs, "@" + a.username, { f, w: 500 })}${dated ? T(x + 27 * k, y + dated.fs * 1.3, dated.fs, `Read ${fmtDate(lastRead(a))}`, { f, c: "muted-foreground" }) : ""}`; }).join("");
const LAST = "Last reading 30 Dec 2026";

/* 1200x630 */
function socialSvg(A, { error } = {}) {
  const f = "var(--font-sans)", p = 56; let g = `<rect width="1200" height="630" fill="var(--background)"/>`;
  const foot = (extra = "") => markSvg(p, 552, 30) + T(p + 42, 577, 26, "Follower History", { f, w: 600, ls: "-0.5" }) + extra;
  const differ = datesDiffer(A);
  const sample = T(1200 - p, 577, 24, differ ? "Sample data" : `Sample data. ${LAST}`, { f, c: "muted-foreground", a: "end" });
  if (error) return svgTag(g + T(p, 300, 56, error[0], { f, w: 500, ls: "-1.4" }) + (error[1] ? T(p, 352, 28, error[1], { f, c: "muted-foreground" }) : "") + foot(), 1200, 630);
  const lone = A.length === 1 && A[0].obs.length === 1;
  if (lone) {
    const c = renderChart({ accounts: A, width: 500, height: 380, fs: 24, lw: 3, events: false, left: 24, noY: true, xOff: true });
    g += keyRow(A, p, 104, 0, 1, 34, f) + T(p - 6, 280, 160, fmtNum(A[0].obs[0].followers), { f, w: 600, ls: "-7" }) + T(p, 346, 30, "First observation \u00b7 no trend yet", { f, w: 500 }) + T(p, 388, 28, "Tracking since 30 Dec 2026", { f, c: "muted-foreground" });
    g += `<g transform="translate(650 90)">${c.svg}</g>`;
    return svgTag(g + foot(T(1200 - p, 577, 24, "Sample data", { f, c: "muted-foreground", a: "end" })), 1200, 630);
  }
  const few = A.length <= 3, cols = few ? A.length : 4, fs = few ? 32 : 22, rows = Math.ceil(A.length / cols);
  const y0 = few && !differ ? 86 : 68, pitch = differ ? 60 : 34;
  g += keyRow(A, p, y0, few ? 362 : 272, cols, fs, f, differ && { fs: few ? 22 : 20, pitch });
  const top = differ ? y0 + (rows - 1) * pitch + (few ? 46 : 40) : few ? 118 : 68 + rows * 34, h = 476 - top + 8;
  const c = renderChart({ accounts: A, width: 1200 - 2 * p, height: h, fs: 22, lw: 4, labels: false, events: false, top: 14 });
  g += `<g transform="translate(${p} ${top})">${c.svg}</g>` + keySvg(c, p, 520, 20, f);
  return svgTag(g + foot(sample), 1200, 630);
}

/* README image, 800x420, system fonts because an <img> SVG cannot load any */
function embedSvg(A) {
  const f = SYS, p = 20, rows = Math.ceil(A.length / 4);
  let g = `<rect x=".5" y=".5" width="799" height="419" rx="8" fill="var(--background)" stroke="var(--border)"/>` + keyRow(A, p, 36, 192, 4, 14, f);
  const lone = A.length === 1 && A[0].obs.length === 1, top = 36 + (rows - 1) * 22 + 8, h = 374 - top;
  const c = renderChart({ accounts: A, width: 760, height: h, mono: SYSMONO, sans: SYS, labels: false, events: lone, top: 22 });
  g += `<g transform="translate(${p} ${top})">${c.svg}</g>`;
  if (lone) g += T(780, 36, 14, `${fmtNum(A[0].obs[0].followers)} followers. First observation \u00b7 no trend yet`, { f, a: "end" });
  g += (lone ? "" : keySvg(c, p, 402, 12, f)) + T(780, 402, 12, `Sample data. ${LAST}. Follower History`, { f, c: "muted-foreground", a: "end" });
  return resolveVars(svgTag(`<title>Follower history for ${names(A)}</title>` + g, 800, 420, `role="img" aria-label="Follower history for ${names(A)}"`));
}
