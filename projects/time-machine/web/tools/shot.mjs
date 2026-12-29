#!/usr/bin/env node
/**
 * Pictures of the scene without opening a window, for checking the model against photographs.
 *   node tools/shot.mjs shots.json [--out DIR] [--url http://localhost:5190] [--w 1600] [--h 1000] [--mods people,traffic] [--ticks 22]
 * `--mods` loads only those modules (or none). `--ticks` is how many twentieths of a second the scene runs before each picture.
 * shots.json: [{ "name": "a", "year": 1914, "x": 0, "y": 0, "bearing": 90, "pitch": 0, "fov": 60, "eye": 1.6, "set": { "plate": true } }, ...]
 * `run` is code to run in the page before the picture. Coordinates are metres east and north of the origin; `z` gives an absolute camera height instead of `eye`.
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";

import { chromium } from "playwright-core";

const args = process.argv.slice(2),
  opt = (k, d) => {
    const i = args.indexOf(`--${k}`);
    return i < 0 ? d : args.splice(i, 2)[1];
  };
const out = opt("out", "shots"),
  url = opt("url", "http://localhost:5190"),
  w = Number(opt("w", 1600)),
  h = Number(opt("h", 1000)),
  q = opt("q", "high"),
  mods = opt("mods", null),
  ticks = Number(opt("ticks", 22));
const shots = args[0]?.trim().startsWith("[")
  ? JSON.parse(args[0])
  : JSON.parse(await readFile(args[0], "utf8"));
await mkdir(out, { recursive: true });
const browser = await chromium.launch({
  channel: "chrome",
  headless: true,
  args: [
    "--use-angle=metal",
    "--enable-gpu",
    "--ignore-gpu-blocklist",
    "--disable-gpu-sandbox",
    "--enable-unsafe-swiftshader",
  ],
});
const page = await browser.newPage({ viewport: { width: w, height: h } });
const seen = new Set();
page.on("console", (m) => {
  const t = m.text();
  if (["error", "warning"].includes(m.type()) && !seen.has(t)) {
    seen.add(t);
    console.log(`[${m.type()}]`, t.slice(0, 1500));
  }
});
page.on("pageerror", (e) => console.log("[page error]", e.stack?.slice(0, 1500)));
page.on("response", (r) => {
  if (r.status() >= 400) console.log("[missing]", r.url());
});
await page.goto(
  `${url}/?still&q=${q}&year=${shots[0].year ?? 1914}${mods === null ? "" : `&mods=${mods}`}`,
);
await page.waitForFunction(() => window.tm, null, { timeout: 60000 });
await page.evaluate(() => window.tm.ready);
for (const s of shots) {
  const t = Date.now();
  const data = await page.evaluate(
    async ([s, ticks]) => {
      window.tm.set({ ...(s.year ? { year: s.year } : {}), ...s.set });
      if (s.run) await (0, eval)(s.run);
      await window.tm.shot(s, 4, ticks);
      return document.getElementById("scene").toDataURL("image/jpeg", 0.92);
    },
    [s, ticks],
  );
  await writeFile(`${out}/${s.name}.jpg`, Buffer.from(data.split(",")[1], "base64"));
  const info = await page.evaluate(() => {
    const r = window.tm.engine.renderer.info;
    return {
      calls: r.render.calls,
      tris: r.render.triangles,
      geometries: r.memory.geometries,
      textures: r.memory.textures,
    };
  });
  console.log(`${out}/${s.name}.jpg`, `${Date.now() - t} ms`, JSON.stringify(info));
}
await browser.close();
