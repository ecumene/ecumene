import * as THREE from "three";

import type { Footway, Street, Surface } from "../../data/types";
import { pending } from "../../engine/materials";
import { STATIC } from "../../engine/sun";
import { sendPicture, sendShape } from "../../engine/upload";
import type { Ctx, Layer } from "../layer";
import {
  groundMaterial,
  pavingArrays,
  PavingTable,
  type GroundUniforms,
  type LayerName,
  type Paving,
} from "./paving";
import { stairs } from "./stairs";

const KERB = 0.13;
const LAID: Record<
  Surface,
  { main: LayerName; rut: LayerName; ruts: number; wet: number; muck: number }
> = {
  mud: { main: "road-dirt", rut: "road-mud", ruts: 1, wet: 0.3, muck: 0.8 },
  gravel: { main: "road-dirt", rut: "road-mud", ruts: 0.75, wet: 0.28, muck: 0.7 },
  macadam: { main: "macadam", rut: "road-dirt", ruts: 0.6, wet: 0.36, muck: 0.7 },
  cobble: { main: "cobble-gutter", rut: "road-dirt", ruts: 0.25, wet: 0.35, muck: 0.6 },
  sett: { main: "granite-setts", rut: "granite-setts", ruts: 0, wet: 0.3, muck: 0.4 },
  concrete: { main: "concrete-walk", rut: "concrete-walk", ruts: 0, wet: 0.2, muck: 0.2 },
  asphalt: { main: "asphalt-old", rut: "asphalt-old", ruts: 0.1, wet: 0.25, muck: 0.12 },
  plank: { main: "wharf-planks", rut: "wharf-planks", ruts: 0, wet: 0.3, muck: 0.3 },
};
const WALK: Record<Footway, LayerName> = {
  none: "road-dirt",
  earth: "road-dirt",
  plank: "plank-walk",
  flag: "concrete-walk",
  concrete: "concrete-walk",
  asphalt: "asphalt-old",
  gravel: "macadam",
};
const RAISED = new Set<Footway>(["plank", "flag", "concrete", "asphalt"]);
const pick = <T>(list: [number, T, number?][], year: number, or: T): [T, number] => {
  const e = list.filter(([y]) => y <= year).pop() ?? list[0];
  return e ? [e[1], e[2] ?? 0] : [or, 0];
};

/** Streets, yards and footways. */
export class Land implements Layer {
  readonly group = new THREE.Group();
  readonly ready: Promise<void>;
  private table = new PavingTable();
  private u: GroundUniforms;
  private maps = new Map<
    string,
    Promise<{ tex: THREE.Texture; px: Uint8ClampedArray; w: number; h: number }>
  >();
  private now: { px: Uint8ClampedArray; w: number; h: number } | null = null;
  /** Footways by the years they lay there, built when first wanted: one set takes some thirty megabytes. */
  private walks: {
    from: number;
    to: number;
    list: NonNullable<Ctx["world"]["walks"]>;
    mesh: THREE.Mesh | null;
  }[] = [];
  private file = "";
  private mat: THREE.Material;
  private job: Generator<void> | null = null;
  private raised = new Float32Array(256);
  private year = 0;
  private skin!: THREE.BufferGeometry;

  constructor(
    private ctx: Ctx,
    base = "textures/",
  ) {
    const [x0, y0, x1, y1] = ctx.world.ground?.box ?? ctx.world.bounds,
      arrays = pavingArrays(base);
    this.ready = arrays.ready;
    pending.push(this.ready);
    const empty = new THREE.DataTexture(new Uint8Array([0, 255, 255, 255]), 1, 1);
    empty.needsUpdate = true;
    this.u = {
      ...arrays,
      plan: { value: empty },
      box: { value: new THREE.Vector4(x0, y0, 1 / (x1 - x0), 1 / (y1 - y0)) },
      table: { value: this.table.tex },
    };
    const mat = (this.mat = groundMaterial(this.u)),
      land = new THREE.Mesh(this.surface(), mat);
    this.shape();
    land.receiveShadow = land.castShadow = true;
    land.layers.enable(STATIC);
    this.group.add(land);
    for (const [key, list] of Map.groupBy(ctx.world.walks ?? [], (w) => `${w.from}-${w.to}`)) {
      const [from, to] = key.split("-").map(Number);
      this.walks.push({ from, to, list, mesh: null });
    }
  }

