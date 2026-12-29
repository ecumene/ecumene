import * as THREE from "three";

import type { XY } from "../../../data/types";
import { share } from "../../../engine/globals";
import type { Ctx } from "../../layer";
import type { Sheet } from "./late";
import { ASPHALT, CINDER, EARTH, GRAVEL } from "./mesh";
import { BEYOND, PAVED, STREET, YARD, type Plot } from "./plot";
import type { Mark } from "./props";
import { NOISE, swap, type Skins } from "./skins";

/** The land whose yards are painted, and squares of the picture that says with what: red trodden earth, green ashes, blue gravel, alpha asphalt. */
const X0 = -142,
  Y0 = -166,
  CELL = 0.5,
  W = 668,
  H = 736;
const CHANNEL = { earth: 0, ash: 1, gravel: 2, asphalt: 3 } as const;
export type Cover = keyof typeof CHANNEL;

/**
 * Bare earth where people walk, ashes, gravel: a skin over the ground, on the very triangles of the ground so that nothing floats.
 * City photographs show hardly any grass near the houses.
 */
export class Soil {
  readonly mesh: THREE.Mesh;
  private px = new Uint8Array(W * H * 4);
  private tex = new THREE.DataTexture(new Uint8Array(W * H * 4), W, H);

  constructor(
    private ctx: Ctx,
    skins: Skins,
  ) {
    this.tex.magFilter = this.tex.minFilter = THREE.LinearFilter;
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), material(this.tex, skins));
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.renderOrder = 1;
    this.mesh.visible = false;
    // It lies on the ground, so it takes the shade in corners as the ground does, and is not drawn a second time for that.
    this.mesh.userData.treatAsOpaque = true;
  }

  /** Add some of a cover round a point, fading out towards the edge. */
  private dab(x: number, y: number, r: number, what: Cover, k: number) {
    const c = CHANNEL[what],
      { px } = this,
      i0 = Math.max(0, Math.floor((x - r - X0) / CELL)),
      i1 = Math.min(W - 1, Math.ceil((x + r - X0) / CELL)),
      j0 = Math.max(0, Math.floor((y - r - Y0) / CELL)),
      j1 = Math.min(H - 1, Math.ceil((y + r - Y0) / CELL));
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const d = Math.hypot(X0 + (i + 0.5) * CELL - x, Y0 + (j + 0.5) * CELL - y) / r;
        if (d < 1) {
          const n = (j * W + i) * 4 + c;
          px[n] = Math.max(px[n], 255 * k * Math.min(1, (1 - d) * 2.2));
        }
      }
  }
  /** Cover a polygon evenly, but not a street or a floor that is there now. */
  private fill(plot: Plot, { poly, what, k, over }: Sheet) {
    const c = CHANNEL[what],
      ys = poly.map((p) => p[1]);
    for (
      let j = Math.max(0, Math.floor((Math.min(...ys) - Y0) / CELL));
      j <= Math.min(H - 1, (Math.max(...ys) - Y0) / CELL);
      j++
    ) {
      const y = Y0 + (j + 0.5) * CELL,
        cut: number[] = [];
      poly.forEach(([ax, ay], i) => {
        const [bx, by] = poly[(i + 1) % poly.length];
        if (ay > y !== by > y) cut.push(ax + ((y - ay) / (by - ay)) * (bx - ax));
      });
      cut.sort((a, b) => a - b);
      for (let q = 0; q + 1 < cut.length; q += 2)
        for (
          let i = Math.max(0, Math.round((cut[q] - X0) / CELL));
          i < Math.min(W, (cut[q + 1] - X0) / CELL);
          i++
        ) {
          const n = (j * W + i) * 4 + c;
          if (
            plot.open(X0 + (i + 0.5) * CELL, y) ||
            (over && [PAVED, BEYOND].includes(plot.what(X0 + (i + 0.5) * CELL, y)))
          )
            this.px[n] = Math.max(this.px[n], 255 * k);
        }
    }
  }

  /** Bare ground round the houses, worn paths from their backs to the street, and what the yards have in them. */
  *paint(plot: Plot, marks: Mark[], sheets: Sheet[], starts: XY[], wear: number) {
    const { px } = this,
      { node, grid } = this.ctx.heights;
    px.fill(0);
    const slope = (x: number, y: number) => {
      const i = Math.floor((x - grid.x0) / grid.step),
        j = Math.floor((y - grid.y0) / grid.step);
      return Math.hypot(node(i + 1, j) - node(i, j), node(i, j + 1) - node(i, j)) / grid.step;
    };
    for (let j = 0, k = 0; j < H; j++) {
      const y = Y0 + (j + 0.5) * CELL;
      for (let i = 0; i < W; i++, k += 4) {
        const x = X0 + (i + 0.5) * CELL;
        if (plot.what(x, y) !== YARD) continue;
        const d = plot.toWall(x, y);
        if (d < 9)
          px[k] =
            255 *
            wear *
            Math.max(0, Math.min(1, 1.12 - d / 7.5)) *
            Math.max(0.12, 1 - Math.max(0, slope(x, y) - 0.38) * 2.4);
      }
      if (j % 40 === 39) yield;
    }
    yield* this.trails(plot, starts, wear);
    for (const s of sheets) this.fill(plot, s);
    for (const m of marks) this.dab(m.x, m.y, m.r, m.what, m.k);
  }

  /** Paths people have trodden: the shortest way from the back of each house to a street, round houses and fences and through the gates. */
  private *trails(plot: Plot, starts: XY[], wear: number) {
    const far = new Uint16Array(W * H).fill(65535),
      q = new Int32Array(W * H * 2),
      at = (k: number): XY => [X0 + ((k % W) + 0.5) * CELL, Y0 + (Math.floor(k / W) + 0.5) * CELL];
    let n = 0;
    const open = (k: number) => {
      const [x, y] = at(k),
        w = plot.what(x, y);
      return w === STREET || (w === YARD && plot.pass(x, y));
    };
    for (let k = W; k < W * (H - 1); k++)
      if (plot.what(...at(k)) === STREET) {
        far[k] = 0;
        q[n++] = k;
      }
    for (let i = 0; i < n && n < q.length - 8; i++) {
      const k = q[i],
        d = far[k] + 1;
      if (d > 160) break;
      for (const o of [1, -1, W, -W, W + 1, W - 1, -W + 1, -W - 1]) {
        const m = k + o;
        if (m < W || m >= W * (H - 1) || far[m] <= d || !open(m)) continue;
        far[m] = d;
        q[n++] = m;
      }
      if (i % 30000 === 29999) yield;
    }
    for (const [x, y] of starts) {
      let k = Math.floor((y - Y0) / CELL) * W + Math.floor((x - X0) / CELL);
      if (k < W || k >= W * (H - 1) || far[k] === 65535) continue;
      for (let step = 0; step < 170 && far[k] > 0; step++) {
        const [a, b] = at(k);
        this.dab(a, b, 1.15, "earth", wear * 0.95);
        let best = k;
        for (const o of [1, -1, W, -W, W + 1, W - 1, -W + 1, -W - 1])
          if (far[k + o] < far[best]) best = k + o;
        if (best === k) break;
        k = best;
      }
    }
  }

  /** Lay the painted squares over the ground. */
  finish() {
    const { x0, y0, step, nx, ny } = this.ctx.heights.grid,
      { node } = this.ctx.heights,
      { px } = this,
      id = new Map<number, number>(),
      pos: number[] = [],
      nor: number[] = [],
      idx: number[] = [],
      n = Math.round(step / CELL),
      v = new THREE.Vector3();
    const put = (i: number, j: number) => {
      const k = j * nx + i,
        had = id.get(k);
      if (had !== undefined) return had;
      id.set(k, pos.length / 3);
      pos.push(x0 + i * step, node(i, j), -(y0 + j * step));
      v.set(node(i - 1, j) - node(i + 1, j), 2 * step, node(i, j + 1) - node(i, j - 1)).normalize();
      nor.push(v.x, v.y, v.z);
      return pos.length / 3 - 1;
    };
    for (let j = 0; j < ny - 1; j++)
      for (let i = 0; i < nx - 1; i++) {
        const a = Math.round((x0 + i * step - X0) / CELL),
          b = Math.round((y0 + j * step - Y0) / CELL);
        if (a < 0 || b < 0 || a + n > W || b + n > H) continue;
        let any = false;
        for (let q = b; q <= Math.min(H - 1, b + n) && !any; q++)
          for (let p = a; p <= Math.min(W - 1, a + n); p++) {
            const k = (q * W + p) * 4;
            if (px[k] + px[k + 1] + px[k + 2] + px[k + 3] > 12) {
              any = true;
              break;
            }
          }
        if (any) {
          const A = put(i, j),
            B = put(i + 1, j),
            C = put(i, j + 1),
            D = put(i + 1, j + 1);
          idx.push(A, B, C, B, D, C);
        }
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
    g.setIndex(idx);
    this.mesh.geometry.dispose();
    this.mesh.geometry = g;
    this.mesh.visible = idx.length > 0;
    (this.tex.image.data as Uint8Array).set(px);
    this.tex.needsUpdate = true;
  }
}

