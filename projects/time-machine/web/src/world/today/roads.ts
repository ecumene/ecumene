import * as THREE from "three";

import type { City } from "../../data/today";
import { sendPicture } from "../../engine/upload";

const blank = () => {
  const t = new THREE.DataTexture(new Uint8Array(1), 1, 1, THREE.RedFormat);
  t.needsUpdate = true;
  return t;
};
/** Far from everything, so that nothing is taken from a picture that is not drawn yet. */
const NOWHERE = [1e6, 1e6, 1, 1] as const;

/**
 * What the ground of the detailed square and the hills round it have to know about today's map: whether it is shown, two pictures of its roads, and the sheet of plan that is laid
 * round a place nobody has looked up (x, y, radius, how much of it shows).
 */
export const MAP = {
  uToday: { value: 0 },
  uRoads: { value: blank() },
  uRoadsBox: { value: new THREE.Vector4(...NOWHERE) },
  uNear: { value: blank() },
  uNearBox: { value: new THREE.Vector4(...NOWHERE) },
  uSheet: { value: new THREE.Vector4(0, 0, 1, 0) },
};

/** Steps of the two pictures in a metre: the wide one tells 16 m on both sides of an edge, the near one 4 m. */
const WIDE = 8,
  FINE = 32;

export const MAP_PARS = /* glsl */ `
uniform sampler2D uRoads, uNear; uniform vec4 uRoadsBox, uNearBox, uSheet; uniform float uToday;
/** Metres in from the edge of the nearest road of today's map, negative beside it. */
float roadEdge( vec2 p ) {
	vec2 q = ( p - uNearBox.xy ) * uNearBox.zw, e = min( q, 1.0 - q ); float wide = ( texture2D( uRoads, ( p - uRoadsBox.xy ) * uRoadsBox.zw ).r * 255.0 - 128.0 ) / ${WIDE}.0, near = ( texture2D( uNear, q ).r * 255.0 - 128.0 ) / ${FINE}.0;
	return mix( wide, near, smoothstep( 0.0, 0.05, min( e.x, e.y ) ) );
}
/** The sheet of plan: paper, roads between inked kerbs, and a double rule at its rim. How much of it covers the ground here comes last. */
vec4 planSheet( vec2 p, float edge, float mottle ) {
	float r = uSheet.z - distance( p, uSheet.xy ), w = max( fwidth( r ), 0.01 ), k = max( fwidth( edge ), 0.01 ), on = uSheet.w * smoothstep( 0.0, w, r );
	float ink = max( 1.0 - smoothstep( 0.0, k, abs( edge ) - max( 0.07, 0.35 * k ) ), max( 1.0 - smoothstep( 0.0, w, abs( r - 0.5 ) - max( 0.22, 0.35 * w ) ), 1.0 - smoothstep( 0.0, w, abs( r - 1.5 ) - max( 0.08, 0.35 * w ) ) ) );
	vec3 paper = mix( vec3( 1.20, 1.03, 0.70 ), vec3( 1.32, 1.20, 0.91 ), smoothstep( - k, k, edge ) ) * ( 0.95 + 0.09 * mottle );
	return vec4( mix( paper, vec3( 0.016, 0.012, 0.007 ), ink * 0.88 ), on );
}
`;

