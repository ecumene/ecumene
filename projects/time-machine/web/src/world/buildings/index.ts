import * as THREE from "three";

import { evidence } from "../../data/known";
import type { Building, World } from "../../data/types";
import {
  BuildingState,
  CHANNELS,
  surface,
  surfaceDepth,
  type SurfaceOptions,
  type TextureSet,
} from "../../engine/materials";
import { MOVING, STATIC } from "../../engine/sun";
import { sendShape } from "../../engine/upload";
import type { Heights } from "../ground/heights";
import { glassShader } from "./glass";
import { HouseBuilder, type Built, type Row, type Site } from "./house";
import { Copies, Mesher, paneSeed, type Skin } from "./mesher";
import { inside, Occupancy, pushOut } from "./occupancy";
import { buildSpec, Placements } from "./openings";
import { roofHeight, wallTop } from "./roof";
import { resolve } from "./style";

type Sets = Record<string, TextureSet>;
interface SkinDef extends SurfaceOptions {
  set?: string;
  roughness?: number;
  /** Darkens the texture. */ tone?: number;
}

/** Which texture set and treatment each skin uses. Names refer to public/textures/manifest.json. */
const SKINS: Record<Skin, SkinDef> = {
  clapboard: { set: "clapboard-fresh", tinted: 1 },
  clapWorn: { set: "clapboard-worn", tinted: 1 },
  clapBare: { set: "clapboard-bare", tinted: 0 },
  board: { set: "wood-bare", tinted: 0.55 },
  shingleWall: { set: "shingle-old", tinted: 0.6 },
  brick: { set: "brick-red", tinted: -1 },
  brickPaint: { set: "brick-painted", tinted: 1 },
  stone: { set: "stone-rubble", tinted: -1 },
  ashlar: { set: "stone-ashlar", tinted: 0 },
  concrete: { set: "concrete-old", tinted: 0 },
  render: { set: "roughcast", tinted: 1 },
  ironclad: { set: "metal-roof", tinted: 0.5 },
  paint: { set: "painted-trim", tinted: 1 },
  shingle: { set: "shingle-old", tinted: 0, tone: 0.44 },
  shingleNew: { set: "shingle-new", tinted: 0 },
  slate: { set: "slate-roof", tinted: 0 },
  tar: { set: "felt-roof", tinted: 1 },
  metal: { set: "metal-roof", tinted: 0 },
  roofBoard: { set: "wood-bare", tinted: 0 },
  vinyl: { set: "clapboard-fresh", tinted: 1, normalScale: 0.6 },
  asbestos: { set: "roughcast", tinted: 1, normalScale: 0.3 },
  asphaltShingle: { set: "felt-roof", tinted: 1 },
  panel: { set: "concrete-old", tinted: 0.9, normalScale: 0.5 },
  brickNew: { set: "brick-red", tinted: 0.9, wear: 0.6 },
  glass: { roughness: 0.05, wear: 0 },
  iron: { roughness: 0.55, metalness: 0.7, wear: 0.5 },
  dark: { roughness: 1, tone: 0.035 },
};

const hex = (s: string) => new THREE.Color(s).toArray() as number[];

/** All buildings for all years. Geometry is built once; the state texture says which are standing and in what colours. */
export class Buildings {
  readonly group = new THREE.Group();
  readonly built: Built[] = [];
  readonly state: BuildingState;
  /** Lines of the state texture: first one for each building, then units of rows and the shopfronts of each period. */
  readonly rows: Row[] = [];
  readonly footprints = new Occupancy<number>();
  private target!: Float32Array;
  readonly row = new Map<string, number>();
  private materials = new Map<Skin, THREE.MeshStandardMaterial>();
  private depth = surfaceDepth();
  private lods: { box: THREE.Box3; near: THREE.Mesh[]; far: THREE.Mesh[] }[] = [];
  /** Lines of the state texture for each building, and the buildings of each place. */
  private lines: number[][] = [];
  private places = new Map<string, number[]>();
  /** Place that is chosen, and the one under the pointer. */
  private chosen = "";
  private pointed = "";
  /** How far each building is seen through; those that stand in the way of the chosen one; seconds until they are looked for again; and the highest roof of the year. */
  private veil: Float32Array;
  private hiding = new Set<number>();
  private rest = 0;
  private highest = 0;

