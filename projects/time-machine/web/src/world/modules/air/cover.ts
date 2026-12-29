import * as THREE from "three";

import type { Part } from "../../../data/types";
import type { Built } from "../../buildings/house";
import type { V2 } from "../../buildings/mesher";
import { inside } from "../../buildings/occupancy";
import { roofHeight, type Plane } from "../../buildings/roof";
import { resolve } from "../../buildings/style";
import type { Ctx } from "../../layer";

const N = 256,
  CELL = 0.25;

/**
 * Seen from above: how high the first thing is that rain would meet, roof, footway or road, in quarter-metre squares for 32 m round the viewer.
 * Each square keeps its place in the picture while the viewer walks (the picture wraps round), so walking only fills the new edge.
 */
export class Cover {
  private data = new Float32Array(N * N).fill(-1e3);
  private tex = new THREE.DataTexture(this.data, N, N, THREE.RedFormat, THREE.FloatType);
  readonly uniforms = { uCover: { value: this.tex } };
  private i = 1e6;
  private j = 1e6;
  private left = 0;
  private roofs: { x0: number; y0: number; x1: number; y1: number; poly: V2[]; planes: Plane[] }[] =
    [];
  constructor(private ctx: Ctx) {
    this.tex.needsUpdate = true;
  }

  /** Other buildings stand now: read their roofs and go over the picture again, a strip a frame. */
  reset() {
    this.roofs = this.ctx.built().flatMap((b) =>
      b.planes.map(({ poly, planes }) => {
        const x = poly.map((p) => p[0]),
          y = poly.map((p) => p[1]);
        return {
          x0: Math.min(...x),
          y0: Math.min(...y),
          x1: Math.max(...x),
          y1: Math.max(...y),
          poly: poly as V2[],
          planes,
        };
      }),
    );
    this.left = N;
  }

  follow(x: number, y: number, now: boolean) {
    const i = Math.floor(x / CELL) - N / 2,
      j = Math.floor(y / CELL) - N / 2,
      di = i - this.i,
      dj = j - this.j;
    this.i = i;
    this.j = j;
    if (Math.abs(di) > 24 || Math.abs(dj) > 24) this.left = N;
    else {
      if (di) this.fill(di > 0 ? i + N - di : i, di > 0 ? i + N : i - di, j, j + N);
      if (dj) this.fill(i, i + N, dj > 0 ? j + N - dj : j, dj > 0 ? j + N : j - dj);
    }
    // Rows are gone over in the order they are stored, so none is missed if the viewer moves meanwhile.
    for (let n = now ? N : 24; n && this.left; n--, this.left--) {
      const row = j + ((N - this.left - j) & (N - 1));
      this.fill(i, i + N, row, row + 1);
    }
  }

  /** Height of the roof or ground at one place anywhere in the town. */
  top(x: number, y: number) {
    let h = this.ctx.ground(x, y);
    for (const r of this.roofs)
      if (x > r.x0 && x < r.x1 && y > r.y0 && y < r.y1 && inside(r.poly, x, y))
        h = Math.max(h, roofHeight(r.planes, x, y));
    return h;
  }

