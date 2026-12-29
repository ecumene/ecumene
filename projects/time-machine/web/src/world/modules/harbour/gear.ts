import * as THREE from "three";

import { STATIC } from "../../../engine/sun";
import { get } from "../../../store";
import type { About, Ctx } from "../../layer";
import { GOODS, PLAIN, type Goods, type Trade } from "./goods";
import { Maker, type Batch, type Kit } from "./kit";
import { MIRRORED } from "./mirror";
import { dice, within, type Deck, type Wharves } from "./wharves";

const MOST = 360,
  SEEN = 260,
  STAY = 6;
/** Room left for people to pass, and for ropes at the edge, metres. */
const WAY = 2.2,
  EDGE = 0.75;
const named = (name: string) => GOODS.find((g) => g.name === name)!,
  SPREAD = named("spread"),
  COVERED = named("pile");
/** What the insurance plans tell of a pier: a lumber yard and the wharves of two fish merchants in 1880, and the trestles of two coal wharves in 1925. */
const PRINTED: { piers: number[]; from: number; to: number; trade: Trade }[] = [
  { piers: [40], from: 1850, to: 1900, trade: "lumber" },
  { piers: [39, 42, 43, 44], from: 1850, to: 1900, trade: "fish" },
  { piers: [33, 43], from: 1915, to: 1962, trade: "coal" },
];
interface Lying {
  goods: Goods;
  x: number;
  y: number;
  turn: number;
  seed: number;
}
interface Put extends Lying {
  z: number;
  cos: number;
  sin: number;
  id: number;
}

/** Goods and gear on the wharves, changed about every six years. */
export class Gear {
  readonly mesh: Batch;
  private shapes: number[];
  private free: number[] = [];
  private put: Put[] = [];
  private winter = false;
  private dry = true;
  private year = 0;
  private shown = "";
  private at = new THREE.Vector3(1e9, 0, 0);

  constructor(
    private ctx: Ctx,
    private kit: Kit,
    private wharves: Wharves,
  ) {
    const [mesh, ids] = kit.batch(
      GOODS.map((g, i) => {
        const m = new Maker();
        g.build(m, dice(i + 0.5));
        return m.geometry();
      }),
      MOST,
    );
    this.mesh = mesh;
    this.shapes = ids;
    mesh.castShadow = true;
    mesh.layers.enable(STATIC);
    mesh.layers.enable(MIRRORED);
    for (let i = 0; i < MOST; i++) {
      const id = mesh.addInstance(ids[0]);
      mesh.setVisibleAt(id, false);
      this.free.push(id);
    }
  }

  /** Returns whether anything lies differently. */
  setYear(year: number) {
    this.year = year;
    return this.lay();
  }
  setWinter(on: boolean) {
    this.winter = on;
    return this.year > 0 && this.lay();
  }

  /** Fish was laid out only while the sun shone; otherwise it was in heaps under canvas. Returns whether that has changed. */
  setSky() {
    const { weather } = get(),
      dry = weather === "fair" || weather === "morning";
    if (dry === this.dry) return false;
    this.dry = dry;
    return this.year > 0 && this.lay();
  }

  private lay() {
    const y = this.year,
      all: Lying[] = [];
    for (const d of this.wharves.plan.decks) if (d.near && y >= d.f && y < d.t) this.deck(d, all);
    const list = this.dry
      ? all
      : all.flatMap((q) =>
          q.goods !== SPREAD ? [q] : q.seed < 0.3 ? [{ ...q, goods: COVERED }] : [],
        );
    const key = list
      .map((q) => `${q.goods.name}${q.x.toFixed(1)},${q.y.toFixed(1)},${q.seed}`)
      .join();
    if (key === this.shown) return false;
    this.shown = key;
    for (const p of this.put) {
      this.mesh.setVisibleAt(p.id, false);
      this.free.push(p.id);
    }
    this.at.set(1e9, 0, 0);
    this.put = list.slice(0, MOST).map((q) => this.place(q));
    return true;
  }

