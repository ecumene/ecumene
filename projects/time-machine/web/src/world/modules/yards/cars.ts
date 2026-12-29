import * as THREE from "three";

import { share } from "../../../engine/globals";
import { pending } from "../../../engine/materials";
import { STATIC } from "../../../engine/sun";
import { END } from "../../../years";
import type { Rng } from "../../buildings/mesher";
import { enamel } from "../traffic/dress";
import { MODELS } from "../traffic/skins";
import { readGlb } from "../traffic/stock";
import type { Pose, RGB } from "./mesh";
import { NOISE, swap, WEATHER } from "./skins";

/** Cars by the years they were common: the models of the traffic module, so that those that stand and those that go are alike. They are of no maker. */
interface Form {
  model: string;
  from: number;
  to: number;
  often: number;
}
const FORMS: Form[] = [
  { model: "sedan-40", from: 1950, to: 1960, often: 2 },
  { model: "sedan-50", from: 1950, to: 1967, often: 4 },
  { model: "small-55", from: 1950, to: 1968, often: 3 },
  { model: "van-46", from: 1950, to: 1964, often: 1 },
  { model: "sedan-60", from: 1958, to: 1971, often: 6 },
  { model: "estate-60", from: 1959, to: 1973, often: 2 },
  { model: "sedan-72", from: 1968, to: 1985, often: 7 },
  { model: "pickup-85", from: 1975, to: 2009, often: 2 },
  { model: "hatch-82", from: 1978, to: 1996, often: 4 },
  { model: "sedan-88", from: 1984, to: 2007, often: 5 },
  { model: "van-90", from: 1988, to: 2012, often: 2 },
  { model: "sedan-96", from: 1994, to: END, often: 5 },
  { model: "cross-14", from: 2008, to: END, often: 6 },
];
/** Paint of a car that stood about in a year: as on the road, and up to nine years old. */
export const colour = (year: number, r: Rng): RGB => enamel(r, year - r() * 9) as RGB;

/** What a model's corners say: a surface and a paint slot, as numbered in scripts/blender/vehicles/kit.py. Colour, then roughness and metal. */
const BARE: Record<number, RGB> = {
  2: [0.034, 0.031, 0.03],
  3: [0.054, 0.032, 0.019],
  7: [0.024, 0.024, 0.024],
  8: [0.55, 0.55, 0.55],
  9: [0.127, 0.114, 0.093],
  11: [0.42, 0.4, 0.34],
};
const SLOTS: Record<number, RGB> = {
  9: [0.016, 0.016, 0.017],
  11: [0.085, 0.048, 0.028],
  12: [0.7, 0.69, 0.66],
  13: [0.035, 0.034, 0.034],
  16: [0.52, 0.52, 0.53],
  18: [0.21, 0.21, 0.2],
  20: [0.42, 0.42, 0.41],
  21: [0.2, 0.012, 0.01],
  22: [0.3, 0.26, 0.2],
  23: [0.4, 0.14, 0.015],
};
const FEEL: Record<number, [number, number]> = {
    2: [0.65, 0.4],
    3: [0.6, 0],
    6: [0.3, 0],
    7: [0.85, 0],
    8: [0.22, 0.9],
    9: [0.95, 0],
  },
  GLASS: RGB = [0.012, 0.014, 0.015];

/** How big it is, and its three geometries in the batch: for afar, near, and close by. */
interface Model {
  long: number;
  wide: number;
  levels: number[];
}
export interface Parked {
  model: string;
  pose: Pose;
  paint: RGB;
  seed: number;
}
type Mesh = {
  index: ArrayLike<number>;
  POSITION: ArrayLike<number>;
  NORMAL: ArrayLike<number>;
  _SURF: ArrayLike<number>;
};
interface Spec {
  wheels: [string, number, number, number?][];
  radius: number;
}

/** Most cars at once. The nearest are drawn better: how many up to which level, and within how many metres. */
const MOST = 132,
  FINE: [number, number][] = [
    [2, 9],
    [6, 18],
  ];

/** Cars left standing, all in one call. */
export class Cars {
  readonly mesh = new THREE.BatchedMesh(MOST, 1, 1, paintwork());
  private models = new Map<string, Model | null>();
  private asked = new Set<string>();
  private want: string[] = [];
  private all: { id: number; x: number; y: number; model: Model; level: number }[] = [];
  private seen: [number, number] = [1e9, 0];
  private room: [number, number] = [0, 0];
  constructor() {
    const m = this.mesh;
    m.castShadow = m.receiveShadow = true;
    m.layers.enable(STATIC);
    m.frustumCulled = m.matrixAutoUpdate = m.visible = false;
  }

