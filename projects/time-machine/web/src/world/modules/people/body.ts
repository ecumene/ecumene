import { MeshoptSimplifier } from "three/addons/libs/meshopt_simplifier.module.js";

/**
 * What one dressed figure is made of, read from its GLB: the mesh in four degrees of detail and its clips as ready-made bone matrices.
 * Runs in a worker, and web/tools/people-manifest.mjs uses it too, so it may not touch the page and imports nothing of ours.
 */

/** Vertices of one degree of detail. `part` is: which picture (0 clothes, 1 head, 2 hair), garment, openness to the sky, nothing. */
export interface Level {
  position: Float32Array;
  normal: Int8Array;
  uv: Float32Array;
  bone: Uint8Array;
  weight: Uint8Array;
  part: Uint8Array;
  index: Uint32Array;
}
/**
 * `pose` holds 3 rows of 4 numbers per bone per frame, which take a vertex as modelled to where it is in the pose.
 * `foot` holds 4 numbers for the left and then the right foot per frame: the middle of its sole to the side, its lowest point, the middle ahead, and 1 while it stands still on the ground.
 */
export interface Clip {
  frames: number;
  seconds: number;
  /** Ground covered a second, in metres, when played at its own rate. */ speed: number;
  pose: Float32Array;
  foot: Float32Array;
}
export interface Body {
  /** All bones; the first `core` of them are enough for anyone seen from a distance, the rest are fingers and the face. */
  bones: number;
  core: number;
  names: string[];
  parent: number[];
  /** Where each bone starts, in the mesh as modelled. */
  origin: Float32Array;
  levels: Level[];
  clips: Record<string, Clip>;
  /** Top of the head or hat when standing, metres. */
  height: number;
  /** How far the clothes stand off the middle of someone at rest: before the chest, before the belly, beside the hip and behind the loins. */
  girth: { chest: number; belly: number; hip: number; loins: number };
  /** Garments in the order the vertices have them: name, first vertex, end. */
  pieces: Piece[];
}
export type Piece = [name: string, from: number, to: number];

interface Accessor {
  bufferView: number;
  byteOffset?: number;
  componentType: number;
  count: number;
  type: string;
  normalized?: boolean;
}
interface Node {
  name?: string;
  children?: number[];
  translation?: number[];
  rotation?: number[];
  scale?: number[];
  mesh?: number;
  extras?: { pieces?: Piece[] };
}
interface Material {
  name: string;
  pbrMetallicRoughness: {
    baseColorTexture: { index: number };
    metallicRoughnessTexture?: { index: number };
  };
  normalTexture?: { index: number };
}
interface Json {
  accessors: Accessor[];
  bufferViews: { byteOffset?: number; byteLength: number; byteStride?: number }[];
  nodes: Node[];
  materials: Material[];
  textures: { source: number }[];
  images: { bufferView: number; mimeType: string }[];
  meshes: {
    primitives: { attributes: Record<string, number>; indices: number; material: number }[];
  }[];
  skins: { joints: number[]; inverseBindMatrices: number }[];
  animations: {
    name: string;
    extras?: { speed?: number };
    channels: {
      sampler: number;
      target: { node: number; path: "translation" | "rotation" | "scale" };
    }[];
    samplers: { input: number; output: number }[];
  }[];
}
const TYPES = {
    5120: Int8Array,
    5121: Uint8Array,
    5122: Int16Array,
    5123: Uint16Array,
    5125: Uint32Array,
    5126: Float32Array,
  } as const,
  FULL: Record<number, number> = { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 };
const WIDTH: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };

