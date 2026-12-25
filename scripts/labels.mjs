// Measures how well names sit on the map: real text rectangles against each other, the dots and the tracks.
// Usage: node scripts/labels.mjs [tag]     Writes .shots/labels-<tag>.json and prints one row per case.
//        SHOTS=1 also saves the English pictures. ONLY=island limits the views, LANGS=1 adds Malay and Tamil.
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "playwright";
const base = process.env.BASE ?? "http://localhost:3000", tag = process.argv[2] ?? "now";
mkdirSync(".shots", { recursive: true });

/** Runs in the page. Finds the live engine through React, so the app needs no test hook. */
function install() {
  const el = document.querySelector(".map"), key = Object.keys(el).find((k) => k.startsWith("__reactFiber"));
  let e = null;
  for (let f = el[key]; f && !e; f = f.return) for (let h = f.memoizedState; h && !e; h = h.next) if (h.memoizedState?.current?.cam) e = h.memoizedState.current;
  window.engine = e;
  const at = (id) => { const i = e.l.index.get(id); return [e.to.stations[i * 3], e.to.stations[i * 3 + 1]]; };
  const tick = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  // Where these four stations are in the picture that was reported, in CSS pixels.
  const seen = { "botanic-gardens": [314, 87], "haw-par-villa": [99, 338], "paya-lebar": [801, 117], "marina-south-pier": [612, 408], dover: [79, 156] };
  window.reportedK = () => {
    const ids = Object.keys(seen), i = e.l.index, s = e.l.fixed.island.stations; let a = 0, b = 0;
    for (const p of ids) for (const q of ids) { a += Math.hypot(seen[p][0] - seen[q][0], seen[p][1] - seen[q][1]); b += Math.hypot(s[i.get(p) * 3] - s[i.get(q) * 3], s[i.get(p) * 3 + 1] - s[i.get(q) * 3 + 1]); }
    return a / b;
  };
  window.pose = async ({ view, zoom, lang, sky, tint }) => {
    e.set({ view, lang, sky, origin: "city-hall", trains: false, layer: tint ? { kind: "crowd", color: Object.fromEntries(e.n.stations.map((s) => [s.id, "#8fd0b4"])) } : { kind: "none" } });
    e.morphStart = 0; e.camStart = 0;
    while (e.morph < 1) await tick();
    e.camTo = null; e.rough = false;
    if (zoom === "fit") e.fit(e.to.bounds, 0);
    else {
      const core = ["city-hall", "raffles-place", "dhoby-ghaut", "chinatown", "bugis", "marina-bay"].map(at);
      let x = core.reduce((t, p) => t + p[0], 0) / core.length, y = core.reduce((t, p) => t + p[1], 0) / core.length;
      const k = zoom === "reported" ? reportedK() : e.kFit * zoom;
      if (zoom === "reported" && view === "island") {
        // Same spot of the island in the middle as in the reported picture (1034 x 533).
        const [ax, ay] = at("botanic-gardens"); x = ax + (517 - 314) / k; y = ay + (266 - 87) / k;
      }
      e.cam = { ...e.cam, x, y, k };
    }
    e.labels?.clear?.(); e.labelKey = ""; e.dirty = true;
    const plain = e.layoutLabels, ms = [];
    e.layoutLabels = function () { const t = performance.now(); const r = plain.call(this); ms.push(performance.now() - t); return r; };
    await tick(); await tick();
    e.layoutLabels = plain;
    return Math.max(0, ...ms);
  };
  window.measure = () => {
    const c = document.createElement("canvas").getContext("2d"), size = Math.round(e.labelSize() * 2) / 2;
    c.font = `600 ${size}px ${e.font}`; c.textBaseline = "middle";
    const view = [e.pad.left + 2, 2, e.w - 4, e.h - (e.pad.left ? 2 : e.pad.bottom - 50)];
    const lids = [...document.querySelectorAll(".over .seg")].map((o) => o.getBoundingClientRect()), lw = e.lineWidth(), dots = [], open = [];
    e.n.stations.forEach((s) => {
      if (!e.shown(s.id)) return;
      const p = e.locate(s.id), tint = e.s.layer.color?.[s.id] || e.s.marks?.get(s.id), r = e.dot ? e.dot(s.id) : tint ? Math.max(e.radius(s.id), lw * 0.85) + 2.25 : e.radius(s.id);
      dots.push({ id: s.id, x: p[0], y: p[1], r });
      if (p[0] > view[0] && p[0] < view[2] && p[1] > view[1] && p[1] < view[3] && !lids.some((b) => p[0] > b.left - 5 && p[0] < b.right + 5 && p[1] > b.top - 5 && p[1] < b.bottom + 5)) open.push(s.id);
    });
    const names = [];
    for (const [id, l] of e.labels) {
      const p = e.locate(id), a = (l.angle * Math.PI) / 180, row = l.row ?? size * 1.1;
      const rects = l.lines.map((t, i) => {
        const m = c.measureText(t), w = m.width, x0 = l.align === "left" ? 0 : l.align === "right" ? -w : -w / 2, y = l.lines.length === 2 ? (i - 0.5) * row : 0;
        const top = y - m.actualBoundingBoxAscent, bottom = y + m.actualBoundingBoxDescent;
        const u = x0 + w / 2, v = (top + bottom) / 2;
        return { x: p[0] + l.dx + u * Math.cos(a) - v * Math.sin(a), y: p[1] + l.dy + u * Math.sin(a) + v * Math.cos(a), w: w / 2, h: (bottom - top) / 2, a };
      });
      if (rects.some((r) => r.x > view[0] && r.x < view[2] && r.y > view[1] && r.y < view[3])) names.push({ id, rects, angle: l.angle, lead: !!l.lead });
    }
    const corners = (r, g = 0) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => { const u = i * (r.w + g), v = j * (r.h + g); return [r.x + u * Math.cos(r.a) - v * Math.sin(r.a), r.y + u * Math.sin(r.a) + v * Math.cos(r.a)]; });
    const hit = (p, q, g = 0) => { const A = corners(p, g), B = corners(q); return [p.a, p.a + Math.PI / 2, q.a, q.a + Math.PI / 2].every((t) => { const f = (z) => z[0] * Math.cos(t) + z[1] * Math.sin(t), a = A.map(f), b = B.map(f); return Math.max(...a) > Math.min(...b) && Math.max(...b) > Math.min(...a); }); };
    const local = (r, x, y) => { const dx = x - r.x, dy = y - r.y; return [dx * Math.cos(r.a) + dy * Math.sin(r.a), -dx * Math.sin(r.a) + dy * Math.cos(r.a)]; };
    const away = (r, d) => { const [u, v] = local(r, d.x, d.y); return Math.hypot(Math.max(0, Math.abs(u) - r.w), Math.max(0, Math.abs(v) - r.h)) - d.r; };
    const clip = (r, a, b, g) => {
      const p = local(r, ...a), q = local(r, ...b), d = [q[0] - p[0], q[1] - p[1]], m = [r.w + g, r.h + g]; let t0 = 0, t1 = 1;
      for (const k of [0, 1]) { if (Math.abs(d[k]) < 1e-9) { if (Math.abs(p[k]) > m[k]) return 0; continue; } const s = [(-m[k] - p[k]) / d[k], (m[k] - p[k]) / d[k]].sort((x, y) => x - y); t0 = Math.max(t0, s[0]); t1 = Math.min(t1, s[1]); }
      return t1 > t0 ? (t1 - t0) * Math.hypot(...d) : 0;
    };
    const segs = [];
    e.n.edges.forEach((d, i) => {
      if (d.trackFrom > e.s.date && !e.s.showFuture) return;
      const half = (e.n.line.get(d.line).mode === "lrt" ? lw * 0.62 : lw) / 2; let last;
      for (let q = 0; q < 14; q++) { const j = (i * 14 + q) * 3, p = e.project(e.cur.edges[j], e.cur.edges[j + 1], e.cur.edges[j + 2]); if (last) segs.push([last, p, half]); last = p; }
    });
    const pairs = [], near = [], onDot = [], onTrack = [], unclear = [], out = [];
    names.forEach((n, i) => {
      names.slice(i + 1).forEach((o) => { if (n.rects.some((p) => o.rects.some((q) => hit(p, q)))) pairs.push(`${n.id}+${o.id}`); else if (n.rects.some((p) => o.rects.some((q) => hit(p, q, 2)))) near.push(`${n.id}+${o.id}`); });
      const own = Math.min(...n.rects.map((r) => away(r, dots.find((d) => d.id === n.id))));
      for (const d of dots) { const m = Math.min(...n.rects.map((r) => away(r, d))); if (m < 0) onDot.push(`${n.id}>${d.id}`); else if (d.id !== n.id && !n.lead && m < own) unclear.push(`${n.id}?${d.id}`); }
      let px = 0; for (const [a, b, half] of segs) for (const r of n.rects) px += clip(r, a, b, half);
      if (px > 1) onTrack.push([n.id, Math.round(px)]);
      const at = dots.find((d) => d.id === n.id), home = at.x > view[0] && at.x < view[2] && at.y > view[1] && at.y < view[3];
      if (!home ? n.rects.some((r) => corners(r).some(([x, y]) => x > view[0] && x < view[2] && y > view[1] && y < view[3])) : n.rects.some((r) => corners(r).some(([x, y]) => x < view[0] || x > view[2] || y < view[1] || y > view[3]))) out.push(n.id);
    });
    const have = new Set(names.map((n) => n.id));
    return { k: e.cam.k, size, open: open.length, shown: open.filter((x) => have.has(x)).length, missing: open.filter((x) => !have.has(x)), pairs, near, onDot, onTrack, unclear, out, angled: names.filter((n) => n.angle).length, leads: names.filter((n) => n.lead).length };
  };
}

