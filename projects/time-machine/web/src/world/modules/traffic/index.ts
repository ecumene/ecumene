import * as THREE from "three";

import type { XY } from "../../../data/types";
import { pending } from "../../../engine/materials";
import { get, watch } from "../../../store";
import { rng } from "../../buildings/mesher";
import type { About, Ctx, Layer } from "../../layer";
import type { Paths } from "../../paths";
import type { Dress } from "./dress";
import { Flow, NOSE, Vehicle, type Herds } from "./drive";
import { count, draw, kind, type Kind } from "./fleet";
import { Herd } from "./herd";
import { Kerb } from "./kerb";
import { Noises } from "./noise";
import { PLACES, type Place } from "./places";
import { outward, railed, Rails, running } from "./rail";
import { Shade } from "./shade";
import { loadSkins } from "./skins";
import { Stock, type Spec } from "./stock";
import { Net } from "./track";

/** Seconds the year must hold still before the streets are filled again, how far vehicles are drawn when in view, and seconds between streetcars. */
const START: XY = [-8, -103],
  REST = 0.18,
  SEE = 230,
  GAP = [25, 80];

/** Someone's place in the traffic. What holds it changes with the year. */
interface Slot {
  u: number;
  name: string;
  kind: Kind | null;
  v: Vehicle | null;
  place?: Place;
}
const slot = (name: string, place?: Place): Slot => ({
  u: rng(name)(),
  name,
  kind: null,
  v: null,
  place,
});

/** Carts, carriages, streetcars and motors: what went about these streets, and what stood in them. */
class Traffic implements Layer {
  readonly group = new THREE.Group();
  private flow: Flow;
  private shade = new Shade(200);
  private rails: Rails;
  private noises: Noises;
  private going = Array.from({ length: 68 }, (_, i) => slot(`go${i}`));
  /** Those with a place of their own choose first. */
  private standing = [
    ...PLACES.map((p, i) => slot(`place${i}`, p)),
    ...Array.from({ length: 126 }, (_, i) => slot(`stand${i}`)),
  ];
  private car = slot("car");
  private wait = 12;
  /** Vehicles on their way out of sight. */
  private leaving: Vehicle[] = [];
  private paths: Paths | null = null;
  private stale = 0;
  private r = rng("traffic");
  private turn = 0;
  private frustum = new THREE.Frustum();
  private view = new THREE.Matrix4();
  private ball = new THREE.Sphere();

  constructor(
    private readonly ctx: Ctx,
    private readonly stock: Stock,
    private readonly herds: Herds,
  ) {
    this.flow = new Flow(ctx);
    this.rails = new Rails(ctx);
    this.noises = new Noises(ctx.sounds);
    this.group.add(
      stock.group,
      herds.horses.group,
      herds.men.group,
      this.shade.mesh,
      this.rails.mesh,
    );
    watch(
      (s) => s.weather,
      (_, old) => {
        if (old !== undefined) this.stale = REST;
      },
    );
  }

  setYear() {
    this.stale = REST;
    if (this.ctx.engine.still)
      pending.push(
        this.fetch().then(() => {
          this.stale = 1e-6;
        }),
      );
  }
  setWinter() {
    this.setYear();
  }

  /** What every slot holds this year, and the models that takes. */
  private plan() {
    const { year, winter, weather } = get(),
      n = count(year),
      quiet = weather === "evening" || weather === "rain" ? 0.72 : weather === "fog" ? 0.85 : 1,
      on = winter ? "snow" : "wheels";
    let i = 0;
    this.going.forEach((s, k) => {
      s.kind = k < n.go * quiet ? draw(s.u, year, winter, false) : null;
    });
    for (const s of this.standing) {
      const p = s.place;
      if (p)
        s.kind = year >= p.from && year <= p.to && (p.when ?? on) === on ? kind.get(p.kind)! : null;
      else s.kind = i++ < n.stand * (0.4 + 0.6 * quiet) ? draw(s.u, year, winter, true) : null;
    }
    this.car.kind = running(year) ? kind.get("tram")! : null;
  }
  private slots() {
    return [this.car, ...this.going, ...this.standing];
  }
  private async fetch() {
    this.plan();
    await this.stock.load([
      "loads",
      ...this.slots().flatMap((s) => (s.kind ? [s.kind.model] : [])),
    ]);
  }
  private models() {
    return (
      this.stock.models.has("loads") &&
      this.slots().every((s) => !s.kind || this.stock.models.has(s.kind.model))
    );
  }

