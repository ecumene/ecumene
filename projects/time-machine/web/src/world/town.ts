import * as THREE from "three";

import { onGround } from "../data/before";
import { streetBy } from "../data/name";
import { keepers, stockOf, type Shops } from "../data/shops";
import type { Building, World } from "../data/types";
import type { Engine } from "../engine/engine";
import { showEvidence, textureSets } from "../engine/materials";
import { plainSky } from "../engine/sky";
import { SkyVisibility } from "../engine/skyvis";
import { Sun, sunAt } from "../engine/sun";
import { Viewer, type Hub, type View } from "../engine/viewer";
import { Air } from "../engine/weather";
import { get, set, watch, type Mode } from "../store";
import { Buildings } from "./buildings";
import { rng } from "./buildings/mesher";
import { inside } from "./buildings/occupancy";
import { roofHeight } from "./buildings/roof";
import { Land } from "./ground";
import { Heights } from "./ground/heights";
import { Movers, type About, type Ctx, type Layer } from "./layer";
import { loadModules } from "./modules";
import { Paths } from "./paths";

const DATA = "data/";
const json = <T>(url: string, or: T): Promise<T> =>
  fetch(url).then(
    (r) => (r.ok && r.headers.get("content-type")?.includes("json") ? r.json() : or),
    () => or,
  );

/** Everything in the scene, and what changes when the year does. */
export class Town {
  ground!: Heights;
  land!: Land;
  world!: World;
  buildings!: Buildings;
  sun!: Sun;
  air: Air | null = null;
  sky!: SkyVisibility;
  viewer!: Viewer;
  readonly layers: Layer[] = [];
  readonly movers = new Movers();
  private self = this.movers.add("viewer", 0.35);

  constructor(readonly engine: Engine) {}

