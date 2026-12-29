import { get } from "../../../store";
import { rng } from "../../buildings/mesher";
import type { Ctx, Mover } from "../../layer";
import { Paths, type Way } from "../../paths";
import type { Member, Role } from "./cast";
import {
  perch,
  Places,
  reach,
  tread,
  type Door,
  type Nook,
  type Seat,
  type Spot,
  type Turn,
} from "./places";
import type { Thing } from "./things";

/** A number from 0 to 1 that is always the same for one person's seed and question. */
export const chance = (seed: number, k: number) => {
  const v = Math.sin(seed * 9973 + k * 78.233) * 43758.5453;
  return v - Math.floor(v);
};

export type How = "idle" | "talk" | "lean" | "door" | "window" | "sit";
type Step =
  | { do: "walk"; to: number }
  /** Straight to a point; `careful` waits at the edge of the road until nothing is coming. */
  | { do: "go"; x: number; y: number; careful?: boolean }
  | { do: "join"; way: Way; s: number; dir: 1 | -1 }
  | { do: "stand"; how: How; x: number; y: number; face: number; time: number }
  | { do: "in"; door: Door; time: number }
  /** From here on they are on this door's steps. */
  | { do: "up"; door: Door }
  | { do: "play"; x: number; y: number; time: number };

export interface Person {
  i: number;
  role: Role | null;
  mover: Mover;
  seed: number;
  x: number;
  y: number;
  /** Height of the ground they are on. */ h: number;
  face: number;
  v: number;
  /** Turns of the walk clip a second when they walk as they like; and how tall and stout beside the model. */
  beat: number;
  size: number;
  girth: number;
  /** How much of them shows, 0 to 1, and whether they should be there. */
  there: number;
  wanted: boolean;
  how: How;
  plan: Step[];
  way: Way;
  s: number;
  dir: 1 | -1;
  /** Metres to the left of the walking line. */ aside: number;
  /** The door whose steps they are on, or which they went in at, and how many seconds yet they stay indoors. */
  door: Door | null;
  inside: number;
  /** What hangs from a hand, and from which (0 left, 1 right). */
  load: Thing | null;
  hand: 0 | 1;
  /** Whether they have an umbrella: 0 no, 1 against rain, 2 against the sun too; and whether it is up. */
  umbrella: 0 | 1 | 2;
  up: boolean;
  seat: Seat | null;
  group: Person[];
  /** Walks beside this one, and the one who walks beside them. */ beside: Person | null;
  with: Person | null;
  hold: number;
  stuck: number;
}

const TAU = Math.PI * 2,
  CELL = 3,
  WIDE = 200;
const turnTo = (a: number, b: number) => {
  const d = (b - a) % TAU;
  return d > Math.PI ? d - TAU : d < -Math.PI ? d + TAU : d;
};
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const grown = (r: Role) => r.kind === "man" || r.kind === "woman";
/** How far to the side of their aim people look for a way through. */
const TURNS = [0, -0.22, 0.22, -0.45, 0.45, -0.75, 0.75, -1.1, 1.1, -1.5, 1.5];
/** Seconds until two discs touch whose middles are x, y apart and come nearer by vx, vy a second; `r` is both radii. */
function meets(x: number, y: number, vx: number, vy: number, r: number) {
  const a = vx * vx + vy * vy,
    b = x * vx + y * vy,
    c = x * x + y * y - r * r;
  if (b >= 0) return Infinity;
  // Already as close as that: they can still slip past, but not go straight on.
  if (c <= 0) return b * b > a * (x * x + y * y) * 0.3 ? 0 : Infinity;
  const q = b * b - a * c;
  return q < 0 ? Infinity : c / (Math.sqrt(q) - b);
}

/** What everybody in the street is doing. Each has a short plan (walk so far, cross, stop at a window) and makes a new one when it runs out. */
export class Life {
  readonly people: Person[] = [];
  places!: Places;
  /** Where the viewer looks from, and which way. */
  eye = { x: 1e6, y: 1e6, h: 0, dx: 1, dy: 0 };
  private r = rng("people");
  private cast: Member[] = [];
  private lines: [Way, number][] = [];
  private goal = 0;
  private rain = false;
  private night = false;
  private sun = false;
  private cold = false;
  private turn = 0;
  private road = 0;
  /** Seconds yet in which people may appear in full view, because the whole street has just changed. */
  private fresh = 0;
  /** Where the viewer was a moment ago. */
  private was = { x: 1e6, y: 1e6 };
  private settled = 0;
  private head = new Int32Array(WIDE * WIDE);
  private next: number[] = [];
  private near: Mover[] = [];

  constructor(
    private ctx: Ctx,
    count: number,
    private stride: (r: Role) => number,
  ) {
    for (let i = 0; i < count; i++)
      this.people.push({
        i,
        role: null,
        mover: ctx.movers.add("person", 0.24),
        seed: this.r(),
        x: 0,
        y: 0,
        h: 0,
        face: 0,
        v: 0,
        beat: 1,
        size: 1,
        girth: 1,
        there: 0,
        wanted: false,
        how: "idle",
        plan: [],
        way: null as never,
        s: 0,
        dir: 1,
        aside: 0,
        door: null,
        inside: 0,
        load: null,
        hand: 0,
        umbrella: 0,
        up: false,
        seat: null,
        group: [],
        beside: null,
        with: null,
        hold: 0,
        stuck: 0,
      });
  }

