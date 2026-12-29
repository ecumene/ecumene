import assert from "node:assert/strict";
import { readFile, stat } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";

const [site, jester] = process.argv.slice(2);
if (process.argv.length !== 4) {
  throw new Error("Usage: node .github/scripts/verify-cloudflare.mjs SITE_ORIGIN JESTER_ORIGIN");
}

assert.notEqual(new URL(site).origin, new URL(jester).origin, "Expected two different origins");
const dist = new URL("../../dist/", import.meta.url);
const read = (path) => readFile(new URL(path, dist), "utf8");
const deployment = JSON.parse(await read("site/deployment.json"));
const rules = (await read("jester/_redirects")).trim().split(/\r?\n/);
const checks = new Map();

function check(origin, path, status, verify, method = "GET", headers) {
  const url = new URL(path, origin);
  assert.equal(url.origin, new URL(origin).origin);
  checks.set(`${method} ${url.href}`, async (signal) => {
    const response = await fetch(url, {
      method,
      headers,
      signal,
      redirect: "manual",
      cache: "no-store",
    });
    try {
      assert.equal(response.status, status, `expected ${status}, got ${response.status}`);
      await verify?.(response);
    } finally {
      if (!response.bodyUsed) await response.body?.cancel();
    }
  });
}

const redirect = (destination) => (response) =>
  assert.equal(response.headers.get("location"), destination);
const contentType = (pattern) => (response) =>
  assert.match(response.headers.get("content-type") ?? "", pattern);

check(site, "/deployment.json", 200, async (response) => {
  assert.deepEqual(await response.json(), deployment);
});

for (const path of ["/", "/about/", "/blog/", "/games/"]) {
  check(site, path, 200, contentType(/^text\/html\b/i), "HEAD");
}
for (const path of ["/rss.xml", "/sitemap-index.xml"]) {
  check(site, path, 200, contentType(/xml/i), "HEAD");
}
check(site, "/videos/reviewgpt.mp4", 200, contentType(/^video\/mp4\b/i), "HEAD");
for (const [origin, directory, path] of [
  [site, "site", "/videos/reviewgpt.mp4"],
  [jester, "jester", "/skate/skate-log-1.mp4"],
]) {
  const { size } = await stat(new URL(directory + path, dist));
  check(
    origin,
    path,
    206,
    async (response) => {
      contentType(/^video\/mp4\b/i)(response);
      assert.equal(response.headers.get("content-range"), `bytes 0-1/${size}`);
      assert.equal((await response.arrayBuffer()).byteLength, 2);
    },
    "GET",
    { Range: "bytes=0-1" },
  );
}
check(site, "/nonexistent-cloudflare-smoke-test", 404);
const cleanup = await read("site/halo/coi-serviceworker.js");
for (const prefix of ["halo", "halo-preview", "combat-lab", "combat-lab-preview"]) {
  for (const suffix of ["", "/", "/index.html", "/halo.html"]) {
    check(site, `/${prefix}${suffix}`, 301, redirect("https://opencommunityedition.com/"));
  }
  check(site, `/${prefix}/coi-serviceworker.js`, 200, async (response) => {
    contentType(/^(?:text|application)\/javascript\b/i)(response);
    assert.equal(await response.text(), cleanup, "Incorrect cleanup script");
  });
  check(site, `/${prefix}/engine.wasm`, 404, undefined, "HEAD");
}

const root = "/time-machine/";
const index = await read("site/time-machine/index.html");
const script = index.match(/<script\b[^>]*\bsrc="([^"]+\.js)"/)?.[1];
assert.ok(script, "Missing Time Machine script");
check(site, root, 200, async (response) => {
  const html = await response.text();
  assert.ok(html.includes(`src="${script}"`), "Time Machine links to a different bundle");
});
check(site, new URL(script, new URL(root, site)), 200, contentType(/javascript/i), "HEAD");
check(site, root + "data/world.json", 200, contentType(/^application\/json\b/i), "HEAD");
check(site, root + "models/vehicles/catamaran.glb.gz", 200, async (response) => {
  // The game decompresses its models itself. HTTP-level decompression must leave gzip bytes.
  const bytes = new Uint8Array(await response.arrayBuffer());
  assert.ok(bytes[0] === 0x1f && bytes[1] === 0x8b, "Model lost its gzip envelope");
});

for (const rule of rules) {
  const [path, destination, status] = rule.split(/\s+/);
  assert.equal(status, "301");
  check(jester, path, 301, redirect(destination));
}
for (const path of ["/jester1.png", "/og/25-11-25-ideaspace.png"]) {
  check(jester, path, 200, contentType(/^image\/png\b/i), "HEAD");
}
check(jester, "/nonexistent-cloudflare-smoke-test", 404);

// Retry only failed checks while an edge propagates the deployment. Bound both concurrency and time.
const total = checks.size;
const deadline = Date.now() + 115_000;
const errors = new Map();
while (checks.size && Date.now() < deadline) {
  const pending = [...checks];
  while (pending.length && Date.now() < deadline) {
    const signal = AbortSignal.timeout(Math.max(1, Math.min(10_000, deadline - Date.now())));
    await Promise.all(
      pending.splice(0, 8).map(async ([url, run]) => {
        try {
          await run(signal);
          checks.delete(url);
          errors.delete(url);
        } catch (error) {
          errors.set(url, error.message);
        }
      }),
    );
  }
  if (checks.size) {
    console.warn(`${checks.size} checks pending. ${[...errors][0]?.join(": ")}`);
    await delay(Math.min(5000, Math.max(0, deadline - Date.now())));
  }
}
if (checks.size) {
  for (const url of checks.keys()) console.error(url, errors.get(url) ?? "Timed out");
  process.exitCode = 1;
} else {
  console.log(`Verified ${total} Cloudflare checks across ${site} and ${jester}.`);
}