  /** What the shop at a place had in its window in a year, see STOCK in data/shops.ts. */
  stock: (b: Building, year: number, unit: number) => number = () => 0;

  constructor(
    readonly world: World,
    readonly heights: Heights,
    readonly sets: Sets,
  ) {
    const plan = new Occupancy<{ b: Building; i: number }>();
    world.buildings.forEach((b) => b.parts.forEach((p, i) => plan.add(p.poly, { b, i })));
    const site: Site = {
      ground: (x, y, b) => heights.during(x, y, b.from),
      taken: (x, y, b, part) =>
        plan.find(
          x,
          y,
          (t) =>
            (t.b !== b || b.parts[t.i] !== part) &&
            Math.min(t.b.to, b.to) - Math.max(t.b.from, b.from) > 0.3 * (b.to - b.from),
        ) !== undefined,
    };
    const blocks = new Map<string, Building[]>();
    world.buildings.forEach((b, i) => {
      this.row.set(b.id, i);
      this.rows.push({ b: i, unit: 0, from: b.from, to: b.to });
      (blocks.get(b.block) ?? blocks.set(b.block, []).get(b.block)!).push(b);
    });
    for (const [name, list] of blocks) this.block(name, list, site);
    this.state = new BuildingState(this.rows.length + 1);
    this.target = new Float32Array(this.rows.length + 1);
    this.veil = new Float32Array(world.buildings.length);
    world.buildings.forEach((b, i) => {
      this.lines.push([]);
      (this.places.get(b.place) ?? this.places.set(b.place, []).get(b.place)!).push(i);
    });
    this.rows.forEach((r, i) => this.lines[r.b].push(i));
    world.buildings.forEach((b, i) => {
      b.parts.forEach((p) => this.footprints.add(p.poly, i));
    });
  }

  private material(skin: Skin) {
    let m = this.materials.get(skin);
    if (m) return m;
    const { set, ...o } = SKINS[skin],
      t = set ? this.sets[set] : null;
    if (set && !t) console.warn("No texture set", set);
    m = surface(t ?? null, {
      ...o,
      key: skin,
      roughness: o.roughness ?? (t ? 1 : 0.8),
      metalness: o.metalness ?? (t ? 1 : 0),
      ...(skin === "glass"
        ? { extra: glassShader(this.sets["glass-old"], this.sets["lace-curtain"]) }
        : {}),
    });
    if (skin === "iron") m.color.set(0x2a2826);
    else if (o.tone) m.color.setScalar(o.tone);
    this.materials.set(skin, m);
    return m;
  }

  private block(name: string, list: Building[], site: Site) {
    const m = new Mesher(),
      places = new Placements(),
      h = new HouseBuilder(m, places, site, this.rows);
    for (const b of list) this.built[this.row.get(b.id)!] = h.build(b, this.row.get(b.id)!);
    const put = (mesh: THREE.Mesh) => {
      sendShape(mesh.geometry);
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.layers.enable(STATIC);
      mesh.layers.disable(MOVING);
      mesh.customDepthMaterial = this.depth;
      mesh.matrixAutoUpdate = false;
      mesh.name = name;
      this.group.add(mesh);
    };
    for (const skin of m.buckets.keys())
      put(
        new THREE.Mesh(
          m.geometry(skin, this.sets[SKINS[skin].set ?? ""]?.size ?? 1),
          this.material(skin),
        ),
      );
    const box = new THREE.Box3();
    list.forEach((b) =>
      b.parts.forEach((p) =>
        p.poly.forEach(([x, y]) =>
          box.expandByPoint(new THREE.Vector3(x, this.heights.during(x, y, b.from), -y)),
        ),
      ),
    );
    const lod = { box, near: [] as THREE.Mesh[], far: [] as THREE.Mesh[] };
    this.lods.push(lod);
    const far = new Map<Skin, Copies>();
    for (const { spec, at, sid } of places.by.values()) {
      const seeds = at.map((x) => paneSeed(x.elements.slice(12, 15)));
      for (const [skin, geo] of buildSpec(spec)) {
        const mesh = new THREE.InstancedMesh(this.fit(geo, skin), this.material(skin), at.length);
        at.forEach((x, i) => mesh.setMatrixAt(i, x));
        geo.setAttribute("aSid", new THREE.InstancedBufferAttribute(new Uint16Array(sid), 1));
        if (geo.attributes.aPane)
          geo.setAttribute("aSeed", new THREE.InstancedBufferAttribute(new Float32Array(seeds), 1));
        mesh.computeBoundingSphere();
        put(mesh);
        mesh.layers.set(0);
        lod.near.push(mesh);
      }
      for (const [skin, geo] of buildSpec(spec, true)) {
        this.fit(geo, skin);
        const c = far.get(skin) ?? far.set(skin, new Copies()).get(skin)!;
        at.forEach((x, i) => c.add(geo, x, sid[i], seeds[i]));
        geo.dispose();
      }
    }
    // Fixed shadows need no glazing bars, so only the simple version casts them.
    for (const [skin, c] of far) {
      const mesh = new THREE.Mesh(c.geometry(), this.material(skin));
      put(mesh);
      mesh.layers.set(STATIC);
      lod.far.push(mesh);
    }
  }