  /** New streets or a new year: whoever fits in stays, the others go. `cast` gives the outfits of the time. */
  settle(cast: Member[], now: boolean) {
    this.cast = cast;
    this.places = new Places(this.ctx, get().year);
    this.fresh = 1.5;
    for (const p of this.people) {
      const line =
        p.wanted && cast.some((m) => m.role === p.role) && this.places.free(p.x, p.y)
          ? this.places.near(p.x, p.y)
          : null;
      if (!line) {
        this.leave(p, now);
        continue;
      }
      this.part(p);
      Object.assign(p, { way: line.way, s: line.s, plan: [], group: [], door: null, how: "idle" });
    }
    this.suit(now);
  }
  /** Another hour, other weather, or another place to look at the street from. */
  suit(now: boolean) {
    const { year, weather, winter } = get();
    this.rain = weather === "rain";
    this.night = weather === "evening";
    this.sun = weather === "fair" || weather === "morning";
    this.cold = winter;
    this.road = clamp((1945 - year) / 50, 0, 0.4);
    // After the clearances of the 1960s and 1970s few people lived here.
    const hour = { fair: 1, morning: 0.62, evening: 0.85, overcast: 0.88, rain: 0.42, fog: 0.6 }[
        weather
      ],
      era = year < 1892 ? 0.85 : year < 1970 ? 1 : 0.85;
    this.lines = [...this.places.busy].map(([w, d]) => {
      let n = 0;
      for (let s = 5; s < w.length; s += 10) {
        const p = Paths.point(w, s);
        n += this.worth(p.x, p.y);
      }
      return [w, d * n * 15];
    });
    this.goal = this.cast.length
      ? Math.min(
          this.people.length,
          Math.round(this.lines.reduce((s, [, n]) => s + n, 0) * hour * era * (winter ? 0.72 : 1)),
        )
      : 0;
    if (now) {
      for (let k = this.count(); k > this.goal; k--)
        this.leave(this.people.find((p) => p.wanted)!, true);
      for (let have = this.count(), tries = this.goal * 12; have < this.goal && tries > 0; tries--)
        have += this.arrive(true);
    }
  }
  /** How much of its crowd a place is given: most round the viewer, a quarter at the far ends of the streets. */
  private worth(x: number, y: number) {
    return clamp(1.15 - Math.hypot(x - this.eye.x, y - this.eye.y) / 130, 0.25, 1);
  }
  private count() {
    return this.people.reduce((n, p) => n + (p.wanted || p.inside > 0 ? 1 : 0), 0);
  }
  private leave(p: Person, now: boolean) {
    this.part(p);
    p.wanted = false;
    p.inside = 0;
    p.group = [];
    p.plan = [];
    p.how = "idle";
    if (now) p.there = 0;
  }
  /** Ends a walk side by side. */
  private part(p: Person) {
    if (p.beside) p.beside.with = null;
    if (p.with) p.with.beside = null;
    p.beside = p.with = null;
  }
  /** Whether nobody would notice someone come or go at a point. */
  private unseen(x: number, y: number) {
    const { eye } = this,
      a = x - eye.x,
      b = y - eye.y,
      d = Math.hypot(a, b);
    return d > 75 || (d > 4 && a * eye.dx + b * eye.dy < d * 0.35);
  }
  private lane(w: Way) {
    return this.ctx.world.streets[w.street - 1].kind === "lane";
  }

  /** Who is likely at a place: on the way through, or in the doorway of a house or shop. */
  private choose(ok: (r: Role) => boolean, way: Way, door?: Door) {
    const lane = this.lane(way),
      wet = this.rain || this.night,
      wharf = /Water|Wharf|Pier|Cove/.test(this.ctx.world.streets[way.street - 1].name),
      cast = this.cast.filter((m) => ok(m.role)),
      sum = (list: Member[], f: (m: Member) => number) => list.reduce((s, m) => s + f(m), 0);
    const here = ({ role: { where }, share }: Member) =>
      share *
      (!where
        ? 1
        : where === "lanes"
          ? lane
            ? 3
            : 0.5
          : where === "wharves"
            ? wharf
              ? 2.5
              : 0.6
            : where === "doors"
              ? door
                ? 5
                : lane
                  ? 1.2
                  : 0.35
              : door?.shop
                ? 6
                : lane
                  ? 0.3
                  : 1);
    // The place decides which of the men or women are met, not how many there are; only children keep to the lanes, and indoors in the wet.
    const w = (m: Member) => {
      const kin = cast.filter((o) => o.role.kind === m.role.kind);
      return (
        (here(m) / sum(kin, here)) *
        sum(kin, (o) => o.share) *
        (grown(m.role) ? 1 : (wet ? 0.4 : 1) * (lane ? 1.6 : 0.7))
      );
    };
    let t = this.r() * sum(cast, w);
    for (const m of cast) if ((t -= w(m)) <= 0) return m.role;
    return cast.at(-1)?.role;
  }

