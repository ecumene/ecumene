import { readdir, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";

// The internal ASSETS binding doesn't always send Content-Length. A player
// needs the full length even when it only asks for the first two bytes.
export async function writeHeaders(output, rules = []) {
  const headers = [...rules];
  for (const path of await readdir(output, { recursive: true })) {
    if (!path.endsWith(".mp4")) continue;
    if (!/^[\w./-]+$/.test(path)) throw new Error(`Unexpected video path: ${path}`);
    const { size } = await stat(join(output, path));
    headers.push(`/${path}\n  X-Video-Size: ${size}`);
  }
  if (headers.length > 100) throw new Error("Too many static asset header rules");
  await writeFile(join(output, "_headers"), headers.sort().join("\n") + "\n");
}