  /** The street map now in use; changes when the year moves to another plan. */
  get map() {
    return this.now;
  }
  /** Height of whatever a foot would stand on: the ground, or the footway. */
  floor = (x: number, y: number) => {
    const up = stairs(x, y, this.year);
    if (up !== undefined) return up;
    const g = this.ctx.ground(x, y),
      m = this.now,
      b = this.u.box.value;
    if (!m) return g;
    const u = (x - b.x) * b.z,
      v = 1 - (y - b.y) * b.w;
    if (u < 0 || v < 0 || u >= 1 || v >= 1) return g;
    const k = (Math.floor(v * m.h) * m.w + Math.floor(u * m.w)) * 4,
      d = (m.px[k] - 128) / 8,
      w = this.raised[m.px[k + 2]];
    return d > -0.1 && d < w ? g + KERB : g;
  };
  /** Street number (1..) at a point, 0 for none, and metres in from the street line. */
  street = (x: number, y: number): [number, number] => {
    const m = this.now,
      b = this.u.box.value;
    if (!m) return [0, 0];
    const u = (x - b.x) * b.z,
      v = 1 - (y - b.y) * b.w;
    if (u < 0 || v < 0 || u >= 1 || v >= 1) return [0, 0];
    const k = (Math.floor(v * m.h) * m.w + Math.floor(u * m.w)) * 4;
    return [m.px[k + 2] < 200 ? m.px[k + 2] : 0, (m.px[k] - 128) / 8];
  };

  /** Move the land to where it lay in the year shown now. */
  shape() {
    const { x0, y0, step, nx, ny } = this.ctx.heights.grid,
      at = this.ctx.heights.node,
      pos = this.skin.attributes.position,
      nor = this.skin.attributes.normal,
      n = new THREE.Vector3();
    for (let j = 0, k = 0; j < ny; j++)
      for (let i = 0; i < nx; i++, k++) {
        pos.setXYZ(k, x0 + i * step, at(i, j), -(y0 + j * step));
        n.set(at(i - 1, j) - at(i + 1, j), 2 * step, at(i, j + 1) - at(i, j - 1)).normalize();
        nor.setXYZ(k, n.x, n.y, n.z);
      }
    pos.needsUpdate = nor.needsUpdate = true;
  }

  setYear(year: number) {
    this.year = year;
    const { world } = this.ctx,
      row = (i: number, s: Street) => {
        const [surface] = pick(s.surface, year, "mud" as Surface),
          [foot, wide] = pick(s.footway, year, "none" as Footway),
          l = LAID[surface],
          paved = surface === "asphalt" || surface === "concrete" || surface === "sett";
        const p: Paving = {
          ...l,
          edge: paved
            ? year < 1950
              ? "cobble-gutter"
              : l.main
            : year < 1900 && s.kind !== "street"
              ? "road-mud"
              : "cobble-gutter",
          walk: WALK[foot],
          kerb: foot === "plank" ? "wharf-planks" : "kerb-stone",
          half: s.half,
          angle: s.angle - Math.PI / 2,
          walkWidth: foot === "none" ? 0 : wide,
          raised: RAISED.has(foot),
          drain: s.kind === "lane" && !paved && surface !== "macadam" ? 1 : 0,
          gutter: foot === "none" && s.kind !== "street" ? 0.4 : 0.55,
          muck: year > 1950 ? l.muck * 0.15 : year > 1930 ? l.muck * 0.5 : l.muck,
        };
        this.table.set(i, p);
        this.raised[i] = p.raised ? p.walkWidth : 0;
      };
    world.streets.forEach((s, i) => row(i + 1, s));
    const yard: Paving = {
      main: "yard-earth",
      rut: "road-mud",
      edge: "grass-rough",
      walk: "grass-rough",
      kerb: "kerb-stone",
      ruts: 0,
      wet: 0.35,
      muck: 0.3,
      half: 5,
      angle: 0,
      walkWidth: 1,
      gutter: 0,
      raised: false,
      drain: 0,
    };
    this.table.set(0, yard);
    this.table.set(255, { ...yard, wet: 0.15 });
    this.table.set(253, { ...yard, wet: 0.1, muck: 0 });
    this.table.set(250, { ...yard, main: "wharf-planks", walkWidth: 0 });
    this.table.set(254, { ...yard, main: "concrete-walk", walkWidth: 0, wet: 0.15 });
    this.table.set(252, { ...yard, main: "asphalt-old", walkWidth: 0 });
    // A phone keeps only the footways and the street plan in use.
    const lean = this.ctx.engine.quality === "low";
    this.job = this.lay(year, lean);
    this.work(this.ctx.engine.still || !this.now ? 1e6 : 0);
    const file =
      world.ground?.maps.filter(([y]) => y <= year).pop()?.[1] ?? world.ground?.maps[0]?.[1];
    if (file) this.file = file;
    if (file)
      pending.push(
        this.load(file).then((m) => {
          // The year may have moved on while this one was on its way.
          if (file !== this.file) return;
          this.now = m;
          this.u.plan.value = m.tex;
          if (lean)
            for (const [other, p] of this.maps)
              if (other !== file) {
                this.maps.delete(other);
                void p.then(
                  (o) => o.tex.dispose(),
                  () => {},
                );
              }
        }),
      );
  }

