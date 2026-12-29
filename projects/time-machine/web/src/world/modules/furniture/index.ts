import * as THREE from "three";

import type { Shops } from "../../../data/shops";
import { G } from "../../../engine/globals";
import { STATIC } from "../../../engine/sun";
import { sendShape } from "../../../engine/upload";
import { get, watch } from "../../../store";
import type { About, Ctx, Layer } from "../../layer";
import { fill } from "./fill";
import { ALARMS } from "./marks";
import { Batch } from "./mesh";
import { paperMaterial, printAll } from "./paper";
import { Plan, Streets, type Item, type Thing } from "./site";
import { glassMaterial, skinMaterial, U } from "./skin";
import { glowMaterial, glows, uMist, wireMaterial, type Glow } from "./wire";

interface Cell {
  mesh: THREE.Mesh;
  sum: number;
  small: boolean;
}
/** Small things are not drawn from further off than this, in metres; nor are they built in smaller parcels than these. */
const SEEN = 95,
  PARCEL = { tall: 128, small: 44 };

/** Poles, wires, lamps, hydrants, signs, and what stands outside the shops, for the year shown. */
class Furniture implements Layer {
  readonly group = new THREE.Group();
  private streets: Streets;
  private plan: Plan | null = null;
  private skin = skinMaterial();
  private paper = paperMaterial();
  private cells = new Map<string, Cell>();
  private one = {
    paper: new THREE.Mesh(new THREE.BufferGeometry(), this.paper),
    glass: new THREE.Mesh(new THREE.BufferGeometry(), glassMaterial()),
    wires: new THREE.Mesh(new THREE.BufferGeometry(), wireMaterial()),
    glow: new THREE.Points(new THREE.BufferGeometry(), glowMaterial()),
  };
  private lights = [0, 1].map(() => new THREE.PointLight(0xffffff, 0, 20, 2));
  private lamps: Glow[] = [];
  private job: Generator<void> | null = null;
  private due = 0;
  private stale = false;
  /** Seconds until the map of the streets is looked at again, and how long after that. */ private next = 0;
  private pause = 0;

  constructor(
    private ctx: Ctx,
    private cited: Set<string>,
    private names: Shops,
  ) {
    this.streets = new Streets(ctx);
    const { paper, glass, wires, glow } = this.one;
    for (const o of [paper, glass, wires, glow]) {
      o.frustumCulled = false;
      o.matrixAutoUpdate = false;
      this.group.add(o);
    }
    paper.receiveShadow = true;
    wires.renderOrder = 1;
    glass.renderOrder = 2;
    glow.renderOrder = 3;
    glow.visible = false;
    for (const l of this.lights) this.group.add(l);
    watch(
      (s) => s.evidence,
      (on) => {
        U.uShow.value = on ? 1 : 0;
      },
    );
    watch(
      (s) => s.weather,
      () => this.wait(),
    );
  }

  /** Wait until the slider rests before working out where everything goes. */
  private wait() {
    this.stale = true;
    this.due = this.plan ? 0.12 : 0.001;
    this.pause = this.next = 0.25;
  }
  setYear() {
    this.wait();
  }
  setWinter() {
    this.wait();
  }

  tick(dt: number) {
    const { still, camera, scene, renderer } = this.ctx.engine;
    if (this.due > 0 && ((this.due -= dt) <= 0 || still)) this.due = 0;
    // The map of the streets comes some time after the year has changed, and nobody says when: look now and then, less and less often.
    if (!this.due && !this.job && (still || (this.next -= dt) <= 0)) {
      this.next = this.pause *= 2;
      this.stale ||= this.streets.changed();
    }
    if (!this.due && this.stale) {
      this.stale = false;
      this.job = this.work();
    }
    if (this.job) {
      const from = performance.now();
      while (!this.job.next().done) if (!still && performance.now() - from > 5) break;
    }
    const eye = camera.position;
    for (const { small, mesh } of this.cells.values())
      if (small) {
        const s = mesh.geometry.boundingSphere;
        mesh.visible = !!s && eye.distanceTo(s.center) - s.radius < SEEN;
      }
    U.uTall.value = renderer.getDrawingBufferSize(new THREE.Vector2()).y;
    uMist.value = scene.fog instanceof THREE.FogExp2 ? scene.fog.density : 0;
    const want = Math.min(1, G.uNight.value * 1.9);
    U.uLit.value = still ? want : U.uLit.value + (want - U.uLit.value) * Math.min(1, dt * 1.5);
    this.one.glow.visible = U.uLit.value > 0.01;
    this.shine(eye);
  }

  /** The two lamps nearest the viewer throw real light. They are always there, and dark by day, because adding a light means compiling every material again. */
  private shine(eye: THREE.Vector3) {
    const lit =
      U.uLit.value > 0.01
        ? this.lamps
            .map((l) => ({ l, d: Math.hypot(l.at[0] - eye.x, l.at[2] - eye.z) }))
            .filter((v) => v.d < 45)
            .sort((a, b) => a.d - b.d)
        : [];
    this.lights.forEach((o, i) => {
      const v = lit[i];
      if (!v) {
        o.intensity = 0;
        return;
      }
      o.position.set(...v.l.at);
      o.color.setRGB(...v.l.hue);
      o.intensity =
        22 * v.l.wide * U.uLit.value ** 2 * G.uLamp.value * Math.min(1, (45 - v.d) / 12);
    });
  }