  private drop(s: Slot, now: boolean) {
    const v = s.v;
    if (!v) return;
    s.v = null;
    v.wanted = false;
    const i = this.flow.all.indexOf(v);
    if (i >= 0) this.flow.all.splice(i, 1);
    if (now) this.flow.remove(v);
    else this.leaving.push(v);
  }
  /** After quick changes of year, those still fading out can take up every driver and horse: then they go at once. */
  private vehicle(...[ctx, k, stock, herds, dress, seed]: ConstructorParameters<typeof Vehicle>) {
    if (herds.men.full(4) || herds.horses.full(2)) {
      for (const v of this.leaving) this.flow.remove(v);
      this.leaving = [];
    }
    return new Vehicle(ctx, k, stock, herds, dress, seed);
  }
  private door(at: string | XY): XY | null {
    if (typeof at !== "string") return at;
    const d = this.ctx.built().find((h) => h.b.place === at)?.doors[0];
    return d ? [d[0], -d[2]] : null;
  }

  /** Fill the streets for the year now shown, keeping whatever still fits. */
  private fill() {
    const { ctx } = this,
      { year } = get(),
      now = ctx.engine.still;
    this.paths = ctx.paths();
    const net = new Net(ctx, this.paths, year),
      kerb = new Kerb(ctx, net, (street) => outward(street, year));
    this.flow.net = net;
    this.flow.aside = kerb.aside;
    this.rails.mesh.visible = railed(year);
    this.rails.lay();
    for (const s of this.standing) {
      const k = s.kind,
        p = s.place;
      if (!k) {
        this.drop(s, now);
        continue;
      }
      const r = rng(s.name + k.id),
        spec = this.stock.models.get(k.model)!.spec,
        dress: Dress = { ...k.dress(r, year, true), ...p?.dress },
        front = ahead(spec, dress),
        long = front - spec.tail + (dress.over ?? 0),
        use = p ? [] : [...net.usable(k.able)].filter((l) => l.parks && l.length > long + 12);
      let b = null as ReturnType<Kerb["fit"]>;
      if (p) {
        const at = this.door(p.at);
        b = at && kerb.beside(at[0], at[1], long, k.half);
      }
      for (let t = 0; t < 14 && !b && !p; t++) {
        // As often as not behind something that stands already: carts waited in rows, and so did cars.
        const by =
          r() < 0.45 && kerb.berths.length
            ? kerb.berths[Math.floor(r() * kerb.berths.length)]
            : null;
        if (by) {
          b = kerb.fit(by.lane, by.u - (by.long + long) / 2 - 0.75 - r() * 0.8, long, k.half);
          continue;
        }
        let w = r() * use.reduce((a, l) => a + l.busy * l.length, 0);
        const l = use.find((q) => (w -= q.busy * q.length) <= 0);
        if (l) b = kerb.fit(l, r() * l.length, long, k.half);
      }
      // Nothing stands so near the place where the visit begins that it fills the view.
      if (!b || (!p && Math.hypot(b.x - START[0], b.y - START[1]) < 8.5)) {
        this.drop(s, now);
        continue;
      }
      kerb.take(b);
      const c = Math.cos(b.yaw),
        q = Math.sin(b.yaw),
        off = front - long / 2,
        x = b.x - c * off,
        y = b.y - q * off;
      if (
        s.v &&
        s.v.kind === k &&
        Math.hypot(s.v.base.elements[12] - x, s.v.base.elements[14] + y) < 0.35
      )
        continue;
      this.drop(s, now);
      s.v = this.vehicle(ctx, k, this.stock, this.herds, dress, r() * 60);
      s.v.stand(x, y, b.yaw);
      if (now) appear(s.v);
    }
    for (const s of this.going) {
      const k = s.kind;
      if (s.v && s.v.kind === k && this.flow.refit(s.v)) continue;
      this.drop(s, now);
      if (k) this.launch(s, true, now);
    }
    if (!this.car.kind) this.drop(this.car, now);
    else if (!this.car.v) this.dispatch(true, now);
  }
  /** Send something out, from anywhere or in at the edge of the map. */
  private launch(s: Slot, anywhere: boolean, now = false) {
    const k = s.kind!,
      r = rng(s.name + k.id),
      dress = k.dress(r, get().year, false),
      seed = r() * 60;
    for (let t = 0; t < 12; t++) {
      const trail = this.flow.place(k, this.r, anywhere);
      if (!trail) return;
      const at = trail.at(trail.end),
        spec = this.stock.models.get(k.model)!.spec;
      if (this.ctx.movers.near(at[0], at[1], 6 + spec.size[0]).some((m) => m.kind !== "person"))
        continue;
      s.v = this.vehicle(this.ctx, k, this.stock, this.herds, dress, seed);
      s.v.begin(trail, trail.end - 0.5);
      s.v.v = now || anywhere ? k.speed : 0.5;
      this.flow.add(s.v);
      if (now) appear(s.v);
      return;
    }
  }
  /** Send a streetcar along one of the lines, if the rails are clear. The track is single, so there is never more than one. */
  private dispatch(anywhere: boolean, now = false) {
    const s = this.car,
      k = s.kind!,
      line = this.rails.lines[this.r() < 0.6 ? 1 : 0];
    if (!line) return;
    this.wait = GAP[0] + this.r() * (GAP[1] - GAP[0]);
    const { trail, stops } = this.rails.way(line, this.r() < 0.5),
      free = (at: number) => {
        for (let q = at - 12; q < at + 9; q += 2) {
          const [x, y] = trail.at(q);
          if (this.ctx.movers.near(x, y, 1.6).length) return false;
        }
        return true;
      };
    for (let t = 0; t < 8; t++) {
      const from = anywhere ? 12 + this.r() * (trail.end - 50) : 5;
      if (!free(from)) continue;
      s.v = this.vehicle(
        this.ctx,
        k,
        this.stock,
        this.herds,
        k.dress(this.r, get().year, false),
        7,
      );
      s.v.begin(trail, from);
      s.v.stops = stops.filter((at) => at > from + 3);
      s.v.v = k.speed * 0.8;
      this.flow.add(s.v);
      if (now) appear(s.v);
      return;
    }
  }

