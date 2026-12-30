/* Reference chart renderer for the mockups. No dependencies.
   It is here to pin down geometry and behaviour, not to be shipped as is. */
const DAY = 864e5;
const NOW = Date.parse("2026-12-30T09:00:00Z"); // fixed, so screenshots are repeatable
const MON = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
const ts = (d) => (typeof d === "number" ? d : Date.parse(d.length > 10 ? d : d + "T09:00:00Z"));
const fmtDate = (t) => { const d = new Date(t); return `${d.getUTCDate()} ${MON[d.getUTCMonth()]} ${d.getUTCFullYear()}`; };
const fmtNum = (n) => Math.round(n).toLocaleString("en-US");
const fmtCompact = (n, step = 0) => {
  const a = Math.abs(n), u = a >= 1e6 ? [1e6, "M"] : a >= 1e4 || (a >= 1e3 && step >= 100) ? [1e3, "K"] : [1, ""];
  const dp = u[0] === 1 ? 0 : Math.max(0, Math.min(2, Math.ceil(-Math.log10((step || a / 10) / u[0]) - 1e-9)));
  return (n / u[0]).toFixed(dp) + u[1];
};
const signed = (n, s) => (n > 0 ? "+" : n < 0 ? "\u2212" : "") + s.replace("-", "");
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

/* Slot n always has the same colour and the same point shape. */
const SHAPES = ["circle", "square", "up", "diamond", "down"];
function mark(slot, x, y, r, hollow, extra = "") {
  const c = `var(--chart-${slot})`, sh = SHAPES[(slot - 1) % 5];
  const paint = hollow
    ? `fill="var(--background)" stroke="${c}" stroke-width="1.5"`
    : `fill="${c}" stroke="var(--background)" stroke-width="1.5" paint-order="stroke"`;
  const p = (d) => `<path d="${d}" ${paint} ${extra}/>`;
  if (sh === "circle") return `<circle cx="${x}" cy="${y}" r="${r}" ${paint} ${extra}/>`;
  if (sh === "square") { const s = r * 0.9; return `<rect x="${x - s}" y="${y - s}" width="${2 * s}" height="${2 * s}" ${paint} ${extra}/>`; }
  const k = r * 1.25;
  if (sh === "up") return p(`M${x} ${y - k}L${x + k} ${y + k * 0.8}H${x - k}Z`);
  if (sh === "down") return p(`M${x} ${y + k}L${x + k} ${y - k * 0.8}H${x - k}Z`);
  return p(`M${x} ${y - k}L${x + k} ${y}L${x} ${y + k}L${x - k} ${y}Z`);
}
const swatch = (slot) => `<svg class="swatch" viewBox="0 0 16 12" width="16" height="12" aria-hidden="true"><path d="M0 6H16" stroke="var(--chart-${slot})" stroke-width="2"/>${mark(slot, 8, 6, 3.4, false)}</svg>`;

const dayOf = (t) => Math.floor(t / DAY); // whole UTC days

/* Values per docs/architecture.md, "Chart and URL rules".
   join is false where one or more whole UTC days have no reading. */
function transform(acc, mode, from, to) {
  const o = acc.obs.filter((p) => p.t >= from && p.t <= to);
  if (!o.length) return [];
  const est = (...a) => (a.some((p) => p.kind === "estimated") ? "estimated" : "observed");
  if (mode === "daily") {
    const last = new Map(); // an observed reading beats a later estimate
    acc.obs.forEach((p) => { const q = last.get(dayOf(p.t)); if (!q || !(q.kind === "observed" && p.kind === "estimated")) last.set(dayOf(p.t), p); });
    const out = [];
    for (const [d, p] of last) { const q = last.get(d - 1); if (q && p.t >= from && p.t <= to) out.push({ ...p, x: d * DAY, y: p.followers - q.followers, kind: est(p, q), join: out.length > 0 && out.at(-1).x === (d - 1) * DAY }); }
    return out;
  }
  const b = o[0];
  if (mode === "percent" && b.followers === 0) return [];
  return o.map((p, i) => ({
    ...p,
    x: mode === "aligned" ? p.t - b.t : p.t,
    y: mode === "total" ? p.followers : mode === "percent" ? (100 * (p.followers - b.followers)) / b.followers : p.followers - b.followers,
    kind: mode === "total" ? p.kind : est(p, b),
    join: i > 0 && dayOf(p.t) - dayOf(o[i - 1].t) <= 1,
  }));
}

