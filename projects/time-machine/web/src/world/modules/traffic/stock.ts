import * as THREE from "three";

import { bytes } from "../../../engine/files";
import { pending } from "../../../engine/materials";
import { MOVING } from "../../../engine/sun";
import { glassMaterial, LOOK, vehicleMaterial } from "./material";
import { MODELS, type Skins } from "./skins";

/** What scripts/blender/vehicles/build.py says about a model. Points are metres forward, to the left, and up. */
export interface Spec {
  name: string;
  title: string;
  parts: string[];
  /** Where each part stands: forward, left, up, nose-up degrees, turn to the left in degrees. */
  at?: Record<string, [number, number, number, number?, number?][]>;
  /** Part, forward, left, height of the axle (the wheel's radius when left out). */
  wheels?: [string, number, number, number?][];
  radius?: number;
  radii?: Record<string, number>;
  /** Forward position of the horse's middle, or of the pole for a pair. */
  horse?: number;
  /** Where the load goes: middle, height, length, width. */
  deck?: [number, number, number, number];
  /** Front axle that turns under the body, about this forward position. */
  fore?: number;
  /** Seats: forward, left, height, and who sits there. */
  seats?: [number, number, number, string][];
  size: [number, number, number];
  tail: number;
  tip: number;
  /** Parts that are chosen among and stand at the deck, not at the vehicle's own origin. */
  loose?: string[];
  [k: string]: unknown;
}
/** Geometry of one part: far, middling and near. */
export interface Part {
  levels: THREE.BufferGeometry[];
  solid: number[];
  clear: boolean;
}
export interface Model {
  spec: Spec;
  parts: Map<string, Part>;
}

type Arrays = Record<
  string,
  Float32Array | Int16Array | Int8Array | Uint8Array | Uint16Array | Uint32Array
>;
const KIND: Record<
  number,
  [
    new (
      b: ArrayBuffer,
      o: number,
      n: number,
    ) => Float32Array | Int16Array | Int8Array | Uint8Array | Uint16Array | Uint32Array,
    number,
  ]
> = {
  5126: [Float32Array, 4],
  5125: [Uint32Array, 4],
  5123: [Uint16Array, 2],
  5122: [Int16Array, 2],
  5121: [Uint8Array, 1],
  5120: [Int8Array, 1],
};
const COUNT: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };

/** Read a GLB written by scripts/blender/vehicles/pack.py: its extras, the plain arrays of every mesh, and any table of numbers it mentions. */
export async function readGlb(url: string): Promise<{
  extras: Record<string, unknown>;
  meshes: Map<string, Arrays>;
  numbers: (accessor: number) => Arrays[string];
}> {
  const buf = await bytes(url),
    dv = new DataView(buf),
    n = dv.getUint32(12, true),
    j = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, n))),
    bin = 28 + n,
    meshes = new Map<string, Arrays>();
  const read = (i: number) => {
    const a = j.accessors[i],
      v = j.bufferViews[a.bufferView],
      [T, size] = KIND[a.componentType],
      c = COUNT[a.type],
      stride = v.byteStride ?? c * size,
      from = bin + v.byteOffset;
    if (stride === c * size) return new T(buf, from, a.count * c);
    const wide = new T(buf, from, (a.count * stride) / size),
      out = new (wide.constructor as new (n: number) => typeof wide)(a.count * c),
      w = stride / size;
    for (let k = 0; k < a.count; k++) for (let q = 0; q < c; q++) out[k * c + q] = wide[k * w + q];
    return out;
  };
  for (const node of j.nodes)
    if (node.mesh !== undefined) {
      const p = j.meshes[node.mesh].primitives[0],
        out: Arrays = { index: read(p.indices) };
      for (const [k, i] of Object.entries<number>(p.attributes)) out[k] = read(i);
      if (node.scale) {
        const s = node.scale[0];
        out.POSITION = Float32Array.from(out.POSITION, (x) => x * s);
      }
      meshes.set(node.name, out);
    }
  return { extras: j.scenes[0].extras, meshes, numbers: read };
}

export function geometry(a: Arrays): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(a.POSITION, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(a.NORMAL, 3, true));
  g.setAttribute("uv", new THREE.BufferAttribute(a.TEXCOORD_0, 2));
  g.setAttribute("aSurf", new THREE.BufferAttribute(a._SURF, 4));
  g.setIndex(new THREE.BufferAttribute(Uint32Array.from(a.index), 1));
  return g;
}