  /** Brings one person or a few to a likely place, already busy with something. Returns how many came. */
  private arrive(now: boolean) {
    const { r, places, rain } = this;
    let t = r() * this.lines.reduce((s, [, n]) => s + n, 0),
      n = 0,
      s = 0;
    const w = (this.lines.find(([, n]) => (t -= n) <= 0) ?? this.lines[0])[0],
      hidden = !now && this.fresh <= 0;
    for (let k = 0; k < 6; k++) {
      s = 2 + r() * Math.max(0, w.length - 4);
      const p = Paths.point(w, s);
      if (r() < this.worth(p.x, p.y)) break;
    }
    const come = (
      x: number,
      y: number,
      s: number,
      ok: (c: Role) => boolean = () => true,
      door?: Door,
    ) => {
      const p = this.people.find((q) => !q.wanted && q.there <= 0 && q.inside <= 0),
        role = p && this.choose(ok, w, door);
      if (!role) return null;
      n++;
      Object.assign(p, {
        x,
        y,
        way: w,
        s,
        role,
        wanted: true,
        there: now ? 1 : 0,
        v: 0,
        face: r() * TAU,
        dir: r() < 0.5 ? 1 : -1,
        aside: this.keep(w),
        how: "idle",
        plan: [],
        group: [],
        door: null,
        seat: null,
        hold: 0,
        stuck: 0,
        seed: r(),
        h: this.ctx.floor(x, y),
      });
      this.load(p);
      p.beat =
        (role.kind === "man" ? 0.93 : role.kind === "woman" ? 0.97 : 1.05) * (0.88 + r() * 0.24);
      p.size = 0.95 + (r() + r()) * 0.05;
      p.girth = p.size * (0.96 + r() * 0.1);
      return p;
    };
    const free = (x: number, y: number, room: number) =>
        this.clear(x, y, room) && !(hidden && !this.unseen(x, y)),
      spot = <T extends Spot>(list: T[]) => {
        const own = list.filter((d) => d.way === w);
        return own[Math.floor(r() * own.length)] as T | undefined;
      };
    t = r() * (rain ? 1.6 : 1) + (rain ? 0.2 : 0);
    if (t < 0.17) {
      const q = places.nook(w, s),
        many = 2 + Math.floor(r() ** 2 * (this.lane(w) || this.night ? 3 : 5));
      if (q && free(q.x, q.y, 1.5))
        this.meet(
          Array.from({ length: many }, () => come(q.x, q.y, s)).filter((p) => p !== null),
          q,
          25 + r() * 130,
          true,
        );
    } else if (t < 0.28) {
      const d = spot(places.posts),
        most = 1 + Math.floor(r() ** 1.5 * 5);
      if (!d || !free(d.x, d.y, 0.6)) return 0;
      const row: Person[] = [];
      // One alone, or a few in a row along the wall.
      for (
        let k = 0, x = d.x, y = d.y;
        k < most && Math.abs(d.run!) > k * 0.7;
        k++, x -= d.ny * 0.62 * Math.sign(d.run!), y += d.nx * 0.62 * Math.sign(d.run!)
      ) {
        if (k && !(places.bare(x, y) && this.clear(x, y, 0.5))) break;
        const p = come(x, y, d.s, (c) => c.kind !== "woman");
        if (p) {
          p.load = null;
          row.push(p);
        }
      }
      for (const p of row) {
        p.face = Math.atan2(d.ny, d.nx) + (r() - 0.5) * 0.2;
        p.plan = [{ do: "stand", how: "lean", x: p.x, y: p.y, face: p.face, time: 30 + r() * 150 }];
        if (row.length > 1) p.group = row;
      }
    } else if (t < 0.31 && !this.night && !this.cold) {
      const d = spot(places.doors.filter((d) => d.steps && !d.shop && !d.high));
      if (!d || !free(d.x, d.y, 0.8)) return 0;
      const pair: Person[] = [];
      for (let k = r() < 0.6 ? 1 : 2, side = r() < 0.5 ? 0.36 : -0.36; k > 0; k--, side = -side) {
        const p = come(d.x, d.y, d.s, (c) => c.kind === (k > 1 || r() < 0.7 ? "boy" : "man"), d);
        if (!p) break;
        p.load = null;
        const plan = this.rest(d, p, 40 + r() * 160, side);
        if (!plan) {
          this.leave(p, true);
          return n - 1;
        }
        p.plan = plan.slice(1);
        const at = p.plan[0] as Step & { do: "stand" };
        Object.assign(p, { door: d, h: d.floor, x: at.x, y: at.y, face: at.face });
        pair.push(p);
      }
      if (pair.length > 1) for (const p of pair) p.group = pair;
    } else if (t < 0.4) {
      const d = spot(places.doors),
        p = d && free(d.x, d.y, 0.8) && come(d.x + d.nx * 0.12, d.y + d.ny * 0.12, d.s, grown, d);
      if (p) {
        p.door = d;
        p.h = d.floor;
        p.face = Math.atan2(d.ny, d.nx) + (r() - 0.5) * 0.8;
        p.plan = this.stay(d, p, 30 + r() * 130);
      }
    } else if (t < 0.44 && !this.night) {
      const d = spot(places.windows),
        p = d && free(d.x, d.y, 0.5) && come(d.x, d.y, d.s);
      if (p) {
        p.face = Math.atan2(-d.ny, -d.nx);
        p.plan = [{ do: "stand", how: "window", x: d.x, y: d.y, face: p.face, time: 4 + r() * 12 }];
      }
    } else if (t < 0.54 && !rain && !this.night && this.cast.some((m) => !grown(m.role))) {
      const q = this.off(w, s, 0);
      if (this.lane(w) && places.free(q.x, q.y, 0.95) && free(q.x, q.y, 1.4))
        for (let k = 2 + Math.floor(r() * 3); k--;) {
          const p = come(q.x + (r() - 0.5) * 2, q.y + (r() - 0.5) * 2, s, (c) => !grown(c));
          if (p) {
            p.load = null;
            p.plan = [{ do: "play", x: q.x, y: q.y, time: 40 + r() * 120 }];
          }
        }
    } else {
      const aside = this.keep(w),
        q = this.off(w, s, aside);
      if (!places.free(q.x, q.y) || !free(q.x, q.y, 0.7)) return 0;
      const p = come(q.x, q.y, s);
      if (!p) return 0;
      p.aside = aside;
      p.face = Math.atan2(q.dy * p.dir, q.dx * p.dir);
      p.v = this.pace(p);
      // Some are out in twos; soldiers, sailors and the like go about with their own.
      const { band } = p.role!;
      for (
        let k = band ? band[0] - 1 + Math.floor(r() * (band[1] - band[0] + 1)) : r() < 0.26 ? 1 : 0,
          last = p;
        k > 0;
        k--
      ) {
        const m = come(last.x - Math.sin(p.face) * 0.6, last.y + Math.cos(p.face) * 0.6, s, (c) =>
          band ? c === p.role : grown(p.role!) || !grown(c),
        );
        if (!m) break;
        m.beside = last;
        last.with = m;
        m.dir = p.dir;
        m.face = p.face;
        m.v = p.v;
        last = m;
      }
    }
    return n;
  }

