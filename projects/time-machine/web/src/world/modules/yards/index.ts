import * as THREE from "three";

import type { XY } from "../../../data/types";
import { STATIC } from "../../../engine/sun";
import { get, watch } from "../../../store";
import type { About, Ctx, Layer } from "../../layer";
import { useWind } from "../air/wind";
import { Animals } from "./animals";
import { CARDS, fenceCard, type Card } from "./cards";
import { Cars } from "./cars";
import { fences, plansNow, raise, type Bar, type Line } from "./fences";
import { Flags } from "./flags";
import { Green } from "./green";
import { Hall } from "./hall";
import { Late } from "./late";
import { drawn, Pen, Squares } from "./mesh";
import { HOUSE, Paved, Plot } from "./plot";
import { inside, Props, type Thing, type Work } from "./props";
import { Roads } from "./roads";
import { skins, wireMaterial, yardMaterial } from "./skins";
import { Soil } from "./soil";
import { Trees, TREES } from "./trees";
import { Washing } from "./washing";

/** Years when the yards change by themselves: what people kept in them, and what they were fenced with. */
const TURNS = [
  1850, 1868, 1880, 1892, 1902, 1912, 1920, 1930, 1936, 1944, 1950, 1955, 1958, 1962, 1966, 1968,
  1970, 1975, 1980, 1985, 1990, 1996, 1999, 2001, 2008, 2011, 2013, 2016, 2022, 2026,
];
/** The land, in squares of SIDE metres. Small things are drawn within NEAR metres. */
const X0 = -142,
  Y0 = -166,
  WIDE = 334,
  HIGH = 368,
  SIDE = 14,
  NEAR = 16;
/** Milliseconds a frame may spend on laying out another year. */
const SLICE = 3;

interface Data {
  lines: Line[];
  works: Work[];
  sheets: Record<string, number[]>;
  known: Set<string>;
}
type Hit = Bar | Thing;

/** Back lanes and yards: fences, sheds, wood, water, washing, beasts, and later cars, cleared ground, painted roads and what stands before City Hall. */
class Yards implements Layer {
  readonly group = new THREE.Group();
  private solid: Squares;
  private wire: THREE.Mesh;
  private bars: Bar[] = [];
  private things: Thing[] = [];
  private near = new Map<number, Hit[]>();
  private job: Generator<unknown, void> | null = null;
  private key = "";
  private year = 0;
  private winter = false;
  private checked = 0;
  private ground: (x: number, y: number) => number;
  private paved: Paved;
  private soil: Soil;
  private washing: Washing;
  private green = new Green();
  private trees = new Trees();
  private flags = new Flags();
  private animals: Animals;
  private cars = new Cars();

  constructor(
    private ctx: Ctx,
    private data: Data,
  ) {
    this.ground = drawn(ctx.heights);
    this.paved = new Paved(ctx);
    useWind(ctx.engine);
    const packed = skins(),
      mat = yardMaterial(ctx.sets["wood-bare"], packed),
      still = (m: THREE.Mesh) => {
        m.castShadow = m.receiveShadow = true;
        m.layers.enable(STATIC);
      };
    this.solid = new Squares(mat, SIDE, NEAR, [X0 + WIDE / 2, Y0 + HIGH / 2], still);
    this.wire = new THREE.Mesh(new THREE.BufferGeometry(), wireMaterial());
    this.wire.receiveShadow = true;
    this.wire.matrixAutoUpdate = this.wire.visible = false;
    this.soil = new Soil(ctx, packed);
    this.washing = new Washing(ctx.sets["cotton-plain"]);
    this.animals = new Animals(ctx, this.ground);
    this.group.add(
      this.solid.group,
      this.wire,
      this.soil.mesh,
      this.washing.mesh,
      this.green.group,
      this.animals.mesh,
      this.cars.mesh,
      this.trees.group,
      this.flags.mesh,
    );
    watch(
      (s) => s.weather,
      (w) => {
        this.washing.away = w === "rain";
      },
    );
    this.setWinter(get().winter);
  }

  setWinter(on: boolean) {
    this.winter = on;
    this.washing.frozen = on;
    this.green.snow = on;
    this.trees.winter = on;
    this.checked = 0;
    this.ctx.shadows();
  }
  setYear(year: number) {
    this.year = year;
    this.paved.setYear(year);
    this.cars.setYear(turnOf(year));
    this.checked = 0;
  }

