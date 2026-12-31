/* Page shell and interactions for the mockups. */
const $ = (s, r = document) => r.querySelector(s);
const q = new URLSearchParams(location.search);
if (q.get("theme") === "dark" || (!q.get("theme") && matchMedia("(prefers-color-scheme: dark)").matches)) document.documentElement.classList.add("dark");
const I = {
  star: '<path d="M8 1.8l1.9 3.9 4.3.6-3.1 3 .7 4.3L8 11.6l-3.8 2 .7-4.3-3.1-3 4.3-.6z"/>', theme: '<circle cx="8" cy="8" r="5.7"/><path d="M8 2.3v11.4a5.7 5.7 0 000-11.4z" fill="currentColor"/>',
  x: '<path d="M4.5 4.5l7 7m0-7l-7 7"/>', down: '<path d="M4.5 6.5L8 10l3.5-3.5"/>', link: '<path d="M6.8 9.2a2.5 2.5 0 003.6 0l2.3-2.3a2.5 2.5 0 00-3.6-3.6l-.8.8m.9 2.7a2.5 2.5 0 00-3.6 0L3.3 9.1a2.5 2.5 0 003.6 3.6l.8-.8"/>',
  share: '<path d="M8 10V2.2M5 5l3-3 3 3M3 9v3.8c0 .5.4 1 1 1h8c.6 0 1-.5 1-1V9"/>', img: '<path d="M8 2.5V10M5 7.2l3 3 3-3M2.8 13.2h10.4"/>', out: '<path d="M5 11l6-6M6 5h5v5"/>', table: '<path d="M2.5 3h11v10h-11zM2.5 6.5h11M6.5 6.5V13"/>', cal: '<path d="M2.5 3.5h11v10h-11zM2.5 6.7h11M5.5 2v3m5-3v3"/>',
  warn: '<path d="M8 2.2l6.2 11H1.8zM8 6.5v3m0 1.8v.1"/>', clock: '<circle cx="8" cy="8" r="5.8"/><path d="M8 4.8V8l2.2 1.4"/>', check: '<path d="M3.2 8.4l3.2 3.2 6.4-7"/>', lock: '<path d="M3.5 7.2h9v6h-9zM5.3 7.2V5a2.7 2.7 0 015.4 0v2.2"/>', reset: '<path d="M3 3.2v3.3h3.3M3.3 6.4A5.2 5.2 0 113 9.5"/>',
};
const ic = (n) => `<svg class="i" viewBox="0 0 16 16" aria-hidden="true">${I[n]}</svg>`;
const MARK = '<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><circle cx="2.4" cy="13" r="1.4"/><circle cx="6.6" cy="9.6" r="2"/><circle cx="12" cy="4" r="3"/></svg>';
const MODES = { total: "Total followers", growth: "Net growth", percent: "Percentage growth", daily: "Daily change", aligned: "Aligned at day 0" };
const RANGE = { "7d": 7, "30d": 30, "90d": 90, "1y": 365, all: 0 };

