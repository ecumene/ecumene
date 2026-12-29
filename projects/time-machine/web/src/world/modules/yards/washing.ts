import * as THREE from "three";

import { share } from "../../../engine/globals";
import { texture, type TextureSet } from "../../../engine/materials";
import { MOVING } from "../../../engine/sun";
import { END } from "../../../years";
import { rng, type V3 } from "../../buildings/mesher";
import { WIND, WIND_GLSL } from "../air/wind";
import type { RGB } from "./mesh";
import type { Rope } from "./props";
import { swap } from "./skins";

/** One piece of cloth hanging from the line: how wide it is from side to side at each depth, 0 at the line to 1 at its hem. */
interface Cut {
  len: number;
  from: (v: number) => number;
  to: (v: number) => number;
  rows?: number;
  cols?: number;
  back?: number;
}
interface Garment {
  width: number;
  cuts: Cut[];
  colours: RGB[];
  stiff: number;
  from: number;
  to: number;
  often: number;
  pattern?: number;
}

const WHITE: RGB[] = [
    [0.68, 0.67, 0.63],
    [0.6, 0.58, 0.52],
    [0.72, 0.71, 0.69],
    [0.52, 0.5, 0.44],
  ],
  WOOL: RGB[] = [
    [0.5, 0.46, 0.38],
    [0.27, 0.26, 0.24],
    [0.33, 0.045, 0.035],
  ],
  DARK: RGB[] = [
    [0.045, 0.05, 0.07],
    [0.09, 0.08, 0.07],
    [0.03, 0.03, 0.034],
  ],
  PRINT: RGB[] = [
    [0.07, 0.1, 0.18],
    [0.19, 0.055, 0.045],
    [0.36, 0.29, 0.2],
    [0.11, 0.115, 0.12],
    [0.19, 0.15, 0.2],
    [0.17, 0.22, 0.28],
  ],
  BRIGHT: RGB[] = [
    [0.34, 0.04, 0.035],
    [0.075, 0.16, 0.33],
    [0.42, 0.32, 0.07],
    [0.08, 0.2, 0.14],
    [0.46, 0.25, 0.27],
    [0.33, 0.42, 0.48],
  ];
const flat = (w: number, len: number, cols = 6, rows = 5): Cut => ({
    len,
    from: () => -w / 2,
    to: () => w / 2,
    cols,
    rows,
  }),
  k = (a: number, b: number, v: number) => a + (b - a) * Math.max(0, Math.min(1, v));
/** Two legs from a waist. */
const legs = (w: number, len: number, leg: number, out: number): Cut[] => [
  { len: len * 0.32, from: () => -w / 2, to: () => w / 2, cols: 3, rows: 2 },
  ...[-1, 1].map(
    (q): Cut => ({
      len,
      back: 0.32,
      from: (v) => (q < 0 ? k(-w / 2, -w / 2 - out, v) : k(0.01, w / 2 + out - leg, v)),
      to: (v) => (q < 0 ? k(-0.01, -w / 2 - out + leg, v) : k(w / 2, w / 2 + out, v)),
      cols: 2,
      rows: 4,
    }),
  ),
];
/** Hung by the tail: skirts at the line, shoulders and dangling sleeves below. */
const shirt = (w: number, len: number, sleeve: number): Cut[] => [
  {
    len,
    from: (v) => (-w / 2) * (v > 0.94 ? 0.7 : 1),
    to: (v) => (w / 2) * (v > 0.94 ? 0.7 : 1),
    cols: 4,
    rows: 5,
  },
  ...[-1, 1].map(
    (q): Cut => ({
      len: len * 0.8 + sleeve,
      back: (len * 0.8) / (len * 0.8 + sleeve),
      from: (v) => (q < 0 ? k(-w / 2 - 0.13, -w / 2 - 0.1, v) : w / 2 - 0.02),
      to: (v) => (q < 0 ? -w / 2 + 0.02 : k(w / 2 + 0.13, w / 2 + 0.1, v)),
      cols: 2,
      rows: 3,
    }),
  ),
];

