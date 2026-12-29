import { copyFile, cp, lstat, mkdir, rm, writeFile } from "node:fs/promises";
import { basename, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

import { writeHeaders } from "./asset-headers.mjs";

const root = fileURLToPath(new URL("../../", import.meta.url));
const retired = ["halo", "halo-preview", "combat-lab", "combat-lab-preview"];
const worker = new URL("./retired-game-serviceworker.js", import.meta.url);
const video = "videos/reviewgpt.mp4";
const maxSize = 25 * 1024 * 1024;

async function validateFile(path) {
  const info = await lstat(path);
  if (!info.isFile() || !info.size) throw new Error(`Expected a nonempty file: ${path}`);
  if (info.size > maxSize) throw new Error(`Asset exceeds 25 MiB: ${path}`);
}

// One atomic static asset deployment, so the HTML and its hashed bundles change together.
export async function buildSite(directory = root, sha = process.env.GITHUB_SHA || "local") {
  const astro = join(directory, "apps/mitchellhynes.com/dist");
  const machine = join(directory, "projects/time-machine/web/dist");
  const optimized = join(directory, "dist/reviewgpt.mp4");
  const output = join(directory, "dist/site");
  for (const file of [join(astro, "index.html"), join(machine, "index.html"), optimized, worker]) {
    await validateFile(file);
  }

  const headers = [];
  async function copyBuild(source, target) {
    await cp(source, target, {
      recursive: true,
      async filter(from, to) {
        const name = basename(from);
        if (name === "CNAME" || name.endsWith("_original")) return false;
        const path = relative(output, to);
        if (
          source === astro &&
          (path === video ||
            path === "time-machine" ||
            path === "time-machine-preview" ||
            retired.includes(path))
        )
          return false;
        if (["_headers", "_redirects", "_worker.js", "deployment.json"].includes(path)) {
          throw new Error(`Reserved deployment file: ${path}`);
        }
        if ((await lstat(from)).isDirectory()) return true;
        await validateFile(from);
        if (/^(?:_astro\/[\w.-]+\.|time-machine\/assets\/[\w.-]+-)[\w-]{8}\.(js|css)$/.test(path)) {
          headers.push(`/${path}\n  Cache-Control: public, max-age=31536000, immutable`);
        }
        return true;
      },
    });
  }

  await rm(output, { recursive: true, force: true });
  await copyBuild(astro, output);
  await copyBuild(machine, join(output, "time-machine"));
  await mkdir(join(output, "videos"), { recursive: true });
  await copyFile(optimized, join(output, video));

  // Do not redirect game assets. An installed service worker must fetch its cleanup
  // script as JavaScript, and the removed engines and textures must return 404.
  const redirects = [];
  for (const prefix of retired) {
    for (const suffix of ["", "/", "/index.html", "/halo.html"]) {
      redirects.push(`/${prefix}${suffix} https://opencommunityedition.com/ 301`);
    }
    await mkdir(join(output, prefix));
    await copyFile(worker, join(output, prefix, "coi-serviceworker.js"));
  }
  await writeFile(join(output, "_redirects"), redirects.join("\n") + "\n");
  await writeHeaders(output, headers);
  await writeFile(join(output, "deployment.json"), JSON.stringify({ sha }) + "\n");
}

if (process.argv[1] === import.meta.filename) await buildSite();