  async load() {
    const { scene, renderer, camera, canvas, still } = this.engine;
    this.world = await json<World>(`${DATA}world.json`, null as never);
    const [x0, y0, x1, y1] = this.world.bounds,
      sets = textureSets(
        await json<Parameters<typeof textureSets>[0]>("textures/manifest.json", {}),
      );
    this.ground = await Heights.load(DATA, "ground").catch(() =>
      Heights.slope(x0 - 20, y0 - 20, x1 + 20, y1 + 20),
    );
    plainSky(renderer, scene);
    const mid = new THREE.Vector3((x0 + x1) / 2, 15, -(y0 + y1) / 2);
    this.sun = new Sun(scene, mid, Math.hypot(x1 - x0, y1 - y0) / 2 + 5, this.engine.shadowSize);
    this.sky = new SkyVisibility(renderer, [x0 - 10, -y1 - 10, x1 + 10, -y0 + 10], (x, z) =>
      this.ground.at(x, -z),
    );
    this.buildings = new Buildings(this.world, this.ground, sets);
    const shops = await json<Shops>(`${DATA}signs.json`, {});
    // What a shop shows in its window: by the name on a photographed sign, else by the keeper listed for the year, else by what the plan of 1914 calls it, else a guess.
    this.buildings.stock = (b, year, unit) => {
      const said = b.signs?.find(
        (q) => !q.on && (q.unit ?? 0) === unit && year >= q.from && year < q.to,
      );
      if (said) return stockOf(said.trade ?? said.sub ?? said.text);
      const all = keepers(shops, b.place, year, unit + 1),
        k = all[unit] ?? all[0];
      if (k) return stockOf(k[3] || k[2]);
      if (
        b.around &&
        year < 1935 &&
        typeof b.address === "string" &&
        !/^(Shop|Unnumbered)/.test(b.address)
      )
        return stockOf(b.address);
      const r = rng(`${b.place}${unit}${Math.floor(year / 20)}`)();
      return r < 0.34 ? 0 : r < 0.62 ? 1 : r < 0.72 ? 2 : r < 0.86 ? 6 : r < 0.92 ? 4 : 3;
    };
    scene.add(this.buildings.group);
    const ctx: Ctx = {
      engine: this.engine,
      world: this.world,
      heights: this.ground,
      ground: this.ground.at,
      floor: (x, y) => this.land.floor(x, y),
      street: (x, y) => this.land.street(x, y),
      paths: () => this.paths(),
      built: () => this.buildings.built.filter((_, i) => this.buildings.stands(i, get().year)),
      taken: (x, y, year) => this.buildings.at(x, y, year) !== undefined,
      sets,
      movers: this.movers,
      sounds: new Set(),
      shadows: () => this.sun.refresh(),
    };
    this.layers.push((this.land = new Land(ctx)), ...(await loadModules(ctx)));
    for (const l of this.layers) scene.add(l.group);
    this.viewer = new Viewer(
      camera,
      canvas,
      {
        ground: this.land.floor,
        clear: (x, y, r) => {
          let p = this.buildings.clear(x, y, r, get().year);
          for (const l of this.layers) if (l.clear) p = l.clear(p[0], p[1], r);
          return this.hold(p);
        },
        bounds: this.world.bounds,
      },
      matchMedia("(prefers-reduced-motion: reduce)").matches,
    );
    this.viewer.room = () => this.engine.room;
    this.viewer.onClick = (px, py) => {
      const round = get().mode === "orbit",
        hit = this.pick(px, py),
        b = hit && this.world.buildings[hit.i],
        thing = round ? null : this.thing(px, py, hit ? hit.at.distanceTo(camera.position) : 400);
      if (thing) return set({ thing, spot: null });
      if (b) {
        if (!round || b.place !== this.chosen?.place) this.hover(b);
        return;
      }
      const p = this.floor(px, py),
        spot = p && ([p.x, -p.z] as [number, number]);
      if (round && !spot) return this.leave();
      set({
        selected: null,
        thing: null,
        spot: spot && onGround(this.world, spot, get().year).before.length ? spot : null,
      });
      // From round a house a click on the ground is the way down to it.
      if (round) this.goTo(...spot!);
      else if (spot && this.viewer.mode === "walk") this.viewer.walkTo(...spot);
    };
    this.viewer.onHover = (px, py) => {
      const hit = this.pick(px, py);
      set({ hover: hit ? this.world.buildings[hit.i].id : null });
    };
    this.sun.set(sunAt(172, 15), new THREE.Color(1, 0.93, 0.82), 3.4);
    this.air = await new Air(this.engine, this.sun).open().catch(() => null);
    await this.air
      ?.set(get().weather, get().winter)
      .catch((e) => console.warn("No sky picture", e));
    watch(
      (s) => `${s.weather} ${s.winter}`,
      (_, old) => {
        if (old !== undefined) void this.air?.set(get().weather, get().winter);
      },
    );
    watch(
      (s) => s.year,
      (y, old) => {
        const now = old === undefined || still,
          moved = this.ground.setYear(y);
        if (moved) {
          this.sky.level();
          this.land.shape();
        }
        if (this.buildings.setYear(y, now) || moved) this.settle(now);
        for (const l of this.layers) l.setYear(y);
        if (this.viewer.hub) this.viewer.hub = this.hub();
        if (this.chosen) this.frame();
        clearTimeout(this.waiting);
        this.waiting = window.setTimeout(() => this.stepOut(), 380);
      },
    );
    watch((s) => s.evidence, showEvidence);
    watch(
      (s) => s.plate,
      (on) => {
        this.engine.film.plate = on ? 1 : 0;
      },
    );
    watch(
      (s) => s.winter,
      (w) => this.layers.forEach((l) => l.setWinter?.(w)),
    );
    watch(
      (s) => s.hover,
      (id) =>
        this.buildings.point(id ? this.world.buildings[this.buildings.row.get(id)!]?.place : ""),
    );
    watch(
      () => this.chosen?.place ?? "",
      (place) => {
        this.buildings.choose(place);
        this.frame();
      },
    );
    watch(
      (s) => (s.mode === "orbit" && !s.evidence ? 1 : 0),
      (v) => {
        this.engine.dim = v;
      },
    );
    this.engine.tick.push((dt, t) => {
      if (!still) {
        this.viewer.tick(dt);
        this.locate();
        if (this.viewer.travelling && get().hover) set({ hover: null });
      }
      const me = this.self,
        on = this.viewer.mode === "walk",
        x = on ? camera.position.x : 1e6,
        y = on ? -camera.position.z : 1e6;
      me.vx = (x - me.x) / dt;
      me.vy = (y - me.y) / dt;
      if (Math.hypot(me.vx, me.vy) > 12) me.vx = me.vy = 0;
      me.x = x;
      me.y = y;
      if (this.buildings.tick(dt)) this.sun.refresh();
      const hub = this.viewer.mode === "orbit" ? this.viewer.hub : null,
        mid = hub ? this.mid.set(hub.x, hub.z, -hub.y) : undefined;
      this.buildings.reveal(dt, get().year, hub ? camera.position : undefined);
      this.buildings.detail(camera.position, mid);
      for (const l of this.layers) l.tick?.(dt, t);
      this.sky.tick();
      this.sun.follow(camera, mid);
    });
    set({ loading: 1 });
  }