/** What hung on a line, with the years it was worn. Shapes and sizes are typical, not taken from any one garment. */
const KIT: Garment[] = [
  {
    width: 1.9,
    cuts: [flat(1.9, 1.15, 10, 5)],
    colours: WHITE,
    stiff: 0.7,
    from: 1850,
    to: END,
    often: 5,
  },
  {
    width: 0.72,
    cuts: [flat(0.72, 0.48, 4, 3)],
    colours: WHITE,
    stiff: 0.8,
    from: 1850,
    to: END,
    often: 3,
  },
  {
    width: 0.62,
    cuts: [flat(0.62, 0.95, 3, 4)],
    colours: [...WHITE, [0.5, 0.42, 0.33]],
    stiff: 0.8,
    from: 1850,
    to: END,
    often: 3,
  },
  {
    width: 0.6,
    cuts: [flat(0.6, 0.6, 3, 3)],
    colours: [WHITE[0], WHITE[2]],
    stiff: 0.9,
    from: 1850,
    to: 1985,
    often: 6,
  },
  {
    width: 0.92,
    cuts: shirt(0.62, 0.92, 0.32),
    colours: [...WHITE, PRINT[0], PRINT[2]],
    stiff: 0.8,
    from: 1850,
    to: 1955,
    often: 6,
  },
  {
    width: 0.62,
    cuts: [
      {
        len: 1.45,
        from: (v) => -k(0.24, 0.3, v * 3),
        to: (v) => k(0.24, 0.3, v * 3),
        cols: 4,
        rows: 4,
      },
      ...legs(0.56, 1.45, 0.17, 0.03)
        .slice(1)
        .map((c) => ({ ...c, back: 0.5 })),
    ],
    colours: WOOL,
    stiff: 1,
    from: 1870,
    to: 1960,
    often: 3,
  },
  {
    width: 0.56,
    cuts: legs(0.5, 0.72, 0.24, 0.07),
    colours: WHITE,
    stiff: 0.8,
    from: 1850,
    to: 1935,
    often: 3,
  },
  {
    width: 0.95,
    cuts: [
      { len: 0.95, from: (v) => k(-0.24, -0.5, v), to: (v) => k(0.24, 0.5, v), cols: 6, rows: 4 },
    ],
    colours: [...WHITE, ...PRINT],
    stiff: 0.7,
    from: 1850,
    to: 1930,
    often: 3,
  },
  {
    width: 0.72,
    cuts: [
      { len: 0.8, from: (v) => k(-0.27, -0.36, v), to: (v) => k(0.27, 0.36, v), cols: 4, rows: 4 },
    ],
    colours: [...PRINT, WHITE[1]],
    stiff: 0.8,
    from: 1850,
    to: 1965,
    often: 4,
  },
  {
    width: 0.24,
    cuts: [-1, 1].map(
      (q): Cut => ({
        len: 0.62,
        from: (v) => q * 0.075 - (v > 0.82 ? 0.055 : 0.045),
        to: (v) => q * 0.075 + (v > 0.82 ? 0.075 : 0.045),
        cols: 1,
        rows: 5,
      }),
    ),
    colours: [WOOL[0], WOOL[1], DARK[2], DARK[1]],
    stiff: 1,
    from: 1850,
    to: 1950,
    often: 5,
  },
  {
    width: 0.52,
    cuts: legs(0.46, 1.05, 0.22, 0.02),
    colours: DARK,
    stiff: 1.4,
    from: 1885,
    to: END,
    often: 2,
  },
  {
    width: 0.95,
    cuts: [
      {
        len: 1.12,
        from: (v) => (v < 0.3 ? -0.24 : k(-0.2, -0.44, (v - 0.3) * 1.5)),
        to: (v) => (v < 0.3 ? 0.24 : k(0.2, 0.44, (v - 0.3) * 1.5)),
        cols: 5,
        rows: 6,
      },
    ],
    colours: [...PRINT, ...BRIGHT],
    stiff: 0.7,
    from: 1922,
    to: 1985,
    often: 4,
  },
  {
    width: 0.82,
    cuts: shirt(0.56, 0.72, -0.12),
    colours: [...BRIGHT, WHITE[2], WHITE[0]],
    stiff: 0.8,
    from: 1952,
    to: END,
    often: 5,
  },
  {
    width: 0.52,
    cuts: legs(0.46, 1.02, 0.21, 0.01),
    colours: [
      [0.05, 0.085, 0.16],
      [0.09, 0.14, 0.23],
    ],
    stiff: 1.4,
    from: 1955,
    to: END,
    often: 4,
  },
];