function material(mask: THREE.Texture, skins: Skins) {
  const m = new THREE.MeshStandardMaterial({
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
    roughness: 1,
    metalness: 0,
  });
  m.onBeforeCompile = (s) => {
    share(s);
    Object.assign(s.uniforms, skins, { uMask: { value: mask } });
    s.vertexShader = swap(
      s.vertexShader,
      ["#include <common>", "#include <common>\nvarying vec3 vWorld;"],
      ["#include <begin_vertex>", "#include <begin_vertex>\nvWorld = position;"],
    );
    s.fragmentShader = swap(
      s.fragmentShader,
      [
        "#include <common>",
        /* glsl */ `#include <common>
precision highp sampler2DArray;
uniform sampler2DArray uSkinA, uSkinB; uniform sampler2D uMask; uniform float uSnow, uWet; varying vec3 vWorld;
${NOISE}
// A surface at a point, mixed from two pieces of its picture so that it does not repeat. Colour and roughness; the relief is added to b.
vec4 lay( float layer, vec2 p, float w, inout vec2 b ) {
	float k = smoothstep( 0.35, 0.65, noise3( vec3( p * 0.31, layer * 7.0 ) ) ); vec2 u = p * 0.5, v = mat2( 0.79, 0.61, - 0.61, 0.79 ) * p * 0.37 + 0.31;
	vec4 r = mix( texture( uSkinB, vec3( u, layer ) ), texture( uSkinB, vec3( v, layer ) ), k ); b += ( r.xy * 2.0 - 1.0 ) * w;
	return vec4( mix( texture( uSkinA, vec3( u, layer ) ).rgb, texture( uSkinA, vec3( v, layer ) ).rgb, k ), r.z ) * w;
}`,
      ],
      [
        "#include <map_fragment>",
        /* glsl */ `
	vec2 p = vec2( vWorld.x, - vWorld.z ); vec4 mask = texture2D( uMask, ( p - vec2( ${X0}.0, ${Y0}.0 ) ) / vec2( ${W * CELL}.0, ${H * CELL}.0 ) );
	float broad = noise3( vWorld * 0.42 ), fine = noise3( vWorld * 1.9 ) * 0.6 + noise3( vWorld * 6.3 ) * 0.4, ragged = ( broad * 0.45 + fine * 0.55 - 0.5 ) * 0.95;
	vec4 on = smoothstep( vec4( 0.38 ), vec4( 0.62 ), mask + ragged * ( 1.0 - 0.75 * smoothstep( 0.9, 1.0, mask ) ) ) * step( 0.02, mask );
	// Later kinds lie over earlier ones.
	float a = 1.0 - ( 1.0 - on.r ) * ( 1.0 - on.g ) * ( 1.0 - on.b ) * ( 1.0 - on.a ); if ( a < 0.01 ) discard;
	vec4 w = vec4( on.r * ( 1.0 - on.g ) * ( 1.0 - on.b ) * ( 1.0 - on.a ), on.g * ( 1.0 - on.b ) * ( 1.0 - on.a ), on.b * ( 1.0 - on.a ), on.a ); w /= max( 0.001, w.r + w.g + w.b + w.a );
	vec2 bump = vec2( 0.0 ); vec4 mat = vec4( 0.0 ); float mud = smoothstep( 0.56, 0.72, noise3( vWorld * 0.7 + 3.1 ) * 0.7 + broad * 0.3 ) * ( 0.4 + 0.6 * uWet );
	if ( w.r > 0.0 ) { vec4 e = lay( ${EARTH - 1}.0, p, w.r, bump ), g = vec4( 0.0 ); float grit = smoothstep( 0.45, 0.75, fine ) * 0.55 * w.r; if ( grit > 0.0 ) g = lay( ${GRAVEL - 1}.0, p * 1.6, grit, bump ); mat += ( e * ( w.r - grit ) / w.r ) + g * vec4( vec3( 0.95, 0.88, 0.76 ), 1.0 ); mat.rgb *= vec3( 1.02, 1.0, 0.94 ); }
	if ( w.g > 0.0 ) mat += lay( ${CINDER - 1}.0, p * 2.2, w.g, bump );
	// Gravel dumped on a building site is half dirt.
	if ( w.b > 0.0 ) { float dirty = 0.15 + 0.75 * smoothstep( 0.4, 0.62, broad * 0.6 + fine * 0.4 ); mat += lay( ${GRAVEL - 1}.0, p * 1.3, w.b * ( 1.0 - dirty ), bump ) * vec4( 0.76, 0.7, 0.61, 1.0 ) + lay( ${EARTH - 1}.0, p * 1.1, w.b * dirty, bump ) * vec4( 1.05, 0.98, 0.9, 1.0 ); }
	if ( w.a > 0.0 ) mat += lay( ${ASPHALT - 1}.0, p, w.a, bump );
	float dirt = 1.0 - w.a; mat.rgb *= mix( 1.0, 0.8 + 0.4 * broad, dirt ); mat = mix( mat, vec4( mat.rgb * 0.5, 0.34 ), mud * dirt * 0.85 ); bump *= 1.0 - 0.7 * mud * dirt;
	float soak = uWet * ( 1.0 - 0.3 * w.a ); mat.rgb *= 1.0 - 0.42 * soak; mat.a = mix( mat.a, mat.a * 0.5, soak );
	diffuseColor = vec4( mat.rgb, a * ( 1.0 - 0.93 * uSnow * smoothstep( 0.2, 0.55, fine + 0.35 * uSnow ) ) );`,
      ],
      ["#include <roughnessmap_fragment>", "float roughnessFactor = clamp( mat.a, 0.06, 1.0 );"],
      [
        "#include <normal_fragment_maps>",
        /* glsl */ `{
	// Pictures lie flat on the ground: their x is east and their y is north.
	vec3 up = transformNormalByInverseViewMatrix( normal, viewMatrix ); up = normalize( up + vec3( bump.x, 0.0, - bump.y ) * 0.9 ); normal = normalize( ( viewMatrix * vec4( up, 0.0 ) ).xyz );
}`,
      ],
    );
  };
  m.customProgramCacheKey = () => "yard-soil";
  return m;
}
