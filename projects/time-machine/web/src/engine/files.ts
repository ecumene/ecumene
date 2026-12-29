/**
 * How the site's own files come. The built site keeps models compressed, because its host compresses only text (tools/publishable.mjs packs them), and phones and weak
 * machines get smaller pictures (scripts/make_light.py).
 */
let light = new Set<string>();

/** Take the smaller copies from here on. */
export async function useLight() {
  const r = await fetch("light/files.json");
  if (r.ok) light = new Set((await r.json()) as string[]);
}

/** Where to fetch a file: the smaller copy when there is one and it is wanted. */
export const place = (file: string) => (light.has(file) ? `light/${file}` : file);

/** The contents of a model. */
export async function bytes(file: string): Promise<ArrayBuffer> {
  const url = place(file) + (import.meta.env.PROD ? ".gz" : ""),
    r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  const raw = await r.arrayBuffer(),
    [a, b] = new Uint8Array(raw, 0, 2);
  // Some hosts unpack such files on the way, so look before unpacking.
  return a === 0x1f && b === 0x8b
    ? new Response(
        new Blob([raw]).stream().pipeThrough(new DecompressionStream("gzip")),
      ).arrayBuffer()
    : raw;
}