  /** What someone has with them today. */
  private load(p: Person) {
    const { umbrella = 0, shade = 0, ...things } = p.role!.carries ?? {};
    let t = this.r();
    p.load = null;
    for (const [what, n] of Object.entries(things))
      if (t >= 0 && (t -= n) < 0) p.load = what as Thing;
    t = this.r();
    p.umbrella = t < shade ? 2 : t < umbrella ? 1 : 0;
    p.hand = p.umbrella || this.r() < 0.4 ? 0 : 1;
  }
  /** Sits down on a house's doorstep, to one side so that others can get by. */
  private rest(d: Door, p: Person, time: number, side: number): Step[] | null {
    const x = d.x + d.nx * 0.29 - d.ny * side,
      y = d.y + d.ny * 0.29 + d.nx * side;
    p.seat = perch(d, x, y, p.role!.height * p.size, this.ctx.floor);
    return (
      p.seat && [
        { do: "go", x, y },
        {
          do: "stand",
          how: "sit",
          x,
          y,
          face: Math.atan2(d.ny, d.nx) + (p.seed - 0.5) * 0.3,
          time,
        },
        this.out(d),
      ]
    );
  }

  /** A point beside a way, and the way's direction there. */
  private off(w: Way, s: number, aside: number) {
    const p = Paths.point(w, s);
    return { ...p, x: p.x - p.dy * aside, y: p.y + p.dx * aside };
  }
  private out(d: Door) {
    const k = reach(d) + 0.6;
    return { do: "go", x: d.x + d.nx * k, y: d.y + d.ny * k } as const;
  }
  /** Stands in a doorway for a while and comes down again, or goes back in where the steps are no way for walkers. */
  private stay(d: Door, p: Person, time: number): Step[] {
    const at = { x: d.x + d.nx * 0.12, y: d.y + d.ny * 0.12 };
    return [
      { do: "go", ...at },
      {
        do: "stand",
        how: "door",
        ...at,
        face: Math.atan2(d.ny, d.nx) + (p.seed - 0.5) * 0.8,
        time,
      },
      d.high ? { do: "in", door: d, time: 20 + this.r() * 60 } : this.out(d),
    ];
  }
  private clear(x: number, y: number, r: number, but: Person[] = []) {
    return !this.people.some(
      (p) => p.wanted && Math.hypot(p.x - x, p.y - y) < r && !but.includes(p),
    );
  }
  /** How far left of a walking line someone keeps: more to the road than to the wall, where others stand. Before there were many cars some walked in the road. */
  private keep(w: Way) {
    return w.side
      ? w.side *
          (this.r() < this.road && w.room > 8 ? 0.6 + this.r() * 1.3 : this.r() * 0.85 - 0.25)
      : (this.r() - 0.5) * 0.7;
  }
  private pace(p: Person) {
    return this.stride(p.role!) * p.size * p.beat * (this.rain ? 1.12 : 1);
  }

  /** People stop to talk at a nook: two face each other along the wall, more stand in a ring. */
  private meet(who: Person[], { x, y, out }: Nook, time: number, now = false) {
    if (who.length < 2) return;
    const n = who.length,
      a =
        n === 2
          ? out + (this.r() < 0.5 ? 1 : -1) * (1.2 + this.r() * 0.5)
          : n === 3
            ? out
            : out + TAU / 8,
      k = 0.4 + n * 0.07;
    // The wall is about 0.7 m behind a nook, so a larger ring stands farther out.
    x += Math.cos(out) * (n - 2) * 0.14;
    y += Math.sin(out) * (n - 2) * 0.14;
    who.forEach((p, i) => {
      const t = a + (i / n) * TAU + (this.r() - 0.5) * 0.3,
        at = { x: x + Math.cos(t) * k, y: y + Math.sin(t) * k },
        face = t + Math.PI;
      if (!who.includes(p.beside ?? p)) this.part(p);
      p.group = who;
      p.plan = [
        { do: "go", ...at },
        {
          do: "stand",
          how: "talk",
          ...at,
          face,
          time: time + (p.beside || p.with ? 0 : this.r() * 4),
        },
      ];
      if (now) {
        Object.assign(p, at, { face });
        p.plan.shift();
      }
    });
  }