const shell = (inner) => `
<div class="mockbar">Design mockup. All accounts and numbers are sample data.</div>
<header><div class="wrap"><a class="brand" href="home.html">${MARK}Follower History</a>
<div class="tools"><a class="btn quiet" href="https://github.com/talboren/follower-history" aria-label="Star Follower History on GitHub">${ic("star")}<span>Star</span></a><button class="btn quiet icon" id="theme" aria-label="Switch theme">${ic("theme")}</button></div></div></header>
<main><div class="wrap">${inner}</div></main>
<footer class="site"><div class="wrap"><span>Open source under the MIT license. Not affiliated with X Corp.</span><span class="links"><a href="#">Remove an account</a><a href="https://github.com/talboren/follower-history">Source on GitHub</a></span></div></footer>`;
const search = (home, val = "") => `<form class="search" role="search" onsubmit="return false"><label class="sr" for="u">X usernames, separated by commas</label><span class="at" aria-hidden="true">@</span><input id="u" autocomplete="off" autocapitalize="none" spellcheck="false" value="${val}" placeholder="${home ? "username, username" : "Add an account"}"><button class="btn primary">${home ? "Show history" : "Add"}</button></form>`;
const avatar = (a) => `<span class="av" aria-hidden="true">${esc((a.displayName || a.username).replace("Sample ", "")[0])}</span>`;
/* Only for accounts with stored counts. The words show when it is the only chip: mock.css. */
const profile = (u) => `<a class="px" href="https://x.com/${u}" target="_blank" rel="noopener" aria-label="View on X: @${u} (opens in a new tab)" title="View on X"><span>View on X</span>${ic("out")}</a>`;
const chip = (a, sub) => `<li class="chip"><button class="t" aria-pressed="true" data-u="${a.username}" aria-label="${a.displayName}, @${a.username}, shown on chart">${swatch(a.slot)}${avatar(a)}<span class="who"><span class="n">${a.displayName}</span><span class="v">@${a.username}<b>${sub ?? fmtCompact(a.obs.at(-1).followers, 100)}</b></span></span></button>${profile(a.username)}<button class="x" aria-label="Remove @${a.username}">${ic("x")}</button></li>`;
/* Count with its own date, for when last readings differ. Add the year if it is not this year. */
const countOn = (a) => { const d = fmtDate(lastRead(a)); return `${fmtCompact(a.obs.at(-1).followers, 100)} on ${d.replace(` ${new Date(NOW).getUTCFullYear()}`, "")}`; };
const controls = (s) => `<div class="controls"><div class="seg" role="radiogroup" aria-label="Time range">${Object.keys(RANGE).map((r) => `<button role="radio" data-r="${r}" aria-checked="${r === s.range}" ${s.single && r !== "all" ? "disabled" : ""}>${{ "7d": "7D", "30d": "30D", "90d": "90D", "1y": "1Y", all: "All" }[r]}</button>`).join("")}</div><label class="select"><span class="sr">Show</span><select ${s.single ? "disabled" : ""}>${Object.entries(MODES).map(([k, v]) => `<option value="${k}" ${k === s.mode ? "selected" : ""}>${v}</option>`).join("")}</select>${ic("down")}</label><button class="btn outline icon custom" aria-label="Custom dates" ${s.single ? "disabled" : ""}>${ic("cal")}</button><button class="btn quiet reset" hidden>${ic("reset")}Reset zoom</button></div>`;
const actions = `<div class="actions"><button class="btn primary">${ic("link")}Copy link</button><button class="btn outline">Share to X</button><div class="split"><button class="btn save">${ic("img")}Save image</button><button class="btn more" aria-label="Other formats" aria-expanded="false">${ic("down")}</button></div><button class="btn quiet">${ic("table")}View as table</button></div>`;
const KEY = {
  observed: '<span><svg width="22" height="8" aria-hidden="true"><path d="M1 4H21" stroke="currentColor" stroke-width="2"/><circle cx="11" cy="4" r="3" fill="currentColor"/></svg>Observed</span>',
  estimated: '<span><svg width="22" height="8" aria-hidden="true"><path d="M1 4H21" stroke="currentColor" stroke-width="1.5" stroke-dasharray="2 5" stroke-linecap="round"/><circle cx="11" cy="4" r="3" fill="var(--background)" stroke="currentColor" stroke-width="1.5"/></svg>Estimated</span>',
  gap: '<span><svg width="22" height="8" aria-hidden="true"><path d="M1 4H21" stroke="var(--chart-gap)" stroke-dasharray="4 4"/></svg>No data</span>',
  started: '<span><svg width="10" height="8" aria-hidden="true"><path d="M1 7h8L5 0z" fill="currentColor"/></svg>Tracking started</span>',
};