  private lines: { year: number; map: unknown; paths: Paths } | null = null;
  private paths() {
    const year = get().year,
      map = this.land.map;
    if (!this.lines || this.lines.year !== year || this.lines.map !== map)
      this.lines = {
        year,
        map,
        paths: new Paths(
          this.world,
          this.land.street,
          (x, y) => this.buildings.at(x, y, year) === undefined,
          year,
        ),
      };
    return this.lines.paths;
  }

  /** Recompute shadows and sky light for the buildings standing now. */
  settle(now = false) {
    const y = get().year;
    this.sky.reset();
    this.buildings.built.forEach((b, i) => {
      if (this.buildings.stands(i, y))
        for (const p of b.planes)
          this.sky.raise(
            p.poly.map(([a, c]) => [a, -c]),
            (x, z) => roofHeight(p.planes, x, -z),
          );
    });
    this.sky.bake(now);
    this.sun.refresh();
  }

  private mid = new THREE.Vector3();
  /** The building whose history is open. */
  get chosen(): Building | null {
    const id = get().selected,
      i = id ? this.buildings.row.get(id) : undefined;
    return i === undefined ? null : this.world.buildings[i];
  }
  /** What to go round: all that stands at the chosen place this year, or stood there last. */
  private hub(place = this.chosen?.place ?? ""): Hub | null {
    const box = this.buildings.space(this.buildings.standing(place, get().year));
    if (box.isEmpty()) return this.viewer.hub;
    const c = box.getCenter(new THREE.Vector3()),
      s = box.getSize(new THREE.Vector3());
    return { x: c.x, y: -c.z, z: c.y, r: Math.hypot(s.x, s.z) / 2, h: s.y / 2 };
  }
  /** Outlines of the chosen place in a year, for the map. */
  lots(year: number) {
    const place = this.chosen?.place;
    return place
      ? this.buildings
          .standing(place, year)
          .flatMap((i) =>
            this.world.buildings[i].parts.filter((p) => p.kind !== "out").map((p) => p.poly),
          )
      : [];
  }
  /** Draw the line round the chosen place. */
  private frame() {
    const place = this.chosen?.place,
      b = this.buildings;
    if (!place) return this.engine.mark.show();
    const list = b.standing(place, get().year);
    this.engine.mark.show(b.meshes(place), b.space(list), b.walls(list));
  }

  /** Where the visitor was before they went round a building. */
  private came: { view: View; mode: "walk" | "air" } | null = null;
  /** Choose a building and hover round it, to be turned about by hand. Seen first from the side the visitor comes from, or, when a search or a link sent them, from before its front. */
  hover(b: Building, sent = false, jump = false) {
    const v = this.viewer,
      hub = this.hub(b.place);
    if (!hub) return;
    if (v.mode !== "orbit")
      this.came = {
        mode: v.mode,
        view: v.mode === "air" ? v.view() : { x: v.x, y: v.y, bearing: v.bearing, pitch: v.pitch },
      };
    const p = b.parts.find((q) => q.kind === "main" && q.front.length),
      c = this.engine.camera.position,
      from = v.mode === "air" ? v.bearing : (Math.atan2(hub.x - c.x, hub.y + c.z) * 180) / Math.PI;
    let bearing = from;
    if (p) {
      const a = p.poly[p.front[0]],
        e = p.poly[(p.front[0] + 1) % p.poly.length],
        front = (Math.atan2(a[1] - e[1], e[0] - a[0]) * 180) / Math.PI,
        off = ((((from - front + 180) % 360) + 360) % 360) - 180;
      bearing = sent
        ? front + 28
        : v.mode !== "air" && Math.abs(off) < 100
          ? front + Math.max(-35, Math.min(35, off))
          : from;
    }
    set({
      selected: b.id,
      mode: "orbit",
      thing: null,
      spot: null,
      photo: null,
      street: streetBy(this.world, b, get().year) || get().street,
    });
    v.round(hub, bearing, jump);
  }

  /** Close the history. From round a house the visitor goes back to where they were, or into the street before it when that is far off. */
  leave() {
    const b = this.chosen,
      hub = this.viewer.hub,
      was = this.came;
    set({ selected: null });
    if (get().mode !== "orbit") return;
    if (
      b &&
      (!was ||
        (hub &&
          Math.hypot(was.view.x - hub.x, was.view.y - hub.y) > (was.mode === "air" ? 260 : 70)))
    )
      return this.face(b);
    if (!was) return this.view("walk");
    const [x, y] =
      was.mode === "air"
        ? [was.view.x, was.view.y]
        : this.buildings.clear(was.view.x, was.view.y, 0.5, get().year);
    set({ mode: was.mode });
    void this.viewer.go({ ...was.view, x, y }, was.mode);
  }