  private load(file: string) {
    if (!this.maps.has(file))
      this.maps.set(
        file,
        (async () => {
          const im = await createImageBitmap(await (await fetch(`data/${file}`)).blob(), {
              colorSpaceConversion: "none",
              premultiplyAlpha: "none",
            }),
            c = new OffscreenCanvas(im.width, im.height).getContext("2d", {
              willReadFrequently: true,
            })!;
          c.drawImage(im, 0, 0);
          const { data: px, width: w, height: h } = c.getImageData(0, 0, im.width, im.height),
            up = new Uint8Array(px.length);
          im.close();
          for (let y = 0; y < h; y++)
            up.set(px.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
          const tex = sendPicture(new THREE.DataTexture(up, w, h));
          tex.minFilter = tex.magFilter = THREE.LinearFilter;
          tex.needsUpdate = true;
          return { tex, px, w, h };
        })(),
      );
    return this.maps.get(file)!;
  }

  private surface() {
    const { nx, ny } = this.ctx.heights.grid,
      n = nx * ny,
      idx = new Uint32Array((nx - 1) * (ny - 1) * 6),
      g = (this.skin = new THREE.BufferGeometry());
    for (let j = 0, k = 0; j < ny - 1; j++)
      for (let i = 0; i < nx - 1; i++, k += 6) {
        const a = j * nx + i;
        idx.set([a, a + 1, a + nx, a + 1, a + nx + 1, a + nx], k);
      }
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    g.setAttribute("aZone", new THREE.BufferAttribute(new Float32Array(n).fill(-1), 1));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    return g;
  }

  /** Laying a set of footways holds everything up for a quarter of a second, so it is done bit by bit and the slider does not stick. */
  tick() {
    this.work(8);
  }
  private work(ms: number) {
    for (const end = performance.now() + ms; this.job && performance.now() < end;)
      if (this.job.next().done) this.job = null;
  }
  /** Lay the footways of a year if they are not there yet. Those of before stay until then. */
  private *lay(year: number, lean: boolean): Generator<void> {
    const on = (w: { from: number; to: number }) => year >= w.from && year < w.to;
    for (const w of this.walks)
      if (on(w) && !w.mesh) {
        w.mesh = new THREE.Mesh(sendShape(yield* this.footways(w.list, w.from)), this.mat);
        w.mesh.receiveShadow = true;
        this.group.add(w.mesh);
      }
    for (const w of this.walks)
      if (w.mesh) {
        w.mesh.visible = on(w);
        if (lean && !on(w)) {
          this.group.remove(w.mesh);
          w.mesh.geometry.dispose();
          w.mesh = null;
        }
      }
  }

  private *footways(
    list: NonNullable<Ctx["world"]["walks"]>,
    from: number,
  ): Generator<void, THREE.BufferGeometry> {
    let n = 0,
      room = 1 << 16,
      pos = new Float32Array(room * 3),
      nor = new Float32Array(room * 3),
      uv = new Float32Array(room * 2),
      zone = new Float32Array(room);
    const h = this.ctx.heights.over(from),
      up = new THREE.Vector3(),
      out = new THREE.Vector3();
    const more = (a: Float32Array, size: number) => {
      const b = new Float32Array(room * size);
      b.set(a);
      return b;
    };
    const put = (
      x: number,
      z: number,
      y: number,
      v: THREE.Vector3,
      s: number,
      t: number,
      k: number,
    ) => {
      if (n === room) {
        room *= 2;
        pos = more(pos, 3);
        nor = more(nor, 3);
        uv = more(uv, 2);
        zone = more(zone, 1);
      }
      const i = n * 3;
      pos[i] = x;
      pos[i + 1] = z;
      pos[i + 2] = -y;
      nor[i] = v.x;
      nor[i + 1] = v.y;
      nor[i + 2] = v.z;
      uv[n * 2] = s;
      uv[n * 2 + 1] = t;
      zone[n++] = k;
    };
    const slope = (x: number, y: number) =>
      up.set(h(x - 0.8, y) - h(x + 0.8, y), 1.6, h(x, y + 0.8) - h(x, y - 0.8)).normalize();
    for (const w of list) {
      for (const poly of w.polys) {
        const ring = poly.map(([x, y]) => new THREE.Vector2(x, y));
        if (THREE.ShapeUtils.isClockWise(ring)) ring.reverse();
        const stack = THREE.ShapeUtils.triangulateShape(ring, []).map((f) => f.map((i) => ring[i]));
        while (stack.length) {
          const t = stack.pop()!,
            L = [0, 1, 2].map((i) => t[i].distanceTo(t[(i + 1) % 3])),
            m = L.indexOf(Math.max(...L));
          if (L[m] > 1.5) {
            const a = t[m],
              b = t[(m + 1) % 3],
              c = t[(m + 2) % 3],
              q = a.clone().add(b).multiplyScalar(0.5);
            stack.push([a, q, c], [q, b, c]);
            continue;
          }
          for (const p of t) put(p.x, h(p.x, p.y) + KERB, p.y, slope(p.x, p.y), 0, 0, w.street);
        }
        yield;
      }
      for (const line of w.kerbs) {
        let run = 0;
        for (let i = 0; i < line.length - 1; i++) {
          const [ax, ay] = line[i],
            [bx, by] = line[i + 1],
            L = Math.hypot(bx - ax, by - ay) || 1e-6,
            n = L < 0.02 ? 0 : Math.max(1, Math.round(L)),
            ux = (bx - ax) / L,
            uy = (by - ay) / L,
            ox = uy,
            oy = -ux;
          out.set(ox, 0, -oy);
          for (let k = 0; k < n; k++) {
            const p = [ax + ux * L * (k / n), ay + uy * L * (k / n)],
              q = [ax + ux * L * ((k + 1) / n), ay + uy * L * ((k + 1) / n)],
              hp = h(p[0], p[1]),
              hq = h(q[0], q[1]),
              top = KERB + 0.012,
              s0 = run + L * (k / n),
              s1 = run + L * ((k + 1) / n),
              z = w.street + 1000,
              d = 0.17;
            slope(p[0], p[1]);
            const P = (
              e: number[],
              hh: number,
              o: number,
              lift: number,
              nn: THREE.Vector3,
              u: number,
              v: number,
            ) => put(e[0] - ox * o, hh + lift, e[1] - oy * o, nn, u, v, z);
            // outer face, then the top
            P(p, hp, -0.012, -0.15, out, s0, 0);
            P(q, hq, -0.012, -0.15, out, s1, 0);
            P(q, hq, 0, top, out, s1, 0.28);
            P(p, hp, -0.012, -0.15, out, s0, 0);
            P(q, hq, 0, top, out, s1, 0.28);
            P(p, hp, 0, top, out, s0, 0.28);
            P(p, hp, 0, top, up, s0, 0.28);
            P(q, hq, 0, top, up, s1, 0.28);
            P(q, hq, d, top - 0.006, up, s1, 0.45);
            P(p, hp, 0, top, up, s0, 0.28);
            P(q, hq, d, top - 0.006, up, s1, 0.45);
            P(p, hp, d, top - 0.006, up, s0, 0.45);
          }
          run += L;
        }
        yield;
      }
    }
    const g = new THREE.BufferGeometry(),
      set = (name: string, a: Float32Array, size: number) =>
        g.setAttribute(name, new THREE.BufferAttribute(a.slice(0, n * size), size));
    set("position", pos, 3);
    set("normal", nor, 3);
    set("uv", uv, 2);
    set("aZone", zone, 1);
    return g;
  }
}