  private fill(i0: number, i1: number, j0: number, j1: number) {
    const { data } = this,
      W = N - 1;
    for (let j = j0; j < j1; j++)
      for (let i = i0; i < i1; i++)
        data[(j & W) * N + (i & W)] = this.ctx.floor((i + 0.5) * CELL, (j + 0.5) * CELL);
    for (const r of this.roofs) {
      if (r.x1 < i0 * CELL || r.x0 > i1 * CELL || r.y1 < j0 * CELL || r.y0 > j1 * CELL) continue;
      for (let j = Math.max(j0, Math.floor(r.y0 / CELL)); j < Math.min(j1, r.y1 / CELL); j++) {
        const y = (j + 0.5) * CELL,
          xs: number[] = [];
        r.poly.forEach(([ax, ay], k) => {
          const [bx, by] = r.poly[(k + 1) % r.poly.length];
          if (ay > y !== by > y) xs.push(ax + ((y - ay) / (by - ay)) * (bx - ax));
        });
        xs.sort((a, b) => a - b);
        for (let k = 0; k + 1 < xs.length; k += 2)
          for (
            let i = Math.max(i0, Math.ceil(xs[k] / CELL - 0.5));
            i < Math.min(i1, xs[k + 1] / CELL - 0.5);
            i++
          ) {
            const n = (j & W) * N + (i & W);
            data[n] = Math.max(data[n], roofHeight(r.planes, (i + 0.5) * CELL, y));
          }
      }
    }
    this.tex.needsUpdate = true;
  }
}
export const COVER_GLSL = /* glsl */ `
uniform highp sampler2D uCover;
// Height of the first thing below the sky at x and z of the scene; the second joins four squares smoothly, except along a wall, where roof and street lie side by side.
float cover( vec2 p ) { return texelFetch( uCover, ivec2( floor( vec2( p.x, - p.y ) / ${CELL} ) ) & ${N - 1}, 0 ).r; }
float ground( vec2 p ) {
	vec2 q = vec2( p.x, - p.y ) / ${CELL} - 0.5; ivec2 i = ivec2( floor( q ) ), o = ivec2( 0, 1 ); q -= vec2( i );
	vec4 h = vec4( texelFetch( uCover, i & ${N - 1}, 0 ).r, texelFetch( uCover, ( i + o.yx ) & ${N - 1}, 0 ).r, texelFetch( uCover, ( i + o ) & ${N - 1}, 0 ).r, texelFetch( uCover, ( i + 1 ) & ${N - 1}, 0 ).r );
	if ( max( max( h.x, h.y ), max( h.z, h.w ) ) - min( min( h.x, h.y ), min( h.z, h.w ) ) > 0.8 ) return cover( p );
	return mix( mix( h.x, h.y, q.x ), mix( h.z, h.w, q.x ), q.y );
}
`;

/** The lower edge of a sloping roof, where water runs off: its two ends, how high the roof and the bottom of the board under it are there, and which way it faces. */
export interface Eave {
  a: V2;
  b: V2;
  h: number;
  low: number;
  n: V2;
  long: number;
  part: Part["kind"];
}
const known = new WeakMap<Built, Eave[]>();
/** Eaves of a building. The roof reaches out past the wall, with a board along its edge, as in house.ts. */
export function eaves(v: Built): Eave[] {
  const have = known.get(v);
  if (have) return have;
  const out: Eave[] = [];
  for (const { poly, planes } of v.planes) {
    const part = v.b.parts.find((p) => p.poly === poly);
    if (!part) continue;
    const { old } = resolve(v.b, part, part.kind === "main" ? v.b.look : undefined, v.b.from),
      o = part.kind === "out" || old ? 0.12 : 0.2;
    poly.forEach((a, i) => {
      const b = poly[(i + 1) % poly.length],
        L = Math.hypot(b[0] - a[0], b[1] - a[1]),
        n: V2 = [(b[1] - a[1]) / L, (a[0] - b[0]) / L];
      if (L < 0.8 || part.party.includes(i)) return;
      const p = planes.find(
        (q) =>
          q.slope > 0.12 &&
          q.slope < 1.5 &&
          q.into[0] * n[0] + q.into[1] * n[1] < -0.99 &&
          Math.abs((q.at[0] - a[0]) * n[0] + (q.at[1] - a[1]) * n[1]) < 0.05,
      );
      if (!p) return;
      const h = p.base - p.slope * o + 0.05;
      out.push({
        a: [a[0] + n[0] * o, a[1] + n[1] * o],
        b: [b[0] + n[0] * o, b[1] + n[1] * o],
        h,
        low: h - (old ? 0.12 : 0.17),
        n,
        long: L,
        part: part.kind,
      });
    });
  }
  known.set(v, out);
  return out;
}