  /** The three viewpoints: in the street, round the chosen house or the one ahead, and from the air. An open history stays open. */
  view(mode: Mode) {
    const v = this.viewer,
      b = this.chosen;
    if (mode === "orbit") {
      const a = b ?? this.ahead();
      if (a && (get().mode !== "orbit" || get().photo)) this.hover(a);
      return;
    }
    if (mode === "walk" && get().mode === "orbit" && b) return this.face(b);
    set({ mode, photo: null });
    void v.toggle(mode);
  }
  /** The building in the middle of the view, or else the nearest one. */
  private ahead(): Building | undefined {
    const { clientWidth: w, clientHeight: h } = this.engine.canvas,
      y = get().year;
    for (const [a, c] of [
      [0.5, 0.5],
      [0.42, 0.5],
      [0.58, 0.5],
      [0.5, 0.4],
    ]) {
      const hit = this.pick(w * a, h * c);
      if (hit) return this.world.buildings[hit.i];
    }
    const v = this.viewer,
      away = (b: Building) =>
        Math.min(...b.parts.flatMap((p) => p.poly.map((q) => Math.hypot(q[0] - v.x, q[1] - v.y))));
    let best: Building | undefined,
      near = Infinity;
    for (const [i, b] of this.world.buildings.entries())
      if (this.buildings.stands(i, y)) {
        const d = away(b);
        if (d < near) {
          near = d;
          best = b;
        }
      }
    return best;
  }

  /** Stand across the street from a building, far enough back to see all of it if the street allows. */
  face(b: Building) {
    set({ mode: "walk", photo: null });
    const p = b.parts.find((v) => v.kind === "main" && v.front.length) ?? b.parts[0],
      i = p.front[0] ?? 0,
      a = p.poly[i],
      c = p.poly[(i + 1) % p.poly.length],
      L = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1,
      t = [(c[0] - a[0]) / L, (c[1] - a[1]) / L],
      n = [t[1], -t[0]],
      mx = (a[0] + c[0]) / 2,
      my = (a[1] + c[1]) / 2,
      y = get().year;
    const open = (x: number, z: number) => this.buildings.at(x, z, y) === undefined,
      tall =
        (this.buildings.built[this.buildings.row.get(b.id)!]?.top ?? 9) - this.ground.at(mx, my),
      want = Math.max(9, L * 0.75, tall * 1.15);
    let d = 2.5;
    while (d < want && open(mx + n[0] * (d + 0.9), my + n[1] * (d + 0.9))) d += 0.5;
    // Where the street is too narrow, step sideways along it to get the distance.
    let s = 0;
    const need = Math.sqrt(Math.max(0, want * want - d * d)) * 0.8;
    for (const q of [1, -1]) {
      let k = 0;
      while (
        k < need &&
        open(mx + n[0] * d + t[0] * q * (k + 0.8), my + n[1] * d + t[1] * q * (k + 0.8))
      )
        k += 0.5;
      if (k > Math.abs(s)) s = k * q;
    }
    const [x, z] = this.buildings.clear(
        ...this.hold([mx + n[0] * d + t[0] * s, my + n[1] * d + t[1] * s]),
        0.5,
        y,
      ),
      far = Math.hypot(mx - x, my - z),
      eye = this.land.floor(x, z) + 1.62;
    void this.viewer.go(
      {
        x,
        y: z,
        bearing: (Math.atan2(mx - x, my - z) * 180) / Math.PI,
        pitch: (Math.atan2(this.ground.at(mx, my) + tall * 0.44 - eye, far) * 180) / Math.PI,
      },
      "walk",
    );
  }
  private waiting = 0;
  /** When the slider stops on a year with a building where the viewer stands, step out in front of it and look back. */
  private stepOut() {
    const v = this.viewer,
      y = get().year,
      open = (x: number, z: number) => this.buildings.at(x, z, y) === undefined;
    if (v.travelling) {
      this.waiting = window.setTimeout(() => this.stepOut(), 300);
      return;
    }
    if (v.mode !== "walk" || v.frozen || open(v.x, v.y)) return;
    const [x, z] = this.buildings.clear(v.x, v.y, 0.6, y),
      L = Math.hypot(x - v.x, z - v.y) || 1,
      n = [(x - v.x) / L, (z - v.y) / L];
    let d = 0;
    while (d < 15 && open(x + n[0] * (d + 1.1), z + n[1] * (d + 1.1))) d += 0.5;
    const [a, c] = this.hold([x + n[0] * d, z + n[1] * d]);
    void v.go(
      { x: a, y: c, bearing: (Math.atan2(-n[0], -n[1]) * 180) / Math.PI, pitch: 7 },
      "walk",
      0.8,
    );
  }
  private held = 0;
  /** Keep a walker inside the area with house histories, and say so when they push against its edge. */
  private hold([x, y]: [number, number]): [number, number] {
    const ring = this.world.edge;
    if (!ring || inside(ring, x, y)) return [x, y];
    let best: [number, number] = [x, y],
      near = Infinity;
    ring.forEach((a, i) => {
      const c = ring[(i + 1) % ring.length],
        ux = c[0] - a[0],
        uy = c[1] - a[1],
        k = Math.max(
          0,
          Math.min(1, ((x - a[0]) * ux + (y - a[1]) * uy) / (ux * ux + uy * uy || 1)),
        ),
        px = a[0] + ux * k,
        py = a[1] + uy * k,
        d = Math.hypot(px - x, py - y);
      if (d < near) {
        near = d;
        best = [px, py];
      }
    });
    this.held = performance.now();
    if (!get().edge) set({ edge: true });
    return best;
  }
  /** Go to a point on the ground, keeping the direction of view. For a visitor who goes round a house and points at another one, that means going round the other one. */
  goTo(x: number, y: number) {
    const v = this.viewer,
      i = get().mode === "orbit" ? this.buildings.at(x, y, get().year) : undefined;
    if (i !== undefined) return this.hover(this.world.buildings[i], true);
    if (get().mode === "orbit") set({ selected: null, mode: "walk" });
    const [cx, cy] = this.buildings.clear(...this.hold([x, y]), 0.6, get().year);
    if (v.mode === "air") {
      v.x = cx;
      v.y = cy;
    } else
      void v.go(
        { x: cx, y: cy, bearing: v.bearing, pitch: v.mode === "orbit" ? 2 : v.pitch },
        "walk",
      );
  }

