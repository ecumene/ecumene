import * as THREE from "three";

import { loadSources } from "../../../data/load";
import { pending } from "../../../engine/materials";
import { get, watch } from "../../../store";
import type { About, Ctx, Layer, Sound } from "../../layer";
import type { Paths } from "../../paths";
import { MODELS, Wardrobe, type Manifest, type Member, type Outfit, type Role } from "./cast";
import { Figures, HEAD, PIECES, TRESSES } from "./draw";
import { Gait } from "./gait";
import { chance, Life, type Person } from "./life";
import { Things } from "./things";

const PEOPLE = 280,
  FAR = 240;
/** Outfits kept at once. A year wants four, so a phone has room for those of this year and the last one shown. */
const OUTFITS = { low: 8, medium: 14, high: 14 };
/** How far off, in metres at the usual angle of view, one still sees what somebody carries. */
const HELD = 90;
/** Hair as it was in the picture, or that much lighter: brown, light brown, red, and grey for the grown or fair for the young. */
const HAIR: [number, number[]][] = [
    [0.42, [1, 1, 1]],
    [0.3, [2.4, 1.9, 1.5]],
    [0.14, [4.2, 3.2, 2.2]],
    [0.05, [6, 2.8, 1.4]],
    [0.09, [4.6, 4.5, 4.5]],
  ],
  FAIR = [6.5, 5.1, 3.2];
/** How near, in metres at the usual angle of view, and at most how many, for the three finer degrees of detail. */
const NEAR: [far: number, most: number][] = [
  [5, 6],
  [15, 22],
  [45, 70],
];
/** Seconds the year must rest before clothes are fetched and streets are filled anew. */
const REST = 0.25;

/** A colour of cloth in linear light. The film curve (engine/film.ts) deepens the colour of dark things, so cloth is given less of it: otherwise navy looks like denim. */
const cloth = (hex: string) => {
  const c = new THREE.Color(hex),
    lum = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
  return [c.r, c.g, c.b].map((v) => lum + (v - lum) * 0.6);
};

/** People in the street, in the dress of the year. */
class People implements Layer {
  readonly group = new THREE.Group();
  private figures: Figures;
  private things = new Things(PEOPLE);
  private wardrobe: Wardrobe;
  private life: Life;
  private gaits: Gait[];
  private worn: (Outfit | null)[] = [];
  private due = 0;
  private first = true;
  private paths: Paths | null = null;
  private cast: Member[] = [];
  private seen: { p: Person; o: Outfit; d: number; view: boolean }[] = [];
  private voices: Sound[] = [];
  private listen = 0;
  /** Who looks at the viewer, and for how long yet. */
  private glance = new Map<Person, number>();
  private light: THREE.DirectionalLight | undefined;

  /** `cited` holds the sources the page can give a title to. */
  constructor(
    private ctx: Ctx,
    list: Manifest,
    private cited: Set<string>,
  ) {
    this.figures = new Figures(ctx.engine, PEOPLE, OUTFITS[ctx.engine.quality]);
    this.wardrobe = new Wardrobe(this.figures, list);
    this.life = new Life(ctx, PEOPLE, (r) => r.stride);
    this.gaits = this.life.people.map((p) => new Gait(p.seed));
    this.group.add(this.figures.group, this.things.mesh);
    watch(
      (s) => s.weather,
      () => {
        if (!this.first) this.life.suit(ctx.engine.still);
      },
    );
  }

  setYear() {
    this.due = REST;
    if (this.ctx.engine.still || this.first) this.fetch();
  }
  setWinter() {
    this.setYear();
  }
  private fetch() {
    const { year, winter } = get();
    this.cast = this.wardrobe.cast(year, winter);
    const done = this.wardrobe.want(this.cast.map((m) => m.role));
    if (this.ctx.engine.still) pending.push(done);
  }