function niceTicks(lo, hi, n) {
  const raw = (hi - lo) / n || 1, m = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * m).find((s) => s >= raw && (s >= 1 || hi - lo < 4)) || 10 * m;
  const a = Math.floor(lo / step + 1e-9) * step, b = Math.ceil(hi / step - 1e-9) * step, out = [];
  for (let v = a; v <= b + step / 2; v += step) out.push(+v.toFixed(6));
  return { ticks: out, step };
}
function timeTicks(a, b, n) {
  const days = (b - a) / DAY, out = [];
  if (days > 100) {
    const every = [1, 2, 3, 6, 12, 24].find((k) => days / 30.4 / k <= n) || 48;
    const d = new Date(a); let y = d.getUTCFullYear(), m = Math.ceil((d.getUTCMonth() + 0.01) / every) * every;
    for (;; m += every) { const t = Date.UTC(y, m, 1); if (t > b) break; if (t >= a) { const q = new Date(t); out.push([t, q.getUTCMonth() === 0 ? String(q.getUTCFullYear()) : MON[q.getUTCMonth()]]); } }
    if (out.length && !/\d/.test(out[0][1])) out[0][1] += " " + new Date(out[0][0]).getUTCFullYear();
  } else {
    const every = [1, 2, 7, 14].find((k) => days / k <= n) || 28;
    for (let t = Math.ceil(a / DAY) * DAY; t <= b; t += every * DAY) { const q = new Date(t); out.push([t, `${q.getUTCDate()} ${MON[q.getUTCMonth()]}`]); }
  }
  return out;
}

