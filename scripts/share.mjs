// Draws public/share.png (1200x630) from the real map. Run with the app up: node scripts/share.mjs
import { chromium } from "playwright";
const b = await chromium.launch({ channel: "chrome" }), p = await b.newPage({ viewport: { width: 1200, height: 630 } });
await p.addInitScript(() => localStorage.setItem("alight:sky", '"day"'));
await p.goto((process.env.BASE ?? "http://localhost:3000") + "/sg/toa-payoh?view=loop", { waitUntil: "load" });
await p.waitForSelector('[data-ready="1"]', { state: "attached" });
await p.addStyleTag({ content: `.over,.tabs,.city,.scroll>*:not(:first-child){display:none!important}.sheet-wrap{width:372px!important}.sheet-head{padding:34px 30px 10px!important}.logo{font-size:2.6rem!important;gap:14px!important}.logo svg{width:48px!important;height:48px!important}.scroll{padding:6px 30px!important}.scroll>.row{flex-direction:column;gap:18px!important}.scroll>.row>div{display:none}.scroll>.row>a{scale:1.75;transform-origin:0 0;margin:14px 0 0 22px}.scroll::after{content:"Every station in Singapore, on one living map";position:absolute;left:30px;right:40px;bottom:34px;font:750 1.35rem/1.2 var(--font)}` });
await p.keyboard.press("Tab"); await p.locator('[aria-label="Show the whole network"]').evaluate((e) => e.click());
await p.waitForTimeout(1800);
await p.screenshot({ path: "public/share.png" }); await b.close();
