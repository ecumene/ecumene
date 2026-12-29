import { cp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { writeHeaders } from "./asset-headers.mjs";

const root = fileURLToPath(new URL("../../", import.meta.url));
const posts = join(root, "apps/mitchellhynes.com/src/content/posts");
const media = join(root, "apps/jestersprivilege.ca/public");

export async function redirectRules(postsDirectory = posts) {
  const rules = [];
  const redirect = (from, to) => rules.push(`${from} https://mitchellhynes.com${to} 301`);
  const page = (path, destination) => {
    if (path) redirect(path, destination);
    redirect(`${path}/`, destination);
    redirect(`${path}/index.html`, destination);
  };
  for (const path of ["", "/blog", "/devlog"]) page(path, "/blog");
  page("/about", "/about");
  for (const file of ["/rss.xml", "/sitemap-0.xml", "/sitemap-index.xml"]) redirect(file, file);

  const files = await readdir(postsDirectory, { withFileTypes: true });
  if (!files.length) throw new Error("Missing Jester redirect sources");
  for (const file of files.sort((a, b) => a.name.localeCompare(b.name))) {
    // A slug becomes part of the Cloudflare rules file. Allow only literal URL segments.
    const slug = /^([a-z0-9]+(?:-[a-z0-9]+)*)\.mdx$/.exec(file.name)?.[1];
    if (!slug || !file.isFile()) throw new Error(`Unexpected post: ${file.name}`);
    const source = await readFile(join(postsDirectory, file.name), "utf8");
    const metadata = source.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/)?.[1];
    const kind = metadata?.match(/^kind:[ \t]*(["']?)(blog|devlog)\1[ \t]*$/m)?.[2];
    const draft = metadata?.match(/^draft:[ \t]*(.*)$/m)?.[1].trim();
    if (!kind || (draft !== undefined && !["true", "false"].includes(draft))) {
      throw new Error(`Invalid post metadata: ${file.name}`);
    }
    page(`/${kind}/${slug}`, draft === "true" ? "/blog" : `/blog/${slug}`);
  }
  if (rules.length > 2000) throw new Error("Too many Cloudflare static redirect rules");
  return rules;
}

export async function buildRedirects(outputDirectory, mediaDirectory = media) {
  const rules = await redirectRules();
  const assets = await readdir(mediaDirectory, { recursive: true, withFileTypes: true });
  for (const entry of assets) {
    if (entry.isDirectory()) continue;
    if (!entry.isFile() || !/\.(jpg|png|webp|mp4|svg|jpg_original)$/.test(entry.name)) {
      throw new Error(`Unexpected Jester asset: ${entry.name}`);
    }
  }
  await mkdir(outputDirectory, { recursive: true });
  if ((await readdir(outputDirectory)).length)
    throw new Error("Expected an empty output directory");
  await cp(mediaDirectory, outputDirectory, {
    recursive: true,
    filter: (path) => !path.endsWith("_original"),
  });
  await writeHeaders(outputDirectory);
  await writeFile(join(outputDirectory, "_redirects"), rules.join("\n") + "\n");
  return rules;
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const output = join(root, "dist/jester");
  if (process.argv.length !== 3 || resolve(process.argv[2]) !== output) {
    throw new Error("Usage: node .github/scripts/build-jestersprivilege-redirects.mjs dist/jester");
  }
  await rm(output, { recursive: true, force: true });
  const rules = await buildRedirects(output);
  console.log(`Packaged Jester media and ${rules.length} redirects.`);
}
