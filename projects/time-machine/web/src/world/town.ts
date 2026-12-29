import * as THREE from "three";

import { onGround } from "../data/before";
import { TODAY } from "../data/known";
import { streetBy } from "../data/name";
import { keepers, stockOf, type Shops } from "../data/shops";
import type { Blank } from "../data/today";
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
import { Today } from "./today";

const DATA = "data/";
/** Where a visit begins: in the middle of New Gower Street, looking along it. */
export const HOME: View = { x: -8, y: -103, bearing: 29, pitch: 3 };
/** How far off a click still finds a house of today's map, metres; and how far things in the street are asked for when a click meets no house. */
const SIGHT = 5000,
  REACH = 400;
/** From farther off than this many metres, the fog thins for someone who goes round a house. */
const THIN = 36;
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
  today!: Today;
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
    this.layers.push(
      (this.land = new Land(ctx)),
      ...(await loadModules(ctx)),
      (this.today = new Today(ctx)),
    );
    for (const l of this.layers) scene.add(l.group);
    this.viewer = new Viewer(
      camera,
      canvas,
      {
        ground: this.height,
        clear: (x, y, r) => this.clear(x, y, r),
        stand: (x, y) => this.stand(x, y),
        bounds: this.world.bounds,
      },
      matchMedia("(prefers-reduced-motion: reduce)").matches,
    );
    this.viewer.room = () => this.engine.room;
    this.viewer.onClick = (px, py) => {
      const round = get().mode === "orbit",
        { hit, box } = this.met(px, py),
        b = hit && this.world.buildings[hit.i],
        thing = round
          ? null
          : (this.thing(
              px,
              py,
              box ? box.away : hit ? hit.at.distanceTo(camera.position) : REACH,
            ) ??
            (box && this.today.great(box.house)));
      if (thing) return set({ thing, spot: null });
      if (box) {
        if (!round || box.house !== get().blank?.house)
          void this.show(this.today.city!.house(box.house), false);
        return;
      }
      if (b) {
        if (!round || b.place !== this.chosen?.place) this.hover(b);
        return;
      }
      const p = this.floor(px, py),
        spot = p && ([p.x, -p.z] as [number, number]);
      if (round && !spot) return this.leave();
      set({
        selected: null,
        blank: null,
        thing: null,
        spot: spot && onGround(this.world, spot, get().year).before.length ? spot : null,
      });
      // From round a house a click on the ground is the way down to it.
      if (round) this.goTo(...spot!);
      else if (spot && this.viewer.mode === "walk") this.viewer.walkTo(...spot);
    };
    this.viewer.onHover = (px, py) => {
      const { hit, box } = this.met(px, py);
      set({ hover: hit ? this.world.buildings[hit.i].id : null, over: box?.house ?? null });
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
        if (this.viewer.hub && !get().blank) this.viewer.hub = this.hub();
        if (this.chosen || get().blank) this.frame();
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
      (s) => s.over,
      (house) => this.today.point(house ?? -1),
    );
    watch(
      (s) => s.blank,
      (b, old) => {
        if (!b && old) {
          this.today.mark(null);
          this.frame();
        }
      },
    );
    // Its own light goes out with the line round it.
    watch(
      () => this.chosen?.place ?? "",
      (place) => {
        if (place || get().blank) this.buildings.choose(place);
        this.frame();
      },
    );
    this.engine.mark.gone = () => this.buildings.choose();
    // Round a place that only today's map shows the sheet of plan sets it off.
    watch(
      (s) => (s.mode === "orbit" && !s.evidence && !s.blank ? 1 : 0),
      (v) => {
        this.engine.dim = v;
      },
    );
    this.engine.tick.push((dt, t) => {
      this.bound();
      if (!still) {
        this.viewer.tick(dt);
        this.locate();
        if (this.viewer.travelling && (get().hover || get().over !== null))
          set({ hover: null, over: null });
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
      this.sun.follow(camera, this.viewer.leaving ? undefined : mid);
      const fog = scene.fog as THREE.FogExp2 | null,
        air = this.air;
      if (air && fog) {
        const thin = mid ? Math.min(1, THIN / camera.position.distanceTo(mid)) : 1;
        air.thin += (thin - air.thin) * (still ? 1 : Math.min(1, dt * 3));
        fog.density = air.haze * air.thin;
      }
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
  /** Draw the line round the chosen place. Its space is without the chimneys, so leave room for them. */
  private frame() {
    const blank = get().blank,
      shape = blank && this.today.on ? this.today.shape(blank) : null;
    if (shape) return this.engine.mark.outline(shape);
    const place = this.chosen?.place,
      b = this.buildings;
    if (!place) return this.engine.mark.show();
    const list = b.standing(place, get().year);
    this.engine.mark.show(b.meshes(place), b.space(list).expandByScalar(2), b.walls(list));
  }

  /** Where the visitor was before they went round a building. */
  private came: { view: View; mode: "walk" | "air" } | null = null;
  /** Choose a building and hover round it, to be turned about by hand. Seen first from the side the visitor comes from, or, when a search or a link sent them, from before its front. */
  hover(b: Building, sent = false, jump = false) {
    const hub = this.hub(b.place);
    if (!hub) return;
    this.remember();
    const p = b.parts.find((q) => q.kind === "main" && q.front.length),
      a = p?.poly[p.front[0]],
      e = p?.poly[(p.front[0] + 1) % p.poly.length],
      bearing = this.side(
        hub,
        a && e ? (Math.atan2(a[1] - e[1], e[0] - a[0]) * 180) / Math.PI : null,
        sent,
      );
    set({
      selected: b.id,
      blank: null,
      mode: "orbit",
      thing: null,
      spot: null,
      photo: null,
      street: streetBy(this.world, b, get().year) || get().street,
    });
    this.viewer.round(hub, bearing, jump);
  }
  /** Keep where the visitor is, to take them back there. */
  private remember() {
    const v = this.viewer;
    if (v.mode !== "orbit")
      this.came = {
        mode: v.mode,
        view: v.mode === "air" ? v.view() : { x: v.x, y: v.y, bearing: v.bearing, pitch: v.pitch },
      };
  }
  /** From which side to see something first, when its front is seen looking in the direction `front`. */
  private side(hub: Hub, front: number | null, sent: boolean) {
    const v = this.viewer,
      c = this.engine.camera.position,
      from = v.mode === "air" ? v.bearing : (Math.atan2(hub.x - c.x, hub.y + c.z) * 180) / Math.PI;
    if (front === null) return from;
    const off = ((((from - front + 180) % 360) + 360) % 360) - 180;
    return sent
      ? front + 28
      : v.mode !== "air" && Math.abs(off) < 100
        ? front + Math.max(-35, Math.min(35, off))
        : from;
  }

  /** The building the site has at a place of today's map. */
  own(b: Blank): Building | null {
    for (const [x, y] of this.today.at(b)) {
      const i = this.buildings.at(x, y, TODAY);
      if (i !== undefined) return this.world.buildings[i];
    }
    return null;
  }
  /** The numbers that today's map has at a building of the site, which can be others than the records give it. */
  numbers(b: Building): string[] {
    const c = this.today.city,
      all = b.parts.flatMap((p) => p.poly),
      xs = all.map((p) => p[0]),
      ys = all.map((p) => p[1]),
      [x0, y0, x1, y1] = [
        Math.min(...xs) - 40,
        Math.min(...ys) - 40,
        Math.max(...xs) + 40,
        Math.max(...ys) + 40,
      ],
      out: string[] = [];
    if (!c) return out;
    for (let a = 0; a < c.number.length; a++)
      if (
        c.ax[a] > x0 &&
        c.ax[a] < x1 &&
        c.ay[a] > y0 &&
        c.ay[a] < y1 &&
        !c.twin(a) &&
        this.own(c.address(a))?.place === b.place
      )
        out.push(c.said(a));
    return out;
  }
  /** Go to a place that only today's map shows, in the year of that map: a house nobody has looked up, a road, or the spot where a number should be. Where the site has a building of its own there, that is the one to see. */
  async show(b: Blank, sent = true, jump = false) {
    const own = this.own(b),
      year = Math.max(TODAY, get().year);
    if (own) {
      set({ year });
      return this.hover(own, sent, jump);
    }
    b.known = this.today.known(b);
    this.remember();
    set({
      blank: b,
      selected: null,
      mode: "orbit",
      year,
      street: b.street,
      thing: null,
      spot: null,
      photo: null,
      hover: null,
      over: null,
    });
    // Beyond the hills the ground has to come first. The visitor may have gone on by then, or down to the street with the card still open.
    await this.today.look(b.x, b.y);
    if (get().blank !== b) return;
    const hub = this.today.hub(b);
    this.today.mark(b);
    this.frame();
    if (get().mode === "orbit")
      this.viewer.round(hub, this.side(hub, this.today.facing(b), sent), jump);
  }

  /** Close the history. From round a house the visitor goes back to where they were, or into the street before it when that is far off or no longer open. */
  leave() {
    const b = this.chosen,
      blank = get().blank,
      hub = this.viewer.hub,
      was = this.came;
    set({ selected: null, blank: null });
    if (get().mode !== "orbit") return;
    if (blank) this.lose();
    // A place far out is left by the way one came, however long that is.
    if (blank && !was) return this.home();
    // Since then the year can have put a house there.
    if (
      b &&
      (!was ||
        (was.mode === "walk" &&
          this.buildings.at(was.view.x, was.view.y, get().year) !== undefined) ||
        (hub &&
          Math.hypot(was.view.x - hub.x, was.view.y - hub.y) > (was.mode === "air" ? 260 : 70)))
    )
      return this.face(b);
    if (!was) return this.view("walk");
    const [x, y] =
      was.mode === "air" ? [was.view.x, was.view.y] : this.stand(was.view.x, was.view.y);
    set({ mode: was.mode });
    void this.viewer.go({ ...was.view, x, y }, was.mode);
  }

  /** The three viewpoints: in the street, round the chosen house or the one ahead, and from the air. An open history stays open. */
  view(mode: Mode) {
    const v = this.viewer,
      b = this.chosen,
      blank = get().blank;
    if (mode === "orbit") {
      if (get().mode === "orbit" && !get().photo) return;
      const a = b ?? blank ?? this.ahead();
      if (a && "kind" in a) void this.show(a, false);
      else if (a) this.hover(a);
      return;
    }
    if (
      blank &&
      mode === "walk" &&
      (get().mode === "orbit" ||
        (v.mode === "air" && Math.hypot(v.x - blank.x, v.y - blank.y) < 60))
    )
      return this.before(blank);
    // Down to the chosen house, unless the visitor has flown on from it.
    const hub = b && mode === "walk" ? this.hub() : null;
    if (
      b &&
      hub &&
      (get().mode === "orbit" || (v.mode === "air" && Math.hypot(v.x - hub.x, v.y - hub.y) < 30))
    )
      return this.face(b);
    set({ mode, photo: null });
    void v.toggle(mode);
  }
  /** The building in the middle of the view, or else the nearest one. */
  private ahead(): Building | Blank | undefined {
    const { clientWidth: w, clientHeight: h } = this.engine.canvas,
      y = get().year;
    for (const [a, c] of [
      [0.5, 0.5],
      [0.42, 0.5],
      [0.58, 0.5],
      [0.5, 0.4],
    ]) {
      const { hit, box } = this.met(w * a, h * c);
      if (box) return this.today.city!.house(box.house);
      if (hit) return this.world.buildings[hit.i];
    }
    const v = this.viewer,
      wild = this.wild(v.x, v.y) ? this.today.nearest(v.x, v.y) : null;
    if (wild) return wild;
    const away = (b: Building) =>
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
    const [x, z] = this.stand(mx + n[0] * d + t[0] * s, my + n[1] * d + t[1] * s),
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
  /** Stand on the road before a place that only today's map shows, and look at it. On a road itself, look along it. */
  private before(b: Blank) {
    const c = this.today.city!,
      named = (r: number) => c.info.names[c.name[r]] === b.street,
      r = c.roadBy(b.x, b.y, 90, named) ?? c.roadBy(b.x, b.y, 60),
      hub = this.today.hub(b);
    set({ mode: "walk", photo: null });
    const dx = r ? r.x - b.x : 0,
      dy = r ? r.y - b.y : 0,
      L = Math.hypot(dx, dy);
    if (b.house < 0 || !r || L < 1) {
      void this.viewer.go({
        x: r?.x ?? b.x,
        y: r?.y ?? b.y,
        bearing: r ? (Math.atan2(r.ux, r.uy) * 180) / Math.PI : this.viewer.bearing,
        pitch: 1,
      });
      return;
    }
    // From the far side of the road there is more of the house to be seen.
    const [x, y] = this.stand(
        r.x + (dx / L) * c.half[r.road] * 0.7,
        r.y + (dy / L) * c.half[r.road] * 0.7,
      ),
      far = Math.hypot(hub.x - x, hub.y - y);
    void this.viewer.go({
      x,
      y,
      bearing: (Math.atan2(hub.x - x, hub.y - y) * 180) / Math.PI,
      pitch: (Math.atan2(hub.z - this.height(x, y) - 1.3, far) * 180) / Math.PI,
    });
  }
  /** Back to where a visit begins. */
  home() {
    this.lose();
    set({ mode: "walk", photo: null });
    void this.viewer.go(HOME, "walk");
  }
  /** Forget the road out in the city whose name is shown, until it is clear where the visitor is. */
  private lose() {
    this.named = [1e9, 1e9];
    set({ street: "" });
  }

  /** Whether the visitor may leave the searched streets: from the year of today's map on, and at a place that only it shows. */
  private free() {
    return this.today.on || !!get().blank;
  }
  /** Whether a point is out where there is only today's map. */
  wild(x: number, y: number) {
    const ring = this.world.edge;
    return this.free() && !!ring && !inside(ring, x, y);
  }
  /** Whether the visitor could go out into the city until now. */
  private loose = false;
  /**
   * How far the visitor can go. Someone who is still out in the city when the slider leaves the years of today's map, or when a card opened there is closed before those years, is taken back.
   * Looked at before every frame, so that whoever changed the year or the card has sent them on their way first. An open photograph has its own place to stand.
   */
  private bound() {
    const v = this.viewer,
      free = this.free(),
      b = (v.solid.bounds =
        free && this.today.city ? this.today.city.info.frame : this.world.bounds);
    this.today.outside(free);
    if (free) {
      this.loose = true;
      return this.roam();
    }
    if (!this.loose) return;
    this.at = [1e9, 1e9];
    this.sun.over(null);
    const { photo } = get(),
      shown = !!photo && photo !== "list";
    if (v.travelling && !shown) return;
    this.loose = false;
    if (shown) return;
    const x = Math.max(b[0], Math.min(b[2], v.x)),
      y = Math.max(b[1], Math.min(b[3], v.y)),
      ring = this.world.edge;
    if (v.mode === "walk" ? !ring || inside(ring, v.x, v.y) : x === v.x && y === v.y) return;
    if (v.mode === "air" && Math.hypot(x - v.x, y - v.y) < 400)
      void v.go({ ...v.view(), x: v.view().x + x - v.x, y: v.view().y + y - v.y }, "air");
    else this.home();
  }
  private at: [number, number] = [1e9, 1e9];
  /** Have today's map ready round wherever the visitor goes, and lay the wide shadows there. On a flight across the city that waits until they are half way, and what they leave keeps its shadows. */
  private roam() {
    const {
      leaving,
      end: { x, y },
    } = this.viewer;
    if (leaving) return;
    void this.today.look(x, y);
    const out = !this.today.square(x, y);
    if (Math.hypot(x - this.at[0], y - this.at[1]) < 160 && out) return;
    this.at = out ? [x, y] : [1e9, 1e9];
    this.sun.over(out ? new THREE.Vector3(x, this.height(x, y), -y) : null);
  }
  /** Height of the ground a foot would stand on, in the streets and out in the city. */
  private height = (x: number, y: number) =>
    this.free() && !this.today.square(x, y) ? this.today.ground(x, y) : this.land.floor(x, y);
  /** Push a walker out of walls and goods. Far out the goods and the edge of the harbour do not count. */
  private clear(x: number, y: number, r: number): [number, number] {
    let p = this.buildings.clear(x, y, r, get().year);
    for (const l of this.layers)
      if (l.clear && (l === this.today || !this.free() || this.today.square(...p)))
        p = l.clear(p[0], p[1], r);
    return this.hold(p);
  }

  private waiting = 0;
  /** When the slider stops on a year with a building where the viewer stands, step out in front of it and look back. */
  private stepOut() {
    const v = this.viewer,
      y = get().year,
      open = (x: number, z: number) =>
        this.buildings.at(x, z, y) === undefined && !this.today.stands(x, z);
    if (v.travelling) {
      this.waiting = window.setTimeout(() => this.stepOut(), 300);
      return;
    }
    if (v.mode !== "walk" || v.frozen || open(v.x, v.y)) return;
    const [x, z] = this.stand(v.x, v.y),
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
  /** The nearest place to stand to a point: there, or beside the wall it is in. In the middle of a block that would be in the next house, and then it is the nearest street. */
  private stand(...at: [number, number]): [number, number] {
    const year = get().year,
      r = 0.6,
      ring = this.world.edge,
      [x, y] = this.hold(at);
    if (this.wild(x, y)) return this.today.clear(x, y, r);
    const p = this.today.clear(...this.buildings.clear(x, y, r, year), r),
      full = (a: number, c: number) =>
        this.buildings.at(a, c, year) !== undefined || this.today.stands(a, c);
    if (!full(...p)) return p;
    const open = (a: number, c: number) =>
      (!ring || inside(ring, a, c)) &&
      [
        [0, 0],
        [r, 0],
        [-r, 0],
        [0, r],
        [0, -r],
      ].every(([u, v]) => !full(a + u, c + v));
    for (const street of [true, false])
      for (let d = 1; d < 80; d++)
        for (let k = 0; k < 24; k++) {
          const a = x + d * Math.sin((k * Math.PI) / 12),
            c = y + d * Math.cos((k * Math.PI) / 12);
          if (open(a, c) && (!street || this.land.street(a, c)[0])) return [a, c];
        }
    return p;
  }
  private held = 0;
  private out = false;
  /** Keep a walker inside the area with house histories, and say so when they push against its edge. */
  private hold([x, y]: [number, number]): [number, number] {
    const ring = this.world.edge,
      out = !!ring && !inside(ring, x, y),
      was = this.out;
    this.out = out;
    if (!ring || !out) return [x, y];
    // From the year of today's map on the town goes on. The visitor is told where the searched streets end.
    if (this.free()) {
      if (!was && !get().blank) {
        this.held = performance.now();
        set({ edge: true });
      }
      return [x, y];
    }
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
    const house = get().mode === "orbit" && this.today.on ? this.today.city!.houseAt(x, y) : -1;
    if (house >= 0 && this.today.city!.hidden[house] !== 1)
      return void this.show(this.today.city!.house(house));
    if (get().mode === "orbit") set({ selected: null, blank: null, mode: "walk" });
    const [cx, cy] = this.stand(x, y);
    if (v.mode === "air") {
      v.x = cx;
      v.y = cy;
    } else
      void v.go(
        { x: cx, y: cy, bearing: v.bearing, pitch: v.mode === "orbit" ? 2 : v.pitch },
        "walk",
      );
  }

  private named: [number, number] = [0, 0];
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
    if (
      !s &&
      this.today.on &&
      this.wild(v.x, v.y) &&
      Math.hypot(v.x - this.named[0], v.y - this.named[1]) > 3
    ) {
      this.named = [v.x, v.y];
      const street = get().blank?.street || this.today.city!.roadName(v.x, v.y, 120);
      if (street) set({ street });
    }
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
  /** What a pixel shows first: a building of the site, or a house of today's map. That can be a landmark: going round something, one can go on to it, and in the street its card opens. */
  private met(px: number, py: number) {
    const hit = this.pick(px, py),
      r = this.ray(px, py),
      box = this.today.house(
        r.origin,
        r.direction,
        hit ? hit.at.distanceTo(this.engine.camera.position) : SIGHT,
      );
    return box ? { hit: null, box } : { hit, box: null };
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
      if (p.y < (this.free() ? this.height(p.x, -p.z) : this.ground.at(p.x, -p.z))) return p;
    }
    return null;
  }
}
