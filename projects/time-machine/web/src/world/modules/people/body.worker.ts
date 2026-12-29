import { bytes } from "../../../engine/files";
import { build, Glb, type Body, type Piece } from "./body";

type RGB = [number, number, number];
/** Pictures of one part of a figure: colour, bumps, and openness to light with roughness. */
export interface Pictures {
  colour: ImageBitmap;
  bumps: ImageBitmap | null;
  arm: ImageBitmap | null;
}
/** A figure ready to be drawn. `pictures` holds clothes, head and hair; `mean` the average colour of each garment, for changing it. */
export interface Dressed {
  body: Body;
  pictures: (Pictures | null)[];
  mean: Record<string, RGB>;
}
export interface Order {
  url: string;
  pieces?: Piece[];
  size: number;
}

const bitmap = (b: Blob, size: number) =>
  createImageBitmap(b, {
    resizeWidth: size,
    resizeHeight: size,
    resizeQuality: "high",
    colorSpaceConversion: "none",
    premultiplyAlpha: "none",
  });

async function dress({ url, pieces, size }: Order): Promise<Dressed> {
  const g = new Glb(await bytes(url)),
    body = await build(g, pieces),
    pictures: (Pictures | null)[] = [null, null, null];
  for (const m of g.json.materials) {
    const p = m.pbrMetallicRoughness,
      get = (i: number | undefined, px: number) =>
        i === undefined ? null : bitmap(g.picture(i), px),
      colour = await bitmap(g.picture(p.baseColorTexture.index), size);
    pictures[m.name === "head" ? 1 : m.name === "hair" ? 2 : 0] = {
      colour,
      bumps: await get(m.normalTexture?.index, size),
      arm: await get(p.metallicRoughnessTexture?.index, size / 2),
    };
  }
  return { body, pictures, mean: pictures[0] ? means(body, pictures[0].colour) : {} };
}

/** Average colour of each garment, in linear light, from the middle of its triangles. The coarsest figure is given a spot of just that colour for each. */
function means({ levels, pieces }: Body, colour: ImageBitmap) {
  const n = 256,
    c = new OffscreenCanvas(n, n).getContext("2d", { willReadFrequently: true })!;
  c.drawImage(colour, 0, 0, n, n);
  const px = c.getImageData(0, 0, n, n).data,
    l = levels[1],
    spots: Map<number, [r: number, g: number, b: number, w: number, u: number, v: number][]> =
      new Map();
  for (let i = 0; i < l.index.length; i += 3) {
    const [a, b, d] = l.index.subarray(i, i + 3);
    if (l.part[a * 4]) continue;
    const g = l.part[a * 4 + 1],
      uv = l.uv,
      u = (uv[a * 2] + uv[b * 2] + uv[d * 2]) / 3,
      v = (uv[a * 2 + 1] + uv[b * 2 + 1] + uv[d * 2 + 1]) / 3;
    const w =
        Math.abs(
          (uv[b * 2] - uv[a * 2]) * (uv[d * 2 + 1] - uv[a * 2 + 1]) -
            (uv[d * 2] - uv[a * 2]) * (uv[b * 2 + 1] - uv[a * 2 + 1]),
        ) + 1e-9,
      k = (Math.min(n - 1, Math.floor(v * n)) * n + Math.min(n - 1, Math.floor(u * n))) * 4;
    (spots.get(g) ?? spots.set(g, []).get(g)!).push([
      (px[k] / 255) ** 2.2,
      (px[k + 1] / 255) ** 2.2,
      (px[k + 2] / 255) ** 2.2,
      w,
      u,
      v,
    ]);
  }
  const mean = new Map(
      [...spots].map(([g, list]) => {
        const all = list.reduce((s, q) => s + q[3], 0);
        return [g, [0, 1, 2].map((k) => list.reduce((s, q) => s + q[k] * q[3], 0) / all) as RGB];
      }),
    ),
    far = levels[3];
  const like = new Map(
    [...spots].map(([g, list]) => {
      const m = mean.get(g)!,
        off = (q: number[]) =>
          Math.abs(q[0] - m[0]) + Math.abs(q[1] - m[1]) + Math.abs(q[2] - m[2]);
      return [g, list.reduce((a, q) => (off(q) < off(a) ? q : a))];
    }),
  );
  for (let v = 0; v < far.part.length / 4; v++) {
    const s = far.part[v * 4] ? undefined : like.get(far.part[v * 4 + 1]);
    if (s) far.uv.set([s[4], s[5]], v * 2);
  }
  return Object.fromEntries(
    pieces.map(([name], g) => [name, mean.get(g) ?? ([0.1, 0.1, 0.1] as RGB)]),
  );
}

self.onmessage = async ({ data }: MessageEvent<Order>) => {
  try {
    const d = await dress(data),
      { levels, clips } = d.body;
    const move = [
      ...levels.flatMap((l) => Object.values(l).map((a) => (a as Float32Array).buffer)),
      ...Object.values(clips).flatMap((c) => [c.pose.buffer, c.foot.buffer]),
      ...d.pictures.flatMap((p) => (p ? [p.colour, p.bumps, p.arm].filter((b) => b !== null) : [])),
    ];
    (self as unknown as Worker).postMessage(d, move as Transferable[]);
  } catch (e) {
    (self as unknown as Worker).postMessage(String(e));
  }
};
