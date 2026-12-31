/* The 7-day graph in a "Recent searches" row. Reference for design.md, "Recent searches".
   days: 8 counts, oldest first, today last: each UTC day's last observed count, or null. */
const TREND_MIN = 10; // followers
function trend(days, W, H) {
  const pad = 3, at = days.map((v, i) => [i, v]).filter(([, v]) => v !== null), v = at.map((p) => p[1]);
  const hi = Math.max(...v), lo = Math.min(...v), span = Math.max(hi - lo, v.at(-1) * 0.01, TREND_MIN);
  const X = (i) => pad + (i * (W - 2 * pad)) / 7, Y = (n) => H / 2 - ((n - (hi + lo) / 2) / span) * (H - 2 * pad);
  const P = ([i, n]) => `${X(i).toFixed(1)} ${Y(n).toFixed(1)}`;
  let line = "", gap = "", dots = "";
  at.forEach((p, k) => {
    const before = at[k - 1], after = at[k + 1];
    if (before) { if (p[0] - before[0] === 1) line += `M${P(before)}L${P(p)}`; else gap += `M${P(before)}L${P(p)}`; }
    // A day with gaps on both sides has no line of its own.
    if (after && !(before && p[0] - before[0] === 1) && after[0] - p[0] > 1) dots += `<circle cx="${X(p[0])}" cy="${Y(p[1])}" r="1" fill="var(--chart-1)"/>`;
  });
  return `<svg class="trend" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true">${gap ? `<path d="${gap}" fill="none" stroke="var(--chart-gap)" stroke-dasharray="2 2"/>` : ""}<path d="${line}" fill="none" stroke="var(--chart-1)" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>${dots}<circle cx="${X(at.at(-1)[0])}" cy="${Y(v.at(-1))}" r="2.25" fill="var(--chart-1)"/></svg>`;
}
function recentRow([name, user, days]) {
  const at = (days || []).map((v, i) => [i, v]).filter(([, v]) => v !== null), last = at.at(-1), first = at[0];
  const diff = at.length > 1 ? last[1] - first[1] : null, c = (n) => fmtCompact(n, 100).replace(/^(\d)\.(\d+)K$/, () => fmtNum(n));
  const since = first && fmtDate(NOW - (7 - first[0]) * DAY).replace(/ \d{4}$/, "");
  const said = diff === null ? "" : `, ${diff ? `${diff > 0 ? "up" : "down"} ${c(Math.abs(diff))}` : "no change"} since ${since}`;
  return `<li><a href="chart.html"><span class="av" aria-hidden="true">${esc(name.replace("Sample ", "")[0])}</span><span class="r-who"><bdi class="r-name">${esc(name)}</bdi> <span class="r-handle">@${user}</span></span> <span class="r-trend">${last ? trend(days, 96, 20) + trend(days, 48, 24) : ""}</span><span class="r-change" aria-hidden="true">${diff === null ? "" : signed(diff, c(Math.abs(diff)))}</span><span class="r-count">${last ? `${c(last[1])}<span class="sr"> followers${said}</span>` : ""}</span></a></li>`;
}
/* One line: the examples that fit whole, in order. The others are not there at all. */
function fitTry(row) {
  const links = [...row.querySelectorAll("a")];
  const fit = () => {
    links.forEach((a) => (a.hidden = false));
    const right = row.getBoundingClientRect().left + row.clientWidth; row.style.justifyContent = "flex-start";
    const cut = links.findIndex((a, i) => i > 0 && a.getBoundingClientRect().right > right);
    if (cut > 0) links.slice(cut).forEach((a) => (a.hidden = true));
    row.style.justifyContent = "";
  };
  fit(); document.fonts.ready.then(fit); new ResizeObserver(fit).observe(row);
}
