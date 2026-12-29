import * as THREE from "three";

import { share } from "../../../engine/globals";
import { STATIC } from "../../../engine/sun";
import { rng, type Rng, type V3 } from "../../buildings/mesher";
import { WIND, WIND_GLSL } from "../air/wind";
import type { Card } from "./cards";
import { between } from "./mesh";
import { swap } from "./skins";

export interface Tree {
  x: number;
  y: number;
  tall: number;
  seed: number;
  kind: "hall" | "island" | "slope";
}
const VIEWS = [{ id: "look-hf628" }, { id: "look-hf632" }];
export const TREES: Record<Tree["kind"], Card> = {
  hall: {
    title: "Maple in front of City Hall",
    basis: "photo",
    cites: VIEWS,
    text: "Photographs from the late 1980s or 1990s show a big round tree in front of City Hall. Its kind, and how tall it was in each year, are guesses.",
  },
  island: {
    title: "Young tree",
    basis: "guess",
    text: "An air photograph of the late 1980s shows small trees on the grass islands of the new roads. Just where each one stood is a guess.",
  },
  slope: {
    title: "Tree on the slope",
    basis: "guess",
    text: "Trees came back to the cleared hillside in the last quarter of the century. Where they stood, and what kind they were, are guesses.",
  },
};
const FORMS = 3,
  MOST = 60;

/** A broad-leaved tree one unit high: limbs that fork, and leaves in bunches round their ends. */
function grow(r: Rng) {
  const wood: { p: number[]; n: number[]; i: number[] } = { p: [], n: [], i: [] },
    leaf: { p: number[]; n: number[]; c: number[]; u: number[]; i: number[] } = {
      p: [],
      n: [],
      c: [],
      u: [],
      i: [],
    },
    tips: V3[] = [],
    mid: V3 = [0, 0.62, 0];
  const rod = (a: V3, b: V3, ra: number, rb: number, n: number) => {
    const P = between(a, b),
      s = wood.p.length / 3;
    for (let k = 0; k <= n; k++) {
      const t = (k / n) * Math.PI * 2,
        d = [0, 1, 2].map((e) => P.y[e] * Math.cos(t) + P.z[e] * Math.sin(t));
      for (const [q, w] of [
        [a, ra],
        [b, rb],
      ] as const) {
        wood.p.push(...q.map((v, e) => v + d[e] * w));
        wood.n.push(...d);
      }
    }
    for (let k = 0; k < n; k++) {
      const j = s + k * 2;
      wood.i.push(j, j + 2, j + 1, j + 1, j + 2, j + 3);
    }
  };
  const branch = (a: V3, d: V3, L: number, w: number, deep: number) => {
    const b = a.map((v, e) => v + d[e] * L) as V3;
    rod(a, b, w, w * 0.68, deep > 1 ? 4 : 6);
    if (deep > 1) tips.push(b, a.map((v, e) => v + d[e] * L * 0.55) as V3);
    if (deep > 3) return;
    for (let k = 0, n = deep ? 3 : 5, o = r() * 6; k < n; k++) {
      const t = o + (k / n) * 6.283 + r() * 0.7,
        out = 0.55 + r() * 0.35,
        e: V3 = [
          d[0] * 0.75 + Math.cos(t) * out,
          d[1] * 0.75 + 0.22 + r() * 0.2,
          d[2] * 0.75 + Math.sin(t) * out,
        ],
        m = Math.hypot(...e);
      branch(
        b,
        e.map((v) => v / m) as V3,
        (deep ? 0.72 : 0.62) * L * (0.8 + r() * 0.4),
        w * 0.62,
        deep + 1,
      );
    }
  };
  branch([0, -0.02, 0], [(r() - 0.5) * 0.08, 1, (r() - 0.5) * 0.08], 0.29, 0.021, 0);
  for (let k = 0; k < 430; k++) {
    const t = tips[Math.floor(r() * tips.length)],
      p = t.map((v) => v + (r() - 0.5) * 0.13) as V3,
      o = [p[0] - mid[0], (p[1] - mid[1]) * 0.95, p[2] - mid[2]],
      far = Math.hypot(...o) || 1,
      size = 0.052 + r() * 0.03,
      s = leaf.p.length / 3;
    if (p[1] < 0.3) continue;
    const a = r() * 6.283,
      b = r() * 1.2 - 0.6,
      X = [Math.cos(a), b * 0.5, Math.sin(a)],
      Y = [-Math.sin(a) * b, 1 - 0.4 * Math.abs(b), Math.cos(a) * b],
      k0 = Math.min(1, 0.42 + far * 1.5 + (p[1] - 0.6) * 0.35) * (0.8 + r() * 0.35),
      flip = r() < 0.5 ? 1 : 0;
    for (const [u, v] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ]) {
      leaf.p.push(...p.map((c, e) => c + (X[e] * u + Y[e] * v) * size));
      leaf.n.push(...o.map((c, e) => c / far + (e === 1 ? 0.25 : 0)));
      leaf.c.push(k0, k0, k0 * (0.85 + 0.15 * r()));
      leaf.u.push(flip ? (1 - u) / 2 : (u + 1) / 2, (v + 1) / 2);
    }
    leaf.i.push(s, s + 1, s + 2, s, s + 2, s + 3);
  }
  const make = (o: { p: number[]; n: number[]; i: number[] }) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(o.p, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(o.n, 3));
    g.setIndex(o.i);
    return g;
  };
  const leaves = make(leaf);
  leaves.setAttribute("color", new THREE.Float32BufferAttribute(leaf.c, 3));
  leaves.setAttribute("uv", new THREE.Float32BufferAttribute(leaf.u, 2));
  return { wood: make(wood), leaves };
}