/** Everything of one kind of material, drawn in one call: a batch of geometry and a table of how each instance looks. */
class Batch {
  readonly mesh: THREE.BatchedMesh;
  readonly look: Float32Array;
  private readonly table: THREE.DataTexture;
  private verts = 0;
  private indices = 0;
  constructor(
    readonly max: number,
    make: (look: THREE.IUniform, row: string) => THREE.Material,
  ) {
    this.look = new Float32Array(max * LOOK * 4);
    this.table = new THREE.DataTexture(this.look, LOOK, max, THREE.RGBAFormat, THREE.FloatType);
    this.mesh = new THREE.BatchedMesh(
      max,
      1,
      1,
      make({ value: this.table }, "int( getIndirectIndex( gl_DrawID ) )"),
    );
    this.mesh.frustumCulled = this.mesh.visible = false;
  }
  /** Take in the geometry of some models at once, so the buffers grow only once. */
  take(parts: Part[]) {
    const all = parts.flatMap((p) => p.levels);
    if (!all.length) return;
    this.verts += all.reduce((s, g) => s + g.attributes.position.count, 0);
    this.indices += all.reduce((s, g) => s + g.index!.count, 0);
    this.mesh.setGeometrySize(this.verts, this.indices);
    for (const p of parts) {
      p.solid = p.levels.map((g) => this.mesh.addGeometry(g));
      p.levels = [];
    }
    this.mesh.visible = true;
  }
  touch() {
    this.table.needsUpdate = true;
  }
}

const HIDE = new THREE.Matrix4().makeScale(0, 0, 0);

/** One part of one vehicle in the scene. */
export class Piece {
  private level = -1;
  private on = true;
  readonly id: number;
  constructor(
    private readonly batch: Batch,
    readonly part: Part,
  ) {
    this.id = batch.mesh.addInstance(part.solid[0]);
    batch.mesh.setMatrixAt(this.id, HIDE);
  }
  place(m: THREE.Matrix4) {
    this.batch.mesh.setMatrixAt(this.id, m);
  }
  detail(level: number) {
    const n = Math.min(level, this.part.solid.length - 1);
    if (n !== this.level) {
      this.level = n;
      this.batch.mesh.setGeometryIdAt(this.id, this.part.solid[n]);
    }
  }
  show(on: boolean) {
    if (on !== this.on) {
      this.on = on;
      this.batch.mesh.setVisibleAt(this.id, on);
    }
  }
  paint(l: Look, lift: number) {
    const t = this.batch.look,
      k = this.id * LOOK * 4;
    t.set(l.paint[0], k);
    t[k + 3] = l.dirt;
    t.set(l.paint[1], k + 4);
    t[k + 7] = l.age;
    t.set(l.paint[2], k + 8);
    t[k + 11] = l.snow;
    t[k + 12] = l.seed;
    t[k + 13] = l.here;
    t[k + 14] = l.lamps;
    t[k + 15] = lift;
    this.batch.touch();
  }
  /** How much of it is there, 0 to 1. */
  here(v: number) {
    const k = this.id * LOOK * 4 + 13;
    if (this.batch.look[k] !== v) {
      this.batch.look[k] = v;
      this.batch.touch();
    }
  }
  free() {
    this.batch.mesh.deleteInstance(this.id);
  }
}

/** How one vehicle looks: three paints (linear), and how dirty, worn and snowy it is, 0 to 1. */
export interface Look {
  paint: [Rgb, Rgb, Rgb];
  dirt: number;
  age: number;
  snow: number;
  seed: number;
  here: number;
  lamps: number;
}
export type Rgb = [number, number, number];

/** All vehicle models that have been loaded, and the two calls that draw them. */
export class Stock {
  readonly group = new THREE.Group();
  readonly models = new Map<string, Model>();
  private readonly solid: Batch;
  private readonly clear: Batch;
  constructor(readonly skins: Skins) {
    this.solid = new Batch(3600, (l, r) => vehicleMaterial(skins, l, r, "batch"));
    this.clear = new Batch(800, glassMaterial);
    const m = this.solid.mesh;
    m.castShadow = m.receiveShadow = true;
    m.layers.enable(MOVING);
    this.clear.mesh.receiveShadow = true;
    this.clear.mesh.renderOrder = 2;
    this.group.add(m, this.clear.mesh);
  }

  /** Fetch models that are not here yet. */
  async load(names: Iterable<string>) {
    const want = [...new Set(names)].filter((n) => !this.models.has(n));
    if (!want.length) return;
    const work = Promise.all(
      want.map(async (name) => {
        const { extras, meshes } = await readGlb(`${MODELS}${name}.glb`),
          parts = new Map<string, Part>(),
          spec = extras as unknown as Spec;
        for (const p of spec.parts) {
          const levels = [0, 1, 2].flatMap((d) => {
            const a = meshes.get(`${p}.${d}`);
            return a ? [geometry(a)] : [];
          });
          if (levels.length) parts.set(p, { levels, solid: [], clear: p === "glass" });
        }
        return { spec, parts };
      }),
    );
    pending.push(work.catch(() => {}));
    const got = (await work).filter((m) => !this.models.has(m.spec.name)),
      all = got.flatMap((m) => [...m.parts.values()]);
    this.solid.take(all.filter((p) => !p.clear));
    this.clear.take(all.filter((p) => p.clear));
    for (const m of got) this.models.set(m.spec.name, m);
  }

  piece(model: string, part: string): Piece | null {
    const p = this.models.get(model)?.parts.get(part);
    return p ? new Piece(p.clear ? this.clear : this.solid, p) : null;
  }
}
