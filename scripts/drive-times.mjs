// Checks what the app says at awkward moments, by setting the browser's clock. Each case runs in its own page, all at once.
import { chromium } from "playwright";
const base = process.env.BASE ?? "http://localhost:3000";
const browser = await chromium.launch({ channel: "chrome" });
const out = [];
const desk = { viewport: { width: 1440, height: 900 } }, phone = { viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };
const check = async (name, path, when, f, want, opts = desk) => {
  const ctx = await browser.newContext({ ...opts, serviceWorkers: "block" }), page = await ctx.newPage(), errors = [];
  page.on("pageerror", (e) => errors.push(e.message.slice(0, 160)));
  let got;
  try {
    if (when) await page.clock.install({ time: new Date(`${when}+08:00`) });
    await page.goto(base + path, { waitUntil: "load" });
    await page.waitForSelector('[data-ready="1"]', { state: "attached", timeout: 20000 });
    await page.waitForTimeout(900);
    got = await f(page);
  } catch (e) { got = "FAILED " + e.message.split("\n")[0]; }
  out.push([want.test(String(got)) && !errors.length ? "ok  " : "FAIL", name, String(got).replace(/\s+/g, " ").slice(0, 330), errors.join("; ")]);
  await ctx.close();
};
const trains = (p) => p.locator("section", { has: p.getByText("Last trains tonight") }).first().innerText();
const note = (p) => p.locator("main .note").allInnerTexts().then((x) => x.join(" | "));
const main = (p) => p.locator("main").innerText();
await Promise.all([
  check("airport shows next and last trains", "/sg/changi-airport", "2026-12-29T22:30:00", main, /Next trains[\s\S]*Tanah Merah[\s\S]*(now|\d+ min)[\s\S]*then \d+[\s\S]*Last trains tonight[\s\S]*00:06/),
  check("dhoby ghaut keeps its Stadium row", "/sg/dhoby-ghaut", "2026-12-29T22:30:00", trains, /Stadium[\s\S]*23:56/),
  check("circle line part-way train", "/sg/plan?from=promenade&to=paya-lebar", "2026-12-29T23:35:00", note, /00:14/),
  check("slower way that still runs", "/sg/plan?from=springleaf&to=ang-mo-kio", "2026-12-30T00:10:00", main, /quickest way has finished[\s\S]*00:2\d/),
  check("truly too late", "/sg/plan?from=bishan&to=novena", "2026-12-30T01:30:00", note, /Too late/),
  check("new year's eve, station", "/sg/orchard", "2027-01-01T00:30:00", trains, /run later than this tonight[\s\S]*usually/),
  check("new year's eve, trip", "/sg/plan?from=orchard&to=bishan", "2027-01-01T00:30:00", note, /^(?!.*Too late).*later than usual tonight/),
  check("not open before noon", "/sg/plan?from=bayshore&to=sungei-bedok", "2026-12-26T08:00:00", main, /Sungei Bedok is not open yet[\s\S]*12 noon/),
  check("open after noon", "/sg/plan?from=bayshore&to=sungei-bedok", "2026-12-26T12:05:00", main, /2 stops/),
  check("new station has trains", "/sg/sungei-bedok", "2026-12-28T22:00:00", main, /Woodlands North[\s\S]*Bukit Panjang[\s\S]*23:36/),
  check("sign names the new terminus", "/sg/bugis", "2026-12-28T22:00:00", main, /Sungei Bedok[\s\S]*\d+ min/),
  check("trains stop at Expo until noon", "/sg/bugis", "2026-12-26T09:00:00", main, /Next trains[\s\S]*Expo[\s\S]*\d+ min/),
  check("before dawn it gives the first train", "/sg/bishan", "2026-12-29T04:30:00", main, /Next trains[\s\S]*first 05:\d\d/),
  check("sign names an open terminus", "/sg/plan?from=ubi&to=bedok-north", "2026-12-25T15:00:00", main, /towards Expo/),
  check("bayfront needs a change", "/sg/plan?from=dhoby-ghaut&to=bayfront", "2026-12-25T15:00:00", main, /1 change[\s\S]*staying on the Circle Line/),
  check("first train that way", "/sg/plan?from=upper-changi&to=expo", "2026-12-27T06:10:00", note, /06:4\d/),
  check("search finds stations about to open", "/sg", "2026-12-25T15:00:00", async (p) => { await p.locator("main input[role=combobox]").fill("xilin"); return p.locator(".results").innerText(); }, /Xilin[\s\S]*opens 26 December at 12 noon/),
  check("unopened station offers no trip", "/sg/xilin", "2026-12-25T15:00:00", main, /^(?![\s\S]*(Go here|Last trains))[\s\S]*12 noon/),
  check("swiping results does not pick", "/sg", null, async (p) => {
    await p.locator("main input[role=combobox]").fill("a"); await p.waitForTimeout(500); const li = p.locator(".results li").nth(2), b = await li.boundingBox(), c = await p.context().newCDPSession(p);
    const at = (y) => [{ x: b.x + 60, y }]; await c.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: at(b.y + 20) });
    for (let i = 1; i < 8; i++) await c.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: at(b.y + 20 - i * 12) }).then(() => p.waitForTimeout(30));
    await c.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); await p.waitForTimeout(500);
    const after = new URL(p.url()).pathname, scrolled = await p.evaluate(() => document.querySelector(".results").scrollTop + document.querySelector("main").scrollTop); await p.locator(".results li").nth(3).tap(); await p.waitForTimeout(1500); return `${after} scrolled ${scrolled > 0} then ${new URL(p.url()).pathname}`;
  }, /^\/sg scrolled true then \/sg\/\w/, phone),
  check("leaving a half-typed field restores it", "/sg/plan?from=bishan&to=novena", null, async (p) => { const i = p.locator("main input[role=combobox]").nth(1); await i.fill("Bugis"); await p.locator("main h1").click(); await p.waitForTimeout(300); return i.inputValue(); }, /^Novena$/),
  check("picking changes the field and the trip", "/sg/plan?from=bishan&to=novena", null, async (p) => { const i = p.locator("main input[role=combobox]").nth(1); await i.fill("Bugis"); await i.press("Enter"); await p.waitForTimeout(300); return `${await i.inputValue()} ${p.url()}`; }, /^Bugis .*to=bugis/),
  check("every map setting can be tapped on a phone", "/sg", null, async (p) => {
    await p.getByLabel("Map settings").tap(); return p.evaluate(() => { const bad = [], all = [...document.querySelectorAll(".menu label")]; for (const l of all) { l.scrollIntoView({ block: "nearest" }); const r = l.getBoundingClientRect(); if (!l.contains(document.elementFromPoint(r.x + 12, r.y + r.height / 2))) bad.push(l.textContent); } return `${all.length} settings, blocked: ${bad.join(", ") || "none"}`; });
  }, /blocked: none/, phone),
  check("phones say trains are estimates", "/sg", "2026-12-25T15:00:00", (p) => p.locator(".caption").innerText(), /drawn from the timetable/, phone),
  check("and beside an open station too", "/sg/bishan", "2026-12-25T15:00:00", (p) => p.locator(".caption").innerText(), /drawn from the timetable/, phone),
  check("full timetable is one link away", "/sg/bishan", "2026-12-29T14:10:00", async (p) => { await p.getByRole("link", { name: "Full timetable" }).click(); await p.waitForSelector(".tt"); return `${new URL(p.url()).pathname} ${await main(p)}`; }, /^\/sg\/bishan\/timetable [\s\S]*321 trains towards Jurong East[\s\S]*next train is 14:10[\s\S]*Show earlier trains, from 06:08/),
  check("earlier trains unfold", "/sg/bishan/timetable", "2026-12-29T14:10:00", async (p) => { const n = () => p.locator(".tt button").count(), a = await n(); await p.getByText("Show earlier trains").click(); return `${a < 200} ${await n()}`; }, /^true 321$/),
  check("a minute opens that train's stops", "/sg/tanah-merah/timetable", "2026-12-29T17:40:00", async (p) => { await p.getByRole("button", { name: "Tuas Link" }).click(); await p.getByRole("button", { name: /to Joo Koon/ }).first().click(); return p.locator(".tt-calls").innerText(); }, /to Joo Koon[\s\S]*Bedok[\s\S]*Boon Lay[\s\S]*Pioneer[\s\S]*Joo Koon$/, phone),
  check("another day has no next train", "/sg/bishan/timetable", "2026-12-29T14:10:00", async (p) => { await p.getByRole("button", { name: "Sunday" }).click(); return main(p); }, /^(?![\s\S]*(next train is|earlier trains))[\s\S]*trains towards Jurong East/),
  check("a holiday opens on its own timetable", "/sg/bishan/timetable", "2027-01-01T14:10:00", (p) => p.locator(".picks [aria-pressed=true]").first().innerText(), /^Sunday, holiday$/),
  check("after midnight is still last night", "/sg/bishan/timetable", "2026-12-30T00:05:00", async (p) => `${await p.locator(".picks [aria-pressed=true]").first().innerText()} ${await p.locator(".tt h3").first().innerText()} ${await main(p)}`, /^Weekday[\s\S]*00[\s\S]*next train is 00:/),
  check("when the day is over all of it shows", "/sg/bishan/timetable", "2026-12-30T02:30:00", main, /trains have finished[\s\S]*05[\s\S]*00/),
  check("arrow keys walk the timetable", "/sg/bishan/timetable", "2026-12-29T14:10:00", async (p) => { await p.locator('.tt [tabindex="0"]').focus(); const at = () => p.evaluate(() => document.activeElement.getAttribute("aria-label")), out = [await at()]; for (const k of ["ArrowRight", "ArrowDown", "ArrowUp", "End"]) { await p.keyboard.press(k); out.push(await at()); } return `${out.join(" / ")} stops ${await p.locator('.tt [tabindex="0"]').count()}`; }, /^14:10 to Jurong East, next train \/ 14:15 .*\/ 15:1\d .*\/ 14:1\d .* stops 1$/),
  check("unopened station has no timetable", "/sg/xilin/timetable", "2026-12-25T15:00:00", main, /Not open yet[\s\S]*26 December at 12 noon/),
  check("resize keeps the selected station", "/sg/bishan", null, async (p) => { await p.setViewportSize({ width: 1200, height: 800 }); await p.waitForTimeout(1300); await p.screenshot({ path: ".shots/resized.png" }); return p.url(); }, /bishan/),
  check("minutes reload measures from the station", "/sg/bishan?view=minutes", null, (p) => p.locator(".caption b").innerText(), /Minutes from Bishan/),
  check("tabs stay on screen at the lowest sheet", "/sg", null, async (p) => { const g = await p.locator(".grab").boundingBox(); await p.mouse.move(180, g.y + 12); await p.mouse.down(); await p.mouse.move(180, 700, { steps: 6 }); await p.mouse.up(); await p.waitForTimeout(900); await p.screenshot({ path: ".shots/peek.png" }); return p.evaluate(() => document.querySelector(".sheet-wrap").dataset.snap === "peek" && Math.round(Math.max(...[...document.querySelectorAll(".tabs a")].map((a) => a.getBoundingClientRect().bottom))) <= innerHeight); }, /true/, phone),
  check("one poll however often the tab returns", "/sg", null, async (p) => { let n = 0; await p.route("**/api/live/**", async (r) => { n++; await new Promise((d) => setTimeout(d, 600)); await r.fulfill({ json: {} }).catch(() => {}); }); await p.evaluate(() => { for (let i = 0; i < 5; i++) document.dispatchEvent(new Event("visibilitychange")); }); await p.waitForTimeout(400); return `${n} request`; }, /^1 request/),
  check("missing rain is not called dry", "/sg/plan?from=bishan&to=novena", null, async (p) => { await p.route("**/api/live/**", async (r) => { const j = await (await r.fetch()).json(); for (const s of Object.values(j.weather.data?.stations ?? {})) delete s.rainMm; await r.fulfill({ json: j }); }); await p.reload(); await p.getByText("not being measured").waitFor({ timeout: 9000 }); return main(p); }, /Rain is not being measured/),
  check("map shows keyboard focus", "/sg", null, async (p) => { await p.keyboard.press("Tab"); await p.locator(".map").focus(); await p.screenshot({ path: ".shots/focus.png" }); return p.evaluate(() => getComputedStyle(document.querySelector(".map"), "::after").boxShadow); }, /inset/),
]);
for (const r of out) console.log(...r);
await browser.close();
process.exitCode = out.some((r) => r[0] === "FAIL") ? 1 : 0;