export class Glb {
  readonly json: Json;
  private bin: ArrayBuffer;
  constructor(file: ArrayBuffer) {
    const d = new DataView(file),
      n = d.getUint32(12, true);
    if (d.getUint32(0, true) !== 0x46546c67) throw new Error("Not a GLB file");
    this.json = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 20, n)));
    this.bin = file.slice(28 + n);
  }
  /** Numbers of an accessor; whole numbers that stand for fractions come out as fractions. */
  read(i: number): Float32Array {
    const a = this.json.accessors[i],
      v = this.json.bufferViews[a.bufferView],
      T = TYPES[a.componentType as keyof typeof TYPES],
      w = WIDTH[a.type],
      step = (v.byteStride ?? w * T.BYTES_PER_ELEMENT) / T.BYTES_PER_ELEMENT,
      k = a.normalized ? 1 / FULL[a.componentType] : 1;
    const from = new T(
        this.bin,
        (v.byteOffset ?? 0) + (a.byteOffset ?? 0),
        (a.count - 1) * step + w,
      ),
      out = new Float32Array(a.count * w);
    for (let e = 0; e < a.count; e++)
      for (let c = 0; c < w; c++) out[e * w + c] = Math.max(-1e9, from[e * step + c] * k);
    return out;
  }
  picture(texture: number): Blob {
    const m = this.json.images[this.json.textures[texture].source],
      v = this.json.bufferViews[m.bufferView];
    return new Blob([new Uint8Array(this.bin, v.byteOffset ?? 0, v.byteLength)], {
      type: m.mimeType,
    });
  }
}

/** Matrices are kept as 3 rows of 4 numbers. */
function multiply(
  a: Float32Array,
  i: number,
  b: Float32Array,
  j: number,
  out: Float32Array,
  k: number,
) {
  for (let r = 0; r < 12; r += 4) {
    const x = a[i + r],
      y = a[i + r + 1],
      z = a[i + r + 2];
    for (let c = 0; c < 4; c++)
      out[k + r + c] =
        x * b[j + c] + y * b[j + 4 + c] + z * b[j + 8 + c] + (c === 3 ? a[i + r + 3] : 0);
  }
}
function compose(
  t: ArrayLike<number>,
  q: ArrayLike<number>,
  s: ArrayLike<number>,
  out: Float32Array,
  k: number,
) {
  const [x, y, z, w] = [q[0], q[1], q[2], q[3]],
    n = 2 / (x * x + y * y + z * z + w * w || 1);
  out[k] = (1 - n * (y * y + z * z)) * s[0];
  out[k + 1] = n * (x * y - z * w) * s[1];
  out[k + 2] = n * (x * z + y * w) * s[2];
  out[k + 3] = t[0];
  out[k + 4] = n * (x * y + z * w) * s[0];
  out[k + 5] = (1 - n * (x * x + z * z)) * s[1];
  out[k + 6] = n * (y * z - x * w) * s[2];
  out[k + 7] = t[1];
  out[k + 8] = n * (x * z - y * w) * s[0];
  out[k + 9] = n * (y * z + x * w) * s[1];
  out[k + 10] = (1 - n * (x * x + y * y)) * s[2];
  out[k + 11] = t[2];
}
/** Where a vertex is in a pose. */
function posed(
  m: Float32Array,
  at: number,
  l: Omit<Level, "index">,
  v: number,
  out: Float32Array,
  o: number,
) {
  const x = l.position[v * 3],
    y = l.position[v * 3 + 1],
    z = l.position[v * 3 + 2];
  let a = 0,
    b = 0,
    c = 0;
  for (let k = 0; k < 4; k++) {
    const w = l.weight[v * 4 + k] / 255;
    if (!w) continue;
    const j = at + l.bone[v * 4 + k] * 12;
    a += w * (m[j] * x + m[j + 1] * y + m[j + 2] * z + m[j + 3]);
    b += w * (m[j + 4] * x + m[j + 5] * y + m[j + 6] * z + m[j + 7]);
    c += w * (m[j + 8] * x + m[j + 9] * y + m[j + 10] * z + m[j + 11]);
  }
  out[o] = a;
  out[o + 1] = b;
  out[o + 2] = c;
}

/** Fingers and face, which nobody sees from across the street. */
const FINE = /Finger|Eye|Jaw|Lip|Mouth|Tongue|Masseter|Caninus|Cheek|brow|Nose/;
/** Triangles of clothes and of head (or hair) in each degree of detail after the first. */
export const DETAIL: [cloth: number, head: number][] = [
  [4300, 1100],
  [1300, 300],
  [420, 80],
];

