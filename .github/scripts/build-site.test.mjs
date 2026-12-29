import assert from "node:assert/strict";
import {
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  symlink,
  truncate,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";

import { buildSite } from "./build-site.mjs";

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), "ecumene-site-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const astro = join(root, "apps/mitchellhynes.com/dist");
  const machine = join(root, "projects/time-machine/web/dist");
  const output = join(root, "dist/site");
  const video = join(root, "dist/reviewgpt.mp4");
  for (const [name, contents] of [
    [join(astro, "index.html"), "home"],
    [join(machine, "index.html"), "time machine"],
    [join(astro, "videos/reviewgpt.mp4"), "too large"],
    [video, "optimized"],
  ]) {
    await mkdir(dirname(name), { recursive: true });
    await writeFile(name, contents);
  }
  return { root, astro, machine, output, video };
}

test("assembles both builds, substitutes the optimized video and caches only hashed scripts and styles", async (t) => {
  const { root, astro, machine, output } = await fixture(t);
  await mkdir(join(astro, "_astro"));
  await mkdir(join(machine, "assets"));
  await mkdir(output);
  await writeFile(join(output, "stale.js"), "stale");
  for (const name of ["CNAME", "image.jpg_original", "_astro/page.12345678.css", "_astro/app.js"]) {
    await writeFile(join(astro, name), "astro");
  }
  for (const name of [
    "assets/body.worker-x_YZ1-34.js",
    "assets/style.css",
    "assets/font-aBcDeF12.woff2",
    "model.bin.gz",
  ]) {
    await writeFile(join(machine, name), "machine");
  }
  await buildSite(root, "abc123");
  const read = (path) => readFile(join(output, path), "utf8");
  assert.equal(await read("index.html"), "home");
  assert.equal(await read("time-machine/index.html"), "time machine");
  assert.equal(await read("time-machine/model.bin.gz"), "machine");
  assert.equal(await read("videos/reviewgpt.mp4"), "optimized");
  assert.deepEqual(JSON.parse(await read("deployment.json")), { sha: "abc123" });
  const files = await readdir(output, { recursive: true });
  assert.ok(!files.some((name) => /(_original|CNAME|stale\.js)$/.test(name)));
  const policy = "  Cache-Control: public, max-age=31536000, immutable\n";
  assert.equal(
    await read("_headers"),
    "/_astro/page.12345678.css\n" +
      policy +
      "/time-machine/assets/body.worker-x_YZ1-34.js\n" +
      policy +
      "/videos/reviewgpt.mp4\n  X-Video-Size: 9\n",
  );
});

test("only legacy game entry URLs redirect, with the cleanup script left on each old scope", async (t) => {
  const { root, astro, output } = await fixture(t);
  const prefixes = ["halo", "halo-preview", "combat-lab", "combat-lab-preview"];
  for (const prefix of prefixes) {
    await mkdir(join(astro, prefix));
    await writeFile(join(astro, prefix, "engine.wasm"), "removed");
    await writeFile(join(astro, prefix, "index.html"), "old game");
  }
  await buildSite(root);
  const rules = (await readFile(join(output, "_redirects"), "utf8")).trim().split("\n");
  assert.equal(rules.length, 16);
  const worker = await readFile(new URL("./retired-game-serviceworker.js", import.meta.url));
  for (const prefix of prefixes) {
    for (const suffix of ["", "/", "/index.html", "/halo.html"]) {
      assert.ok(rules.includes(`/${prefix}${suffix} https://opencommunityedition.com/ 301`));
    }
    assert.deepEqual(await readdir(join(output, prefix)), ["coi-serviceworker.js"]);
    assert.deepEqual(await readFile(join(output, prefix, "coi-serviceworker.js")), worker);
  }
});

test("fails closed on missing or oversized inputs, symlinks and conflicting redirect rules", async (t) => {
  const { root, astro, machine, video } = await fixture(t);
  const link = join(machine, "leak.txt");
  await symlink(import.meta.filename, link);
  await assert.rejects(buildSite(root), /Expected a nonempty file/);
  await rm(link);
  const rules = join(astro, "_redirects");
  await writeFile(rules, "/* /");
  await assert.rejects(buildSite(root), /Reserved deployment file/);
  await rm(rules);
  const limit = 25 * 1024 * 1024;
  await truncate(video, limit + 1);
  await assert.rejects(buildSite(root), /exceeds 25 MiB/);
  await truncate(video, 1);
  const model = join(machine, "model.bin.gz");
  await writeFile(model, "model");
  await truncate(model, limit + 1);
  await assert.rejects(buildSite(root), /exceeds 25 MiB/);
  await rm(join(machine, "index.html"));
  await assert.rejects(buildSite(root), /ENOENT/);
});