const MOVE = /* glsl */ `
attribute vec4 aHang, aTint; uniform float uCold, uAway;
${WIND_GLSL}
// aHang: metres below the line, metres along it, stiffness (0 for the line itself), and a number of its own. aTint.a turns the hang to the line's direction.
vec3 blown( vec3 at, float down, float along ) {
	if ( uAway > 0.5 && ( aHang.z > 0.0 || aHang.x < 0.0 ) ) return vec3( 0.0, - 1e4, 0.0 );
	if ( aHang.z <= 0.0 ) return at;
	float turn = aTint.a * 6.2832, c = cos( turn ), s = sin( turn ), t = uWindRun.z; vec2 face = vec2( - s, c ), w = windAt( at.xz, 2.0 );
	float push = dot( w, face ), speed = length( w ), drop = min( 1.0, down / 0.35 );
	float swing = clamp( push * abs( push ) * 0.085 / aHang.z, - 1.15, 1.15 ), flap = ( 0.05 + 0.055 * speed ) / aHang.z * ( 1.0 - uCold );
	swing += flap * ( sin( t * ( 2.6 + 0.5 * speed ) + along * 2.2 + aHang.w * 6.0 - down * 2.4 ) + 0.5 * sin( t * 5.3 - along * 4.1 + aHang.w * 11.0 - down * 4.4 ) ) * drop; swing *= 1.0 - 0.75 * uCold;
	// Folds hang down from the pegs and ripple as they swing.
	float fold = ( 0.018 * sin( along * 23.0 + aHang.w * 9.0 ) + 0.012 * sin( along * 41.0 + down * 3.0 ) ) * drop + 0.03 * ( 1.0 - uCold ) * sin( along * 6.0 - t * 3.1 + down * 5.0 + aHang.w * 5.0 ) * drop * min( 1.0, speed * 0.4 );
	float bow = swing * ( 0.72 + 0.28 * down ); vec3 out3 = vec3( face.x, 0.0, face.y );
	return at + vec3( 0.0, down - down * cos( bow ), 0.0 ) + out3 * ( down * sin( bow ) + fold ) + vec3( c, 0.0, s ) * dot( w, vec2( c, s ) ) * 0.03 * down;
}
`;