export async function build(g: Glb, pieces: Piece[] = []): Promise<Body> {
  const { json } = g,
    skin = json.skins[0],
    up = json.nodes.map(() => -1);
  json.nodes.forEach((n, i) =>
    n.children?.forEach((c) => {
      up[c] = i;
    }),
  );
  const order: number[] = [],
    visit = (i: number) => {
      order.push(i);
      json.nodes[i].children?.forEach(visit);
    };
  up.forEach((p, i) => {
    if (p < 0) visit(i);
  });
  const label = (i: number) => json.nodes[i].name ?? "",
    fine = (i: number) => FINE.test(label(i));
  // Bones everyone needs come first, so that a distant figure's pose can stop there.
  const inFile = order.filter((n) => skin.joints.includes(n)),
    joints = [...inFile.filter((n) => !fine(n)), ...inFile.filter(fine)],
    core = joints.findIndex(fine) < 0 ? joints.length : joints.findIndex(fine),
    names = joints.map(label),
    place = new Map(joints.map((n, k) => [n, k]));
  const parent = joints.map((n) => {
    let p = up[n];
    while (p >= 0 && !place.has(p)) p = up[p];
    return p < 0 ? -1 : place.get(p)!;
  });
  const inverse = new Float32Array(joints.length * 12),
    origin = new Float32Array(joints.length * 3),
    raw = g.read(skin.inverseBindMatrices);
  joints.forEach((n, k) => {
    const m = raw.subarray(skin.joints.indexOf(n) * 16),
      o = k * 12;
    for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) inverse[o + r * 4 + c] = m[c * 4 + r];
    for (let c = 0; c < 3; c++)
      origin[k * 3 + c] = -(m[c * 4] * m[12] + m[c * 4 + 1] * m[13] + m[c * 4 + 2] * m[14]);
  });

  const mesh = json.nodes.find((n) => n.mesh !== undefined)!,
    full = vertices(
      g,
      mesh.mesh!,
      skin.joints.map((n) => place.get(n)!),
      mesh.extras?.pieces ?? pieces,
    );
  const clips: Record<string, Clip> = {};
  for (const a of json.animations) clips[a.name] = bake(g, a, order, up, place, inverse);
  const feet = soles(full, names, clips.idle ?? Object.values(clips)[0]);
  for (const c of Object.values(clips)) stand(c, full, feet, joints.length);

  // Two far apart moments of a stride tell the simplifier which points must stay, or knees and elbows would fold.
  await MeshoptSimplifier.ready;
  const walk = clips.walk ?? Object.values(clips)[0],
    n = full.position.length / 3,
    shapes = [0, 0.5].map((t) => {
      const p = new Float32Array(n * 3),
        f = Math.floor(walk.frames * t) * joints.length * 12;
      for (let v = 0; v < n; v++) posed(walk.pose, f, full, v, p, v * 3);
      return p;
    });
  const coarse = (j: number) => {
      while (j >= core) j = parent[j];
      return j;
    },
    idle = clips.idle ?? walk,
    still = new Float32Array(n * 3);
  for (let v = 0; v < n; v++) posed(idle.pose, 0, full, v, still, v * 3);
  const seen = uncovered(full, [still, ...shapes]),
    levels = [
      full,
      fewer(full, seen, shapes, ...DETAIL[0], (j) => j),
      fewer(full, seen, shapes, ...DETAIL[1], coarse),
      fewest(full, seen, names, ...DETAIL[2], coarse),
    ];
  let height = 0;
  for (let v = 0; v < n; v++) height = Math.max(height, still[v * 3 + 1]);
  return {
    bones: joints.length,
    core,
    names,
    parent,
    origin,
    levels,
    clips,
    height,
    girth: around(full, still, names, idle, origin),
    pieces: mesh.extras?.pieces ?? pieces,
  };
}