/** Draw how far each spot is from the edge of the nearest road, some hundreds of pieces of road at a time. The rim stays empty, because beyond it the picture repeats its last row. */
function* draw(
  city: City,
  out: Uint8Array,
  x0: number,
  y0: number,
  step: number,
  size: number,
  fine: number,
): Generator<void> {
  let n = 0;
  for (let r = 0; r < city.name.length; r++) {
    const half = city.half[r],
      far = (half + 128 / fine) / step;
    for (let i = city.start[r]; i + 1 < city.start[r + 1]; i++) {
      const ax = (city.rx[i] - x0) / step - 0.5,
        ay = (city.ry[i] - y0) / step - 0.5,
        bx = (city.rx[i + 1] - x0) / step - 0.5,
        by = (city.ry[i + 1] - y0) / step - 0.5;
      const i0 = Math.max(1, Math.ceil(Math.min(ax, bx) - far)),
        i1 = Math.min(size - 2, Math.floor(Math.max(ax, bx) + far)),
        j0 = Math.max(1, Math.ceil(Math.min(ay, by) - far)),
        j1 = Math.min(size - 2, Math.floor(Math.max(ay, by) + far));
      if (i0 > i1 || j0 > j1) continue;
      const u = bx - ax,
        v = by - ay,
        l = u * u + v * v || 1;
      for (let j = j0; j <= j1; j++)
        for (let k = i0, q = j * size + i0; k <= i1; k++, q++) {
          const px = k - ax,
            py = j - ay,
            t = Math.max(0, Math.min(1, (px * u + py * v) / l)),
            ex = px - t * u,
            ey = py - t * v,
            w = 128 + (half - Math.sqrt(ex * ex + ey * ey) * step) * fine;
          if (w > out[q]) out[q] = w > 255 ? 255 : w;
        }
      if (++n % 250 === 0) yield;
    }
  }
}

/** One picture of the roads, drawn afresh when the place looked at has moved on. The old one stays in use until the new one is done. */
class Picture {
  private tex: THREE.DataTexture | null = null;
  private job: Generator<void> | null = null;
  private out: Uint8Array<ArrayBuffer> | null = null;
  private at: [number, number] = [NaN, NaN];
  constructor(
    private city: City,
    private size: number,
    private step: number,
    private fine: number,
    private u: { value: THREE.DataTexture },
    private box: { value: THREE.Vector4 },
  ) {}
  /** Whether a point is at least so many metres inside the picture. */
  holds(x: number, y: number, by: number) {
    const w = this.size * this.step;
    return (
      x - this.at[0] > by &&
      y - this.at[1] > by &&
      this.at[0] + w - x > by &&
      this.at[1] + w - y > by
    );
  }
  begin(x0: number, y0: number) {
    this.at = [x0, y0];
    this.job = draw(
      this.city,
      (this.out = new Uint8Array(this.size * this.size)),
      x0,
      y0,
      this.step,
      this.size,
      this.fine,
    );
  }
  /** Go on with the drawing until the time is up. True when there is nothing left to do. */
  work(until: number) {
    while (this.job) {
      if (this.job.next().done) {
        this.job = null;
        this.lay();
      }
      if (performance.now() > until) break;
    }
    return !this.job;
  }
  private lay() {
    if (!this.tex) {
      this.tex = sendPicture(
        new THREE.DataTexture(this.out, this.size, this.size, THREE.RedFormat),
      );
      this.tex.magFilter = THREE.LinearFilter;
      this.tex.minFilter = THREE.LinearMipmapLinearFilter;
      this.tex.generateMipmaps = true;
      this.tex.anisotropy = 8;
      this.u.value.dispose();
      this.u.value = this.tex;
    } else (this.tex.image as { data: Uint8Array | null }).data = this.out;
    this.tex.needsUpdate = true;
    this.out = null;
    const w = 1 / (this.size * this.step);
    this.box.value.set(this.at[0], this.at[1], w, w);
  }
}

/** The roads of today's map, as pictures the ground is painted from: one of the country round the place looked at and a fine one of its street. */
export class Roads {
  private wide: Picture;
  private near: Picture;
  constructor(city: City) {
    this.wide = new Picture(city, 2048, 4, WIDE, MAP.uRoads, MAP.uRoadsBox);
    this.near = new Picture(city, 1024, 0.375, FINE, MAP.uNear, MAP.uNearBox);
    this.wide.begin(-3950, -3870);
  }
  /** Have the roads round a point drawn. For most of the city the first wide picture will do: it covers the hills that are always there. */
  look(x: number, y: number) {
    if (!this.wide.holds(x, y, 900))
      this.wide.begin(Math.round(x / 4) * 4 - 4096, Math.round(y / 4) * 4 - 4096);
    if (!this.near.holds(x, y, 130)) this.near.begin(Math.round(x) - 192, Math.round(y) - 192);
  }
  work(ms: number) {
    const end = performance.now() + ms;
    return this.near.work(end) && this.wide.work(end);
  }
}
