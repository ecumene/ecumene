#!/usr/bin/env node
/** Time per frame at a few places, with the picture read back so the graphics card has really finished.
 *   node tools/perf.mjs [--url http://localhost:5190] [--mods people] [--year 1914] [--w 1440] [--h 900] [--dpr 1.75] [--q high] [--winter] */
import { chromium } from "playwright-core";
const args = process.argv.slice(2),
  opt = (k, d) => {
    const i = args.indexOf(`--${k}`);
    return i < 0 ? d : args.splice(i, 2)[1];
  };
const o = {
  url: opt("url", "http://localhost:5190"),
  mods: opt("mods", null),
  year: +opt("year", 1914),
  w: +opt("w", 1440),
  h: +opt("h", 900),
  dpr: +opt("dpr", 1.75),
  q: opt("q", "high"),
  winter: args.includes("--winter"),
};
const VIEWS = {
  "New Gower, east": [34, -30, 25],
  "New Gower, west end": [-10, -105, 30],
  "Barter's Hill, up": [36, -14, 300],
  "Water St": [118, -52, 30],
  "over the town": [60, -260, 10, 70],
};
const b = await chromium.launch({
    channel: "chrome",
    headless: true,
    args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"],
  }),
  p = await b.newPage({ viewport: { width: o.w, height: o.h } });
p.on("pageerror", (e) => console.log("[page error]", e.message));
p.on("console", (m) => {
  if (m.type() === "error") console.log("[error]", m.text().slice(0, 300));
});
await p.goto(`${o.url}/?still&q=${o.q}&year=${o.year}${o.mods === null ? "" : `&mods=${o.mods}`}`);
await p.waitForFunction(() => window.tm);
await p.evaluate(() => window.tm.ready);
const rows = await p.evaluate(
  async ([views, o]) => {
    const { tm } = window,
      gl = tm.engine.renderer.getContext(),
      px = new Uint8Array(4),
      out = {};
    tm.set({ winter: o.winter });
    tm.engine.resize(o.w, o.h, o.dpr);
    for (const [name, [x, y, bearing, z]] of Object.entries(views)) {
      await tm.shot({ x, y, bearing, z, pitch: z ? -25 : 2, fov: 62 }, 3, 40);
      let cpu = 0,
        all = 0;
      const n = 40;
      for (let i = 0; i < n; i++) {
        const a = performance.now();
        for (const f of tm.engine.tick) f(1 / 60, i / 60);
        const c = performance.now();
        tm.engine.render(1 / 60);
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
        cpu += c - a;
        all += performance.now() - a;
      }
      const r = tm.engine.renderer.info;
      out[name] = {
        "layers ms": +(cpu / n).toFixed(2),
        "frame ms": +(all / n).toFixed(1),
        calls: r.render.calls,
        "k triangles": Math.round(r.render.triangles / 1000),
        textures: r.memory.textures,
      };
    }
    return out;
  },
  [VIEWS, o],
);
console.table(rows);
await b.close();