/* opts: accounts, hidden:Set, mode, from, to, width, height, labels, font, scale, animate */
function renderChart(o) {
  const { width: W, height: H, mode = "total", hidden = new Set(), fs = 12, lw = 2 } = o;
  const vis = o.accounts.filter((a) => !hidden.has(a.username));
  let to = o.to ?? NOW, from = o.from ?? Math.min(...vis.map((a) => a.obs[0].t));
  const ser = vis.map((a) => ({ a, pts: transform(a, mode, from, to) })).filter((s) => s.pts.length);
  const all = ser.flatMap((s) => s.pts);
  const lone = all.length === 1;
  const direct = !lone && (o.labels ?? (W >= 600 && ser.length <= 4));
  const mono = o.mono || "var(--font-mono)", sans = o.sans || "var(--font-sans)";
  const pct = mode === "percent";
  // x domain
  let x0 = from, x1 = to;
  if (mode === "aligned") { x0 = 0; x1 = Math.max(DAY, ...all.map((p) => p.x)); }
  else if (lone || x1 - x0 < 7 * DAY) { x0 = lone ? all[0].x - 2 * DAY : x0 - DAY; x1 = Math.max(x1, x0 + (lone ? 30 : 9) * DAY); }
  // y domain
  let lo = Math.min(...all.map((p) => p.y)), hi = Math.max(...all.map((p) => p.y)), cut = false, yt;
  if (lone || lo === hi) { const pad = Math.max(1, hi * 0.05); yt = { ticks: [hi], step: 0 }; lo = hi - pad; hi = hi + pad * 1.1; if (!lone) yt.ticks = [ (lo + hi) / 2 ]; }
  else {
    if (mode === "total") { if (lo < hi * 0.5) lo = 0; else cut = true; }
    else { lo = Math.min(0, lo); hi = Math.max(0, hi); }
    yt = niceTicks(lo, hi, H < 340 ? 4 : 5); lo = yt.ticks[0]; hi = yt.ticks.at(-1);
  }
  const lab = (v) => pct ? signed(v, `${+v.toFixed(1)}%`) : mode !== "total" ? signed(v, fmtCompact(v, yt.step)) : lone ? fmtNum(v) : fmtCompact(v, yt.step);
  const L = o.left ?? Math.ceil(Math.max(...yt.ticks.map((t) => lab(t).length)) * fs * 0.61 + 12);
  const R = direct ? Math.ceil(Math.max(...ser.map((s) => (s.a.username.length + 1) * fs * 0.6)) + 18) : 10;
  const T = o.top ?? 28, B = fs + 18;
  const X = (v) => +(L + ((v - x0) / (x1 - x0)) * (W - L - R)).toFixed(2), Y = (v) => +(H - B - ((v - lo) / (hi - lo)) * (H - B - T)).toFixed(2);
  let g = `<g font-family="${mono}" font-size="${fs}" fill="var(--chart-label)">`;
  yt.ticks.forEach((t) => {
    const zero = t === 0 && lo < 0;
    if (!(lone)) g += `<path d="M${L} ${Y(t)}H${W - R}" stroke="var(${zero ? "--chart-axis" : "--chart-grid"})"/>`;
    if (!o.noY) g += `<text x="${L - 10}" y="${Y(t) + fs * 0.35}" text-anchor="end">${lab(t)}</text>`;
  });
  g += `<path d="M${L} ${H - B}H${W - R}" stroke="var(--chart-axis)"/>`;
  const n = Math.max(3, Math.floor((W - L - R) / (fs * 6.5)));
  const xt = mode === "aligned" ? niceTicks(0, x1 / DAY, n).ticks.filter((d) => d * DAY <= x1).map((d) => [d * DAY, d ? fmtNum(d) : "Day 0"]) : lone ? [[all[0].x, fmtDate(all[0].x)]] : timeTicks(x0, x1, n);
  let lastEnd = -1e9;
  if (!o.xOff) xt.forEach(([t, s]) => {
    const w = s.length * fs * 0.6; let x = X(t); x = Math.min(x, W - w / 2 - 1); x = Math.max(x, w / 2);
    if (x - w / 2 < lastEnd + 8) return; lastEnd = x + w / 2;
    g += `<path d="M${X(t)} ${H - B}v4" stroke="var(--chart-axis)"/><text x="${x}" y="${H - 4}" text-anchor="middle">${s}</text>`;
  });
  g += "</g>";
  // tracking started
  if (mode !== "aligned" && o.events !== false) {
    const ev = ser.filter((s) => s.a.tracking >= x0 && s.a.tracking <= x1);
    if (ser.length === 1 && ev.length) {
      const x = X(ev[0].a.tracking), txt = `Tracking started ${fmtDate(ev[0].a.tracking)}`, end = x + txt.length * fs * 0.55 + 10 > W;
      g += `<path d="M${x} ${T - 14}V${H - B}" stroke="var(--chart-event)" stroke-dasharray="1 3"/><text x="${x + (end ? -8 : 8)}" y="${T - 6}" ${end ? 'text-anchor="end"' : ""} font-family="${sans}" font-size="${fs}" fill="var(--chart-label)">${txt}</text>`;
    } else ev.forEach((s) => { const x = X(s.a.tracking); g += `<path d="M${x - 4} ${H - B - 1}h8l-4 -7z" fill="var(--chart-${s.a.slot})" stroke="var(--background)"><title>@${esc(s.a.username)}: tracking started ${fmtDate(s.a.tracking)}</title></path>`; });
  }
  // lines, then points
  let lines = "", dots = "";
  ser.forEach((s) => {
    const c = `var(--chart-${s.a.slot})`, P = s.pts;
    const solid = [], dash = [], gaps = []; let run = null, kind = null;
    P.forEach((p, i) => {
      if (!p.join) { run = null; kind = null; if (i && mode !== "daily") gaps.push([`M${X(P[i - 1].x)} ${Y(P[i - 1].y)}L${X(p.x)} ${Y(p.y)}`]); }
      if (i && p.join) {
        const q = P[i - 1], k = p.kind === "estimated" || q.kind === "estimated" ? "e" : "o";
        if (!run || k !== kind) { run = [`M${X(q.x)} ${Y(q.y)}`]; (k === "e" ? dash : solid).push(run); kind = k; }
        run.push(`L${X(p.x)} ${Y(p.y)}`);
      }
    });
    const d = (a) => a.map((r) => r.join("")).join("");
    let l = `<g data-series="${esc(s.a.username)}">`;
    if (gaps.length) l += `<path d="${d(gaps)}" fill="none" stroke="var(--chart-gap)" stroke-width="${lw / 2}" stroke-dasharray="${2 * lw} ${2 * lw}"/>`;
    if (dash.length) l += `<path d="${d(dash)}" fill="none" stroke="${c}" stroke-width="${lw * 0.75}" stroke-dasharray="${lw} ${lw * 2.5}" stroke-linecap="round"/>`;
    if (solid.length) l += `<path class="ln" d="${d(solid)}" fill="none" stroke="${c}" stroke-width="${lw}" stroke-linejoin="round" stroke-linecap="round"/>`;
    lines += l + "</g>";
    let dt = `<g data-series="${esc(s.a.username)}">`;
    P.forEach((p, i) => {
      const last = i === P.length - 1, dl = i ? X(p.x) - X(P[i - 1].x) : 1e9, dr = last ? 1e9 : X(P[i + 1].x) - X(p.x);
      const edge = !p.join || last || !P[i + 1].join; // both ends of every unbroken run
      const est = p.kind === "estimated";
      if (edge || Math.min(dl, dr) >= 16) dt += mark(s.a.slot, X(p.x), Y(p.y), last ? (lone ? 6 : 4.5) * (lw / 2) : (Math.min(dl, dr) < 8 ? 2 : 3) * (lw / 2), est);
    });
    dots += dt + "</g>";
  });
  g += lines + dots;
  if (lone) { const p = all[0], x = X(p.x), y = Y(p.y); g += `<circle cx="${x}" cy="${y}" r="${13 * (lw / 2)}" fill="none" stroke="var(--chart-${ser[0].a.slot})" stroke-opacity=".35"/>`; }
  if (direct) {
    const ls = ser.map((s) => { const p = s.pts.at(-1); return { s, x: X(p.x), y0: Y(p.y), y: Y(p.y) }; }).sort((a, b) => a.y - b.y);
    const gap = fs + 5; for (let k = 0; k < 20; k++) for (let i = 1; i < ls.length; i++) { const d = gap - (ls[i].y - ls[i - 1].y); if (d > 0) { ls[i].y += d / 2; ls[i - 1].y -= d / 2; } }
    ls.forEach((l) => { g += `<text data-series="${esc(l.s.a.username)}" x="${l.x + 10}" y="${l.y + fs * 0.35}" stroke="var(--background)" stroke-width="3" paint-order="stroke" font-family="${sans}" font-weight="500" font-size="${fs}" fill="var(--foreground)">@${esc(l.s.a.username)}</text>`; });
  }
  return { svg: g, ser, X, Y, L, R, T, B, x0, x1, lone, cut, lo, inv: (px) => x0 + ((px - L) / (W - L - R)) * (x1 - x0) };
}
const svgTag = (inner, w, h, attrs = "") => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" ${attrs}>${inner}</svg>`;

