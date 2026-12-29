import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { buildRedirects, redirectRules } from "./build-jestersprivilege-redirects.mjs";

async function directory(t) {
  const path = await mkdtemp(join(tmpdir(), "jester-"));
  t.after(() => rm(path, { recursive: true, force: true }));
  return path;
}

test("packages media and exact 301 rules for legacy Jester pages", async (t) => {
  const output = await directory(t);
  await buildRedirects(output);
  const rules = (await readFile(join(output, "_redirects"), "utf8")).trim().split("\n");
  const destinations = new Map();
  for (const rule of rules) {
    const [from, to, code] = rule.split(" ");
    assert.equal(code, "301");
    assert.equal(new URL(to).origin, "https://mitchellhynes.com");
    assert.ok(!destinations.has(from));
    destinations.set(from, to);
  }
  for (const [from, to] of [
    ["", "/blog"],
    ["/devlog", "/blog"],
    ["/blog", "/blog"],
    ["/about", "/about"],
    ["/blog/using-mdx", "/blog"],
    ["/blog/25-12-14-end-table", "/blog/25-12-14-end-table"],
    ["/devlog/skate-log-10", "/blog/skate-log-10"],
  ]) {
    for (const suffix of from ? ["", "/", "/index.html"] : ["/", "/index.html"]) {
      assert.equal(destinations.get(from + suffix), "https://mitchellhynes.com" + to);
    }
  }
  for (const path of ["/rss.xml", "/sitemap-0.xml", "/sitemap-index.xml"]) {
    assert.equal(destinations.get(path), "https://mitchellhynes.com" + path);
  }
  for (const name of ["og/25-12-14-end-table.png", "skate/skate-log-1.mp4", "jester1.png"]) {
    assert.ok(!destinations.has("/" + name));
    assert.ok((await readFile(join(output, name))).length > 0);
  }
  const files = await readdir(output, { recursive: true });
  assert.ok(!files.some((path) => /(_original|\.html|\.json)$/.test(path)));
});

test("rejects redirect syntax in filenames and malformed metadata", async (t) => {
  const posts = await directory(t);
  const injected = join(posts, "foo\n* https:evil.mdx");
  const filename = join(posts, "post.mdx");
  await writeFile(injected, "---\nkind: blog\n---\n");
  await assert.rejects(redirectRules(posts), /Unexpected post/);
  await rm(injected);
  await writeFile(filename, "---\nkind: blog\ndraft: maybe\n---\n");
  await assert.rejects(redirectRules(posts), /Invalid post metadata/);
});

test("rejects symlinks, control files and stale output", async (t) => {
  const media = await directory(t);
  const output = await directory(t);
  const target = join(media, "_headers");
  await writeFile(target, "/*");
  await assert.rejects(buildRedirects(output, media), /Unexpected Jester asset/);
  await rm(target);
  const link = join(media, "image.jpg");
  await symlink(import.meta.filename, link);
  await assert.rejects(buildRedirects(output, media), /Unexpected Jester asset/);
  await rm(link);
  await writeFile(join(output, "stale.html"), "old site");
  await assert.rejects(buildRedirects(output, media), /empty output/);
});
