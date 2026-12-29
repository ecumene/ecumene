import * as THREE from "three";

import type { XY } from "../../../data/types";
import { share } from "../../../engine/globals";
import { rng, type Rng, type V3 } from "../../buildings/mesher";
import { WIND, WIND_GLSL } from "../air/wind";
import type { Bar } from "./fences";
import { EARTH, type Pen } from "./mesh";
import type { Plot } from "./plot";
import type { Bed } from "./props";
import { swap } from "./skins";

type Sort = "grass" | "dock" | "cabbage" | "potato";
/** One plant: where, how big, which way round, and a shade of its own. */
interface Plant {
  x: number;
  y: number;
  h: number;
  size: number;
  turn: number;
  tone: number;
}

/** Leaves as thin triangles, dark at the foot and light at the tip. Normals lean up, so that a tuft is lit as a whole. */
class Leaves {
  p: number[] = [];
  n: number[] = [];
  c: number[] = [];
  i: number[] = [];
  /** Across a leaf, along it, and whether it is broad enough to show its ribs. */
  u: number[] = [];
  /** A blade or leaf along points, with a half width at each. */
  leaf(line: V3[], wide: number[], side: V3, low: V3, high: V3) {
    const k = this.p.length / 3,
      last = line.length - 1,
      broad = Math.max(...wide) > 0.02 ? 1 : 0;
    line.forEach((p, j) => {
      const t = j / last,
        w = wide[j],
        c = low.map((v, q) => v + (high[q] - v) * t);
      for (const s of w > 0 ? [-1, 1] : [0]) {
        this.p.push(p[0] + side[0] * w * s, p[1] + side[1] * w * s, p[2] + side[2] * w * s);
        const n = new THREE.Vector3(
          p[0] * 1.2 + side[0] * s * 0.35,
          0.75,
          p[2] * 1.2 + side[2] * s * 0.35,
        ).normalize();
        this.n.push(n.x, n.y, n.z);
        this.c.push(...c);
        this.u.push(s, t, broad);
      }
    });
    for (let j = 0; j < last; j++) {
      const a = k + j * 2;
      if (wide[j + 1] > 0) this.i.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      else this.i.push(a, a + 1, a + 2);
    }
  }
  geometry() {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute("aLeaf", new THREE.Float32BufferAttribute(this.u, 3));
    g.setIndex(this.i);
    return g;
  }
}
const SHAPES: Record<Sort, (l: Leaves, r: Rng) => void> = {
  grass(l, r) {
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4 + r() * 0.6,
        d = r() * 0.07,
        h = 0.13 + r() * 0.24,
        b = h * (0.25 + r() * 0.55),
        c = Math.cos(a),
        s = Math.sin(a),
        w = 0.0055 + r() * 0.003;
      l.leaf(
        [
          [c * d, -0.02, s * d],
          [c * (d + b * 0.35), h * 0.62, s * (d + b * 0.35)],
          [c * (d + b), h * (0.86 + r() * 0.14), s * (d + b)],
        ],
        [w, w * 0.85, 0],
        [-s, 0, c],
        [0.045, 0.06, 0.016],
        [0.17, 0.2, 0.06],
      );
    }
  },
  dock(l, r) {
    for (let i = 0; i < 8; i++) {
      const a = i * 2.4 + r() * 0.5,
        h = 0.08 + r() * 0.17,
        b = 0.15 + r() * 0.13,
        c = Math.cos(a),
        s = Math.sin(a),
        w = 0.026 + r() * 0.022,
        q = (r() - 0.5) * 0.5;
      l.leaf(
        [
          [0, 0, 0],
          [c * b * 0.3, h * 0.7, s * b * 0.3],
          [c * b * 0.65, h, s * b * 0.65],
          [c * b, h * 0.86, s * b],
          [c * b * 1.3, h * 0.5, s * b * 1.3],
        ],
        [w * 0.2, w * 0.85, w, w * 0.72, 0],
        [-s, q, c],
        [0.045, 0.065, 0.02],
        [0.095, 0.14, 0.042],
      );
    }
    // Last year's seed heads, brown.
    for (let i = 0; i < 3; i++) {
      const a = r() * 6.3,
        h = 0.36 + r() * 0.24,
        c = Math.cos(a) * 0.05,
        s = Math.sin(a) * 0.05;
      l.leaf(
        [
          [c * 0.3, 0, s * 0.3],
          [c, h * 0.55, s],
          [c * 1.7, h * 0.8, s * 1.7],
          [c * 2, h, s * 2],
        ],
        [0.004, 0.012, 0.014, 0],
        [-Math.sin(a), 0, Math.cos(a)],
        [0.08, 0.06, 0.03],
        [0.11, 0.05, 0.028],
      );
    }
  },
  cabbage(l, r) {
    for (let i = 0; i < 12; i++) {
      const out = i < 6,
        a = i * 1.05 + r() * 0.3,
        b = out ? 0.2 + r() * 0.06 : 0.09,
        h = out ? 0.13 + r() * 0.05 : 0.2,
        c = Math.cos(a),
        s = Math.sin(a),
        w = out ? 0.085 : 0.06;
      l.leaf(
        [
          [c * 0.02, 0.02, s * 0.02],
          [c * b * 0.6, h * 0.75, s * b * 0.6],
          [c * b, h, s * b],
          [c * (out ? b * 1.2 : 0.02), h * (out ? 0.86 : 1.1), s * (out ? b * 1.2 : 0.02)],
        ],
        [w * 0.3, w, w * 0.85, w * 0.2],
        [-s, 0, c],
        [0.1, 0.15, 0.08],
        [0.17, 0.26, 0.15],
      );
    }
  },
  potato(l, r) {
    for (let i = 0; i < 15; i++) {
      const a = i * 2.4 + r() * 0.4,
        k = i / 15,
        b = 0.07 + 0.15 * k,
        h = 0.4 - 0.26 * k + r() * 0.05,
        c = Math.cos(a),
        s = Math.sin(a),
        w = 0.045 + r() * 0.015;
      l.leaf(
        [
          [c * b * 0.3, h * 0.55, s * b * 0.3],
          [c * b * 0.8, h, s * b * 0.8],
          [c * b * 1.4, h * 0.84, s * b * 1.4],
        ],
        [w * 0.5, w, 0],
        [-s, 0, c],
        [0.028, 0.05, 0.016],
        [0.08, 0.14, 0.04],
      );
    }
  },
};
const SORTS = Object.keys(SHAPES) as Sort[],
  MOST = { grass: 800, dock: 130, cabbage: 120, potato: 200 },
  REACH = 36;