function around(
  l: Level,
  at: Float32Array,
  names: string[],
  idle: Clip,
  origin: Float32Array,
): Body["girth"] {
  const high = (n: string) => {
      const k = names.indexOf(`Bip01_${n}`),
        o = k * 12,
        m = idle.pose;
      return (
        m[o + 4] * origin[k * 3] +
        m[o + 5] * origin[k * 3 + 1] +
        m[o + 6] * origin[k * 3 + 2] +
        m[o + 7]
      );
    },
    limb = names.map((n) => /Arm|Forearm|Hand|Finger|Thigh|Calf|Foot|Head/.test(n));
  const most = (y: number, wide: number, far: (x: number, z: number) => number) => {
    let r = 0;
    for (let v = 0; v < at.length / 3; v++)
      if (Math.abs(at[v * 3 + 1] - y) < 0.035 && Math.abs(at[v * 3]) < wide && !limb[l.bone[v * 4]])
        r = Math.max(r, far(at[v * 3], at[v * 3 + 2]));
    return r;
  };
  const chest = (high("Spine1") + high("Spine2")) / 2,
    belly = high("Spine"),
    hip = high("Pelvis") + 0.06;
  return {
    chest: most(chest, 0.1, (_, z) => z),
    belly: most(belly, 0.12, (_, z) => z),
    hip: most(hip, 1, (x) => Math.abs(x)),
    loins: most(belly, 0.12, (_, z) => -z),
  };
}

/** All the figure's meshes as one. */
function vertices(g: Glb, mesh: number, bone: number[], pieces: Piece[]): Level {
  const parts = g.json.meshes[mesh].primitives.map((p) => ({
      p,
      name: g.json.materials[p.material].name,
      n: g.json.accessors[p.attributes.POSITION].count,
    })),
    n = parts.reduce((s, q) => s + q.n, 0),
    m = parts.reduce((s, q) => s + g.json.accessors[q.p.indices].count, 0);
  const out: Level = {
    position: new Float32Array(n * 3),
    normal: new Int8Array(n * 4),
    uv: new Float32Array(n * 2),
    bone: new Uint8Array(n * 4),
    weight: new Uint8Array(n * 4),
    part: new Uint8Array(n * 4),
    index: new Uint32Array(m),
  };
  let v = 0,
    i = 0;
  for (const { p, name, n } of parts) {
    const a = p.attributes,
      N = g.read(a.NORMAL),
      J = g.read(a.JOINTS_0),
      W = g.read(a.WEIGHTS_0),
      C = a.COLOR_0 === undefined ? null : g.read(a.COLOR_0),
      wide = C ? C.length / n : 0,
      which = name === "head" ? 1 : name === "hair" ? 2 : 0;
    out.position.set(g.read(a.POSITION), v * 3);
    out.uv.set(g.read(a.TEXCOORD_0), v * 2);
    for (let k = 0; k < n; k++) {
      for (let c = 0; c < 3; c++) out.normal[(v + k) * 4 + c] = Math.round(N[k * 3 + c] * 127);
      for (let c = 0; c < 4; c++) {
        out.weight[(v + k) * 4 + c] = Math.round(W[k * 4 + c] * 255);
        out.bone[(v + k) * 4 + c] = W[k * 4 + c] ? bone[J[k * 4 + c]] : 0;
      }
      const piece = which ? -1 : pieces.findIndex(([, from, to]) => k >= from && k < to);
      out.part.set(
        [which, piece < 0 ? 255 : piece, C ? Math.round(C[k * wide] * 255) : 255, 0],
        (v + k) * 4,
      );
    }
    for (const k of g.read(p.indices)) out.index[i++] = v + k;
    v += n;
  }
  return out;
}