/* Sample accounts. Invented names and numbers, labelled as such on every page. */
function daily(from, start, perDay, seed, wobble = 0.8) {
  const out = []; let v = start, s = seed;
  for (let t = ts(from); t <= NOW; t += DAY) { s = (s * 16807) % 2147483647; out.push({ t, followers: Math.round(v), kind: "observed", source: "x-api" }); v += perDay * (1 + wobble * (s / 1073741823.5 - 1)); }
  return out;
}
const pre = (rows, kind, source) => rows.map(([d, f]) => ({ t: ts(d), followers: f, kind, source }));
const SAMPLE = {
  sample_ada: { username: "sample_ada", displayName: "Sample Ada", tracking: ts("2026-08-03"), obs: [
    ...Array.from({ length: 110 }, (_, i) => ({ t: ts("2025-01-10") + i * DAY, followers: Math.round((2100 + i * 13.5) / 100) * 100, kind: "estimated", source: "wayback" })),
    ...pre([["2025-06-09", 4310], ["2025-07-14", 4890], ["2025-08-11", 5420], ["2025-09-15", 6350], ["2025-10-13", 6900], ["2026-05-18", 11050], ["2026-06-15", 11620], ["2026-07-13", 12180]], "observed", "wayback"),
    ...daily("2026-08-03", 12640, 39, 11)] },
  sample_lin: { username: "sample_lin", displayName: "Sample Lin", tracking: ts("2026-06-01"), obs: [
    ...pre([["2025-03-20", 7900], ["2025-04-21", 8020], ["2025-05-19", 8160], ["2025-06-23", 8390], ["2025-07-21", 8480], ["2025-08-25", 8700], ["2025-09-22", 8860], ["2025-10-27", 9080], ["2025-11-24", 9190], ["2025-12-22", 9340], ["2026-01-26", 9510], ["2026-02-23", 9700], ["2026-03-23", 9820], ["2026-04-27", 10010]], "observed", "wayback"),
    ...daily("2026-06-01", 10240, 11, 5)] },
  sample_mo: { username: "sample_mo", displayName: "Sample Mo", tracking: ts("2026-12-30"), obs: pre([["2026-12-30", 1284]], "observed", "x-api") },
};
"rae,kit,ola,ben,ivy,noa,gus,zed".split(",").forEach((n, i) => { SAMPLE["sample_" + n] = { username: "sample_" + n, displayName: "Sample " + n[0].toUpperCase() + n.slice(1), tracking: ts("2026-09-01"), obs: daily("2026-09-01", 2600 + i * 1650 + (i % 3) * 500, [34, 6, 21, -5, 28, 3, 14, 26][i], 17 + i * 7) }; });
/* The same accounts with some last read earlier: { ada: "2026-12-12" } */
const readUntil = (A, ends) => A.map((a) => { const d = ends[a.username.slice(7)]; return d ? { ...a, obs: a.obs.filter((o) => o.t <= ts(d)) } : a; });
const lastRead = (a) => a.obs.at(-1).t;
const datesDiffer = (A) => new Set(A.map((a) => Math.floor(lastRead(a) / DAY))).size > 1;
const pick = (...names) => names.map((n, i) => ({ ...SAMPLE["sample_" + n], slot: i + 1 }));
