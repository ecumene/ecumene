import fs from "node:fs";
// Screenshots of check.html in headless Chrome (needs web/node_modules: three and playwright-core).
// usage: node shoot.mjs out.png "m=people/labourer_1890.glb&d=2" [out2.png "..."] ...   canvas size: &w=1600&h=900
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../.."),
  { chromium } = await import(path.join(root, "web/node_modules/playwright-core/index.mjs"));
const type = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".mjs": "text/javascript",
  ".glb": "model/gltf-binary",
  ".json": "application/json",
};
const srv = http
  .createServer((q, s) => {
    const f = path.join(root, decodeURIComponent(new URL(q.url, "http://x").pathname));
    if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) {
      s.writeHead(404);
      return s.end();
    }
    s.writeHead(200, { "content-type": type[path.extname(f)] || "application/octet-stream" });
    fs.createReadStream(f).pipe(s);
  })
  .listen(0, "127.0.0.1");
await new Promise((r) => srv.on("listening", r));
const b = await chromium.launch({
  executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  headless: true,
  args: ["--use-angle=metal", "--enable-gpu", "--hide-scrollbars"],
});
const a = process.argv.slice(2);
for (let i = 0; i + 1 < a.length; i += 2) {
  const q = new URLSearchParams(a[i + 1]),
    w = +(q.get("w") || 1600),
    h = +(q.get("h") || 900),
    p = await b.newPage({ viewport: { width: w, height: h } });
  p.on("pageerror", (e) => console.log("page error", e.message));
  p.on("console", (m) => {
    if (m.type() === "error") console.log("console", m.text());
  });
  await p.goto(`http://127.0.0.1:${srv.address().port}/scripts/blender/check.html?${a[i + 1]}`);
  await p.waitForFunction(() => document.title.startsWith("ready"), null, { timeout: 60000 });
  await p.screenshot({ path: a[i] });
  console.log(a[i], (await p.title()).slice(6));
  await p.close();
}
await b.close();
srv.close();
