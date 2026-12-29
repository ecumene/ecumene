import * as THREE from "three";

/** Letters as distance fields, so painted signs stay sharp from across the street and from a hand's breadth. Drawn from fonts the page has loaded. */
const EM = 72,
  PAD = 10,
  CELL = EM + 2 * PAD + 14,
  SIZE = 2048;
export interface Glyph {
  u0: number;
  v0: number;
  u1: number;
  v1: number;
  /** Box and advance in ems, from the pen position on the baseline. */ x: number;
  y: number;
  w: number;
  h: number;
  go: number;
}

export class Glyphs {
  readonly texture: THREE.DataTexture;
  private data = new Uint8Array(SIZE * SIZE);
  private at = 0;
  private known = new Map<string, Glyph>();
  private c = Object.assign(document.createElement("canvas"), { width: CELL * 2, height: CELL });
  private g = this.c.getContext("2d", { willReadFrequently: true })!;
  constructor() {
    this.texture = new THREE.DataTexture(this.data, SIZE, SIZE, THREE.RedFormat);
    this.texture.minFilter = THREE.LinearMipmapLinearFilter;
    this.texture.magFilter = THREE.LinearFilter;
    this.texture.generateMipmaps = true;
    this.texture.anisotropy = 8;
  }

  get(font: string, ch: string): Glyph {
    const key = font + ch,
      hit = this.known.get(key);
    if (hit) return hit;
    const g = this.g;
    g.font = `${font.replace("$", `${EM}px`)}`;
    g.textBaseline = "alphabetic";
    const m = g.measureText(ch),
      go = m.width / EM,
      wide = Math.min(this.c.width, Math.ceil(m.width) + 2 * PAD + 6),
      cols = Math.floor(SIZE / CELL);
    const span = wide > CELL ? 2 : 1;
    if ((this.at % cols) + span > cols) this.at++;
    const cx = (this.at % cols) * CELL,
      cy = Math.floor(this.at / cols) * CELL;
    this.at += span;
    const base = PAD + EM * 0.86;
    g.clearRect(0, 0, this.c.width, CELL);
    g.fillStyle = "#fff";
    g.fillText(ch, PAD, base);
    const w = span * CELL,
      img = g.getImageData(0, 0, w, CELL).data,
      out = distance(img, w, CELL, PAD);
    if (cy + CELL <= SIZE)
      for (let y = 0; y < CELL; y++)
        this.data.set(out.subarray(y * w, (y + 1) * w), (cy + y) * SIZE + cx);
    this.texture.needsUpdate = true;
    // Rows of the array run upward in the texture, so v grows with y down the glyph.
    const k: Glyph = {
      u0: cx / SIZE,
      u1: (cx + w) / SIZE,
      v0: (cy + CELL) / SIZE,
      v1: cy / SIZE,
      x: -PAD / EM,
      y: -(CELL - base) / EM,
      w: w / EM,
      h: CELL / EM,
      go,
    };
    this.known.set(key, k);
    return k;
  }
  /** Width of a line in ems. */
  width(font: string, s: string, gap = 0) {
    let n = 0;
    for (const c of s) n += this.get(font, c).go + gap;
    return n - gap;
  }
}

const INF = 1e20;
function pass(
  f: Float64Array,
  n: number,
  o: number,
  s: number,
  d: Float64Array,
  v: Int32Array,
  z: Float64Array,
  q: Float64Array,
) {
  for (let i = 0; i < n; i++) q[i] = f[o + i * s];
  v[0] = 0;
  z[0] = -INF;
  z[1] = INF;
  let k = 0;
  for (let i = 1; i < n; i++) {
    let x = 0;
    do {
      const r = v[k];
      x = (q[i] - q[r] + i * i - r * r) / (i - r) / 2;
    } while (x <= z[k] && --k > -1);
    k++;
    v[k] = i;
    z[k] = x;
    z[k + 1] = INF;
  }
  for (let i = 0, j = 0; i < n; i++) {
    while (z[j + 1] < i) j++;
    const r = v[j];
    d[i] = q[r] + (i - r) * (i - r);
  }
  for (let i = 0; i < n; i++) f[o + i * s] = d[i];
}
/** Signed distance to the letter's edge: 0.5 on the edge, more inside, reaching 0 and 1 at `reach` pixels. */
function distance(rgba: Uint8ClampedArray, w: number, h: number, reach: number) {
  const n = w * h,
    out = new Float64Array(n),
    inn = new Float64Array(n),
    m = Math.max(w, h),
    d = new Float64Array(m),
    v = new Int32Array(m),
    z = new Float64Array(m + 1),
    q = new Float64Array(m),
    r = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const a = rgba[i * 4 + 3] / 255;
    if (a >= 1) {
      out[i] = 0;
      inn[i] = INF;
    } else if (a <= 0) {
      out[i] = INF;
      inn[i] = 0;
    } else {
      const e = 0.5 - a;
      out[i] = e > 0 ? e * e : 0;
      inn[i] = e < 0 ? e * e : 0;
    }
  }
  for (const f of [out, inn]) {
    for (let x = 0; x < w; x++) pass(f, h, x, w, d, v, z, q);
    for (let y = 0; y < h; y++) pass(f, w, y * w, 1, d, v, z, q);
  }
  for (let i = 0; i < n; i++)
    r[i] = Math.round(
      255 * Math.max(0, Math.min(1, 0.5 - (Math.sqrt(out[i]) - Math.sqrt(inn[i])) / (2 * reach))),
    );
  return r;
}