  /** Fetch the cars of a year. */
  setYear(year: number) {
    this.want = FORMS.filter((f) => year >= f.from && year < f.to).map((f) => f.model);
    for (const name of this.want)
      if (!this.asked.has(name)) {
        this.asked.add(name);
        pending.push(
          this.load(name).catch((e) => {
            console.warn(`Parked cars: ${name}`, e);
            this.models.set(name, null);
          }),
        );
      }
  }
  get ready() {
    return this.want.every((n) => this.models.has(n));
  }

  private async load(name: string) {
    const { extras, meshes } = await readGlb(`${MODELS}${name}.glb`),
      spec = extras as unknown as Spec,
      body = meshes.get("body.0") as unknown as Mesh,
      x: number[] = [],
      z: number[] = [];
    for (let i = 0; i < body.POSITION.length; i += 3) {
      x.push(body.POSITION[i]);
      z.push(body.POSITION[i + 2]);
    }
    const front = Math.max(...x),
      back = Math.min(...x),
      forms = [0, 1, 2].map((level) =>
        whole(meshes as unknown as Map<string, Mesh>, spec, level, (front + back) / 2),
      );
    for (const g of forms) {
      this.room[0] += g.attributes.position.count;
      this.room[1] += g.index!.count;
    }
    this.mesh.setGeometrySize(...this.room);
    this.models.set(name, {
      long: front - back,
      wide: Math.max(...z) - Math.min(...z),
      levels: forms.map((g) => this.mesh.addGeometry(g)),
    });
  }

  /** One of the shapes seen on the road in a year, by chance. */
  pick(year: number, r: Rng): { model: string; long: number; wide: number } | null {
    const now = FORMS.flatMap((f) => {
      const m = year >= f.from && year < f.to && this.models.get(f.model);
      return m ? [{ ...f, ...m }] : [];
    });
    let k = r() * now.reduce((s, f) => s + f.often, 0);
    return now.find((f) => (k -= f.often) <= 0) ?? null;
  }

  put(cars: Parked[]) {
    for (const c of this.all) this.mesh.deleteInstance(c.id);
    const m = new THREE.Matrix4(),
      v = new THREE.Vector3(),
      w = v.clone(),
      u = v.clone();
    this.all = cars.slice(0, MOST).flatMap(({ model, pose: { o, x, y, z }, paint, seed }) => {
      const got = this.models.get(model);
      if (!got) return [];
      const id = this.mesh.addInstance(got.levels[0]);
      this.mesh.setMatrixAt(
        id,
        m.makeBasis(u.set(...x), v.set(...y), w.set(...z)).setPosition(...o),
      );
      this.mesh.setColorAt(id, new THREE.Vector4(...paint, seed));
      return [{ id, x: o[0], y: -o[2], model: got, level: 0 }];
    });
    this.mesh.visible = this.all.length > 0;
    this.seen = [1e9, 0];
  }

  tick(x: number, y: number) {
    if (!this.all.length || Math.hypot(x - this.seen[0], y - this.seen[1]) < 1.5) return;
    this.seen = [x, y];
    const far = (c: { x: number; y: number }) => Math.hypot(c.x - x, c.y - y);
    this.all.sort((a, b) => far(a) - far(b));
    for (const [i, c] of this.all.entries()) {
      const k = FINE.findIndex(([n, d]) => i < n && far(c) < d),
        level = k < 0 ? 0 : 2 - k;
      if (level !== c.level) {
        c.level = level;
        this.mesh.setGeometryIdAt(c.id, c.model.levels[level]);
      }
    }
  }
}