  /** What to do next, for someone on a walking line with nothing left to do. */
  private decide(p: Person) {
    const { r, places } = this,
      w = p.way,
      ahead = (s: number) => (s - p.s) * p.dir,
      far = 10 + r() * 40,
      dry = !this.rain,
      young = !grown(p.role!);
    p.group = [];
    p.door = null;
    p.how = "idle";
    if (p.beside) {
      if (p.beside.wanted && Math.hypot(p.beside.x - p.x, p.beside.y - p.y) < 6) {
        p.plan = [{ do: "walk", to: p.s }];
        return;
      }
      this.part(p);
    }
    const line = Paths.point(w, p.s);
    if (Math.hypot(line.x - p.x, line.y - p.y) > 1.6) {
      const q = this.off(w, p.s, p.aside);
      p.plan = [{ do: "go", x: q.x, y: q.y }];
      return;
    }
    let odds = r();
    const pick = (share: number) => (odds -= share) < 0 && odds >= -share,
      up = (d: Spot, k: number) => ({ do: "go", x: d.x + d.nx * k, y: d.y + d.ny * k }) as const,
      to = (d: Spot) => ({ do: "walk", to: d.s }) as const,
      face = (d: Spot) => Math.atan2(d.ny, d.nx);
    const talk = (who: Person[], time: number) => {
      const n = places.nook(w, p.s + p.dir * 1.5),
        ok = n && this.clear(n.x, n.y, 1, who);
      if (ok) this.meet(who, n, time);
      return ok;
    };
    // Those who are out together stop together, or go on.
    if (p.with) {
      const all = [p];
      for (let m: Person | null = p.with; m; m = m.with) all.push(m);
      if (odds < 0.12 && dry && talk(all, 20 + r() * 100)) return;
      odds = 1;
    }
    if (pick(this.night || !dry ? 0.02 : 0.1)) {
      const d = this.within(places.windows, p, far);
      if (d) {
        p.plan = [
          to(d),
          up(d, 0),
          {
            do: "stand",
            how: "window",
            x: d.x,
            y: d.y,
            face: face(d) + Math.PI,
            time: 5 + r() * 14,
          },
        ];
        return;
      }
    } else if (pick(p.role!.kind !== "woman" && dry && !p.load ? 0.05 : 0)) {
      const d = this.within(places.posts, p, far);
      if (d) {
        p.plan = [
          to(d),
          up(d, 0.5),
          up(d, 0),
          { do: "stand", how: "lean", x: d.x, y: d.y, face: face(d), time: 30 + r() * 110 },
          up(d, 0.6),
        ];
        return;
      }
    } else if (
      pick(
        p.load || !dry || this.night || this.cold
          ? 0
          : p.role!.kind === "boy"
            ? 0.08
            : p.role!.kind === "man"
              ? 0.015
              : 0,
      )
    ) {
      const d = this.within(
          places.doors.filter((d) => d.steps && !d.shop && !d.high),
          p,
          far,
        ),
        plan = d && this.rest(d, p, 40 + r() * 160, r() < 0.5 ? 0.36 : -0.36);
      if (plan) {
        p.plan = [to(d), this.out(d), { do: "up", door: d }, ...plan];
        return;
      }
    } else if (pick(young ? 0 : 0.08)) {
      const d = this.within(
        places.doors.filter((d) => !d.high),
        p,
        far,
      );
      if (d) {
        p.plan = [to(d), this.out(d), { do: "in", door: d, time: 8 + r() * 50 }];
        return;
      }
    } else if (pick(young ? 0 : dry ? 0.06 : 0.1)) {
      const d = this.within(
        places.doors.filter((d) => !d.high),
        p,
        far,
      );
      if (d) {
        p.plan = [to(d), this.out(d), { do: "up", door: d }, ...this.stay(d, p, 40 + r() * 120)];
        return;
      }
    } else if (pick(dry ? 0.15 : 0.05)) {
      const m = this.people.find(
        (q) =>
          q !== p &&
          q.wanted &&
          !q.group.length &&
          !q.beside &&
          !q.with &&
          !q.door &&
          q.plan[0]?.do === "walk" &&
          Math.hypot(q.x - p.x, q.y - p.y) < 8 &&
          Math.abs(turnTo(p.face, Math.atan2(q.y - p.y, q.x - p.x))) < 1.2,
      );
      if (m && talk([p, m], 30 + r() * 140)) return;
    } else if (pick(young && dry && !p.load && !this.night && this.lane(w) ? 0.3 : 0)) {
      if (places.free(line.x, line.y, 0.9)) {
        p.plan = [{ do: "play", x: line.x, y: line.y, time: 30 + r() * 90 }];
        return;
      }
    } else if (pick(w.side ? 0.08 : 0)) {
      const q = this.off(w, p.s + p.dir * 1.5, p.aside),
        o = places.near(q.x, q.y, (v) => v.street === w.street && v.side === -w.side);
      if (o && o.d < 18) {
        const d = Paths.point(o.way, o.s),
          dir = ((d.dx * line.dx + d.dy * line.dy > 0 ? p.dir : -p.dir) * (r() < 0.8 ? 1 : -1)) as
            | 1
            | -1;
        if (places.open(p.x, p.y, d.x, d.y)) {
          p.plan = [
            { do: "go", x: d.x, y: d.y, careful: true },
            { do: "join", way: o.way, s: o.s, dir },
          ];
          return;
        }
      }
    }
    // Turn off where another line leads away, more often the busier it is.
    const all = places.turns.get(w)!,
      here = places.busy.get(w)!,
      end = p.dir > 0 ? w.length : 0,
      last = ahead(end) < far + 8;
    for (const t of all) {
      const d = ahead(t.at),
        b = places.busy.get(t.way)!;
      if (t.end !== p.dir && d > 0.5 && d < far && r() < b / (b + here * 4)) {
        this.take(p, t);
        return;
      }
    }
    if (!last) {
      p.plan = [{ do: "walk", to: p.s + p.dir * far }];
      return;
    }
    const on = all.filter((t) => t.end === p.dir),
      weight = (t: Turn) => {
        const a = Paths.point(w, t.at),
          b = Paths.point(t.way, t.s);
        return (
          ((0.02 + places.busy.get(t.way)!) *
            (1.15 + (a.dx * b.dx + a.dy * b.dy) * p.dir * t.dir)) /
          (1 + t.gap * 0.15)
        );
      };
    let k = r() * on.reduce((s, t) => s + weight(t), 0);
    const t = on.find((t) => (k -= weight(t)) <= 0);
    if (t) this.take(p, t);
    else
      p.plan = [
        { do: "walk", to: end },
        { do: "join", way: w, s: end, dir: -p.dir as 1 | -1 },
      ];
  }
  private take(p: Person, t: Turn) {
    const q = this.off(t.way, t.s, 0);
    p.plan = [
      { do: "walk", to: t.at },
      { do: "go", x: q.x, y: q.y, careful: t.gap > 5 },
      { do: "join", way: t.way, s: t.s, dir: t.dir },
    ];
  }
  private within<T extends Spot>(list: T[], p: Person, far: number) {
    const some = list.filter((d) => {
      const a = (d.s - p.s) * p.dir;
      return d.way === p.way && a > 1 && a < far;
    });
    const d = some[Math.floor(this.r() * some.length)];
    return d && this.clear(d.x, d.y, 0.7) ? d : null;
  }

