import type { Ctx, Layer } from "./layer";

/**
 * Parts of the scene that live on their own: each folder in modules/ has an index.ts whose default export makes a Layer.
 * ?mods=people,traffic in the address loads only those; ?mods=none loads none. One that fails is reported and left out.
 */
export type MakeLayer = (ctx: Ctx) => Layer | Promise<Layer>;
const found = import.meta.glob<{ default: MakeLayer }>("./modules/*/index.ts");

export async function loadModules(ctx: Ctx): Promise<Layer[]> {
  const only = (
      new URLSearchParams(location.search).get("mods") ??
      (import.meta.env.VITE_MODS as string | undefined)
    )?.split(","),
    names = Object.keys(found)
      .map((f) => [f.split("/")[2], f] as const)
      .filter(([n]) => !only || only.includes(n));
  const made = await Promise.all(
    names.map(async ([name, file]) => {
      try {
        const layer = await (await found[file]()).default(ctx);
        layer.group.name = name;
        return layer;
      } catch (e) {
        console.error(`The ${name} module did not load.`, e);
        return null;
      }
    }),
  );
  return made.filter((l) => l !== null);
}