/** Bone matrices for every frame of a clip, at the times its keys were made. */
function bake(
  g: Glb,
  a: Json["animations"][number],
  order: number[],
  up: number[],
  place: Map<number, number>,
  inverse: Float32Array,
): Clip {
  const tracks = new Map<
    number,
    Partial<Record<"translation" | "rotation" | "scale", { t: Float32Array; v: Float32Array }>>
  >();
  let time = new Float32Array(1);
  for (const c of a.channels) {
    const s = a.samplers[c.sampler],
      t = g.read(s.input);
    if (t.length > time.length) time = t as Float32Array<ArrayBuffer>;
    (tracks.get(c.target.node) ?? tracks.set(c.target.node, {}).get(c.target.node)!)[
      c.target.path
    ] = { t, v: g.read(s.output) };
  }
  const bones = place.size,
    frames = time.length,
    pose = new Float32Array(frames * bones * 12),
    local = new Float32Array(12),
    all = new Float32Array(up.length * 12),
    at = [0, 0, 0, 0],
    rest = { translation: [0, 0, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] };
  const value = (node: number, path: "translation" | "rotation" | "scale", f: number) => {
    const k = tracks.get(node)?.[path];
    if (!k) return g.json.nodes[node][path] ?? rest[path];
    const w = path === "rotation" ? 4 : 3;
    if (k.t.length === 1) return k.v;
    let i = f,
      u = 0;
    if (k.t.length !== frames) {
      i = 0;
      while (i < k.t.length - 2 && k.t[i + 1] <= time[f]) i++;
      u = Math.min(1, Math.max(0, (time[f] - k.t[i]) / (k.t[i + 1] - k.t[i])));
    }
    const j = Math.min(i + 1, k.t.length - 1);
    let dot = 0;
    for (let c = 0; c < w; c++) dot += k.v[i * w + c] * k.v[j * w + c];
    const turn = w === 4 && dot < 0 ? -1 : 1;
    for (let c = 0; c < w; c++) at[c] = k.v[i * w + c] * (1 - u) + k.v[j * w + c] * u * turn;
    return at.slice(0, w);
  };
  for (let f = 0; f < frames; f++)
    for (const n of order) {
      compose(value(n, "translation", f), value(n, "rotation", f), value(n, "scale", f), local, 0);
      if (up[n] < 0) all.set(local, n * 12);
      else multiply(all, up[n] * 12, local, 0, all, n * 12);
      const j = place.get(n);
      if (j !== undefined) multiply(all, n * 12, inverse, j * 12, pose, (f * bones + j) * 12);
    }
  return {
    frames,
    seconds: time[frames - 1],
    speed: a.extras?.speed ?? 0,
    pose,
    foot: new Float32Array(frames * 8),
  };
}

/** Vertices on the underside of the left and right foot. */
function soles(l: Level, names: string[], idle: Clip): number[][] {
  return ["_L_", "_R_"].map((side) => {
    const own = new Set(
        names.flatMap((n, k) => (n.includes(side) && /Foot|Toe/.test(n) ? [k] : [])),
      ),
      found: [number, number][] = [],
      p = new Float32Array(3);
    for (let v = 0; v < l.position.length / 3; v++) {
      let w = 0;
      for (let k = 0; k < 4; k++) if (own.has(l.bone[v * 4 + k])) w += l.weight[v * 4 + k];
      if (w > 150) {
        posed(idle.pose, 0, l, v, p, 0);
        found.push([v, p[1]]);
      }
    }
    const low = Math.min(...found.map((q) => q[1]));
    return found.filter((q) => q[1] < low + 0.03).map((q) => q[0]);
  });
}
/** Notes where the feet are in every frame, and moves the clip up or down so that whoever stands or walks in it is on the ground and not above it or in it. */
function stand(c: Clip, l: Level, feet: number[][], bones: number) {
  const p = new Float32Array(3),
    low: number[] = [],
    { foot, frames: n } = c;
  for (let f = 0; f < n; f++) {
    feet.forEach((list, s) => {
      let x = 0,
        y = Infinity,
        z = 0;
      for (const v of list) {
        posed(c.pose, f * bones * 12, l, v, p, 0);
        x += p[0];
        y = Math.min(y, p[1]);
        z += p[2];
      }
      foot.set([x / list.length, y, z / list.length, 1], f * 8 + s * 4);
    });
    low.push(Math.min(foot[f * 8 + 1], foot[f * 8 + 5]));
  }
  const by = low.sort((a, b) => a - b)[n >> 1],
    step = c.seconds / (n - 1);
  for (let k = 7; k < c.pose.length; k += 12) c.pose[k] -= by;
  for (let k = 1; k < foot.length; k += 4) foot[k] -= by;
  // In a walk made on the spot, a foot that is down slides back exactly as fast as the walker goes forward.
  if (c.speed)
    for (let f = 0; f < n; f++)
      for (const s of [0, 4]) {
        const a = ((f - 1 + n - 1) % (n - 1)) * 8 + s,
          b = ((f + 1) % (n - 1)) * 8 + s;
        foot[f * 8 + s + 3] =
          Math.abs((foot[b + 2] - foot[a + 2]) / (2 * step) + c.speed) < 0.4 * c.speed ? 1 : 0;
      }
}