  private *work(): Generator<void> {
    const { year, winter, weather } = get(),
      sides = yield* this.streets.sides(year),
      plan = new Plan(this.ctx, year, sides, winter, weather);
    yield;
    yield* fill(plan, this.names);
    // Sort into parcels, and build again only those that have changed, the nearest first.
    const lots = new Map<
        string,
        { list: Item[]; sum: number; x: number; y: number; small: boolean }
      >(),
      eye = this.ctx.engine.camera.position;
    for (const sort of ["tall", "small"] as const) {
      const size = PARCEL[sort];
      for (const v of plan.items[sort]) {
        const e = v.at.elements,
          i = Math.floor(e[12] / size),
          j = Math.floor(e[14] / size),
          k = `${sort}${i},${j}`;
        let lot = lots.get(k);
        if (!lot)
          lots.set(
            k,
            (lot = {
              list: [],
              sum: 0,
              x: (i + 0.5) * size,
              y: (j + 0.5) * size,
              small: sort === "small",
            }),
          );
        lot.list.push(v);
        lot.sum =
          (lot.sum * 31 +
            v.shape.id * 7 +
            e[12] * 911 +
            e[13] * 353 +
            e[14] * 577 +
            e[0] * 97 +
            v.sure) %
          1e12;
      }
    }
    let changed = false;
    yield;
    for (const [k, lot] of [...lots].sort(
      ([, a], [, b]) => Math.hypot(a.x - eye.x, a.y - eye.z) - Math.hypot(b.x - eye.x, b.y - eye.z),
    )) {
      let c = this.cells.get(k);
      if (c?.sum === lot.sum) continue;
      if (!c) {
        const mesh = new THREE.Mesh(new THREE.BufferGeometry(), this.skin);
        mesh.castShadow = mesh.receiveShadow = true;
        mesh.layers.enable(STATIC);
        mesh.matrixAutoUpdate = false;
        this.group.add(mesh);
        this.cells.set(k, (c = { mesh, sum: 0, small: lot.small }));
      }
      c.sum = lot.sum;
      this.fit(c.mesh, lot.list);
      changed = true;
      yield;
    }
    for (const [k, c] of this.cells)
      if (!lots.has(k)) {
        c.mesh.geometry.dispose();
        this.group.remove(c.mesh);
        this.cells.delete(k);
        changed = true;
      }
    for (const sort of ["paper", "glass"] as const) {
      this.fit(this.one[sort], plan.items[sort]);
      yield;
    }
    this.swap(this.one.wires, plan.wires.geometry());
    this.swap(this.one.glow, glows(plan.glows));
    this.lamps = plan.glows;
    this.plan = plan;
    if (changed) this.ctx.shadows();
    this.job = null;
  }

  private fit(mesh: THREE.Mesh, list: Item[]) {
    const b = new Batch();
    for (const v of list) b.stamp(v.shape, v.at, v.sure, v.hue, v.foot, v.own);
    this.swap(mesh, b.geometry());
  }
  private swap(o: THREE.Mesh | THREE.Points, g: THREE.BufferGeometry) {
    o.geometry.dispose();
    o.geometry = sendShape(g);
  }

  pick(o: THREE.Vector3, d: THREE.Vector3, far: number): About | null {
    let best: Thing | null = null,
      near = 0,
      away = 0;
    const slab = (p: number, v: number, a: number, b: number) => {
      const q = 1 / (v || 1e-9),
        m = (a - p) * q,
        n = (b - p) * q;
      near = Math.max(near, Math.min(m, n));
      away = Math.min(away, Math.max(m, n));
    };
    for (const v of this.plan?.things ?? []) {
      // Where the ray enters an upright box: between its ends, its two faces, and its foot and top.
      const { at, h, r, dx, dy, half } = v,
        x = o.x - at[0],
        z = o.z - at[2];
      near = 0;
      away = far;
      slab(x * dx - z * dy, d.x * dx - d.z * dy, -half - 0.05, half + 0.05);
      slab(x * dy + z * dx, d.x * dy + d.z * dx, -r - 0.05, r + 0.05);
      slab(o.y - at[1], d.y, -0.1, h);
      if (near > 0 && near < away) {
        far = near;
        best = v;
      }
    }
    if (!best) return null;
    const { card } = best;
    return {
      ...card,
      ...(card.cites ? { cites: card.cites.filter((c) => this.cited.has(c.id)) } : {}),
      distance: far,
    };
  }

  clear(x: number, y: number, r: number): [number, number] {
    for (const [a, b, q] of this.plan?.solid ?? []) {
      const dx = x - a,
        dy = y - b,
        d = Math.hypot(dx, dy);
      if (d < r + q && d > 1e-4) {
        x = a + (dx / d) * (r + q);
        y = b + (dy / d) * (r + q);
      }
    }
    return [x, y];
  }
}

const json = async <T>(url: string): Promise<T | null> => {
  const r = await fetch(url);
  return r.ok ? ((await r.json()) as T) : null;
};

export default async function make(ctx: Ctx): Promise<Layer> {
  const names = [
    ...new Set(ctx.world.streets.map((s) => s.name).filter((n) => n && !n.startsWith("Passage"))),
  ];
  const [cited, shops] = await Promise.all([
    json<Record<string, unknown>>("data/sources.json"),
    json<Shops>("data/signs.json"),
    printAll(names, [...new Set(ALARMS.map((a) => a.no))]),
  ]);
  return new Furniture(ctx, new Set(Object.keys(cited ?? {})), shops ?? {});
}
