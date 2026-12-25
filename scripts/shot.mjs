// Usage: node scripts/shot.mjs name=path[@WxH][!mobile][#sky] ...   Shoots all pages at once into .shots/
import { chromium } from "playwright";
const base = process.env.BASE ?? "http://localhost:3000";
const browser = await chromium.launch({ channel: "chrome" });
await Promise.all(process.argv.slice(2).map(async (arg) => {
  const [, name, path, size, sky] = arg.match(/^([^=]+)=([^@~]+)(?:@(\d+x\d+))?(?:~(\w+))?$/);
  const [width, height] = (size ?? "1440x900").split("x").map(Number);
  const phone = width < 700;
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: phone ? 2 : 1, isMobile: phone, hasTouch: phone });
  await ctx.addInitScript((s) => { localStorage.setItem("alight:sky", JSON.stringify(s)); }, sky ?? "day");
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.log(name, "ERROR", e.message.slice(0, 300)));
  page.on("console", (m) => { if (m.type() === "error") console.log(name, "console", m.text().slice(0, 300)); });
  await page.goto(base + path, { waitUntil: "load" });
  await page.waitForTimeout(Number(process.env.WAIT ?? 4500));
  await page.screenshot({ path: `.shots/${name}.png` });
  await ctx.close();
}));
await browser.close();