/**
 * Triangles that show from anywhere round the figure. A shirt under a waistcoat or a skirt behind an apron would come through once both are made of
 * fewer and larger triangles. Found by drawing the figure from all sides into a small picture of triangle numbers, standing and in two moments of a stride.
 */
function uncovered(l: Level, shapes: Float32Array[]): Uint32Array {
  const n = l.position.length / 3,
    S = 300,
    near = new Float32Array(S * S),
    item = new Int32Array(S * S),
    seen = new Uint8Array(n),
    X = new Float32Array(n),
    Y = new Float32Array(n),
    Z = new Float32Array(n),
    ix = l.index;
  for (const at of shapes)
    for (const up of [0.05, 0.7])
      for (let k = 0; k < 12; k++) {
        const a = ((k + up) * Math.PI) / 6,
          [ca, sa, cu, su] = [Math.cos(a), Math.sin(a), Math.cos(up), Math.sin(up)];
        near.fill(-1e9);
        item.fill(-1);
        for (let v = 0; v < n; v++) {
          const x = at[v * 3],
            y = at[v * 3 + 1] - 0.9,
            z = at[v * 3 + 2],
            f = ca * x + sa * z;
          X[v] = ((ca * z - sa * x) / 2.3 + 0.5) * S;
          Y[v] = ((cu * y - su * f) / 2.3 + 0.5) * S;
          Z[v] = su * y + cu * f;
        }
        for (let i = 0; i < ix.length; i += 3) {
          const p = ix[i],
            q = ix[i + 1],
            r = ix[i + 2],
            area = (X[q] - X[p]) * (Y[r] - Y[p]) - (X[r] - X[p]) * (Y[q] - Y[p]);
          if (Math.abs(area) < 1e-6) continue;
          const x1 = Math.min(S - 1, Math.ceil(Math.max(X[p], X[q], X[r]))),
            y1 = Math.min(S - 1, Math.ceil(Math.max(Y[p], Y[q], Y[r])));
          for (let y = Math.max(0, Math.floor(Math.min(Y[p], Y[q], Y[r]))); y <= y1; y++)
            for (let x = Math.max(0, Math.floor(Math.min(X[p], X[q], X[r]))); x <= x1; x++) {
              const b = ((x - X[p]) * (Y[r] - Y[p]) - (X[r] - X[p]) * (y - Y[p])) / area,
                c = ((X[q] - X[p]) * (y - Y[p]) - (x - X[p]) * (Y[q] - Y[p])) / area;
              if (b < -0.01 || c < -0.01 || b + c > 1.01) continue;
              const d = Z[p] + b * (Z[q] - Z[p]) + c * (Z[r] - Z[p]),
                o = y * S + x;
              if (d > near[o]) {
                near[o] = d;
                item[o] = i;
              }
            }
        }
        for (const i of item) if (i >= 0) seen[ix[i]] = seen[ix[i + 1]] = seen[ix[i + 2]] = 1;
      }
  return ix.filter((_, i) => {
    const t = i - (i % 3);
    return seen[ix[t]] + seen[ix[t + 1]] + seen[ix[t + 2]] > 0;
  });
}

/** Copies the vertices used in `index`. `follow` gives the bone to go with where one is left out. */
function only(l: Level, index: number[], follow: (bone: number) => number): Level {
  const to = new Map<number, number>(),
    from: number[] = [],
    out = new Uint32Array(
      index.map((v) => to.get(v) ?? (to.set(v, from.length), from.push(v), from.length - 1)),
    );
  const take = <T extends Float32Array | Int8Array | Uint8Array>(a: T, w: number): T => {
    const r = new (a.constructor as new (n: number) => T)(from.length * w);
    from.forEach((v, k) => {
      for (let c = 0; c < w; c++) r[k * w + c] = a[v * w + c];
    });
    return r;
  };
  return {
    position: take(l.position, 3),
    normal: take(l.normal, 4),
    uv: take(l.uv, 2),
    bone: take(l.bone, 4).map(follow),
    weight: take(l.weight, 4),
    part: take(l.part, 4),
    index: out,
  };
}