  /** Things stand in a row down the middle of a broad pier, or along one side of a narrow one. */
  private deck(d: Deck, out: Lying[]) {
    const y = this.year,
      spot = Math.abs(d.poly[0][0] * 7.1 + d.poly[0][1] * 3.3) % 89,
      r = dice(spot + Math.floor((y + spot) / STAY) * 17),
      of = dice(spot),
      a = ((d.turn - 90) * Math.PI) / 180,
      c = Math.cos(a),
      s = Math.sin(a),
      along = d.poly.map(([px, py]) => px * c + py * s),
      over = d.poly.map(([px, py]) => -px * s + py * c),
      u0 = Math.min(...along),
      u1 = Math.max(...along),
      v0 = Math.min(...over),
      v1 = Math.max(...over),
      wide = v1 - v0,
      k = of();
    const pier = Number(d.n.match(/\d+/)?.[0] ?? 0),
      told = PRINTED.find((p) => p.piers.includes(pier) && y >= p.from && y < p.to),
      trade: Trade = told
        ? told.trade
        : k < 0.42
          ? "fish"
          : k < 0.76
            ? "general"
            : k < 0.86
              ? "coal"
              : "ships",
      side = of() < 0.5 ? 1 : -1,
      list = GOODS.filter(
        (g) =>
          y >= g.from &&
          y < g.to &&
          (!g.season || (g.season === "winter") === this.winter) &&
          g.share[trade],
      ),
      all = list.reduce((t, g) => t + g.share[trade]!, 0);
    if (
      trade === "fish" &&
      !this.winter &&
      y < SPREAD.to &&
      wide > 5.5 &&
      r() < (told ? 0.85 : 0.45)
    )
      return this.airing(d, out, r, [u0, u1, v0, v1], c, s, a);
    for (let u = u0 + 1 + r() * 2; u < u1 - 1;) {
      let t = r() * all;
      const g = list.find((q) => (t -= q.share[trade]!) <= 0) ?? list[0],
        [L, W] = g.size,
        room = wide - W - 2 * EDGE;
      if (u + L > u1 - 0.6 || room < WAY - EDGE) {
        u += 1.5;
        continue;
      }
      const v =
          wide > 9
            ? (v0 + v1) / 2 + (r() - 0.5) * Math.max(0, room - 2 * (WAY - EDGE))
            : side > 0
              ? v1 - EDGE - W / 2
              : v0 + EDGE + W / 2,
        x = (u + L / 2) * c - v * s,
        z = (u + L / 2) * s + v * c;
      if (this.fits(d, x, z, c, s, L / 2, W / 2)) {
        out.push({
          goods: g,
          x,
          y: z,
          turn: a + (r() < 0.5 ? Math.PI : 0) + (r() - 0.5) * 0.08,
          seed: r(),
        });
        u += L + 0.35 + r() * r() * 6;
      } else u += 1.2;
    }
  }
  /** A whole wharf white with fish, and a path down the middle, as photographs of the 1880s show. */
  private airing(
    d: Deck,
    out: Lying[],
    r: () => number,
    [u0, u1, v0, v1]: number[],
    c: number,
    s: number,
    turn: number,
  ) {
    const [L, W] = SPREAD.size,
      lanes = Math.floor((v1 - v0 - 2 * EDGE - 1.3) / (W + 0.15));
    for (let k = 0; k < lanes; k++) {
      const n = k >> 1,
        v = k % 2 ? v1 - EDGE - W / 2 - n * (W + 0.15) : v0 + EDGE + W / 2 + n * (W + 0.15);
      for (let u = u0 + 1.2 + r() * 1.5; u + L < u1 - 0.8; u += L + 0.12) {
        const x = (u + L / 2) * c - v * s,
          y = (u + L / 2) * s + v * c,
          seed = r();
        if (r() < 0.9 && this.fits(d, x, y, c, s, L / 2, W / 2))
          out.push({ goods: SPREAD, x, y, turn: turn + (seed < 0.5 ? Math.PI : 0), seed });
      }
    }
  }
  /** On the planks, outside every building and off the street. */
  private fits(d: Deck, x: number, y: number, c: number, s: number, hu: number, hv: number) {
    for (const p of [-1, 0, 1])
      for (const q of [-1, 1]) {
        const u = p * (hu + 0.35),
          v = q * (hv + 0.35),
          px = x + u * c - v * s,
          py = y + u * s + v * c;
        if (
          !within(d.poly, px, py) ||
          this.ctx.taken(px, py, this.year) ||
          this.ctx.street(px, py)[0]
        )
          return false;
      }
    return true;
  }
  private place(q: Lying): Put {
    const { goods, x, y, turn, seed } = q,
      id = this.free.pop()!,
      z = this.wharves.floor(x, y) ?? this.ctx.ground(x, y),
      paint = goods.paint?.[Math.floor(seed * 97) % goods.paint.length] ?? PLAIN;
    this.mesh.setGeometryIdAt(id, this.shapes[GOODS.indexOf(goods)]);
    this.mesh.setMatrixAt(id, new THREE.Matrix4().makeRotationY(turn).setPosition(x, z, -y));
    this.mesh.setColorAt(id, new THREE.Vector4(this.kit.scheme(paint), seed, 0, 0));
    this.mesh.setVisibleAt(id, true);
    return { ...q, z, cos: Math.cos(turn), sin: Math.sin(turn), id };
  }