  /** Everything the yards depend on. */
  private state() {
    const { ctx, year } = this,
      { grid, node } = ctx.heights;
    let h = 7;
    const mix = (v: number) => {
      h = Math.imul(h ^ v, 16777619) >>> 0;
    };
    for (const b of ctx.built()) mix(b.sid + 1);
    for (let y = Y0; y < Y0 + HIGH; y += 11.3)
      for (let x = X0; x < X0 + WIDE; x += 11.3) {
        mix(ctx.street(x, y)[0]);
        mix(
          Math.round(
            node(Math.round((x - grid.x0) / grid.step), Math.round((y - grid.y0) / grid.step)) * 20,
          ),
        );
      }
    return `${h}/${turnOf(year)}/${this.winter && year >= 1970 && year < 1975}`;
  }

  tick(dt: number) {
    const { still, camera } = this.ctx.engine,
      { x, z } = camera.position;
    // The street map arrives a moment after the year has changed, so look again until it has.
    if ((this.checked -= dt) <= 0 && this.paved.ready && this.cars.ready) {
      this.checked = still ? 1e9 : 0.5;
      const key = this.state();
      if (key !== this.key) {
        this.key = key;
        this.job = this.make(turnOf(this.year));
      }
    }
    if (this.job)
      for (
        const end = performance.now() + (still ? 1e6 : SLICE);
        this.job && performance.now() < end;
      )
        if (this.job.next().done) this.job = null;
    this.green.tick(x, -z);
    this.animals.tick(dt, x, -z);
    this.solid.tick(x, -z);
    this.cars.tick(x, -z);
  }