/** The figure with about so many triangles, made from those in `seen`; folds and seams are kept as far as they go. */
function fewer(
  l: Level,
  seen: Uint32Array,
  shapes: Float32Array[],
  cloth: number,
  head: number,
  follow: (bone: number) => number,
): Level {
  const n = l.position.length / 3,
    wide = 5 + shapes.length * 3,
    about = new Float32Array(n * wide),
    index: number[] = [];
  let size = 0;
  for (const v of l.position) size = Math.max(size, Math.abs(v));
  for (let v = 0; v < n; v++) {
    for (let c = 0; c < 3; c++) about[v * wide + c] = l.normal[v * 4 + c] / 127;
    about[v * wide + 3] = l.uv[v * 2];
    about[v * wide + 4] = l.uv[v * 2 + 1];
    shapes.forEach((s, k) => {
      for (let c = 0; c < 3; c++) about[v * wide + 5 + k * 3 + c] = s[v * 3 + c] / size;
    });
  }
  for (const which of [0, 1, 2]) {
    const own = seen.filter((v) => l.part[v * 4] === which),
      want = Math.min(own.length, 3 * (which ? head : cloth));
    if (own.length)
      index.push(
        ...MeshoptSimplifier.simplifyWithAttributes(
          own,
          l.position,
          3,
          about,
          wide,
          [0.35, 0.35, 0.35, 1, 1, ...shapes.flatMap(() => [1, 1, 1])],
          null,
          want,
          1,
          ["Prune", "Permissive"],
        )[0],
      );
  }
  return only(l, index, follow);
}

/** The figure's outline for the far end of the street: each garment and each limb made of a few triangles of its own, so that no two run together. */
function fewest(
  l: Level,
  seen: Uint32Array,
  names: string[],
  cloth: number,
  head: number,
  follow: (bone: number) => number,
): Level {
  const groups = new Map<number, { index: number[]; area: number }>(),
    p = l.position;
  let all = 0;
  for (let i = 0; i < seen.length; i += 3) {
    const [a, b, c] = seen.subarray(i, i + 3);
    if (l.part[a * 4]) continue;
    const bone = names[l.bone[a * 4]],
      g = l.part[a * 4 + 1] * 3 + (bone.includes("_L_") ? 1 : bone.includes("_R_") ? 2 : 0),
      own = groups.get(g) ?? groups.set(g, { index: [], area: 0 }).get(g)!;
    const u = [0, 1, 2].map((k) => p[b * 3 + k] - p[a * 3 + k]),
      v = [0, 1, 2].map((k) => p[c * 3 + k] - p[a * 3 + k]),
      area = Math.hypot(
        u[1] * v[2] - u[2] * v[1],
        u[2] * v[0] - u[0] * v[2],
        u[0] * v[1] - u[1] * v[0],
      );
    own.index.push(a, b, c);
    own.area += area;
    all += area;
  }
  const index: number[] = [];
  for (const { index: own, area } of groups.values())
    if (area > all * 0.006)
      index.push(
        ...MeshoptSimplifier.simplifySloppy(
          new Uint32Array(own),
          p,
          3,
          null,
          Math.min(own.length, 3 * Math.max(8, Math.round((cloth * area) / all))),
          1,
        )[0],
      );
  const face = seen.filter((v) => l.part[v * 4] > 0);
  index.push(...MeshoptSimplifier.simplifySloppy(face, p, 3, null, 3 * head, 1)[0]);
  const out = only(l, index, follow),
    q = out.position,
    sum = new Float32Array(q.length);
  out.normal.fill(0);
  for (let i = 0; i < out.index.length; i += 3) {
    const [a, b, c] = out.index.subarray(i, i + 3),
      u = [0, 1, 2].map((k) => q[b * 3 + k] - q[a * 3 + k]),
      v = [0, 1, 2].map((k) => q[c * 3 + k] - q[a * 3 + k]),
      t = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    for (const w of [a, b, c]) for (let k = 0; k < 3; k++) sum[w * 3 + k] += t[k];
  }
  for (let v = 0; v < sum.length / 3; v++) {
    const L = Math.hypot(sum[v * 3], sum[v * 3 + 1], sum[v * 3 + 2]) || 1;
    for (let k = 0; k < 3; k++) out.normal[v * 4 + k] = Math.round((sum[v * 3 + k] / L) * 127);
  }
  return out;
}