  /** Whether anything is coming that would meet someone crossing to a point. */
  private coming(p: Person, x: number, y: number) {
    const L = Math.hypot(x - p.x, y - p.y) || 1,
      ux = (x - p.x) / L,
      uy = (y - p.y) / L,
      v = 1.3;
    for (const m of this.ctx.movers.all) {
      if (m.kind === "person" || m.kind === "viewer") continue;
      for (let t = 0; t < L / v + 1.5; t += 0.4) {
        const d = Math.min(L, t * v);
        if (Math.hypot(m.x + m.vx * t - p.x - ux * d, m.y + m.vy * t - p.y - uy * d) < m.r + 0.9)
          return true;
      }
    }
    return false;
  }

  tick(dt: number, still: boolean) {
    this.sort();
    this.turn = (this.turn + 1) % 4;
    this.fresh -= dt;
    this.settled += dt;
    const { eye, was } = this,
      gone = Math.hypot(eye.x - was.x, eye.y - was.y);
    Object.assign(was, { x: eye.x, y: eye.y });
    // The crowd keeps round the viewer: those left far behind go, and others come along. After a leap to another street it is all done at once.
    if (gone > 40) {
      for (const p of this.people)
        if (p.wanted && this.r() > this.worth(p.x, p.y)) this.leave(p, true);
      this.fresh = 1.5;
      this.suit(still);
      this.settled = 0;
    } else if (this.settled > 3) {
      this.settled = 0;
      this.suit(false);
    }
    let have = this.count();
    const p = this.people[Math.floor(this.r() * this.people.length)];
    if (
      p.wanted &&
      this.unseen(p.x, p.y) &&
      (have > this.goal || this.r() * 3 > 2 + this.worth(p.x, p.y))
    )
      this.leave(p, true);
    for (let k = 0; k < 8 && have < this.goal; k++) have += this.arrive(false);
    for (const p of this.people) {
      p.there = clamp(p.there + (p.wanted ? dt : -dt) * 1.8, 0, 1);
      const { mover: m } = p;
      p.up =
        p.umbrella > (this.rain ? 0 : this.sun ? 1 : 2) && !p.beside && !p.door && p.how !== "lean";
      if (!p.wanted) {
        m.x = 1e6;
        m.vx = m.vy = 0;
        if (p.inside > 0 && (p.inside -= dt) <= 0) this.emerge(p);
        continue;
      }
      // Whoever is far away is looked after only now and then.
      const far = Math.abs(p.x - this.eye.x) + Math.abs(p.y - this.eye.y) > 90;
      if (far && p.i % 4 !== this.turn) continue;
      this.live(p, far ? dt * 4 : dt);
    }
  }

