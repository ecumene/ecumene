import * as THREE from "three";

import { halves } from "./upload";

/** Mean light of a sky as the ground gets it, from its picture. The sun's disc is held down, because the sun is a lamp of its own. Kept with the picture for the things in the air, see air/light.ts. */
export function mean(data: Float32Array, w: number, h: number): [number, number, number] {
  const sum = [0, 0, 0];
  let all = 0;
  for (let j = 8; j < h / 2; j += 16) {
    const share = Math.sin((1 - (2 * j) / h) * Math.PI);
    for (let i = 0; i < w; i += 16) {
      const k = (j * w + i) * 4;
      for (let q = 0; q < 3; q++) sum[q] += share * Math.min(data[k + q], 12);
      all += share;
    }
  }
  return [sum[0] / all, sum[1] / all, sum[2] / all];
}

/** Plain sky for when no picture is available: a gradient drawn on a small sphere map. */
export function plainSky(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  top = 0x7fa3c4,
  low = 0xdfe6ea,
  ground = 0x57534a,
) {
  const w = 64,
    h = 32,
    data = new Float32Array(w * h * 4),
    a = new THREE.Color(top),
    b = new THREE.Color(low),
    g = new THREE.Color(ground);
  for (let j = 0; j < h; j++) {
    const v = ((j + 0.5) / h) * 2 - 1,
      c = v < 0 ? g.clone() : b.clone().lerp(a, Math.pow(v, 0.5));
    for (let i = 0; i < w; i++) data.set([c.r * 1.25, c.g * 1.25, c.b * 1.25, 1], (j * w + i) * 4);
  }
  const t = new THREE.DataTexture(halves(data), w, h, THREE.RGBAFormat, THREE.HalfFloatType);
  t.mapping = THREE.EquirectangularReflectionMapping;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  t.userData.mean = mean(data, w, h);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromEquirectangular(t).texture;
  scene.background = t;
  pmrem.dispose();
}