  tick(dt: number) {
    const { camera, still, clear } = this.ctx.engine;
    if (this.stale > 0 && (this.stale -= dt) <= 0) {
      this.stale = 0;
      this.plan();
      if (this.models()) this.fill();
      else
        void this.fetch().then(() => {
          this.stale = Math.max(this.stale, 1e-6);
        });
    }
    if (this.paths && this.stale === 0 && this.paths !== this.ctx.paths() && this.models())
      this.fill();
    if (!this.paths) return;
    this.flow.tick(dt, this.r);
    // A year just chosen may name vehicles whose models are still on their way: those wait.
    for (const s of [this.car, ...this.going])
      if (s.v && !s.v.wanted) this.drop(s, false);
      else if (
        !s.v &&
        s.kind &&
        s !== this.car &&
        this.stock.models.has(s.kind.model) &&
        this.r() < dt * 0.12
      )
        this.launch(s, false);
    if (
      this.car.kind &&
      !this.car.v &&
      this.stock.models.has(this.car.kind.model) &&
      (this.wait -= dt) <= 0
    )
      this.dispatch(false);
    this.leaving = this.leaving.filter((v) => {
      v.fade(dt);
      if (v.here > 0) return true;
      this.flow.remove(v);
      return false;
    });
    this.frustum.setFromProjectionMatrix(
      this.view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
      camera.coordinateSystem,
      camera.reversedDepth,
    );
    this.turn = (this.turn + 1) % 6;
    this.shade.begin();
    let faded = false,
      i = 0;
    for (const v of this.every()) {
      const e = v.base.elements,
        moving = v.trail !== null;
      if (v.wanted) faded = v.fade(dt) || faded;
      const [x, y] = v.back;
      v.far = Math.hypot(x - camera.position.x, -y - camera.position.z, e[13] - camera.position.y);
      this.ball.center.set(x, e[13] + 1, -y);
      this.ball.radius = 5 + v.spec.size[0] / 2;
      const seen =
        v.far > clear * 1.8 &&
        (v.far < 26 || (v.far < SEE && this.frustum.intersectsSphere(this.ball)));
      v.show(seen);
      if (!seen) continue;
      if (moving) v.pose();
      else v.walk(dt);
      if (still || (i++ + this.turn) % 6 === 0) v.detail();
      const { tail } = v.spec,
        front = body(v);
      this.shade.put(
        v.base,
        (tail + front) / 2,
        front - tail + 0.5,
        v.kind.half * 2 + 0.35,
        (v.beast ? 0.5 : 0.62) * v.here,
      );
      if (v.beast) this.shade.put(v.beast.at, 0, 2.1, 0.9, 0.42 * v.here);
    }
    if (faded || this.leaving.length) {
      this.herds.horses.paint();
      this.herds.men.paint();
    }
    this.shade.end();
    this.herds.horses.draw(camera, 13, 40);
    this.herds.men.draw(camera, 9, 28);
    const { walk } = this.herds.horses.spec.clips;
    this.noises.update(this.flow.all, (v) => v.v / (walk[2] * walk[3]));
  }
  private *every() {
    for (const s of this.slots()) if (s.v) yield s.v;
    yield* this.leaving;
  }

