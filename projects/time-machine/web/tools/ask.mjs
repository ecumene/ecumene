#!/usr/bin/env node
/** Runs one expression in the finished scene and prints the answer: node tools/ask.mjs "tm.town.buildings.rows.length" [--year 1914] [--url http://localhost:5190] [--mods none] */
import { chromium } from "playwright-core";
const args = process.argv.slice(2),
  opt = (k, d) => {
    const i = args.indexOf(`--${k}`);
    return i < 0 ? d : args.splice(i, 2)[1];
  },
  url = opt("url", "http://localhost:5190"),
  year = opt("year", "1914"),
  mods = opt("mods", "none");
const browser = await chromium.launch({
    channel: "chrome",
    headless: true,
    args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist", "--disable-gpu-sandbox"],
  }),
  page = await browser.newPage({ viewport: { width: 900, height: 600 } });
page.on("console", (m) => {
  if (["error", "warning"].includes(m.type())) console.log(`[${m.type()}]`, m.text().slice(0, 600));
});
page.on("pageerror", (e) => console.log("[page error]", e.stack?.slice(0, 800)));
await page.goto(`${url}/?still&q=low&year=${year}&mods=${mods}`);
await page.waitForFunction(() => window.tm, null, { timeout: 60000 });
await page.evaluate(() => window.tm.ready);
console.log(JSON.stringify(await page.evaluate(args[0]), null, 1));
await browser.close();