  private live(p: Person, dt: number) {
    const x = p.x,
      y = p.y;
    if (!p.plan.length) this.decide(p);
    const step = p.plan[0];
    let want = 0,
      gx = p.x,
      gy = p.y;
    switch (step?.do) {
      case "walk": {
        const b = p.beside;
        if (b) {
          if (!b.wanted) {
            this.part(p);
            p.plan = [];
          } else if (!b.group.length) [gx, gy, want] = this.follow(p, b);
          break;
        }
        const at = Paths.point(p.way, p.s);
        p.s = clamp(p.s + (p.x - at.x) * at.dx + (p.y - at.y) * at.dy, 0, p.way.length);
        const q = this.off(
          p.way,
          p.s + p.dir * 1.6,
          p.aside * (this.places.free(p.x, p.y, 0.5) ? 1 : 0.4),
        );
        gx = q.x;
        gy = q.y;
        if (Math.hypot(gx - p.x, gy - p.y) < 0.8) p.s = clamp(p.s + p.dir * 0.4, 0, p.way.length);
        if ((step.to - p.s) * p.dir < 0.4) p.plan.shift();
        want = this.pace(p);
        break;
      }
      case "go": {
        const d = Math.hypot(step.x - p.x, step.y - p.y);
        if (d < 0.22 || (d < 0.7 && p.stuck > 1.5)) {
          p.plan.shift();
          p.hold = 0;
          break;
        }
        if (step.careful) {
          if (p.hold <= 0) {
            if (this.coming(p, step.x, step.y)) p.hold = 0.6;
            else step.careful = false;
          }
          if (step.careful) {
            p.hold -= dt;
            p.face += clamp(
              turnTo(p.face, Math.atan2(step.y - p.y, step.x - p.x)),
              -dt * 2,
              dt * 2,
            );
            break;
          }
        }
        gx = step.x;
        gy = step.y;
        want = Math.min(this.pace(p), 0.35 + d * 1.6);
        break;
      }
      case "up":
        p.door = step.door;
        p.plan.shift();
        break;
      case "join":
        p.way = step.way;
        p.s = step.s;
        p.dir = step.dir;
        p.aside = this.keep(p.way);
        p.plan.shift();
        break;
      case "stand": {
        // The last few steps bring them exactly to the wall or into the ring.
        const dx = step.x - p.x,
          dy = step.y - p.y,
          d = Math.hypot(dx, dy);
        if (d > 0.1 && step.how !== "talk" && !this.clear(step.x, step.y, 0.45, [p])) {
          p.plan = [];
          break;
        }
        const k = d > 0.01 && d < 0.6 ? Math.min(1, (dt * 0.4) / d) : 0;
        p.x += dx * k;
        p.y += dy * k;
        p.how = step.how;
        p.face += clamp(turnTo(p.face, step.face), -dt * 2.2, dt * 2.2);
        if ((step.time -= dt) <= 0) {
          p.plan.shift();
          p.how = "idle";
          p.group = [];
        }
        break;
      }
      case "in": {
        // Nobody is seen to melt away at a door: with the viewer close they think better of it.
        const d = step.door;
        p.door = d;
        if (Math.hypot(this.eye.x - d.x, this.eye.y - d.y) < 12) {
          p.plan = d.high ? this.stay(d, p, 15) : [this.out(d)];
          break;
        }
        gx = d.x;
        gy = d.y;
        want = 0.8;
        if (Math.hypot(gx - p.x, gy - p.y) < 0.2) {
          this.part(p);
          p.wanted = false;
          p.inside = step.time;
        }
        break;
      }
      case "play": {
        if ((step.time -= dt) <= 0) {
          p.plan.shift();
          break;
        }
        if (p.hold > 0) {
          p.hold -= dt;
          break;
        }
        const a = p.seed * TAU,
          tx = step.x + Math.cos(a) * 3.4,
          ty = step.y + Math.sin(a) * 3.4,
          d = Math.hypot(tx - p.x, ty - p.y);
        if (
          d < 0.5 ||
          p.stuck > 0.6 ||
          !this.places.free(tx, ty, 0.4) ||
          this.ctx.street(tx, ty)[0] !== p.way.street
        ) {
          p.seed = this.r();
          p.hold = this.r() < 0.5 ? 0 : this.r() * 2.5;
          p.stuck = 0;
          break;
        }
        gx = tx;
        gy = ty;
        want = this.pace(p) * 1.45;
      }
    }
    this.move(p, gx, gy, want, dt);
    const m = p.mover;
    m.x = p.x;
    m.y = p.y;
    m.vx = (p.x - x) / dt;
    m.vy = (p.y - y) / dt;
    const g = this.ctx.floor(p.x, p.y),
      h = p.door ? tread(p.door, p.x, p.y, g) : g;
    p.h += clamp(h - p.h, -1.3 * dt, 1.1 * dt);
    if (Math.abs(h - p.h) > 1) p.h = h;
  }

  /** Where to go, and how fast, to walk at someone's left side; behind them where there is no room. */
  private follow(p: Person, b: Person): [x: number, y: number, want: number] {
    p.way = b.way;
    p.s = b.s;
    p.dir = b.dir;
    const cos = Math.cos(b.face),
      sin = Math.sin(b.face);
    let x = b.x - sin * 0.62 + cos * 1.2,
      y = b.y + cos * 0.62 + sin * 1.2;
    if (!this.places.free(x, y)) {
      x = b.x - cos * 0.9;
      y = b.y - sin * 0.9;
    }
    return [
      x,
      y,
      clamp(b.v + ((x - p.x) * cos + (y - p.y) * sin - 1.2) * 0.8, 0, this.pace(p) * 1.35),
    ];
  }

  /** Comes out again by the door they went in at. */
  private emerge(p: Person) {
    const d = p.door!;
    if (Math.hypot(this.eye.x - d.x, this.eye.y - d.y) < 12) {
      p.inside = 3;
      return;
    }
    Object.assign(p, {
      wanted: true,
      x: d.x,
      y: d.y,
      h: d.floor,
      face: Math.atan2(d.ny, d.nx),
      v: 0,
      way: d.way,
      s: d.s,
      dir: this.r() < 0.5 ? 1 : -1,
      aside: this.keep(d.way),
      plan: d.high ? this.stay(d, p, 30 + this.r() * 130) : [this.out(d)],
    });
  }