/** Body, glass and four wheels in one piece, with the middle of the car at 0. */
function whole(meshes: Map<string, Mesh>, spec: Spec, level: number, mid: number) {
  const bits = [
    { name: "body", x: 0, y: 0, z: 0, way: 1 },
    { name: "glass", x: 0, y: 0, z: 0, way: 1 },
    ...spec.wheels.map(([name, x, left, r]) => ({
      name,
      x,
      y: r ?? spec.radius,
      z: -left,
      way: left > 0 ? 1 : -1,
    })),
  ].flatMap((b) => {
    const m = meshes.get(`${b.name}.${level}`);
    return m ? [{ ...b, m }] : [];
  });
  const inner = Math.min(...spec.wheels.map((w) => Math.abs(w[2]))) - 0.13,
    n = bits.reduce((s, { m }) => s + m.POSITION.length / 3, 0),
    pos = new Float32Array(n * 3),
    nor = new Int8Array(n * 4),
    col = new Uint8Array(n * 4),
    mat = new Uint8Array(n * 4),
    idx: number[] = [];
  let k = 0;
  for (const { m, name, x, y, z, way } of bits) {
    // The floor is one slab as wide as the body, and would run through the wheels: keep it between them.
    const floor = new Set<number>();
    for (let i = 0; i < m.index.length; i += 3) {
      const t = [0, 1, 2].map((q) => m.index[i + q]),
        at = t.map((v) => m.POSITION[v * 3]);
      if (m._SURF[t[0] * 4 + 1] === 9 && Math.max(...at) - Math.min(...at) > 1.5)
        for (const v of t) floor.add(v);
    }
    for (let i = 0; i < m.index.length; i++) idx.push(m.index[i] + k);
    for (let i = 0; i < m.POSITION.length / 3; i++, k++) {
      const [px, py, pz, nx, ny, nz] = [0, 1, 2]
          .map((q) => m.POSITION[i * 3 + q])
          .concat([0, 1, 2].map((q) => m.NORMAL[i * 3 + q])),
        [skin, slot, open] = [0, 1, 2].map((q) => m._SURF[i * 4 + q]),
        lamp = slot > 19 && slot < 24;
      pos.set(
        [
          px * way + x - mid,
          py + y,
          (floor.has(i) ? Math.max(-inner, Math.min(inner, pz)) : pz) * way + z,
        ],
        k * 3,
      );
      nor.set([nx * way, ny, nz * way], k * 4);
      const c = name === "glass" ? GLASS : (SLOTS[slot] ?? BARE[skin] ?? [0.3, 0.3, 0.3]),
        [rough, metal] = name === "glass" ? [0.05, 0] : lamp ? [0.14, 0] : (FEEL[skin] ?? [0.7, 0]);
      col.set(
        [...c.map((v) => Math.sqrt(v) * 255), slot === 1 ? 255 : slot === 2 ? 128 : 0],
        k * 4,
      );
      mat.set([rough * 255, metal * 255, open, 0], k * 4);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(nor, 4, true));
  g.setAttribute("aCol", new THREE.BufferAttribute(col, 4, true));
  g.setAttribute("aMat", new THREE.BufferAttribute(mat, 4, true));
  g.setIndex(new THREE.BufferAttribute(Uint32Array.from(idx), 1));
  return g;
}

/** Paint, chrome, rubber and glass, with the dirt of gravel lots on the lower half. The batch's colour is the paint; its alpha is a number of the car's own. */
function paintwork() {
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 1 });
  m.onBeforeCompile = (s) => {
    share(s);
    s.vertexShader = swap(
      s.vertexShader,
      [
        "#include <common>",
        "#include <common>\nattribute vec4 aCol, aMat; varying vec4 vCol; varying vec3 vMat, vBody;",
      ],
      [
        "#include <begin_vertex>",
        "#include <begin_vertex>\nvCol = vec4( aCol.rgb * aCol.rgb, aCol.a ); vMat = aMat.xyz; vBody = position;",
      ],
    );
    s.fragmentShader = swap(
      s.fragmentShader,
      [
        "#include <common>",
        `#include <common>\nuniform float uSnow, uWet; varying vec4 vCol; varying vec3 vMat, vBody;\n${NOISE}`,
      ],
      [
        "#include <map_fragment>",
        /* glsl */ `
	float own = vColor.a; vec3 q = vBody + own * 41.0; float big = noise3( q * 2.3 ), fine = noise3( q * 21.0 ) * 0.6 + noise3( q * 67.0 ) * 0.4;
	vec3 paint = vCol.a > 0.4 && vCol.a < 0.6 && own < 0.3 ? vec3( 0.6, 0.59, 0.55 ) : vColor.rgb, base = vCol.a > 0.4 ? paint : vCol.rgb; float sheen = vMat.x, iron = vMat.y;
	// Rust eats the sills and the wheel arches of old ones first.
	float low = smoothstep( 0.8, 0.2, vBody.y + 0.25 * ( big - 0.5 ) ), rust = step( 0.4, vCol.a ) * smoothstep( 0.0, 0.05, fine * 0.55 + big * 0.45 - 1.02 + ( 0.12 + 0.3 * low ) * fract( own * 7.3 ) );
	base = mix( base, vec3( 0.1, 0.045, 0.024 ) * ( 0.6 + 0.8 * fine ), rust ); sheen = mix( sheen, 0.9, rust );
	float mud = clamp( low * ( 0.2 + 1.1 * fine ) * ( 0.35 + 0.65 * fract( own * 3.7 ) ) + 0.05 * fine, 0.0, 0.85 );
	base = mix( base, mix( vec3( 0.17, 0.148, 0.118 ), vec3( 0.066, 0.052, 0.038 ), uWet ), mud ); sheen = mix( sheen, 0.92, mud ); iron *= 1.0 - mud;
	diffuseColor.rgb = base * mix( 0.55, 1.0, vMat.z );`,
      ],
      ["#include <color_fragment>", ""],
      ["#include <roughnessmap_fragment>", "float roughnessFactor = clamp( sheen, 0.05, 1.0 );"],
      ["#include <metalnessmap_fragment>", "float metalnessFactor = iron;"],
      ["#include <normal_fragment_maps>", WEATHER],
    );
  };
  m.customProgramCacheKey = () => "yard-car";
  return m;
}
