import { writeFile } from "node:fs/promises";

// Draws the walking and driving lines over the street map, to check them: node tools/paths.mjs OUT.png [year]
import { chromium } from "playwright-core";
const [out, year = "1914"] = process.argv.slice(2),
  b = await chromium.launch({
    channel: "chrome",
    headless: true,
    args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"],
  }),
  p = await b.newPage({ viewport: { width: 640, height: 480 } });
p.on("pageerror", (e) => console.log(e.stack));
await p.goto(`http://localhost:5190/?still&q=low&year=${year}`);
await p.waitForFunction(() => window.tm);
await p.evaluate(() => window.tm.ready);
const r = await p.evaluate(async () => {
  const { town } = window.tm;
  await new Promise((f) => setTimeout(f, 800));
  const P = town.paths(),
    [x0, y0, x1, y1] = town.world.bounds,
    k = 3,
    c = document.createElement("canvas");
  c.width = (x1 - x0) * k;
  c.height = (y1 - y0) * k;
  const g = c.getContext("2d");
  g.fillStyle = "#eee";
  g.fillRect(0, 0, c.width, c.height);
  const X = ([x, y]) => [(x - x0) * k, (y1 - y) * k],
    line = (pts, col, w) => {
      g.strokeStyle = col;
      g.lineWidth = w;
      g.beginPath();
      pts.forEach((q, i) => g[i ? "lineTo" : "moveTo"](...X(q)));
      g.stroke();
    };
  town.buildings.built.forEach((v, i) => {
    if (!town.buildings.stands(i, Number(new URLSearchParams(location.search).get("year")))) return;
    for (const q of v.b.parts) {
      g.fillStyle = "#c9a56a";
      g.beginPath();
      q.poly.forEach((a, j) => g[j ? "lineTo" : "moveTo"](...X(a)));
      g.fill();
    }
  });
  for (const w of P.ways) line(w.pts, w.kind === "walk" ? "#1a7f3c" : "#c22", 2);
  return {
    png: c.toDataURL(),
    n: P.ways.length,
    walk: P.ways.filter((w) => w.kind === "walk").reduce((s, w) => s + w.length, 0),
    drive: P.ways.filter((w) => w.kind === "drive").reduce((s, w) => s + w.length, 0),
    lone: P.ways.filter((w) => !w.next.length && !w.prev.length).length,
  };
});
await writeFile(out, Buffer.from(r.png.split(",")[1], "base64"));
delete r.png;
console.log(r);
await b.close();
