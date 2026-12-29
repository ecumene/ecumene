import { readdirSync } from "node:fs";
import { readdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { gzip } from "node:zlib";

const pack = promisify(gzip);

/** The blocks that have a file of histories, so that the page does not ask for others. */
export const histories = () =>
  readdirSync(new URL("../public/data/history", import.meta.url))
    .filter((f) => f.endsWith(".json"))
    .map((f) => f.slice(0, -5));

/**
 * Makes whatever `vite build` writes ready to publish. Models are compressed (src/engine/files.ts unpacks them). Photographs marked `hold` in data/plan/photos.json,
 * whose owners have not said yes, are left out; they still show on the development server.
 */
export function publishable() {
  let out = "";
  return {
    name: "publishable",
    apply: "build",
    configResolved(c) {
      out = path.resolve(c.root, c.build.outDir);
    },
    async closeBundle() {
      const file = path.join(out, "data/world.json"),
        world = JSON.parse(await readFile(file, "utf8")),
        held = world.photos.filter((p) => p.hold);
      world.photos = world.photos.filter((p) => !p.hold);
      await writeFile(file, JSON.stringify(world));
      for (const p of held) await rm(path.join(out, p.image));
      const models = (await readdir(out, { recursive: true })).filter((f) =>
        /\.(bin|glb)$/.test(f),
      );
      let was = 0,
        now = 0;
      await Promise.all(
        models.map(async (f) => {
          const at = path.join(out, f),
            raw = await readFile(at),
            small = await pack(raw, { level: 9 });
          await writeFile(`${at}.gz`, small);
          await rm(at);
          was += raw.length;
          now += small.length;
        }),
      );
      console.log(
        `Ready to publish: ${models.length} models packed, ${(was / 1e6).toFixed(1)} MB to ${(now / 1e6).toFixed(1)} MB; ${held.length} photographs held back.`,
      );
    },
  };
}
