// Dev only: node src/stamps/sheet.html.mjs [motifs|album|big] [comma,separated,ids]
// Renders the stamp art to .shots/*.html and photographs it.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createViteServer } from "vitest/node";
import { chromium } from "playwright";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const [mode = "motifs", only] = process.argv.slice(2);
const vite = await createViteServer({ configFile: false, server: { middlewareMode: true, ws: false }, appType: "custom", logLevel: "error" });
const { Motif, MOTIF_IDS, motif } = await vite.ssrLoadModule("/src/stamps/motifs.tsx");
const { PALETTES, stampArt, isDrawn } = await vite.ssrLoadModule("/src/stamps/assign.ts");
const { Stamp } = await vite.ssrLoadModule("/src/stamps/Stamp.tsx");
const read = async (f) => JSON.parse(await readFile(`src/cities/sg/${f}.json`, "utf8"));
const lines = await read("lines"), stations = await read("stations");
const color = Object.fromEntries(lines.map((l) => [l.id, l.color]));
const props = (s) => ({ id: s.id, name: s.name, codes: s.stops.map((t) => ({ code: t.code, color: color[t.line] })) });
const byId = Object.fromEntries(stations.map((s) => [s.id, s]));
const stamp = (id, o) => renderToStaticMarkup(h(Stamp, { station: props(byId[id]), ...o }));

// checks: no neighbours alike, every ink set suits its motif, nothing unassigned by accident
for (const l of lines) for (const b of l.branches) b.forEach((id, i) => {
  const a = stampArt(id), z = b[i + 1] && stampArt(b[i + 1]);
  if (z && a.motif === z.motif && id !== b[i + 1]) console.warn(`same motif: ${id} / ${b[i + 1]} (${a.motif})`);
});
for (const s of stations) { const a = stampArt(s.id); if (!motif(a.motif).inks.includes(a.inks)) console.warn(`ink off-list: ${s.id} ${a.motif} ${a.inks}`); }
console.log("fallback art:", stations.filter((s) => !isDrawn(s.id)).map((s) => `${s.id}=${stampArt(s.id).motif}`).join(" ") || "none");
const used = new Set(stations.map((s) => stampArt(s.id).motif));
console.log("unused motifs:", MOTIF_IDS.filter((m) => !used.has(m)).join(" ") || "none", "| total", MOTIF_IDS.length);

await mkdir(".shots", { recursive: true });

const head = `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Mona+Sans:wdth,wght@75..125,200..900&display=block">
<style>:root{--font:"Mona Sans",system-ui,sans-serif;--mark:#d3225a}body{margin:0;padding:24px;background:#e9f4f3;font:12px var(--font);color:#12263f}
.g{display:grid;gap:14px}.g svg{display:block}</style>`;
const pages = {};
const pick = only ? only.split(",") : null;
if (mode === "motifs") {
  const ids = MOTIF_IDS.filter((id) => !pick || pick.includes(id) || pick.some((p) => p.includes("-") && inRange(id, p)));
  for (let i = 0; i < ids.length; i += 12)
    pages[`motifs-${i / 12 + 1}`] = `<div class="g" style="grid-template-columns:repeat(6,250px)">` + ids.slice(i, i + 12).map((id) =>
      `<div>${renderToStaticMarkup(h("svg", { viewBox: "0 0 100 120", width: 250 }, h(Motif, { id, inks: PALETTES[motif(id).inks.split(" ")[0]] })))}${id}</div>`).join("") + "</div>";
}
if (mode === "album") {
  const visited = (i) => i % 5 !== 3;
  const day = (i) => new Date(Date.UTC(2026, (i * 5) % 12, 1 + ((i * 11) % 28))).toISOString().slice(0, 10);
  const all = stations.map((s) => s.id).filter((id) => !pick || pick.includes(id));
  pages["stamps-album"] = `<div class="g" style="grid-template-columns:repeat(10,146px);gap:12px">` + all.map((id, i) => stamp(id, { size: 146, ...(visited(i) ? { state: "cancelled", date: day(i) } : { state: "mint" }) })).join("") + "</div>";
}
if (mode === "big") {
  const ids = pick ?? ["dhoby-ghaut", "toa-payoh", "gardens-by-the-bay"];
  pages["stamps-big"] = `<div class="g" style="grid-template-columns:repeat(3,420px);gap:32px">` + ids.map((id, i) => stamp(id, { size: 420, state: i % 3 === 1 ? "mint" : "cancelled", date: "2026-12-24" })).join("") +
    `</div><div class="g" style="grid-template-columns:repeat(16,72px);gap:8px;margin-top:32px">` + stations.slice(0, 32).map((s, i) => stamp(s.id, { size: 72, state: i % 2 ? "cancelled" : "mint", date: "2026-12-24", caption: i < 16 })).join("") + "</div>";
}
function inRange(id, p) { const [a, b] = p.split("-").map(Number); const i = MOTIF_IDS.indexOf(id); return i >= a && i < b; }

const browser = await chromium.launch().catch(() => chromium.launch({ channel: "chrome" }));
const page = await browser.newPage({ viewport: { width: 1640, height: 700 } });
for (const [name, html] of Object.entries(pages)) {
  await writeFile(`.shots/${name}.html`, head + html);
  await page.setContent(head + html, { waitUntil: "networkidle" });
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: `.shots/${name}.png`, fullPage: true });
  console.log(`.shots/${name}.png`);
}
await browser.close();
await vite.close();
