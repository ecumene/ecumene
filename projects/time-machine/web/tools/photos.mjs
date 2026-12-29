/**
 * Check the old photographs against the model: stands the camera where each photographer stood and saves the pair.
 *   node tools/photos.mjs OUT [--file photos.json] [ids...]
 * Reads data/plan/photos.json, so a camera can be adjusted and looked at again without rebuilding world.json. The dev server must be running.
 */
import { mkdirSync, readFileSync } from "node:fs";

import { chromium } from "playwright-core";
const args = process.argv.slice(2),
  out = args.shift(),
  k = args.indexOf("--file"),
  file = k < 0 ? "../data/plan/photos.json" : args.splice(k, 2)[1];
mkdirSync(out, { recursive: true });
const all = JSON.parse(readFileSync(file, "utf8")),
  list = args.length ? all.filter((p) => args.includes(p.id)) : all;
const b = await chromium.launch({
    channel: "chrome",
    headless: true,
    args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"],
  }),
  p = await b.newPage({ viewport: { width: 1100, height: 900 } });
p.on("pageerror", (e) => console.log("[page error]", e.message));
await p.goto(`${process.env.BASE ?? "http://localhost:5190/"}?q=medium&year=${list[0].year}`);
await p.waitForFunction(() => window.tm, null, { timeout: 60000 });
await p.evaluate(() => window.tm.ready);
await p.evaluate((v) => {
  const P = window.tm.town.world.photos;
  P.splice(0, P.length, ...v);
}, list);
for (const { id, winter } of list) {
  await p.evaluate(([photo, snow]) => window.tm.set({ photo, winter: !!snow }), [id, winter]);
  await p
    .waitForFunction(
      () => +(document.querySelector(".compare .frame")?.style.opacity ?? 0) === 1,
      null,
      { timeout: 15000 },
    )
    .catch(() => console.log(id, "did not arrive"));
  await p.waitForTimeout(900);
  const f = p.locator(".compare .frame");
  for (const [n, w] of [
    ["photo", 1],
    ["model", 0],
  ]) {
    await p.evaluate((wipe) => window.tm.set({ wipe }), w);
    await p.waitForTimeout(250);
    await f.screenshot({ path: `${out}/${id}.${n}.jpg`, quality: 82 });
  }
}
await b.close();
