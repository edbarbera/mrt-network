// Drives the real app: every check runs in its own page, all at once.
import { chromium } from "playwright";
const base = process.env.BASE ?? "http://localhost:3000";
const browser = await chromium.launch({ channel: "chrome" });
const results = [];
const check = async (name, path, f, size = { width: 1440, height: 900 }, opts = {}) => {
  const ctx = await browser.newContext({ viewport: size, ...opts }), page = await ctx.newPage(), errors = [];
  page.on("pageerror", (e) => errors.push(e.message.slice(0, 160)));
  try {
    await page.goto(base + path, { waitUntil: "load" }); await page.waitForSelector('[data-ready="1"]', { state: "attached", timeout: 15000 }); await page.waitForTimeout(900);
    results.push([name, await f(page), errors.join("; ")]);
  } catch (e) { results.push([name, "FAILED " + e.message.split("\n")[0], errors.join("; ")]); }
  await ctx.close();
};
const h1 = (p) => p.locator("main h1").innerText();
await Promise.all([
  check("tap Bishan on the map", "/sg", async (p) => { await p.mouse.click(879, 342); await p.waitForURL("**/bishan"); await p.waitForTimeout(300); return h1(p); }),
  check("arrow key from Bishan", "/sg/bishan", async (p) => { await p.locator(".map").focus(); await p.keyboard.press("ArrowDown"); await p.waitForURL(/braddell/); return p.url(); }),
  check("search by code, place, Chinese", "/sg", async (p) => {
    const i = p.locator("main input[role=combobox]"), out = [];
    for (const q of ["ns24", "merlion", "滨海湾"]) { await i.fill(q); await p.waitForTimeout(400); out.push(`${q}: ${(await p.locator(".results li").first().innerText()).replace(/\n/g, " ")}`); }
    await i.fill("bugis"); await i.press("Enter"); await p.waitForURL("**/bugis"); return out.join(" | ");
  }),
  check("morph frame rate", "/sg", async (p) => {
    const run = (label) => p.evaluate((l) => new Promise((done) => { const t = []; let last = performance.now(); const end = last + 1100; const f = (n) => { t.push(n - last); last = n; n < end ? requestAnimationFrame(f) : done(t.slice(1)); }; [...document.querySelectorAll(".views button")].find((b) => b.textContent === l).click(); requestAnimationFrame(f); }), label);
    const out = [];
    for (const v of ["Island", "Minutes", "Depth", "Loop"]) { const t = await run(v); t.sort((a, b) => a - b); out.push(`${v} median ${t[t.length >> 1].toFixed(1)}ms worst ${t.at(-1).toFixed(0)}ms`); }
    return out.join(", ");
  }),
  check("minutes view re-centres on tap", "/sg?view=minutes", async (p) => { const a = await p.locator(".caption b").innerText(); await p.locator(".map").focus(); await p.locator("main input[role=combobox]").fill("woodlands"); await p.keyboard.press("Enter"); await p.waitForURL("**/woodlands"); await p.getByText("Redraw the map in minutes").click(); await p.waitForTimeout(1200); return `${a} -> ${await p.locator(".caption b").innerText()}`; }),
  check("ride warns one stop before", "/sg/plan?from=bishan&to=novena", async (p) => {
    await p.getByText("Tell me when to alight").click(); await p.getByText("Doors have closed").click();
    const a = await p.locator("main h2").first().innerText(); await p.locator('button[aria-label="I am at Toa Payoh now"]').click(); await p.waitForTimeout(300);
    const b = await p.locator("main h2").first().innerText(); await p.locator('button[aria-label="I am at Novena now"]').click(); await p.waitForTimeout(300);
    return `${a} -> ${b} -> ${await p.locator("main h2").first().innerText()}`;
  }),
  check("years plays", "/sg/years", async (p) => { await p.getByText("Play from the start").click(); await p.waitForTimeout(3500); const a = `${await h1(p)}: ${await p.locator("main h2").first().innerText()}`; await p.locator("input[type=range]").fill("0"); for (let i = 0; i < 2; i++) await p.keyboard.press("ArrowRight"); const m = await p.locator("input[type=range]").getAttribute("max"); await p.locator("input[type=range]").fill(m); await p.waitForTimeout(1300); await p.screenshot({ path: ".shots/years2040.png" }); return `${a}; end ${await h1(p)}, ${await p.locator("main p").first().innerText()}`; }),
  check("temperature layer", "/sg?view=island", async (p) => { await p.getByText("Show temperatures on the map").click(); await p.waitForTimeout(1500); await p.screenshot({ path: ".shots/heat.png" }); return "shot"; }),
  check("no sideways scroll on phones", "/sg/dhoby-ghaut", async (p) => p.evaluate(() => { const m = document.querySelector("main"); return `main ${m.scrollWidth}/${m.clientWidth}, body ${document.body.scrollWidth}/${innerWidth}`; }), { width: 360, height: 740 }, { isMobile: true, hasTouch: true }),
]);
for (const [n, r, e] of results) console.log(`${n}: ${r}${e ? `  ERRORS ${e}` : ""}`);
await browser.close();