/** Weeds along fences and walls, and what grows in the gardens. Only plants near the viewer are drawn. */
export class Green {
  readonly group = new THREE.Group();
  private sets: Record<
    Sort,
    { mesh: THREE.Mesh; at: THREE.InstancedBufferAttribute; own: THREE.InstancedBufferAttribute }
  >;
  private all: Record<Sort, Plant[]> = { grass: [], dock: [], cabbage: [], potato: [] };
  private seen: XY = [1e9, 0];
  private winter = false;

  constructor() {
    const mat = leafy();
    this.sets = Object.fromEntries(
      SORTS.map((s) => {
        const l = new Leaves();
        SHAPES[s](l, rng(`leaf${s}`));
        const g = l.geometry(),
          at = new THREE.InstancedBufferAttribute(new Float32Array(MOST[s] * 4), 4),
          own = new THREE.InstancedBufferAttribute(new Float32Array(MOST[s] * 2), 2);
        g.setAttribute("aAt", at);
        g.setAttribute("aOwn", own);
        g.instanceCount = 0;
        const mesh = new THREE.Mesh(g, mat);
        mesh.frustumCulled = false;
        mesh.receiveShadow = true;
        mesh.matrixAutoUpdate = false;
        mesh.visible = false;
        this.group.add(mesh);
        return [s, { mesh, at, own }];
      }),
    ) as unknown as Green["sets"];
  }
  set snow(on: boolean) {
    this.winter = on;
    this.seen = [1e9, 0];
  }