  private *make(year: number): Generator<unknown, void> {
    const { ctx, ground, data } = this,
      plot = new Plot(ctx, ctx.built(), this.paved);
    yield* plot.scan();
    const plans = plansNow(ctx, data.sheets, year),
      bars = fences(ctx, plot, data.lines, plans, year, this.winter);
    yield;
    yield* plot.gates(bars);
    yield;
    for (const { a, b, gate } of bars) {
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      for (let s = 0; s <= L; s += 0.2) {
        const p: XY = [a[0] + ((b[0] - a[0]) * s) / L, a[1] + ((b[1] - a[1]) * s) / L];
        if (gate >= 0 && Math.abs(s - gate) < 1.05) plot.stamp(p, 0.95, 2);
        else plot.stamp(p, 0.16);
      }
    }
    yield;
    const squares = new Map<number, { x: number; y: number; pen: Pen }>(),
      pen = (x: number, y: number) => {
        const i = Math.floor((x - X0) / SIDE),
          j = Math.floor((y - Y0) / SIDE),
          k = j * 100 + i;
        let s = squares.get(k);
        if (!s) squares.set(k, (s = { x: X0 + i * SIDE, y: Y0 + j * SIDE, pen: new Pen() }));
        return s.pen;
      };
    const props = new Props(plot, ground, pen, year),
      late = new Late(ctx, plot, props, this.cars, ground, pen, year),
      veil = new Pen(),
      roads = new Roads(ctx, props, ground, pen, year, [X0, Y0, X0 + WIDE, Y0 + HIGH]),
      hall = new Hall(props, ground, pen, year, (x, y) => plot.what(x, y) === HOUSE);
    yield* late.lay();
    yield* props.lay(
      data.works.filter((w) => w.year === plans.get(w.block)),
      bars,
    );
    yield* roads.lay();
    yield* hall.lay();
    const trees = [...hall.trees, ...roads.trees];
    for (const t of trees)
      props.things.push({
        kind: "site",
        x: t.x,
        y: t.y,
        r: 0.12 + t.tall * 0.02,
        low: ground(t.x, t.y),
        tall: t.tall * 0.5,
        solid: true,
        card: TREES[t.kind],
      });
    yield* this.soil.paint(plot, props.marks, late.sheets, props.starts, year < 1966 ? 1 : 0.75);
    yield;
    for (const [i, b] of bars.entries()) {
      raise(pen((b.a[0] + b.b[0]) / 2, (b.a[1] + b.b[1]) / 2), veil, b, ground, year);
      if (i % 8 === 7) yield;
    }
    yield* this.green.sow(plot, bars, props.beds, ground, pen, year);
    yield* this.solid.fill(
      [...squares.values()].map((s) => ({ x: s.x, y: s.y, far: s.pen.bin, fine: s.pen.fine })),
    );
    this.wire.geometry.dispose();
    this.wire.geometry = veil.bin.geometry();
    this.wire.visible = veil.bin.m > 0;
    this.soil.finish();
    yield;
    for (const h of this.washing.hang(props.ropes, year))
      props.things.push({ kind: "wash", ...h, solid: false });
    this.trees.put(trees, ground);
    this.flags.put(hall.flags);
    this.animals.put(props.homes, (x, y) => plot.pass(x, y));
    this.cars.put(late.parked);
    this.bars = bars;
    this.things = props.things;
    this.sort();
    ctx.shadows();
    // DEBUG
    Object.assign(window, {
      yards: {
        bars,
        things: props.things,
        beds: props.beds,
        far: [...squares.values()].reduce((n, s) => n + s.pen.bin.m / 3, 0),
        fine: [...squares.values()].reduce((n, s) => n + s.pen.fine.m / 3, 0),
        find: (k: string) => {
          const an = this.animals.all
            .filter((q) => q.home.beast === k)
            .map((q) => ({
              x: q.x,
              y: q.y,
              low: q.home.up ?? ground(q.x, q.y),
              tall: { hen: 0.38, goat: 1, dog: 0.7, cat: 0.35 }[q.home.beast],
            }));
          if (an.length) return an;
          const t = props.things.filter((q) => q.kind === k);
          if (t.length) return t;
          return bars
            .filter((b) => b.style === k || (k === "gate" && b.gate >= 0))
            .map((b) => {
              const L = Math.hypot(b.b[0] - b.a[0], b.b[1] - b.a[1]),
                s = b.gate >= 0 ? b.gate / L : 0.5,
                x = b.a[0] + (b.b[0] - b.a[0]) * s,
                y = b.a[1] + (b.b[1] - b.a[1]) * s;
              return { x, y, low: ground(x, y), tall: b.tall };
            });
        },
        crosses: (x0: number, y0: number, x1: number, y1: number) =>
          bars.some((b) => {
            const k = (p: number[], q: number[], r: number[]) =>
                (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]),
              p = [x0 + (x1 - x0) * 0.15, y0 + (y1 - y0) * 0.15],
              q = [x1, y1];
            return k(p, q, b.a) * k(p, q, b.b) < 0 && k(b.a, b.b, p) * k(b.a, b.b, q) < 0;
          }),
      },
    });
  }

  /** Put what one can walk into in squares of 4 m, to find it quickly. */
  private sort() {
    const near = new Map<number, Hit[]>(),
      put = (o: Hit, x0: number, y0: number, x1: number, y1: number) => {
        for (let i = Math.floor((x0 - 0.6) / 4); i <= Math.floor((x1 + 0.6) / 4); i++)
          for (let j = Math.floor((y0 - 0.6) / 4); j <= Math.floor((y1 + 0.6) / 4); j++) {
            const k = i * 4096 + j;
            (near.get(k) ?? near.set(k, []).get(k)!).push(o);
          }
      };
    for (const b of this.bars)
      put(
        b,
        Math.min(b.a[0], b.b[0]),
        Math.min(b.a[1], b.b[1]),
        Math.max(b.a[0], b.b[0]),
        Math.max(b.a[1], b.b[1]),
      );
    for (const t of this.things) if (t.solid) put(t, t.x - t.r, t.y - t.r, t.x + t.r, t.y + t.r);
    this.near = near;
  }

  clear(x: number, y: number, r: number): XY {
    for (const o of this.near.get(Math.floor(x / 4) * 4096 + Math.floor(y / 4)) ?? []) {
      const push = (px: number, py: number, m: number) => {
        const d = Math.hypot(x - px, y - py);
        if (d < m && d > 1e-4) {
          x = px + ((x - px) / d) * m;
          y = py + ((y - py) / d) * m;
        }
      };
      if ("kind" in o) {
        push(o.x, o.y, r + o.r);
        continue;
      }
      const L = Math.hypot(o.b[0] - o.a[0], o.b[1] - o.a[1]),
        ux = (o.b[0] - o.a[0]) / L,
        uy = (o.b[1] - o.a[1]) / L,
        s = (x - o.a[0]) * ux + (y - o.a[1]) * uy,
        thick = o.style === "wall" ? 0.2 : 0.07;
      for (const [s0, s1] of o.gate < 0
        ? [[0, L]]
        : [
            [0, o.gate - 0.5],
            [o.gate + 0.5, L],
          ]) {
        const t = Math.max(s0, Math.min(s1, s));
        push(o.a[0] + ux * t, o.a[1] + uy * t, r + thick);
      }
    }
    return [x, y];
  }

  /** How far a ray goes before it meets the ground. */
  private down(o: THREE.Vector3, d: THREE.Vector3, far: number) {
    if (d.y > 0.05) return far;
    const under = (k: number) => o.y + d.y * k < this.ground(o.x + d.x * k, -o.z - d.z * k);
    let k = 0.4;
    while (k < far && !under(k)) k += 0.4;
    for (let step = 0.2; step > 0.01; step /= 2) k += under(k) ? -step : step;
    return Math.min(k, far);
  }

  pick(o: THREE.Vector3, d: THREE.Vector3, far: number): About | null {
    const flat = d.x * d.x + d.z * d.z;
    if (flat < 1e-6) return null;
    let best = this.down(o, d, far),
      hit: Hit | null = null;
    const px = o.x + d.x * best,
      py = -o.z - d.z * best;
    if (best < far)
      for (const t of this.things)
        if (
          t.poly ? inside(t.poly, px, py) : t.tall < 0.4 && Math.hypot(px - t.x, py - t.y) < t.r
        ) {
          hit = t;
          if (!t.poly) break;
        }
    for (const t of [...this.things, ...this.animals.things()]) {
      if (t.poly) continue;
      const x = t.x - o.x,
        z = -t.y - o.z,
        m = (x * d.x + z * d.z) / flat,
        off = x * x + z * z - m * m * flat,
        half = Math.sqrt(Math.max(0, (t.r * t.r - off) / flat));
      if (off > t.r * t.r || m + half < 0) continue;
      for (const k of [Math.max(0.05, m - half), m, m + half]) {
        const y = o.y + d.y * k;
        if (k < best && y > t.low - 0.05 && y < t.low + t.tall) {
          best = k;
          hit = t;
          break;
        }
      }
    }
    for (const b of this.bars) {
      const ux = b.b[0] - b.a[0],
        uz = -(b.b[1] - b.a[1]),
        det = d.x * uz - d.z * ux;
      if (Math.abs(det) < 1e-6) continue;
      const ax = b.a[0] - o.x,
        az = -b.a[1] - o.z,
        k = (ax * uz - az * ux) / det,
        s = (ax * d.z - az * d.x) / det;
      if (k < 0.05 || k >= best || s < 0 || s > 1) continue;
      const y = o.y + d.y * k,
        low = this.ground(b.a[0] + ux * s, b.a[1] - uz * s);
      if (y > low - (b.style === "wall" ? 1 : 0.05) && y < low + b.tall + 0.1) {
        best = k;
        hit = b;
      }
    }
    if (!hit) return null;
    const c: Card =
        "kind" in hit ? (hit.card ?? CARDS[hit.kind]) : fenceCard(hit.style, hit.line, this.year),
      { known } = this.data;
    return {
      title: c.title,
      text: typeof c.text === "string" ? c.text : c.text(this.year),
      cites: c.cites?.filter(({ id }) => known.has(id)),
      basis: c.basis,
      distance: best,
    };
  }
}
const turnOf = (year: number) => TURNS.findLast((t) => t <= year) ?? TURNS[0];

export default async function make(ctx: Ctx): Promise<Layer> {
  const json = async (name: string) => (await fetch(`data/${name}.json`)).json(),
    [yards, sources] = (await Promise.all([json("yards"), json("sources")])) as [
      {
        sheets: Data["sheets"];
        lines: [number, string, Line["kind"], Line["ink"], string, XY[]][];
        works: [number, string, string, number, number][];
      },
      Record<string, unknown>,
    ];
  return new Yards(ctx, {
    sheets: yards.sheets,
    lines: yards.lines.map(([year, block, kind, ink, note, pts]) => ({
      year,
      block,
      kind,
      ink,
      note,
      pts,
    })),
    works: yards.works.map(([year, block, kind, x, y]) => ({ year, block, kind, x, y })),
    known: new Set(Object.keys(sources)),
  });
}