function mountChart(el, s) {
  const st = { hidden: new Set(), mode: "total", range: "all", from: null, to: null, ...s };
  if (s.hidden) st.hidden = new Set(s.hidden);
  const foot = $(".foot");
  let c, W, H, idx = null;
  const bounds = () => { if (st.from) return [st.from, st.to]; const d = RANGE[st.range]; return [d ? NOW - d * DAY : undefined, NOW]; };
  function draw(anim) {
    W = el.clientWidth; H = el.clientHeight; const [from, to] = bounds();
    if (st.hidden.size === st.accounts.length) { el.innerHTML = `<p class="muted" style="position:absolute;inset:0;display:grid;place-content:center;text-align:center">All accounts are hidden. Select one above to show it.</p>`; return (c = null); }
    c = renderChart({ ...st, from, to, width: W, height: H });
    el.innerHTML = svgTag(c.svg + '<g class="hov"></g>', W, H, `role="img" aria-label="Line chart, ${MODES[st.mode].toLowerCase()}. Values are in the table below."`) + '<div class="tip" hidden></div>';
    el.classList.toggle("draw", !!anim); if (anim) el.querySelectorAll(".ln").forEach((p) => p.setAttribute("pathLength", 1)), setTimeout(() => el.classList.remove("draw"), 500);
    if (foot) { const P = c.ser.flatMap((x) => x.pts), many = c.ser.length > 1; const ev = many && c.ser.some((x) => x.a.tracking >= c.x0 && x.a.tracking <= c.x1);
      foot.innerHTML = (c.lone ? "" : KEY.observed + (P.some((p) => p.kind === "estimated") ? KEY.estimated : "") + (c.ser.some((x) => x.pts.some((p, i) => i && !p.join)) ? KEY.gap : "") + (ev && st.mode !== "aligned" ? KEY.started : "")) + (c.cut ? `<span>Axis starts at ${fmtNum(c.lo)}</span>` : "") + `<span>${st.last || "Last reading 30 Dec 2026, 09:00 UTC"}</span>`; }
    const sp = $(".span"); if (sp && !c.lone) sp.textContent = st.mode === "aligned" ? `First ${fmtNum(c.x1 / DAY)} days` : `${fmtDate(c.x0)} to ${fmtDate(c.x1)}`;
    const r = $(".reset"); if (r) r.hidden = !st.from;
  }
  const stops = () => [...new Set(c.ser.flatMap((x) => x.pts.map((p) => p.x)))].sort((a, b) => a - b);
  function show(t) {
    const h = $(".hov", el), tip = $(".tip", el), X = c.X(t); let g = `<path d="M${X} ${c.T}V${H - c.B}" stroke="var(--chart-crosshair)"/>`, rows = [];
    c.ser.forEach((x) => { const near = x.pts.reduce((a, b) => (Math.abs(b.x - t) < Math.abs(a.x - t) ? b : a)); const hit = Math.abs(c.X(near.x) - X) <= 8;
      if (hit) g += mark(x.a.slot, c.X(near.x), c.Y(near.y), 4.5, near.kind === "estimated");
      const v = !hit ? "No data" : st.mode === "percent" ? signed(near.y, near.y.toFixed(1) + "%") : st.mode !== "total" ? signed(near.y, fmtNum(near.y)) : fmtNum(near.y);
      rows.push([hit ? near.y : -1e12, `<li>${swatch(x.a.slot)}<span>@${esc(x.a.username)}</span><b>${v}</b>${hit ? `<small>${near.kind === "estimated" ? "Estimated" : "Observed"}${near.source === "wayback" ? ", web archive" : ""}</small>` : ""}</li>`]); });
    h.innerHTML = g; tip.innerHTML = `<div class="d">${st.mode === "aligned" ? "Day " + fmtNum(t / DAY) : fmtDate(t)}</div><ul>${rows.sort((a, b) => b[0] - a[0]).map((r) => r[1]).join("")}</ul>`; tip.hidden = false;
    const w = tip.offsetWidth; tip.style.left = Math.max(0, Math.min(W - w, X + 14 + w > W ? X - 14 - w : X + 14)) + "px"; tip.style.top = c.T + "px";
  }
  const hide = () => { if (c) { $(".hov", el).innerHTML = ""; $(".tip", el).hidden = true; } };
  const near = (px) => { const v = c.inv(px); return stops().reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a)); };
  let start = null;
  const px = (e) => e.clientX - el.getBoundingClientRect().left;
  el.tabIndex = 0; el.setAttribute("role", "group"); el.setAttribute("aria-label", "Chart. Use left and right arrow keys to read points.");
  el.onpointerdown = (e) => { if (c && !c.lone && e.pointerType === "mouse" && st.mode !== "aligned") start = px(e); };
  el.onpointermove = (e) => { if (!c) return; show(near(px(e))); if (start != null) { const a = Math.min(start, px(e)), b = Math.max(start, px(e)); $(".hov", el).innerHTML += `<rect x="${a}" y="${c.T}" width="${b - a}" height="${H - c.B - c.T}" fill="var(--chart-selection)"/>`; } };
  el.onpointerup = (e) => { if (start == null) return; const a = c.inv(Math.min(start, px(e))), b = c.inv(Math.max(start, px(e))); const big = Math.abs(px(e) - start) > 12; start = null; if (big) { st.from = Math.floor(a / DAY) * DAY; st.to = Math.min(Math.ceil(b / DAY) * DAY - 1, NOW); draw(); syncRange(); } };
  el.onpointerleave = () => { start = null; hide(); };
  el.onblur = () => { idx = null; hide(); };
  el.onkeydown = (e) => { if (!c) return; const S = stops(); if (e.key === "Escape") { idx = null; return hide(); } const m = { ArrowLeft: -1, ArrowRight: 1, PageUp: -10, PageDown: 10, Home: -1e6, End: 1e6 }[e.key]; if (!m) return; e.preventDefault(); idx = Math.max(0, Math.min(S.length - 1, (idx ?? (m > 0 ? -1 : S.length)) + m)); show(S[idx]); };
  const syncRange = () => document.querySelectorAll("[data-r]").forEach((b) => b.setAttribute("aria-checked", !st.from && b.dataset.r === st.range));
  document.querySelectorAll("[data-r]").forEach((b) => (b.onclick = () => { st.range = b.dataset.r; st.from = null; syncRange(); draw(); }));
  const sel = $(".select select"); if (sel) sel.onchange = () => { st.mode = sel.value; draw(); };
  const rs = $(".reset"); if (rs) rs.onclick = () => { st.from = null; syncRange(); draw(); };
  document.querySelectorAll(".chip .t[data-u]").forEach((b) => { const u = b.dataset.u;
    b.onclick = () => { st.hidden.has(u) ? st.hidden.delete(u) : st.hidden.add(u); b.setAttribute("aria-pressed", !st.hidden.has(u)); draw(); };
    const dim = (on) => el.querySelectorAll("[data-series]").forEach((n) => (n.style.opacity = on && n.dataset.series !== u ? "var(--chart-dimmed)" : "")); b.onpointerenter = () => dim(!st.hidden.has(u)); b.onpointerleave = () => dim(false); });
  new ResizeObserver(() => { if (el.clientWidth !== W || el.clientHeight !== H) draw(); }).observe(el);
  draw(true); if (st.tip && c) show(near(c.X(ts(st.tip))));
  return { draw, show, st };
}
function mount(html, s) {
  document.body.innerHTML = shell(html);
  $("#theme").onclick = () => document.documentElement.classList.toggle("dark");
  const p = $(".plot"); if (p && s) window.chart = mountChart(p, s);
}