  /** Decide where things grow. Garden soil goes into the still meshes. */
  *sow(
    plot: Plot,
    bars: Bar[],
    beds: Bed[],
    ground: (x: number, y: number) => number,
    pen: (x: number, y: number) => Pen,
    year: number,
  ) {
    const all: Record<Sort, Plant[]> = { grass: [], dock: [], cabbage: [], potato: [] },
      r = rng(`weeds${year}`),
      put = (s: Sort, x: number, y: number, size: number) => {
        const w = plot.what(x, y);
        if (w === 2 || plot.walked(x, y)) return;
        all[s].push({ x, y, h: ground(x, y), size, turn: r() * 6.28, tone: 0.75 + r() * 0.5 });
      };
    // Along the foot of a fence nobody treads or scythes.
    for (const b of bars) {
      const L = Math.hypot(b.b[0] - b.a[0], b.b[1] - b.a[1]),
        ux = (b.b[0] - b.a[0]) / L,
        uy = (b.b[1] - b.a[1]) / L;
      for (let s = 0.1; s < L; s += 0.16 + r() * r() * 0.7) {
        if (b.gate >= 0 && Math.abs(s - b.gate) < 0.7) continue;
        const q = (r() < 0.5 ? 1 : -1) * (0.06 + r() * r() * 0.35);
        put(
          r() < 0.13 ? "dock" : "grass",
          b.a[0] + ux * s - uy * q,
          b.a[1] + uy * s + ux * q,
          0.6 + r() * 0.75,
        );
      }
    }
    yield;
    for (const w of plot.walls)
      for (let s = 0.15; s < w.L; s += 0.22 + r() * 0.9) {
        const q = 0.08 + r() * r() * 0.35,
          x = w.a[0] + w.d[0] * s + w.n[0] * q,
          y = w.a[1] + w.d[1] * s + w.n[1] * q;
        if (plot.open(x, y) && !plot.near(x, y))
          put(r() < 0.16 ? "dock" : "grass", x, y, 0.45 + r() * 0.6);
      }
    yield;
    // Thin on trodden ground, thicker where nobody goes.
    for (let i = 0; i < 26000; i++) {
      const x = -140 + r() * 330,
        y = -164 + r() * 364,
        d = plot.toWall(x, y);
      if (
        plot.open(x, y) &&
        !plot.near(x, y) &&
        r() < Math.min(0.7, 0.05 + Math.max(0, d - 2.5) * 0.07)
      )
        put(r() < 0.07 ? "dock" : "grass", x, y, 0.5 + r() * 0.8);
      if (i % 4000 === 0) yield;
    }
    for (const b of beds) this.dig(b, ground, pen(b.x, b.y), put);
    this.all = all;
    this.seen = [1e9, 0];
  }

  /** Raised drills of potatoes and cabbage. */
  private dig(
    b: Bed,
    ground: (x: number, y: number) => number,
    pen: Pen,
    put: (s: Sort, x: number, y: number, size: number) => void,
  ) {
    const r = rng(b.seed),
      rows = Math.floor(b.deep / 0.72),
      n: XY = [b.d[1], -b.d[0]],
      cols = Math.round(b.w / 0.55),
      cabbages = Math.floor(rows * (0.3 + r() * 0.3)),
      at = (u: number, v: number, up: number): V3 => {
        const x = b.x + b.d[0] * u + n[0] * v,
          y = b.y + b.d[1] * u + n[1] * v;
        return [x, ground(x, y) + up, -y];
      };
    pen.foot = -1e9;
    for (let k = 0; k < rows; k++) {
      // Earth thrown up with a spade: round on top, uneven, and falling away at both ends.
      const v0 = -b.deep / 2 + (k + 0.5) * (b.deep / rows),
        dark = 0.62 + r() * 0.16,
        ridge = Array.from({ length: cols + 1 }, (_, i) => {
          const u = -b.w / 2 + (i * b.w) / cols,
            h = i % cols ? 0.13 + r() * 0.06 : 0.01,
            off = (r() - 0.5) * 0.07;
          return [
            [0.37, -0.04],
            [0.21, 0.62],
            [0, 1],
            [-0.2, 0.64],
            [-0.36, -0.04],
          ].map(([v, t]) => at(u, v0 + v + off, t < 0 ? t : h * t));
        });
      pen.ink([dark, dark * 0.92, dark * 0.8], EARTH).skin(ridge, -1);
      const what: Sort = k < cabbages ? "cabbage" : "potato";
      for (let s = -b.w / 2 + 0.3; s < b.w / 2 - 0.2; s += what === "cabbage" ? 0.48 : 0.36)
        if (r() < 0.93) {
          const p = at(s + (r() - 0.5) * 0.08, v0 + (r() - 0.5) * 0.06, 0);
          put(what, p[0], -p[2], (what === "cabbage" ? 0.9 : 0.8) + r() * 0.4);
        }
    }
  }