  tick(dt: number, t: number) {
    const { still, camera: c } = this.ctx.engine;
    this.figures.work();
    const look = c.getWorldDirection(new THREE.Vector3()),
      flat = Math.hypot(look.x, look.z) || 1;
    Object.assign(this.life.eye, {
      x: c.position.x,
      y: -c.position.z,
      h: c.position.y,
      dx: look.x / flat,
      dy: -look.z / flat,
    });
    // The map of the streets may come a little later than the year, and then the walking lines are new.
    if (this.due > 0 && ((this.due -= dt) <= 0 || still || this.first)) {
      this.due = 0;
      this.fetch();
      this.paths = this.ctx.paths();
      this.life.settle(this.cast, still || this.first);
      this.first = false;
    } else if (!this.due && this.paths !== this.ctx.paths()) this.due = 0.01;
    this.life.tick(dt, still);
    this.draw(dt, t);
    if ((this.listen -= dt) < 0) {
      this.listen = 0.7;
      this.hear();
    }
  }

  private draw(dt: number, t: number) {
    const { camera: c, scene } = this.ctx.engine,
      { people, eye } = this.life,
      f = this.figures,
      seen = this.seen,
      { year } = get();
    seen.length = 0;
    f.begin();
    c.updateMatrixWorld();
    const view = new THREE.Frustum().setFromProjectionMatrix(
        new THREE.Matrix4().multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse),
        c.coordinateSystem,
        c.reversedDepth,
      ),
      zoom = Math.tan((c.fov * Math.PI) / 360) / 0.6,
      ball = new THREE.Sphere(new THREE.Vector3(), 1.3);
    this.light ??= scene.children.find((o) => o instanceof THREE.DirectionalLight);
    const sun = (this.light?.intensity ?? 0) > 0,
      ahead = c.getWorldDirection(new THREE.Vector3()).setY(0).normalize().multiplyScalar(18.7);
    for (const p of people) {
      this.things.hide(p.i);
      const o = p.role && p.there > 0 ? this.wardrobe.get(p.role) : undefined,
        d = Math.hypot(p.x - eye.x, p.y - eye.y, p.h + 1 - eye.h);
      if (!o || d > FAR || d < this.ctx.engine.clear) {
        f.hide(p.i);
        this.worn[p.i] = o ? this.worn[p.i] : null;
        continue;
      }
      ball.center.set(p.x, p.h + 0.9, -p.y);
      const inView = view.intersectsSphere(ball),
        lit = sun && Math.hypot(p.x - eye.x - ahead.x, p.y - eye.y + ahead.z) < 46;
      if (!inView && !lit) {
        f.hide(p.i);
        continue;
      }
      seen.push({ p, o, d: d * zoom, view: inView });
    }
    seen.sort((a, b) => a.d - b.d);
    let rank = 0;
    const m = new THREE.Matrix4(),
      g = this.ctx.ground,
      basis = { printed: 0, photo: 0, likely: 1, guess: 2 };
    for (const { p, o, d, view: v } of seen) {
      const n = v ? rank++ : 99,
        level = v
          ? Math.max(
              0,
              NEAR.findIndex(([far, most]) => d < far && n < most) >= 0
                ? NEAR.findIndex(([far, most]) => d < far && n < most)
                : 3,
            )
          : -1,
        lit = sun && Math.hypot(p.x - eye.x - ahead.x, p.y - eye.y + ahead.z) < 46,
        shadow = !lit ? -1 : d < 9 ? 1 : d < 26 ? 2 : 3;
      const near = level === 0 || level === 1 || shadow === 1,
        bones = near ? o.body.bones : o.body.core,
        at = f.room(bones);
      if (at < 0) {
        f.hide(p.i);
        continue;
      }
      if (this.worn[p.i] !== o) {
        this.worn[p.i] = o;
        this.gaits[p.i] = new Gait(p.seed);
        this.dress(p, o);
      }
      const w = this.gaits[p.i],
        sx = (g(p.x + 0.4, p.y) - g(p.x - 0.4, p.y)) / 0.8,
        sy = (g(p.x, p.y + 0.4) - g(p.x, p.y - 0.4)) / 0.8,
        word = p.how === "talk" && p.group.length > 0 && this.speaker(p.group, t) === p;
      w.advance(p, o, dt, word, near ? this.sight(p, d, dt, t) : null);
      const h = w.write(p, o, f.pose, at, bones, near, dt, this.ctx, sx, sy),
        cos = Math.cos(p.face),
        sin = Math.sin(p.face),
        k = p.girth;
      // The figure is set on the slope by moving each part of it straight up or down, so it stays upright.
      m.set(
        -sin * k,
        0,
        cos * k,
        p.x,
        (-sin * sx + cos * sy) * k,
        p.size,
        (cos * sx + sin * sy) * k,
        h,
        -cos * k,
        0,
        -sin * k,
        -p.y,
        0,
        0,
        0,
        1,
      );
      f.show(
        p.i,
        m,
        at,
        o.slot,
        level,
        shadow,
        p.there,
        this.stands(p.role!) ? 2 : basis[p.role!.about.basis],
      );
      if (level >= 0 && d < HELD && p.there > 0.5)
        w.carried(p, o, f.pose, at, (what, hand, open, swing) =>
          this.things.show(p.i, what, m, hand, p.face, open, swing, chance(p.seed, 60), year),
        );
    }
    f.end();
  }

  /** Whether a figure is out of its own time. */
  private stands(r: Role) {
    const { year } = get();
    return year < r.from || year >= r.to;
  }

  /** Gives a person their own colours, each garment one it was worn in. */
  private dress(p: Person, o: Outfit) {
    const f = this.figures,
      { role } = o,
      [dark, pale] = role.skin,
      tone = dark + (pale - dark) * chance(p.seed, 1),
      skin = [tone, tone * (0.97 + 0.03 * tone), tone * (0.94 + 0.06 * tone)];
    const colour = (name: string, far = 3): number[] | null => {
      const own = role.colours[name],
        k = o.body.pieces.findIndex(([n]) => n === name),
        of = Array.isArray(own) ? own[Math.floor(chance(p.seed, k + 2) * own.length)] : own;
      return !of || !far
        ? null
        : of[0] === "#"
          ? cloth(of).map((v) => v * (0.86 + 0.28 * chance(p.seed, k + 20)))
          : colour(of, far - 1);
    };
    const one = <T>(l: T[]) => l[Math.floor(chance(p.seed, 41) * l.length)];
    for (let k = 0; k < PIECES; k++) {
      const name = o.body.pieces[k]?.[0],
        own = name && colour(name);
      if (name === "clothes" && role.bright) f.swap(p.i, k, cloth(one(role.bright)));
      else if (name === "clothes" && role.tints) f.plain(p.i, k, one(role.tints));
      else if (own) f.dye(p.i, k, o.mean[name], own);
      else f.plain(p.i, k, name === "hands" ? skin : undefined);
    }
    let t = chance(p.seed, 3);
    const hair = HAIR.find(([n]) => (t -= n) < 0) ?? HAIR[0],
      tint = hair === HAIR.at(-1) && role.kind !== "man" && role.kind !== "woman" ? FAIR : hair[1];
    f.plain(p.i, HEAD, skin);
    f.plain(p.i, TRESSES, tint);
    o.body.pieces.forEach(([n], k) => {
      if (/^(bun|plait|hair)/.test(n)) f.plain(p.i, k, tint);
    });
  }

  private speaker(who: Person[], t: number) {
    return who[Math.floor(t / (3.5 + who[0].seed * 5) + who[0].seed * 7) % who.length];
  }

  /** What someone near the viewer looks at: whoever talks, the goods in a window, now and then the viewer. */
  private sight(p: Person, d: number, dt: number, t: number): [number, number] | null {
    const to = (x: number, y: number, up: number): [number, number] => {
        const a = Math.atan2(y - p.y, x - p.x) - p.face,
          far = Math.hypot(x - p.x, y - p.y);
        return [Math.atan2(Math.sin(a), Math.cos(a)), Math.atan2(up, far)];
      },
      { eye } = this.life,
      left = this.glance.get(p) ?? 0;
    if (left > 0) {
      this.glance.set(p, left - dt);
      const a = to(eye.x, eye.y, eye.h - p.h - 1.55 * p.size);
      return Math.abs(a[0]) < 1.9 ? a : null;
    }
    this.glance.delete(p);
    if (d < 8 && Math.random() < dt * (d < 3 ? 0.35 : 0.09))
      this.glance.set(p, 1 + Math.random() * 1.6);
    if (
      (p.how === "talk" ||
        ((p.how === "lean" || p.how === "sit") && (t * 0.13 + p.seed) % 1 < 0.6)) &&
      p.group.length > 1
    ) {
      const s = this.speaker(p.group, t),
        q = s === p ? p.group[(p.group.indexOf(p) + 1) % p.group.length] : s;
      return to(q.x, q.y, q.h - p.h + (q.size - p.size) * 1.55);
    }
    return p.how === "window" ? [Math.sin(t * 0.35 + p.seed * 9) * 0.4, -0.22] : null;
  }

  /** Voices come from the nearest people talking. */
  private hear() {
    const { people, eye } = this.life,
      groups = [
        ...new Set(
          people
            .filter((p) => p.wanted && p.how === "talk" && p.group.length > 1)
            .map((p) => p.group),
        ),
      ]
        .map((g) => ({ g, d: Math.hypot(g[0].x - eye.x, g[0].y - eye.y) }))
        .filter((v) => v.d < 45)
        .sort((a, b) => a.d - b.d)
        .slice(0, 4);
    for (const s of this.voices) this.ctx.sounds.delete(s);
    this.voices = groups.map(({ g }) => ({
      kind: "voices",
      at: new THREE.Vector3(g[0].x, g[0].h + 1.5, -g[0].y),
      level: 0.35 + 0.12 * g.length,
    }));
    for (const s of this.voices) this.ctx.sounds.add(s);
  }

  pick(o: THREE.Vector3, dir: THREE.Vector3, far: number): About | null {
    let best = far,
      who: Person | null = null;
    const flat = dir.x * dir.x + dir.z * dir.z;
    for (const { p, view } of this.seen) {
      if (!view) continue;
      const x = p.x - o.x,
        z = -p.y - o.z,
        mid = (x * dir.x + z * dir.z) / flat,
        off = x * x + z * z - mid * mid * flat,
        r = 0.3 * p.girth;
      if (off > r * r) continue;
      const d = mid - Math.sqrt((r * r - off) / flat),
        y = o.y + dir.y * d - p.h;
      if (d > 0 && d < best && y > 0 && y < 1.8 * p.size * (p.role!.height / 1.75)) {
        best = d;
        who = p;
      }
    }
    if (!who) return null;
    this.glance.set(who, 3.5);
    const { year } = get(),
      { about: said } = who.role!,
      about = { ...said, cites: said.cites?.filter((c) => this.cited.has(c.id)) };
    return this.stands(who.role!)
      ? {
          ...about,
          text: `${about.text} Nobody has been made yet for ${year}, so this figure stands in.`,
          basis: "guess",
          distance: best,
        }
      : { ...about, distance: best };
  }

  clear(x: number, y: number, r: number): [number, number] {
    for (const p of this.life.people) {
      if (!p.wanted) continue;
      const dx = x - p.x,
        dy = y - p.y,
        d = Math.hypot(dx, dy),
        need = r + 0.2;
      if (d < need && d > 1e-4) {
        x = p.x + (dx / d) * need;
        y = p.y + (dy / d) * need;
      }
    }
    return [x, y];
  }
}

export default async (ctx: Ctx): Promise<Layer> => {
  const [list, sources] = await Promise.all([
    fetch(`${MODELS}manifest.json`).then((r) => r.json() as Promise<Manifest>),
    loadSources(),
  ]);
  return new People(ctx, list, new Set(Object.keys(sources)));
};