/** Lines of washing that move in the wind. All of it is one mesh. */
export class Washing {
  readonly mesh: THREE.Mesh;
  private cold = { uCold: { value: 0 }, uAway: { value: 0 } };
  constructor(set: TextureSet | undefined) {
    const m = cloth(set, this.cold);
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), m);
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.layers.enable(MOVING);
    this.mesh.matrixAutoUpdate = false;
    this.mesh.visible = false;
    this.mesh.customDepthMaterial = shade(this.cold);
  }
  set frozen(on: boolean) {
    this.cold.uCold.value = on ? 1 : 0;
  }

  /** Taken in when it rains; only the lines stay. */
  set away(on: boolean) {
    this.cold.uAway.value = on ? 1 : 0;
  }

  /** Hang the washing. Returns what can be clicked. */
  hang(ropes: Rope[], year: number) {
    const o = {
        p: [] as number[],
        n: [] as number[],
        h: [] as number[],
        c: [] as number[],
        u: [] as number[],
        i: [] as number[],
      },
      kit = KIT.filter((g) => year >= g.from && year < g.to),
      all = kit.reduce((s, g) => s + g.often, 0),
      hung: { x: number; y: number; r: number; low: number; tall: number }[] = [];
    for (const { a, b, prop, used, seed } of ropes) {
      const r = rng(`${seed}wash`),
        dx = b[0] - a[0],
        dz = b[2] - a[2],
        L = Math.hypot(dx, dz),
        turn = (Math.atan2(dz, dx) / (Math.PI * 2) + 1) % 1,
        at = (s: number): V3 => droop(a, b, prop, used, s / L),
        line = (s0: number, s1: number, rad: number) => {
          const n = Math.max(1, Math.round((s1 - s0) / 0.7)),
            k0 = o.p.length / 3;
          for (let j = 0; j <= n; j++) {
            const p = at(s0 + ((s1 - s0) * j) / n);
            for (const q of [0, 1, 2]) {
              const t = (q / 3) * Math.PI * 2;
              o.p.push(...p);
              o.n.push((-dz / L) * Math.cos(t), Math.sin(t), (dx / L) * Math.cos(t));
              o.h.push(rad, 0, 0, 0);
              o.c.push(0.42, 0.39, 0.33, turn);
              o.u.push(0, 0);
            }
          }
          for (let j = 0; j < n; j++)
            for (let q = 0; q < 3; q++) {
              const e = k0 + j * 3 + q,
                f = k0 + j * 3 + ((q + 1) % 3);
              o.i.push(e, f, e + 3, f, f + 3, e + 3);
            }
        };
      line(0, L, 0.0035);
      if (!used) continue;
      let s = 0.5 + r() * 0.6,
        twin: Garment | null = null,
        more = 0;
      const s0 = s;
      let deepest = 0;
      while (s < L - 0.5) {
        // Like things hang together: three napkins, then shirts.
        if (!twin || more-- <= 0) {
          let q = r() * all;
          twin = kit.find((g) => (q -= g.often) <= 0) ?? kit[0];
          more = Math.floor(r() * (twin.width < 0.7 ? 3.5 : 1.8));
          if (r() < 0.12) s += 0.3 + r() * 0.8;
        }
        if (s + twin.width > L - 0.35) {
          if (twin.width < 0.5) break;
          twin = null;
          s += 0.25;
          if (r() < 0.4) break;
          continue;
        }
        const col = twin.colours[Math.floor(r() ** 1.4 * twin.colours.length)],
          own = r(),
          size = 0.9 + r() * 0.2,
          mid = s + (twin.width * size) / 2;
        for (const cut of twin.cuts) this.piece(o, cut, at, mid, size, col, twin.stiff, own, turn);
        // Pegs.
        for (const q of [-0.42, 0.42]) {
          const e = at(mid + twin.width * size * q),
            t = 0.011,
            k0 = o.p.length / 3;
          for (const [px, py, pz] of [
            [-t, 0.03, 0.007],
            [t, 0.03, 0.007],
            [t, -0.06, 0.007],
            [-t, -0.06, 0.007],
          ])
            for (const w of [1, -1]) {
              o.p.push(
                e[0] + (dx / L) * px - (dz / L) * pz * w,
                e[1] + py,
                e[2] + (dz / L) * px + (dx / L) * pz * w,
              );
              o.n.push((-dz / L) * w, 0, (dx / L) * w);
              o.h.push(-1, 0, 0, 0);
              o.c.push(0.4, 0.31, 0.2, turn);
              o.u.push(0, 0);
            }
          o.i.push(
            k0,
            k0 + 4,
            k0 + 2,
            k0,
            k0 + 6,
            k0 + 4,
            k0 + 1,
            k0 + 3,
            k0 + 5,
            k0 + 1,
            k0 + 5,
            k0 + 7,
          );
        }
        deepest = Math.max(deepest, ...twin.cuts.map((c) => c.len * size));
        s += twin.width * size + 0.05 + r() * 0.12;
      }
      for (let e = s0 + 0.4; e < s; e += 0.8) {
        const p = at(e);
        hung.push({ x: p[0], y: -p[2], r: 0.45, low: p[1] - deepest, tall: deepest });
      }
    }
    const g = new THREE.BufferGeometry(),
      set = (n: string, v: number[], c: number) =>
        g.setAttribute(n, new THREE.Float32BufferAttribute(v, c));
    set("position", o.p, 3);
    set("normal", o.n, 3);
    set("uv", o.u, 2);
    set("aHang", o.h, 4);
    set("aTint", o.c, 4);
    g.setIndex(o.i);
    g.computeBoundingSphere();
    this.mesh.geometry.dispose();
    this.mesh.geometry = g;
    this.mesh.visible = o.i.length > 0;
    return hung;
  }

  private piece(
    o: { p: number[]; n: number[]; h: number[]; c: number[]; u: number[]; i: number[] },
    cut: Cut,
    at: (s: number) => V3,
    mid: number,
    size: number,
    col: RGB,
    stiff: number,
    own: number,
    turn: number,
  ) {
    const cols = cut.cols ?? 4,
      rows = cut.rows ?? 4,
      k0 = o.p.length / 3,
      v0 = cut.back ?? 0;
    for (let j = 0; j <= rows; j++) {
      const v = v0 + ((1 - v0) * j) / rows,
        l = cut.from(v) * size,
        m = cut.to(v) * size;
      for (let i = 0; i <= cols; i++) {
        const x = l + ((m - l) * i) / cols,
          down = v * cut.len * size,
          p = at(mid + x),
          sag = Math.abs((((i / cols) * 2) % 1) - 0.5) < 0.5 && v === 0 ? 0.012 : 0,
          k = 0.94 + 0.06 * Math.sin(own * 40 + i * 2.1);
        o.p.push(p[0], p[1] - down - sag, p[2]);
        o.n.push(0, 0, 1);
        o.h.push(down, mid + x, stiff, own);
        o.c.push(col[0] * k, col[1] * k, col[2] * k, turn);
        o.u.push(x * 3.4, down * 3.4);
      }
    }
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < cols; i++) {
        const a = k0 + j * (cols + 1) + i,
          b = a + cols + 1;
        o.i.push(a, b, a + 1, a + 1, b, b + 1);
      }
  }
}