  /**
   * One step toward a point at up to `want` metres a second. Of the headings open to them, people take the one that brings them nearest to where they are
   * going before anybody is in the way, and go no faster than they can stop (Moussaid, Helbing and Theraulaz, "How simple rules determine pedestrian behavior", 2011).
   */
  private move(p: Person, gx: number, gy: number, want: number, dt: number) {
    const ox = p.x,
      oy = p.y,
      L = Math.hypot(gx - p.x, gy - p.y),
      { places } = this,
      going = p.plan[0]?.do === "go",
      edge =
        p.door || (going && L < 0.8)
          ? -2
          : Math.min(going ? 0.1 : 0.22, places.depth(p.x, p.y) - 0.01);
    if (want > 0 && L > 0.02) {
      const aim = Math.atan2(gy - p.y, gx - p.x),
        far = Math.min(4, L + 0.3),
        others = [...this.around(p)].filter(
          (m) =>
            m !== p.beside?.mover &&
            !p.group.some((q) => q.mover === m) &&
            Math.hypot(m.x - p.x, m.y - p.y) < far + m.r + 0.6,
        );
      const open = (a: number, to: number) => {
        if (edge > -1)
          for (let d = 0.12; d < Math.min(to, 1.5); d += 0.35)
            if (places.depth(p.x + Math.cos(a) * d, p.y + Math.sin(a) * d) < edge)
              return Math.max(0, d - 0.3);
        return to;
      };
      let best = aim,
        clear = far,
        least = Infinity;
      if (others.length || open(aim, L) < Math.min(L, 1.5))
        for (const turn of TURNS) {
          // Whoever cannot get through turns a shoulder: then others may come closer.
          const a = aim + turn,
            ux = Math.cos(a),
            uy = Math.sin(a),
            room = p.stuck > 1 ? 0.18 : 0.3;
          let free = far;
          for (const m of others)
            free = Math.min(
              free,
              meets(m.x - p.x, m.y - p.y, m.vx - ux * want, m.vy - uy * want, m.r + room) * want,
            );
          free = open(a, Math.min(free, turn ? far : L));
          // Two who meet head on both keep to the right, nobody dithers between two ways round, and nobody waits for long.
          const cost =
            far * far +
            free * free -
            2 * far * free * Math.cos(turn) +
            (turn > 0 ? 0.12 : 0) +
            Math.abs(turnTo(p.face, a)) * 0.25 +
            (free < 0.3 ? p.stuck * 14 : 0);
          if (cost < least) {
            least = cost;
            best = a;
            clear = free;
          }
        }
      const off = turnTo(p.face, best);
      p.face += clamp(off * Math.min(1, dt * 7), -dt * 4, dt * 4);
      want *= clamp(clear / 0.55, 0, 1) * clamp(Math.cos(off) * 1.25, 0.05, 1);
      if (p.stuck > 5 && p.plan[0]?.do === "walk") {
        p.stuck = 0;
        p.dir = -p.dir as 1 | -1;
        p.plan = [];
      }
    } else want = 0;
    p.v += clamp(want - p.v, -3.2 * dt, 2.2 * dt);
    if (p.v < 0.02) p.v = 0;
    let nx = p.x + Math.cos(p.face) * p.v * dt,
      ny = p.y + Math.sin(p.face) * p.v * dt;
    // Bodies never share a place: whoever is on the move gives way, and of two who walk together the one beside.
    if (p.v || p.plan[0]?.do !== "stand")
      for (const m of this.around(p)) {
        if (m === p.with?.mover) continue;
        const x = nx - m.x,
          y = ny - m.y,
          d = Math.hypot(x, y),
          short = m.r + 0.26 - d;
        if (short > 0 && d > 1e-3) {
          const k = Math.min(short, dt * 0.9) / d;
          nx += x * k;
          ny += y * k;
        }
      }
    // The map of the streets is made of small squares, so along a wall they slide round corners of it.
    const lost = edge < -1 || places.depth(p.x, p.y) < -0.2,
      open = (x: number, y: number) => lost || places.depth(x, y) > -0.2;
    if (open(nx, ny)) {
      p.x = nx;
      p.y = ny;
    } else if (open(nx, p.y)) p.x = nx;
    else if (open(p.x, ny)) p.y = ny;
    // Legs go no faster than the body gets on, and whoever hardly does is stuck.
    const on = Math.max(0, ((p.x - ox) * Math.cos(p.face) + (p.y - oy) * Math.sin(p.face)) / dt);
    p.v = Math.min(p.v, on + 0.2);
    p.stuck = want > 0 && on < 0.12 ? p.stuck + dt : Math.max(0, p.stuck - dt);
  }

  /** Puts everything that moves in a coarse grid, to find neighbours quickly. */
  private sort() {
    this.near = [...this.ctx.movers.all];
    this.head.fill(-1);
    this.near.forEach((m, i) => {
      const c = this.spot(m.x, m.y);
      this.next[i] = c < 0 ? -1 : this.head[c];
      if (c >= 0) this.head[c] = i;
    });
  }
  private spot(x: number, y: number) {
    const [x0, y0] = this.ctx.world.bounds,
      i = Math.floor((x - x0) / CELL),
      j = Math.floor((y - y0) / CELL);
    return i < 0 || j < 0 || i >= WIDE || j >= WIDE ? -1 : j * WIDE + i;
  }
  private *around(p: Person) {
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++) {
        const c = this.spot(p.x + i * CELL, p.y + j * CELL);
        if (c >= 0)
          for (let k = this.head[c]; k >= 0; k = this.next[k])
            if (this.near[k] !== p.mover) yield this.near[k];
      }
  }
}