  /** Boxes of a vehicle and its horse along its own frame: from, to, height, half width. */
  private boxes(v: Vehicle): [number, number, number, number][] {
    const { spec, kind } = v,
      h = spec.horse,
      back = spec.tail - (v.dress.over ?? 0);
    return h === undefined || !v.beast
      ? [[back, spec.tip, spec.size[2], kind.half]]
      : [
          [back, h - 0.9, spec.size[2], kind.half],
          [h - 0.9, h + NOSE, 1.75, 0.42],
        ];
  }

  pick(origin: THREE.Vector3, dir: THREE.Vector3, far: number): About | null {
    let best: Vehicle | null = null,
      near = far;
    const inv = new THREE.Matrix4(),
      ray = new THREE.Ray(),
      box = new THREE.Box3(),
      hit = new THREE.Vector3();
    for (const v of this.every()) {
      if (v.far > far + 8) continue;
      ray.set(origin, dir).applyMatrix4(inv.copy(v.base).invert());
      for (const [a, b, h, w] of this.boxes(v)) {
        box.min.set(a, 0, -w);
        box.max.set(b, h, w);
        if (ray.intersectBox(box, hit)) {
          const d = hit.distanceTo(ray.origin);
          if (d < near) {
            near = d;
            best = v;
          }
        }
      }
    }
    return best
      ? {
          ...(this.standing.find((s) => s.v === best)?.place?.about ??
            best.kind.about(get().year, !best.trail)),
          distance: near,
        }
      : null;
  }

  clear(x: number, y: number, r: number): [number, number] {
    for (const v of this.every()) {
      const e = v.base.elements,
        ox = e[12],
        oy = -e[14];
      if (Math.abs(x - ox) + Math.abs(y - oy) > 18) continue;
      const c = Math.cos(v.yaw),
        s = Math.sin(v.yaw);
      for (const [a, b, , w] of this.boxes(v)) {
        const f = (x - ox) * c + (y - oy) * s,
          l = (y - oy) * c - (x - ox) * s,
          m = (a + b) / 2,
          hf = (b - a) / 2 + r,
          hw = w + r,
          df = f - m;
        if (Math.abs(df) >= hf || Math.abs(l) >= hw) continue;
        const pf = hf - Math.abs(df),
          pl = hw - Math.abs(l),
          sf = pf < pl ? Math.sign(df || 1) * pf : 0,
          sl = pf < pl ? 0 : Math.sign(l || 1) * pl;
        x += c * sf - s * sl;
        y += s * sf + c * sl;
      }
    }
    return [x, y];
  }
}

const appear = (v: Vehicle) => {
  v.here = 0.99;
  v.fade(1);
};
/** How far a vehicle reaches in front of its origin, with its horse if it has one. */
const ahead = (spec: Spec, dress: Dress) =>
  spec.horse !== undefined && !dress.loose ? spec.horse + NOSE : spec.tip;
/** How far forward it covers the road under it. */
const body = ({ spec, kind }: Vehicle) =>
  kind.rig === "motor" || kind.rig === "tram"
    ? spec.tip
    : spec.fore
      ? spec.fore + 0.6
      : Math.min(spec.tip, 1.4);

export default async function make(ctx: Ctx): Promise<Layer> {
  const aniso = Math.min(8, ctx.engine.renderer.capabilities.getMaxAnisotropy()),
    [skins, horses, men] = await Promise.all([
      loadSkins("skins", aniso),
      new Herd("horse", 140).load(aniso),
      new Herd("carter", 110).load(aniso),
    ]);
  return new Traffic(ctx, new Stock(skins), { horses, men });
}