  /** Tell the interface where the viewer is. */
  private locate() {
    if (get().edge && performance.now() - this.held > 2500) set({ edge: false });
    const v = this.viewer,
      h = get().here,
      b = ((v.bearing % 360) + 360) % 360,
      c = this.engine.camera.position,
      eye: [number, number] | undefined = v.mode === "orbit" ? [c.x, -c.z] : undefined;
    if (
      Math.abs(h.x - v.x) + Math.abs(h.y - v.y) < 0.2 &&
      Math.abs(h.bearing - b) < 1 &&
      !h.eye === !eye &&
      (!eye || Math.hypot(h.eye![0] - eye[0], h.eye![1] - eye[1]) < 0.5)
    )
      return;
    const y = get().year,
      s = this.world.streets.find((s) => y >= s.from && y < s.to && inside(s.poly, v.x, v.y));
    set({
      here: { x: v.x, y: v.y, bearing: b, eye },
      ...(s ? { street: s.names?.find(([f, t]) => y >= f && y < t)?.[2] ?? s.name } : {}),
    });
  }

  private ray(px: number, py: number) {
    const c = this.engine.canvas,
      r = new THREE.Raycaster();
    r.setFromCamera(
      new THREE.Vector2((px / c.clientWidth) * 2 - 1, 1 - (py / c.clientHeight) * 2),
      this.engine.camera,
    );
    return r.ray;
  }
  pick(px: number, py: number) {
    const r = this.ray(px, py);
    return this.buildings.pick(
      r.origin,
      r.direction,
      get().year,
      this.viewer.mode === "walk" ? 260 : 700,
    );
  }
  /** The nearest person, vehicle or ship under a pixel, if it is nearer than `far`. */
  private thing(px: number, py: number, far: number) {
    const r = this.ray(px, py),
      met = this.layers
        .map((l) => l.pick?.(r.origin, r.direction, far))
        .filter((a): a is About => !!a && a.distance < far);
    return met.sort((a, b) => a.distance - b.distance)[0] ?? null;
  }
  /** Where a pixel meets the ground. */
  floor(px: number, py: number) {
    const { origin: o, direction: d } = this.ray(px, py),
      p = new THREE.Vector3();
    for (let t = 0.5; t < 600; t += t < 60 ? 0.25 : 0.7) {
      p.copy(o).addScaledVector(d, t);
      if (p.y < this.ground.at(p.x, -p.z)) return p;
    }
    return null;
  }
}