const browser = await chromium.launch({ channel: "chrome" });
const views = (process.env.ONLY ?? "loop,island,minutes,depth").split(","), rows = [];
const zooms = ["fit", 1.8, "reported", 5, 9];
const jobs = [["1440x900", "en"], ["1440x900", "zh"], ["390x844", "en"], ["390x844", "zh"], ...(process.env.LANGS ? ["ms", "ta"].map((l) => ["1440x900", l]) : [])];
await Promise.all(jobs.map(async ([screen, lang]) => {
  const [width, height] = screen.split("x").map(Number), phone = width < 700;
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: phone ? 2 : 1, isMobile: phone, hasTouch: phone });
  await ctx.addInitScript(() => { localStorage.setItem("alight:sky", '"night"'); });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.log("ERROR", e.message.slice(0, 300)));
  await page.goto(base + "/sg", { waitUntil: "load" });
  await page.waitForSelector('[data-ready="1"]', { state: "attached", timeout: 30000 }); await page.waitForTimeout(1200);
  await page.evaluate(install);
  for (const view of views) for (const zoom of zooms) {
    if (zoom === zooms[0]) { await page.evaluate((v) => [...document.querySelectorAll(".views button")].find((b) => b.textContent.toLowerCase() === v).click(), view); await page.waitForTimeout(1300); }
    const ms = await page.evaluate((o) => pose(o), { view, zoom, lang, sky: "night", tint: zoom === "reported" });
    const m = await page.evaluate(() => measure());
    rows.push({ screen, lang, view, zoom, ms: +ms.toFixed(1), ...m });
    if (process.env.SHOTS && lang === "en") await page.screenshot({ path: `.shots/${tag}-${phone ? "phone-" : ""}${view}-${zoom}.png` });
  }
  await ctx.close();
}));
await browser.close();
const order = (r) => jobs.findIndex(([s, l]) => s === r.screen && l === r.lang) * 100 + views.indexOf(r.view) * 10 + zooms.indexOf(r.zoom);
rows.sort((a, b) => order(a) - order(b));
const line = (r) => [r.screen, r.lang, r.view, r.zoom, r.k.toFixed(1), `${r.shown}/${r.open}`, r.pairs.length, r.near.length, r.onDot.length, r.onTrack.length, r.onTrack.reduce((t, x) => t + x[1], 0), r.unclear.length, r.out.length, r.angled, r.leads, r.ms].map((x) => String(x).padEnd(9)).join("");
console.log(["screen", "lang", "view", "zoom", "k", "named", "nm-nm", "within2", "nm-dot", "nm-track", "track px", "unclear", "cut off", "angled", "leaders", "ms"].map((x) => x.padEnd(9)).join(""));
for (const r of rows) console.log(line(r));
const sum = (f) => rows.reduce((t, r) => t + f(r), 0);
console.log(`TOTAL named ${sum((r) => r.shown)}/${sum((r) => r.open)}  name-name ${sum((r) => r.pairs.length)}  name-dot ${sum((r) => r.onDot.length)}  name-track ${sum((r) => r.onTrack.length)} (${sum((r) => r.onTrack.reduce((t, x) => t + x[1], 0))} px)  unclear ${sum((r) => r.unclear.length)}  cut off ${sum((r) => r.out.length)}  angled ${sum((r) => r.angled)}  slowest layout ${Math.max(...rows.map((r) => r.ms))} ms`);
writeFileSync(`.shots/labels-${tag}.json`, JSON.stringify(rows, null, 1));