/** A line sags between its ends, more with washing on it; a prop pushes it up on the way. */
export function droop(a: V3, b: V3, prop: number, laden: boolean, t: number): V3 {
  const L = Math.hypot(b[0] - a[0], b[2] - a[2]),
    sag = (laden ? 0.05 : 0.028) * L,
    base = a[1] + (b[1] - a[1]) * t,
    lift = laden && prop > 0 ? 0.16 : 0,
    half = prop > 0 && laden ? (t < prop ? t / prop : (t - prop) / (1 - prop)) : t,
    part = prop > 0 && laden ? (t < prop ? prop : 1 - prop) : 1;
  return [
    a[0] + (b[0] - a[0]) * t,
    base -
      4 * sag * part * part * half * (1 - half) +
      (lift ? lift * (t < prop ? t / prop : (1 - t) / (1 - prop)) : 0),
    a[2] + (b[2] - a[2]) * t,
  ];
}

function cloth(set: TextureSet | undefined, cold: Record<string, { value: number }>) {
  const m = new THREE.MeshStandardMaterial({
    side: THREE.DoubleSide,
    roughness: 0.92,
    metalness: 0,
    ...(set
      ? { normalMap: texture(set.normal, false), normalScale: new THREE.Vector2(0.5, 0.5) }
      : {}),
  });
  m.onBeforeCompile = (s) => {
    share(s);
    Object.assign(s.uniforms, WIND, cold);
    s.vertexShader = swap(
      s.vertexShader,
      [
        "#include <common>",
        `#include <common>\nvarying vec3 vTint, vCloth; varying float vThin;\n${MOVE}`,
      ],
      [
        "#include <beginnormal_vertex>",
        /* glsl */ `
	vec3 objectNormal = normal, here = position;
	if ( aHang.z > 0.0 ) {
		float turn = aTint.a * 6.2832; vec3 side = vec3( cos( turn ), 0.0, sin( turn ) ); vec3 down = vec3( 0.0, - 1.0, 0.0 ); float e = 0.02;
		here = blown( position, aHang.x, aHang.y ); vec3 u = blown( position + side * e, aHang.x, aHang.y + e ) - here, v = blown( position + down * e, aHang.x + e, aHang.y ) - here; objectNormal = normalize( cross( v, u ) );
	} else if ( aHang.x > 0.0 ) here += normal * max( aHang.x, distance( cameraPosition, position ) * 0.00075 );
	else here = blown( position, 0.0, 0.0 );
#ifdef USE_TANGENT
	vec3 objectTangent = vec3( tangent.xyz );
#endif`,
      ],
      [
        "#include <begin_vertex>",
        "vec3 transformed = here; vTint = aTint.rgb; vCloth = vec3( aHang.y, aHang.x, aHang.w ); vThin = aHang.z > 0.0 && aHang.z < 1.2 ? 1.0 : 0.0;",
      ],
    );
    s.fragmentShader = swap(
      s.fragmentShader,
      ["#include <common>", "#include <common>\nvarying vec3 vTint, vCloth; varying float vThin;"],
      [
        "#include <map_fragment>",
        /* glsl */ `
	diffuseColor.rgb = vTint; float dyed = vThin * step( max( vTint.r, max( vTint.g, vTint.b ) ) * 0.72, 0.001 + 0.36 ) * step( 0.16, ( max( vTint.r, max( vTint.g, vTint.b ) ) - min( vTint.r, min( vTint.g, vTint.b ) ) ) / max( vTint.r, max( vTint.g, vTint.b ) ) );
	if ( dyed > 0.5 && vCloth.z > 0.3 ) {
		// Gingham, stripes, or small sprigs, fading to an even tone where they are too small to see.
		vec2 q = vCloth.xy * ( vCloth.z < 0.55 ? 62.0 : vCloth.z < 0.8 ? 75.0 : 34.0 ), s = smoothstep( vec2( - 0.35 ), vec2( 0.35 ), sin( q * 3.14159 ) ); float far = clamp( max( fwidth( q.x ), fwidth( q.y ) ) * 1.6 - 0.25, 0.0, 1.0 );
		float m = vCloth.z < 0.55 ? ( s.x + s.y ) * 0.5 : vCloth.z < 0.8 ? s.x : smoothstep( 0.82, 0.92, sin( q.x * 3.14159 ) * sin( q.y * 3.14159 ) ), even = vCloth.z < 0.8 ? 0.5 : 0.08;
		diffuseColor.rgb = mix( vTint, vec3( 0.5, 0.48, 0.42 ), mix( m, even, far ) * ( vCloth.z < 0.8 ? 0.62 : 0.8 ) );
	}`,
      ],
      // Sun on the far side shines through thin cloth.
      [
        "#include <lights_fragment_end>",
        /* glsl */ `#include <lights_fragment_end>
#if NUM_DIR_LIGHT_SHADOWS > 2
	{ vec3 L = directionalLights[ 0 ].direction; float through = max( 0.0, - dot( normal, L ) ) * vThin; if ( through > 0.0 ) { DirectionalLightShadow q = directionalLightShadows[ 1 ]; through *= getShadow( directionalShadowMap[ 1 ], q.shadowMapSize, q.shadowIntensity, q.shadowBias, q.shadowRadius, vDirectionalShadowCoord[ 1 ] ); reflectedLight.directDiffuse += directionalLights[ 0 ].color * through * 0.42 * diffuseColor.rgb * sqrt( diffuseColor.rgb ) * RECIPROCAL_PI; } }
#endif`,
      ],
    );
  };
  m.customProgramCacheKey = () => "yard-cloth";
  return m;
}
function shade(cold: Record<string, { value: number }>) {
  const m = new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
    side: THREE.DoubleSide,
  });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, WIND, cold);
    s.vertexShader = swap(
      s.vertexShader,
      ["#include <common>", `#include <common>\n${MOVE}`],
      [
        "#include <begin_vertex>",
        "vec3 transformed = aHang.x > 0.0 && aHang.z <= 0.0 ? position + normal * aHang.x : blown( position, aHang.x, aHang.y );",
      ],
    );
  };
  return m;
}