  /** Bring the plants round the viewer into the buffers when they have walked on a little. */
  tick(x: number, y: number) {
    if (Math.hypot(x - this.seen[0], y - this.seen[1]) < 3) return;
    this.seen = [x, y];
    for (const s of SORTS) {
      const { mesh, at, own } = this.sets[s],
        g = mesh.geometry as THREE.InstancedBufferGeometry;
      let n = 0;
      const crop = s === "cabbage" || s === "potato";
      // The nearest first, in case there are too many.
      if (!this.winter || !crop)
        for (const [from, to] of [
          [0, 15],
          [15, REACH + 3],
        ])
          for (const p of this.all[s]) {
            if (n >= MOST[s]) break;
            const d = Math.hypot(p.x - x, p.y - y);
            if (d < from || d >= to) continue;
            at.setXYZW(n, p.x, p.h + (crop ? 0.12 : 0), -p.y, p.size);
            own.setXY(n++, p.turn, p.tone);
          }
      g.instanceCount = n;
      mesh.visible = n > 0;
      at.needsUpdate = own.needsUpdate = true;
    }
  }
}

function leafy() {
  const m = new THREE.MeshStandardMaterial({
    side: THREE.DoubleSide,
    vertexColors: true,
    roughness: 0.72,
    metalness: 0,
  });
  m.onBeforeCompile = (s) => {
    share(s);
    Object.assign(s.uniforms, WIND);
    s.vertexShader = swap(
      s.vertexShader,
      [
        "#include <common>",
        `#include <common>\nattribute vec4 aAt; attribute vec2 aOwn; attribute vec3 aLeaf; uniform float uSnow; varying vec3 vLeaf;\n${WIND_GLSL}`,
      ],
      [
        "#include <beginnormal_vertex>",
        "float cs = cos( aOwn.x ), sn = sin( aOwn.x ); mat2 spin = mat2( cs, sn, - sn, cs ); vec3 objectNormal = normal; objectNormal.xz = spin * objectNormal.xz;",
      ],
      [
        "#include <begin_vertex>",
        /* glsl */ `
	float gone = smoothstep( ${REACH}.0, ${REACH - 9}.0, distance( cameraPosition.xz, aAt.xz ) );
	vec3 transformed = position * aAt.w * gone; transformed.y *= 1.0 - 0.45 * uSnow; transformed.xz = spin * transformed.xz; vLeaf = aLeaf;
	vec2 w = windAt( aAt.xz, 0.6 ); float t = uWindRun.z, own = aOwn.x * 7.0, k = position.y * position.y * aAt.w * 1.6;
	transformed.xz += ( w * ( 0.16 + 0.1 * sin( t * 3.4 + own + aAt.x ) ) + 0.05 * length( w ) * vec2( sin( t * 5.1 + own ), cos( t * 4.3 + own ) ) ) * k; transformed += aAt.xyz;`,
      ],
    );
    s.vertexShader = swap(s.vertexShader, [
      "#include <color_vertex>",
      "#include <color_vertex>\nvColor.rgb *= aOwn.y * mix( vec3( 1.0 ), vec3( 1.25, 1.0, 0.8 ), fract( aOwn.x * 5.3 ) ); vColor.rgb = mix( vColor.rgb, vec3( 0.27, 0.215, 0.12 ) * ( 0.6 + 0.6 * aOwn.y ), uSnow * 0.9 );",
    ]);
    s.fragmentShader = swap(
      s.fragmentShader,
      ["#include <common>", "#include <common>\nuniform float uSnow, uWet; varying vec3 vLeaf;"],
      [
        "#include <color_fragment>",
        /* glsl */ `#include <color_fragment>
	float across = abs( vLeaf.x ), rib = vLeaf.z * ( 1.0 - smoothstep( 0.02, 0.1, across ) ), vein = vLeaf.z * ( 0.5 + 0.5 * sin( ( vLeaf.y * 9.0 - across * 2.2 ) * 6.283 ) );
	diffuseColor.rgb *= ( 1.0 + 0.5 * rib - 0.2 * vein ) * ( 1.0 - 0.3 * uWet );`,
      ],
      ["#include <roughnessmap_fragment>", "float roughnessFactor = mix( roughness, 0.4, uWet );"],
      // A leaf shows the same light on both sides.
      [
        "#include <normal_fragment_begin>",
        "float faceDirection = 1.0; vec3 normal = normalize( vNormal ), nonPerturbedNormal = normal;",
      ],
    );
  };
  m.customProgramCacheKey = () => "yard-leaf";
  return m;
}