/** A bunch of maple leaves, drawn. */
function bunch() {
  const S = 512,
    c = new OffscreenCanvas(S, S).getContext("2d")!,
    r = rng("bunch");
  for (let k = 0; k < 170; k++) {
    const a = r() * 6.283,
      d = Math.sqrt(r()) * S * 0.41,
      x = S / 2 + Math.cos(a) * d,
      y = S / 2 + Math.sin(a) * d,
      w = 19 + r() * 15,
      g = 0.5 + r() * 0.6;
    c.save();
    c.translate(x, y);
    c.rotate(r() * 6.283);
    c.fillStyle = `rgb(${84 * g},${112 * g},${46 * g})`;
    c.beginPath();
    for (let i = 0; i < 10; i++) {
      const t = (i / 10) * 6.283,
        q = i % 2 ? 0.5 : i === 0 ? 1.15 : 0.95;
      c.lineTo(Math.cos(t) * w * q, Math.sin(t) * w * q);
    }
    c.closePath();
    c.fill();
    c.strokeStyle = `rgba(150,170,90,${0.35 * g})`;
    c.lineWidth = 1.6;
    c.beginPath();
    c.moveTo(-w * 0.5, 0);
    c.lineTo(w, 0);
    c.stroke();
    c.restore();
  }
  const t = new THREE.CanvasTexture(c.canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Trees that came with the cleared ground and the new roads. */
export class Trees {
  readonly group = new THREE.Group();
  private forms: { wood: THREE.InstancedMesh; leaves: THREE.InstancedMesh }[];
  private bare = false;
  constructor() {
    const bark = new THREE.MeshStandardMaterial({ color: 0x6b6157, roughness: 0.95 }),
      green = foliage();
    this.forms = Array.from({ length: FORMS }, (_, k) => {
      const g = grow(rng(`tree${k}`)),
        mesh = (geo: THREE.BufferGeometry, m: THREE.Material) => {
          const o = new THREE.InstancedMesh(geo, m, MOST);
          o.count = 0;
          o.frustumCulled = false;
          o.castShadow = o.receiveShadow = true;
          o.layers.enable(STATIC);
          this.group.add(o);
          return o;
        };
      return { wood: mesh(g.wood, bark), leaves: mesh(g.leaves, green) };
    });
  }
  set winter(on: boolean) {
    this.bare = on;
    for (const f of this.forms) f.leaves.visible = !on;
  }
  put(all: Tree[], ground: (x: number, y: number) => number) {
    const m = new THREE.Matrix4(),
      q = new THREE.Quaternion(),
      up = new THREE.Vector3(0, 1, 0),
      tone = new THREE.Color();
    this.forms.forEach((f, k) => {
      const some = all.filter((t) => t.seed % FORMS === k).slice(0, MOST);
      some.forEach((t, i) => {
        const r = rng(`tree${t.seed}/${t.x.toFixed(0)}`),
          wide = t.tall * (0.92 + r() * 0.24);
        m.compose(
          new THREE.Vector3(t.x, ground(t.x, t.y), -t.y),
          q.setFromAxisAngle(up, r() * 6.283),
          new THREE.Vector3(wide, t.tall, wide),
        );
        f.wood.setMatrixAt(i, m);
        f.leaves.setMatrixAt(i, m);
        f.leaves.setColorAt(i, tone.setRGB(0.85 + r() * 0.4, 0.9 + r() * 0.25, 0.7 + r() * 0.4));
      });
      for (const o of [f.wood, f.leaves]) {
        o.count = some.length;
        o.instanceMatrix.needsUpdate = true;
        if (o.instanceColor) o.instanceColor.needsUpdate = true;
        o.visible = some.length > 0 && !(o === f.leaves && this.bare);
      }
    });
  }
}

function foliage() {
  const m = new THREE.MeshStandardMaterial({
    map: bunch(),
    alphaTest: 0.42,
    side: THREE.DoubleSide,
    vertexColors: true,
    roughness: 0.78,
  });
  m.onBeforeCompile = (s) => {
    share(s);
    Object.assign(s.uniforms, WIND);
    s.vertexShader = swap(
      s.vertexShader,
      ["#include <common>", `#include <common>\n${WIND_GLSL}`],
      [
        "#include <begin_vertex>",
        /* glsl */ `vec3 transformed = position;
	vec4 foot = instanceMatrix[ 3 ]; vec2 w = windAt( foot.xz, 8.0 ); float t = uWindRun.z, own = foot.x + position.x * 31.0 + position.z * 23.0;
	transformed.xz += w * 0.0016 * position.y * ( 1.0 + 0.6 * sin( t * 1.3 + foot.z ) ) + 0.0011 * length( w ) * vec2( sin( t * 4.7 + own ), cos( t * 4.1 + own * 1.3 ) );`,
      ],
    );
    // Leaves let the light through, so both sides are lit as the crown is.
    s.fragmentShader = swap(s.fragmentShader, [
      "#include <normal_fragment_begin>",
      "float faceDirection = 1.0; vec3 normal = normalize( vNormal ), nonPerturbedNormal = normal;",
    ]);
  };
  m.customProgramCacheKey = () => "yard-foliage";
  return m;
}