  /** Leave out what is too far off to be made out. */
  detail(eye: THREE.Vector3) {
    if (eye.distanceToSquared(this.at) < 25) return;
    this.at.copy(eye);
    for (const p of this.put)
      this.mesh.setVisibleAt(p.id, Math.hypot(p.x - eye.x, p.y + eye.z, p.z - eye.y) < SEEN);
  }

  /** Keep a walker of radius r out of the goods. */
  clear(x: number, y: number, r: number): [number, number] {
    for (const p of this.put) {
      const dx = x - p.x,
        dy = y - p.y,
        [L, W, H] = p.goods.size;
      if (H < 0.3 || Math.abs(dx) > 6 || Math.abs(dy) > 6) continue;
      const u = dx * p.cos + dy * p.sin,
        v = -dx * p.sin + dy * p.cos,
        a = L / 2 + r - Math.abs(u),
        b = W / 2 + r - Math.abs(v);
      if (a <= 0 || b <= 0) continue;
      const du = a < b ? Math.sign(u || 1) * a : 0,
        dv = a < b ? 0 : Math.sign(v || 1) * b;
      x += du * p.cos - dv * p.sin;
      y += du * p.sin + dv * p.cos;
    }
    return [x, y];
  }

  pick(origin: THREE.Vector3, dir: THREE.Vector3, far: number): About | null {
    let best: Goods | null = null,
      near = far;
    for (const p of this.put) {
      const [L, W, H] = p.goods.size,
        ox = origin.x - p.x,
        oy = -origin.z - p.y,
        dy = -dir.z,
        t = slab(
          [ox * p.cos + oy * p.sin, origin.y - p.z, -ox * p.sin + oy * p.cos],
          [dir.x * p.cos + dy * p.sin, dir.y, -dir.x * p.sin + dy * p.cos],
          [-L / 2, 0, -W / 2],
          [L / 2, H, W / 2],
        );
      if (t !== null && t < near) {
        near = t;
        best = p.goods;
      }
    }
    return (
      best && {
        title: best.title,
        text: best.text,
        cites: best.cites,
        basis: best.basis,
        distance: near,
      }
    );
  }
}

/** Where a ray enters a box, or null. */
export function slab(o: number[], d: number[], lo: number[], hi: number[]) {
  let a = 0,
    b = Infinity;
  for (let i = 0; i < 3; i++) {
    if (Math.abs(d[i]) < 1e-9) {
      if (o[i] < lo[i] || o[i] > hi[i]) return null;
      continue;
    }
    const p = (lo[i] - o[i]) / d[i],
      q = (hi[i] - o[i]) / d[i];
    a = Math.max(a, Math.min(p, q));
    b = Math.min(b, Math.max(p, q));
  }
  return a <= b ? a : null;
}
