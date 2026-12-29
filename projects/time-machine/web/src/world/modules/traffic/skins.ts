import * as THREE from "three";

import { place } from "../../../engine/files";
import { pending } from "../../../engine/materials";
import { sendPicture } from "../../../engine/upload";

/** Surfaces of vehicles (scripts/blender/vehicles/skins.py) or pictures of a herd (herd.py): one square of a sheet for each, `size` metres across. */
interface Sheet {
  cols: number;
  skins: { name: string; size: number; mean: [number, number, number] }[];
}
export interface Skins {
  color: THREE.DataArrayTexture;
  normal: THREE.DataArrayTexture;
  info: THREE.Vector4[];
}

export const MODELS = "models/vehicles/";

/** Cut the sheets into two texture arrays: colour with how soon it wears (or, for a herd, how open it lies or whether there is hair), and slope, roughness and metal. */
export async function loadSkins(name: string, aniso: number): Promise<Skins> {
  const work = (async () => {
    const pictures = Promise.all(
      ["color", "normal", "mask"].map(async (k) =>
        createImageBitmap(await (await fetch(place(`${MODELS}${name}-${k}.webp`))).blob(), {
          colorSpaceConversion: "none",
        }),
      ),
    );
    const sheet = (await (await fetch(`${MODELS}${name}.json`)).json()) as Sheet,
      [colour, slope, mask] = await pictures,
      { cols, skins } = sheet,
      px = colour.width / cols,
      n = skins.length,
      a = new Uint8Array(px * px * 4 * n),
      b = new Uint8Array(px * px * 4 * n);
    const c = new OffscreenCanvas(px, px),
      g = c.getContext("2d", { willReadFrequently: true })!,
      read = (im: ImageBitmap, i: number) => {
        g.drawImage(im, (i % cols) * px, Math.floor(i / cols) * px, px, px, 0, 0, px, px);
        return g.getImageData(0, 0, px, px).data;
      };
    for (let i = 0; i < n; i++) {
      const p = read(colour, i),
        q = read(slope, i),
        m = read(mask, i);
      // Pictures start at the top, textures at the bottom.
      for (let y = 0; y < px; y++)
        for (
          let x = 0, s = (px - 1 - y) * px * 4, t = (i * px * px + y * px) * 4;
          x < px;
          x++, s += 4, t += 4
        ) {
          a[t] = p[s];
          a[t + 1] = p[s + 1];
          a[t + 2] = p[s + 2];
          a[t + 3] = m[s];
          b[t] = q[s];
          b[t + 1] = q[s + 1];
          b[t + 2] = q[s + 2];
          b[t + 3] = m[s + 1];
        }
    }
    const make = (data: Uint8Array, srgb: boolean) => {
      const t = new THREE.DataArrayTexture(data as Uint8Array<ArrayBuffer>, px, px, n);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.minFilter = THREE.LinearMipmapLinearFilter;
      t.magFilter = THREE.LinearFilter;
      t.generateMipmaps = true;
      t.anisotropy = aniso;
      t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      t.needsUpdate = true;
      return sendPicture(t);
    };
    for (const im of [colour, slope, mask]) im.close();
    return {
      color: make(a, true),
      normal: make(b, false),
      info: skins.map((s) => new THREE.Vector4(...s.mean, s.size)),
    };
  })();
  pending.push(work.catch(() => {}));
  return work;
}
