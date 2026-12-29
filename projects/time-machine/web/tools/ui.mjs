#!/usr/bin/env node
/** Pictures of the whole page, interface included: node tools/ui.mjs OUT.png [--w 1440] [--h 900] [--url URL] [--touch] [--do "js to run first"] */
import { chromium } from "playwright-core";
const args = process.argv.slice(2),
  opt = (k, d) => {
    const i = args.indexOf(`--${k}`);
    return i < 0 ? d : args.splice(i, 2)[1];
  };
const w = +opt("w", 1440),
  h = +opt("h", 900),
  url = opt("url", "http://localhost:5190/"),
  js = opt("do", ""),
  wait = +opt("wait", 1200),
  touch = args.includes("--touch");
const browser = await chromium.launch({
  channel: "chrome",
  headless: true,
  args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist", "--disable-gpu-sandbox"],
});
const ctx = await browser.newContext({
    viewport: { width: w, height: h },
    hasTouch: touch,
    isMobile: touch,
    deviceScaleFactor: 1,
  }),
  page = await ctx.newPage();
page.on("console", (m) => {
  if (["error"].includes(m.type())) console.log(`[${m.type()}]`, m.text().slice(0, 600));
});
page.on("pageerror", (e) => console.log("[page error]", e.stack?.slice(0, 900)));
await page.goto(url);
await page.waitForFunction(() => window.tm, null, { timeout: 30000 });
await page.evaluate(() => window.tm.ready);
if (js) console.log(await page.evaluate(js));
await page.waitForTimeout(wait);
await page.screenshot({ path: args[0] });
console.log(
  args[0],
  await page.evaluate(async () => {
    let n = 0;
    const t = performance.now();
    await new Promise((r) => {
      const f = () => (++n < 40 ? requestAnimationFrame(f) : r());
      requestAnimationFrame(f);
    });
    return `${(40000 / (performance.now() - t)).toFixed(0)} frames a second`;
  }),
);
await browser.close();