  /** Texture coordinates in metres to repeats of the skin's texture. */
  private fit(g: THREE.BufferGeometry, skin: Skin) {
    const size = this.sets[SKINS[skin].set ?? ""]?.size ?? 1,
      uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / size, uv.getY(i) / size);
    return g;
  }

  /** Full windows on blocks near the viewer, and near what they go round; simple ones further off. */
  detail(eye: THREE.Vector3, round?: THREE.Vector3, reach = 48) {
    for (const l of this.lods) {
      const near =
        l.box.distanceToPoint(eye) < reach || (!!round && l.box.distanceToPoint(round) < 14);
      for (const m of l.near) m.visible = near;
      for (const m of l.far)
        if (near) m.layers.disable(0);
        else m.layers.enable(0);
    }
  }

  stands(i: number, year: number) {
    const b = this.world.buildings[i];
    return b && year >= b.from && year < b.to;
  }

  /** The buildings of a place that stand in a year, or, when none does, those of the year nearest to it. */
  standing(place: string, year: number) {
    const all = this.places.get(place) ?? [],
      now = all.filter((i) => this.stands(i, year));
    if (now.length) return now;
    const away = (i: number) => {
        const b = this.world.buildings[i];
        return year < b.from ? b.from - year : year - b.to + 1;
      },
      least = Math.min(...all.map(away));
    return all.filter((i) => away(i) === least);
  }

  /** Space taken up by some buildings, leaving out sheds in the yard. */
  space(list: number[]) {
    const box = new THREE.Box3(),
      p = new THREE.Vector3();
    for (const i of list) {
      const { b, top } = this.built[i],
        house = b.parts.filter((v) => v.kind !== "out");
      for (const { poly } of house.length ? house : b.parts)
        for (const [x, y] of poly)
          box.expandByPoint(p.set(x, this.heights.at(x, y), -y)).expandByPoint(p.set(x, top, -y));
    }
    return box;
  }

  /** Meshes with the shapes of a place, whatever else is in them. */
  meshes(place: string) {
    const blocks = new Set(
      (this.places.get(place) ?? []).map((i) => this.world.buildings[i].block),
    );
    return this.group.children.filter(
      (m) => blocks.has(m.name) && !(m instanceof THREE.InstancedMesh),
    ) as THREE.Mesh[];
  }

  /** The bare walls of some buildings, closed where the doors and windows are. */
  walls(list: number[]) {
    const at: number[] = [],
      row: number[] = [];
    for (const i of list)
      for (const { poly, planes } of this.built[i].planes)
        poly.forEach((a, k) => {
          const c = poly[(k + 1) % poly.length],
            L = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1,
            up = wallTop(a, c, planes).map(({ s, h }) => {
              const x = a[0] + ((c[0] - a[0]) * s) / L,
                y = a[1] + ((c[1] - a[1]) * s) / L;
              return [
                [x, h, -y],
                [x, Math.min(h, this.heights.at(x, y)), -y],
              ];
            });
          for (let j = 1; j < up.length; j++) {
            const [p, q] = up[j - 1],
              [r, s] = up[j];
            at.push(...p, ...q, ...r, ...r, ...q, ...s);
            row.push(i, i, i, i, i, i);
          }
        });
    return new THREE.BufferGeometry()
      .setAttribute("position", new THREE.Float32BufferAttribute(at, 3))
      .setAttribute("aSid", new THREE.Float32BufferAttribute(row, 1));
  }

  /** Highlight a place because it is chosen, or because the pointer is on it. */
  choose(place = "") {
    const was = this.chosen;
    this.chosen = place;
    for (const p of [was, place]) this.places.get(p)?.forEach((i) => this.shine(i));
  }
  point(place = "") {
    const was = this.pointed;
    this.pointed = place;
    for (const p of [was, place]) this.places.get(p)?.forEach((i) => this.shine(i));
  }
  private shine(i: number) {
    const { place } = this.world.buildings[i],
      v = this.veil[i],
      g = place === this.chosen ? 1 : v > 0 ? -v : place === this.pointed ? 0.55 : 0;
    for (const r of this.lines[i]) this.state.glow(r, g);
  }

  /** Let the eye see through whatever stands before the chosen building. Without an eye nothing is seen through. */
  reveal(dt: number, year: number, eye?: THREE.Vector3) {
    if ((this.rest -= dt) <= 0) {
      this.rest = 0.12;
      const met = new Map<number, number>();
      if (eye && this.chosen)
        for (const p of this.sights(eye, year))
          for (const i of this.between(p, eye, year)) met.set(i, (met.get(i) ?? 0) + 1);
      // A single line of sight may just touch a corner. What is seen through already stays so until nothing is behind it, or it would flicker.
      const next = new Set<number>();
      for (const [i, n] of met) if (n > 1 || this.veil[i] > 0) next.add(i);
      this.hiding = next;
    }
    for (let i = 0; i < this.veil.length; i++) {
      const v = this.veil[i],
        to = this.hiding.has(i) ? 1 : 0;
      if (v !== to) {
        this.veil[i] = to > v ? Math.min(to, v + dt * 3.2) : Math.max(to, v - dt * 3.2);
        this.shine(i);
      }
    }
  }

  /** Points on the walls of the chosen building that face the eye, low and high; its middle when none does. */
  private sights(eye: THREE.Vector3, year: number) {
    const out: THREE.Vector3[] = [],
      list = (this.places.get(this.chosen) ?? []).filter((i) => this.stands(i, year));
    for (const i of list) {
      const { b, top } = this.built[i],
        foot = this.heights.at(...b.parts[0].poly[0]),
        up = [0.25, 0.6, 0.95].map((k) => foot + (top - foot) * k);
      for (const { kind, poly, party } of b.parts)
        if (kind !== "out" || b.parts.length < 2)
          poly.forEach((a, k) => {
            const c = poly[(k + 1) % poly.length],
              u = c[0] - a[0],
              v = c[1] - a[1],
              L = Math.hypot(u, v);
            if (party.includes(k) || L < 1 || (eye.x - a[0]) * v - (-eye.z - a[1]) * u <= 0) return;
            for (const t of [0.2, 0.5, 0.8])
              for (const h of up)
                out.push(
                  new THREE.Vector3(
                    a[0] + u * t + (v / L) * 0.4,
                    h,
                    -(a[1] + v * t - (u / L) * 0.4),
                  ),
                );
          });
    }
    if (!out.length && list.length) {
      const mid = this.space(list).getCenter(new THREE.Vector3());
      out.push(mid, mid.clone().setY(mid.y + 1.5), mid.clone().setY(mid.y - 1.5));
    }
    const most = 36,
      step = Math.ceil(out.length / most);
    return out.filter((_, i) => i % step === 0);
  }

  /** Buildings a line from a wall to the eye goes through. */
  private between(p: THREE.Vector3, eye: THREE.Vector3, year: number) {
    const met = new Set<number>(),
      d = eye.clone().sub(p),
      far = d.length(),
      q = new THREE.Vector3();
    d.divideScalar(far);
    for (let t = 0.3; t < far; t += 0.5) {
      q.copy(p).addScaledVector(d, t);
      if (q.y > this.highest) break;
      const i = this.at(q.x, -q.z, year);
      if (
        i !== undefined &&
        !met.has(i) &&
        this.world.buildings[i].place !== this.chosen &&
        this.built[i].planes.some(
          (v) => inside(v.poly, q.x, -q.z) && q.y < roofHeight(v.planes, q.x, -q.z) + 0.3,
        )
      )
        met.add(i);
    }
    return met;
  }

  /** Show the town as it stood in a year. Returns true if anything changed. */
  setYear(year: number, now = false) {
    let changed = false;
    this.rows.forEach(({ b: n, unit, from, to }, i) => {
      const b = this.world.buildings[n],
        on = this.stands(n, year) && year >= from && year < to ? 1 : 0;
      if (this.target[i] !== on) {
        this.target[i] = on;
        changed = true;
      }
      if (now) this.state.here(i, on);
      const main = b.parts.find((p) => p.kind === "main") ?? b.parts[0];
      let look = b.look ?? {};
      for (const [y, l] of b.looks ?? []) if (year >= y) look = { ...look, ...l };
      const { colours: c, coat, felt } = resolve(b, main, look, year, unit);
      CHANNELS.forEach((k, j) =>
        this.state.set(i, j + 1, [...hex(c[k]), k === "wall" ? coat : k === "roof" ? felt : 1]),
      );
      this.state.set(
        i,
        0,
        [evidence(b, year), ((n + unit * 31) % 97) + 100 * this.stock(b, year, unit)],
        2,
      );
    });
    this.highest = Math.max(...this.built.map((v, i) => (this.stands(i, year) ? v.top : 0)));
    for (const v of this.built) {
      v.signs = v.all.signs.filter((s) => year >= s.from && year < s.to);
      v.doors = v.all.doors.filter((s) => year >= s.from && year < s.to).map((s) => s.at);
    }
    return changed;
  }

  /** Fade buildings in and out. Returns true when one of them starts or stops throwing a shadow, which is half way. */
  tick(dt: number) {
    let turned = false;
    for (let i = 0; i < this.rows.length; i++) {
      const now = this.state.data[i * (CHANNELS.length + 1) * 4],
        to = this.target[i];
      if (now !== to) {
        const v = now + Math.sign(to - now) * dt * 1.8,
          next = to > now ? Math.min(to, v) : Math.max(to, v);
        this.state.here(i, next);
        if (now < 0.5 !== next < 0.5) turned = true;
      }
    }
    return turned;
  }

  /** Building under a point of the town in a year. */
  at(x: number, y: number, year: number) {
    return this.footprints.find(x, y, (i) => this.stands(i, year));
  }

  /** Keep a walker of radius r out of the walls. */
  clear(x: number, y: number, r: number, year: number): [number, number] {
    const near = new Set<[number, number][]>();
    for (const [dx, dy] of [
      [0, 0],
      [1, 1],
      [1, -1],
      [-1, 1],
      [-1, -1],
    ])
      for (const { poly, tag } of this.footprints.near(x + dx, y + dy))
        if (this.stands(tag, year)) near.add(poly);
    return pushOut(near, x, y, r);
  }

  /** First building a ray meets: walks along the ray until it is below a roof. */
  pick(
    o: THREE.Vector3,
    d: THREE.Vector3,
    year: number,
    far = 260,
  ): { i: number; at: THREE.Vector3 } | null {
    const p = new THREE.Vector3();
    for (let t = 0.2; t < far; t += t < 40 ? 0.15 : 0.4) {
      p.copy(o).addScaledVector(d, t);
      if (p.y < this.heights.at(p.x, -p.z) - 0.2) return null;
      const i = this.at(p.x, -p.z, year);
      if (
        i !== undefined &&
        this.veil[i] < 0.5 &&
        this.built[i]?.planes.some((q) => p.y < roofHeight(q.planes, p.x, -p.z) + 0.6)
      )
        return { i, at: p.clone() };
    }
    return null;
  }
}
