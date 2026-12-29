import { bytes } from "../engine/files";
import type { Great } from "../world/layer";
import type { XY } from "./types";
import { slip, split } from "./words";

/** What scripts/build_today.py writes about the files beside it. */
interface Index {
  release: string;
  frame: [number, number, number, number];
  letters: string[];
  streets: [string, string, number][];
  boxes: number;
  cells: [number, number, number][];
  named: [number, string][];
  roads: number;
  names: string[];
  kinds: [string, number, number][];
  land: {
    vertices: number;
    triangles: number;
    cuts: number[];
    scale: [number, number, number];
    offset: [number, number, number];
  };
  licence: string[];
}

/** Marks of a box: on which of its four sides the number is read, whether it is the first box of a house, whether that is a shed, whether the laser survey saw its roof, and whether the house belongs to another town. */
const SIDE = 3,
  HOUSE = 4,
  SHED = 8,
  SEEN = 32,
  ABROAD = 64;
/** The mark of an address counts its letter, then whether its house is clear (0), missing (1) or only likely (2), and then whether it is a letter at the house of the plain number. */
const LETTERS = 28,
  LOOSE = 1,
  LIKELY = 2,
  STATES = 3;

/** A street with its numbers, which follow one another in the list of addresses. */
export interface Street {
  name: string;
  town: string;
  from: number;
  to: number;
  words: string[];
  near: string[];
}

/**
 * A place that only today's map shows. Nobody has looked up yet who was there. It is an address, a house with no number of its own, a whole road, or a number somebody asked for that the
 * map does not have, which is then shown between its neighbours.
 */
export interface Blank {
  kind: "address" | "house" | "road" | "missing";
  title: string;
  town: string;
  street: string;
  x: number;
  y: number;
  /** First box of its house, the address in the list and the street in the list, or -1. */
  house: number;
  address: number;
  of: number;
  /** For a number that is not there, the nearest ones that are. */
  beside?: number[];
  /** What the site tells about the landmark that stands there. */
  known?: Great | null;
}

/** A line of the search. `exact` is a number on a street whose whole name was typed. */
export interface Found {
  kind: Blank["kind"];
  title: string;
  note: string;
  of: number;
  address: number;
  house: number;
  number?: [number, string];
  exact?: boolean;
}

const SHORT: Record<string, string> = {
  rd: "road",
  blvd: "boulevard",
  hwy: "highway",
  crt: "court",
  ct: "court",
  ln: "lane",
  hts: "heights",
  pkwy: "parkway",
  mt: "mount",
  sai: "st",
  sain: "st",
  saint: "st",
  streets: "street",
};
/** A word as it is compared: one way of writing it for each, so that St. Thomas and Saint Thomas are the same. */
const full = (w: string) => SHORT[w] ?? w,
  wordsOf = (s: string) => split(s).map(full);
/** The end of a postal address, which says nothing here. Canada Drive and Newfoundland Drive are streets, so only what comes last goes. */
const REST =
  /(?:[\s,]+(?:nl|nfld|newfoundland(?: and labrador)?|canada|a1[a-z](?: ?\d[a-z]\d)?)\.?)+\s*$/i;
const LEAD =
  /^\s*(?:(?:apt|apartment|unit|suite|flat|no)\b\.?\s*#?\s*(?:[a-z0-9-]+\s*,?\s+(?=\d))?)?#?(\d+)(?:([a-z])(?![a-z])|\s*(½|1\/2))?(?=[\s,]|$)[\s,]*/i;
/** Two numbers at the beginning: a house on several plots, as in "12-14 Gower Street", or a flat and its house, as in "2-12 Gower Street". */
const PAIR = /^\s*#?(\d+)([a-z]?)\s*[-–]\s*(\d+)([a-z]?)(?=[\s,]+[a-z])/i;
/** A flat named after the street, and one with only a sign for number, which after a street without a number is that of the house. */
const FLAT = /[\s,]+(?:apt|apartment|unit|suite|ste|flat)\b\.?\s*#?\s*[a-z0-9-]+(?=\s*(?:,|$))/i,
  SIGN = /[\s,]+#\s*[a-z0-9-]+(?=\s*(?:,|$))/i;
/** The number after the street, as in "Water Street 287". */
const TAIL = /^(.*[a-z].*?)[\s,]+#?(\d+)(?:([a-z])|\s*(½|1\/2))?\s*$/i;

/**
 * Today's map of the city: every numbered address, every house and every road, from Overture Maps. It says where things are and nothing about who was there, so what the site shows
 * from it counts as not looked up yet. Positions are metres east and north, as everywhere here.
 */
export class City {
  readonly streets: Street[];
  /** Addresses: number, letter, street and place. */
  readonly number: Uint16Array;
  readonly of: Uint16Array;
  readonly ax: Float32Array;
  readonly ay: Float32Array;
  private mark: Uint8Array;
  /** Boxes: middle, level of the ground there, half the length and width, direction of the length, height, how far the walls go down, and marks. */
  readonly x: Float32Array;
  readonly y: Float32Array;
  readonly z: Float32Array;
  readonly a: Float32Array;
  readonly b: Float32Array;
  readonly cos: Float32Array;
  readonly sin: Float32Array;
  readonly h: Float32Array;
  readonly drop: Float32Array;
  readonly marks: Uint8Array;
  /** Squares of a kilometre with the boxes that follow one another in them, and the space they take up: west, south, lowest, east, north, highest. */
  readonly cells: { x: number; y: number; from: number; to: number; box: number[] }[] = [];
  /** Roads: where the points of each begin, its name, half its width, and the points. */
  readonly start: Uint32Array;
  readonly name: Uint16Array;
  readonly half: Float32Array;
  readonly kind: Uint8Array;
  readonly rx: Float32Array;
  readonly ry: Float32Array;
  readonly called: Map<number, string>;
  /** Only names that identify one building and cannot be mistaken for a street or a postal address. */
  private byName = new Map<string, number>();
  /** The words that names of streets end in: street, road, hill. */
  private ends: Set<string>;
  /** Boxes that are not shown, because the site has a building of its own there (1) or a landmark (2). */
  readonly hidden: Uint8Array;

  constructor(
    readonly info: Index,
    addresses: ArrayBuffer,
    readonly packed: ArrayBuffer,
    roads: ArrayBuffer,
  ) {
    const [X0, Y0] = info.frame,
      n = info.streets.reduce((s, v) => s + v[2], 0),
      m = info.boxes,
      r = info.roads,
      wide = (k: number) => new Uint16Array(addresses, k * n * 2, n),
      real = (k: number) => new Float32Array(k);
    this.number = wide(0);
    this.ax = Float32Array.from(wide(1), (v) => X0 + v / 2.5);
    this.ay = Float32Array.from(wide(2), (v) => Y0 + v / 2.5);
    this.mark = new Uint8Array(addresses, n * 6, n);
    this.of = new Uint16Array(n);
    let k = 0;
    this.streets = info.streets.map(([name, town, count], i) => {
      this.of.fill(i, k, k + count);
      return { name, town, from: k, to: (k += count), words: wordsOf(name), near: wordsOf(town) };
    });
    // Roads that nobody has an address on can be looked for as well.
    const known = new Set(info.streets.map((s) => s[0]));
    for (const name of info.names)
      if (!known.has(name))
        this.streets.push({ name, town: "", from: 0, to: 0, words: wordsOf(name), near: [] });
    this.ends = new Set(this.streets.map((v) => v.words[v.words.length - 1]));
    const q = (i: number) => new Uint16Array(packed, i * m * 2, m),
      [px, py, pz, pa, pb, pt, ph, pd] = [0, 1, 2, 3, 4, 5, 6, 7].map(q);
    this.marks = new Uint8Array(packed, m * 16, m);
    this.x = real(m);
    this.y = real(m);
    this.z = Float32Array.from(pz, (v) => v * 0.02 - 20);
    this.a = Float32Array.from(pa, (v) => v / 100);
    this.b = Float32Array.from(pb, (v) => v / 100);
    this.h = Float32Array.from(ph, (v) => v / 100);
    this.drop = Float32Array.from(pd, (v) => v / 100);
    this.cos = Float32Array.from(pt, (v) => Math.cos((v / 65535) * Math.PI));
    this.sin = Float32Array.from(pt, (v) => Math.sin((v / 65535) * Math.PI));
    this.hidden = new Uint8Array(m);
    let from = 0;
    for (const [x, y, count] of info.cells) {
      const box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity],
        to = from + count;
      for (let i = from; i < to; i++) {
        const u = (this.x[i] = x - 128 + px[i] / 50),
          v = (this.y[i] = y - 128 + py[i] / 50),
          e = Math.hypot(this.a[i], this.b[i]);
        box[0] = Math.min(box[0], u - e);
        box[1] = Math.min(box[1], v - e);
        box[2] = Math.min(box[2], this.z[i] - this.drop[i]);
        box[3] = Math.max(box[3], u + e);
        box[4] = Math.max(box[4], v + e);
        box[5] = Math.max(box[5], this.z[i] + this.h[i]);
      }
      this.cells.push({ x, y, from, to, box });
      from = to;
    }
    const head = new Uint16Array(roads, 0, r * 3),
      sum = head.reduce((s, v, i) => (i % 3 === 2 ? s + v : s), 0),
      dx = new Int32Array(roads.slice(r * 6, r * 6 + sum * 4)),
      dy = new Int32Array(roads.slice(r * 6 + sum * 4, r * 6 + sum * 8));
    this.start = new Uint32Array(r + 1);
    this.name = new Uint16Array(r);
    this.kind = new Uint8Array(r);
    this.half = real(r);
    this.rx = real(sum);
    this.ry = real(sum);
    for (let i = 0; i < r; i++) {
      const v = head[i * 3 + 1],
        [, both, one] = info.kinds[v & 127];
      this.name[i] = head[i * 3];
      this.kind[i] = v & 127;
      this.half[i] = v > 127 ? one : both;
      this.start[i + 1] = this.start[i] + head[i * 3 + 2];
    }
    for (let i = 0, u = 0, v = 0; i < sum; i++) {
      u += dx[i];
      v += dy[i];
      this.rx[i] = u / 10;
      this.ry[i] = v / 10;
    }
    this.called = new Map(info.named);
    // Some buildings are named for a street address, even when the map places that number next door.
    // Keep those addresses for the numbered places. A link to the building itself uses its coordinates.
    const streets = new Set(this.streets.map((s) => s.name));
    for (const [box, name] of this.called) {
      if (streets.has(name) || streets.has(name.replace(LEAD, ""))) continue;
      this.byName.set(name, this.byName.has(name) ? -1 : box);
    }
  }

  /** First box of the house a box belongs to, and the one after its last. */
  span(box: number): [number, number] {
    let a = box,
      b = box + 1;
    while (a > 0 && !(this.marks[a] & HOUSE)) a--;
    while (b < this.marks.length && !(this.marks[b] & HOUSE)) b++;
    return [a, b];
  }
  /** Whether a point lies on a box, or no more than `more` metres outside it. */
  on(i: number, x: number, y: number, more = 0) {
    const u = x - this.x[i],
      v = y - this.y[i],
      c = this.cos[i],
      s = this.sin[i];
    return (
      Math.abs(u * c + v * s) <= this.a[i] + more && Math.abs(v * c - u * s) <= this.b[i] + more
    );
  }
  /** The box at a point, or -1. */
  boxAt(x: number, y: number, more = 0.02) {
    for (const { from, to, box } of this.cells)
      if (x > box[0] - more && y > box[1] - more && x < box[3] + more && y < box[4] + more)
        for (let i = from; i < to; i++) if (this.on(i, x, y, more)) return i;
    return -1;
  }
  /** The first box of the house at a point, or -1. */
  houseAt(x: number, y: number, more?: number) {
    const i = this.boxAt(x, y, more);
    return i < 0 ? -1 : this.span(i)[0];
  }
  /** The boxes with a wall no more than so many metres from a point. */
  round(x: number, y: number, more: number) {
    const out: number[] = [];
    for (const { from, to, box } of this.cells)
      if (x > box[0] - more && y > box[1] - more && x < box[3] + more && y < box[4] + more)
        for (let i = from; i < to; i++) if (!this.hidden[i] && this.on(i, x, y, more)) out.push(i);
    return out;
  }
  /** Corners of a box, `more` metres outside its walls. */
  corners(i: number, more = 0): XY[] {
    const c = this.cos[i],
      s = this.sin[i],
      a = this.a[i] + more,
      b = this.b[i] + more;
    return [
      [-a, -b],
      [a, -b],
      [a, b],
      [-a, b],
    ].map(([u, v]): XY => [this.x[i] + u * c - v * s, this.y[i] + u * s + v * c]);
  }
  shed(i: number) {
    return (this.marks[i] & SHED) > 0;
  }
  seen(i: number) {
    return (this.marks[i] & SEEN) > 0;
  }
  /** Whether a house stands outside the two cities: it is nearer to an address of another town, and none of ours is at it. */
  abroad(i: number) {
    return (this.marks[i] & ABROAD) > 0;
  }
  /** Direction out of the side the number is read from, and how far that side is from the middle. */
  front(i: number): [number, number, number] {
    const k = this.marks[i] & SIDE,
      c = this.cos[i],
      s = this.sin[i];
    return k === 0
      ? [c, s, this.a[i]]
      : k === 1
        ? [-s, c, this.b[i]]
        : k === 2
          ? [-c, -s, this.a[i]]
          : [s, -c, this.b[i]];
  }

  /** Whether an address has no house on the map. */
  loose(a: number) {
    return Math.floor(this.mark[a] / LETTERS) % STATES === LOOSE;
  }
  /** Whether the number lies between houses, with the next one hardly farther off than the one it was given to. */
  likely(a: number) {
    return Math.floor(this.mark[a] / LETTERS) % STATES === LIKELY;
  }
  /** Whether it is a letter at the house of the plain number, such as 12A at 12. */
  twin(a: number) {
    return this.mark[a] >= LETTERS * STATES;
  }
  letter(a: number) {
    return this.info.letters[this.mark[a] % LETTERS];
  }
  /** The number as it is written on a door: 12, 12A, 12½. */
  door(a: number) {
    return `${this.number[a]}${this.letter(a)}`;
  }
  /** The whole address. */
  said(a: number) {
    return `${this.door(a)} ${this.streets[this.of[a]].name}`;
  }
  /** The addresses at a house. */
  numbers(house: number): number[] {
    if (house < 0) return [];
    const [f, t] = this.span(house),
      out: number[] = [],
      box = [Infinity, Infinity, -Infinity, -Infinity];
    for (let i = f; i < t; i++) {
      const e = Math.hypot(this.a[i], this.b[i]);
      box[0] = Math.min(box[0], this.x[i] - e);
      box[1] = Math.min(box[1], this.y[i] - e);
      box[2] = Math.max(box[2], this.x[i] + e);
      box[3] = Math.max(box[3], this.y[i] + e);
    }
    for (let a = 0; a < this.number.length; a++) {
      const x = this.ax[a],
        y = this.ay[a];
      if (x < box[0] || y < box[1] || x > box[2] || y > box[3] || this.loose(a)) continue;
      for (let i = f; i < t; i++)
        if (this.on(i, x, y, 0.4)) {
          out.push(a);
          break;
        }
    }
    return out.length < 2 ? out : out.filter((a) => this.houseAt(this.ax[a], this.ay[a]) === f);
  }

  /** The nearest road to a point within reach: which it is, the nearest spot on its middle line, the direction it runs there, and how far its edge is. */
  roadBy(x: number, y: number, reach: number, ok: (road: number) => boolean = () => true) {
    let best: { road: number; x: number; y: number; ux: number; uy: number; away: number } | null =
        null,
      near = reach;
    for (let r = 0; r < this.name.length; r++)
      if (ok(r))
        for (let i = this.start[r]; i + 1 < this.start[r + 1]; i++) {
          const ax = this.rx[i],
            ay = this.ry[i],
            bx = this.rx[i + 1],
            by = this.ry[i + 1],
            far = near + this.half[r];
          if (
            (ax < x - far && bx < x - far) ||
            (ax > x + far && bx > x + far) ||
            (ay < y - far && by < y - far) ||
            (ay > y + far && by > y + far)
          )
            continue;
          const u = bx - ax,
            v = by - ay,
            l = u * u + v * v || 1,
            k = Math.max(0, Math.min(1, ((x - ax) * u + (y - ay) * v) / l)),
            qx = ax + u * k,
            qy = ay + v * k,
            d = Math.hypot(qx - x, qy - y) - this.half[r];
          if (d < near) {
            near = d;
            const L = Math.sqrt(l);
            best = { road: r, x: qx, y: qy, ux: u / L, uy: v / L, away: d };
          }
        }
    return best;
  }
  /** Name of the nearest road that has one. */
  roadName(x: number, y: number, reach = 160) {
    const r = this.roadBy(x, y, reach, (i) => this.name[i] !== 65535);
    return r ? this.info.names[this.name[r.road]] : "";
  }

  /** The first box along a ray, from a point x, y, z in a direction, and how far off it is. Those of landmarks count as well. */
  pick(
    o: [number, number, number],
    d: [number, number, number],
    far: number,
  ): { box: number; away: number } | null {
    let best = -1,
      near = far;
    const slab = (from: number, by: number, half: number, t: [number, number]) => {
      if (Math.abs(by) < 1e-9) return Math.abs(from) <= half;
      const k = (-half - from) / by,
        l = (half - from) / by;
      t[0] = Math.max(t[0], Math.min(k, l));
      t[1] = Math.min(t[1], Math.max(k, l));
      return t[0] <= t[1];
    };
    for (const { from, to, box } of this.cells) {
      const t: [number, number] = [0, near];
      if (
        ![0, 1, 2].every((k) =>
          slab(o[k] - (box[k] + box[k + 3]) / 2, d[k], (box[k + 3] - box[k]) / 2, t),
        )
      )
        continue;
      for (let i = from; i < to; i++) {
        if (this.hidden[i] === 1) continue;
        const x = o[0] - this.x[i],
          y = o[1] - this.y[i],
          c = this.cos[i],
          s = this.sin[i],
          e: [number, number] = [0, near];
        if (
          slab(x * c + y * s, d[0] * c + d[1] * s, this.a[i], e) &&
          slab(y * c - x * s, d[1] * c - d[0] * s, this.b[i], e) &&
          slab(
            o[2] - this.z[i] - (this.h[i] - this.drop[i]) / 2,
            d[2],
            (this.h[i] + this.drop[i]) / 2,
            e,
          )
        ) {
          near = e[0];
          best = i;
        }
      }
    }
    return best < 0 ? null : { box: best, away: near };
  }

  // What can be asked for.

  /** Streets whose name has a word that begins with each one asked, best first. The town may be among the words. With `slips` a word of at least so many letters may have one wrong, or the words may be written as one. */
  private match(asked: string[], slips = Infinity): { s: number; r: number }[] {
    const words = asked,
      one = slips < Infinity ? words.join("") : "";
    if (!words.length) return [];
    const out: { s: number; r: number }[] = [],
      begins = (list: string[], w: string) => list.some((t) => t.startsWith(w)),
      near = (list: string[], w: string) => w.length >= slips && list.some((t) => slip(w, t));
    this.streets.forEach((v, s) => {
      let r = 0.05 * v.words.length;
      if (one.length > 5 && v.words.join("").startsWith(one)) {
        out.push({ s, r: r + 1 });
        return;
      }
      for (const w of words)
        if (
          (r += v.words.includes(w)
            ? 0
            : begins(v.words, w)
              ? 0.5
              : v.near.includes(w)
                ? 1
                : begins(v.near, w)
                  ? 1.5
                  : near(v.words, w)
                    ? 2
                    : 99) > 90
        )
          return;
      // A word of the town alone is no answer.
      if (words.some((w) => begins(v.words, w) || near(v.words, w))) out.push({ s, r });
    });
    return out.sort((a, b) => a.r - b.r || a.s - b.s);
  }
  /** Buildings with a name that fits, in the same way. */
  private titled(words: string[], slips = Infinity): { f: Found; r: number }[] {
    const out: { f: Found; r: number }[] = [];
    for (const [box, name] of this.called) {
      const w = wordsOf(name);
      let r = 0.6 + 0.05 * w.length;
      for (const q of words)
        r += w.includes(q)
          ? 0
          : w.some((t) => t.startsWith(q))
            ? 0.5
            : q.length >= slips && w.some((t) => slip(q, t))
              ? 2
              : 99;
      if (r < 90)
        out.push({
          r,
          f: { kind: "house", title: name, note: "", of: -1, address: -1, house: box },
        });
    }
    return out;
  }
  /** Addresses of a street with this number, and this letter when one is asked. Without one, 12A is left out where it is the same house as 12. */
  private withNumber(s: number, n: number, letter: string) {
    const { from, to } = this.streets[s],
      out: number[] = [];
    for (let a = from; a < to && this.number[a] <= n; a++)
      if (this.number[a] === n && (letter ? this.letter(a) === letter : !this.twin(a))) out.push(a);
    return out;
  }
  /** The numbers on both sides of one that is missing: on the same side of the road if there are any. */
  private beside(s: number, n: number): number[] {
    const { from, to } = this.streets[s];
    let low = -1,
      high = -1;
    for (const odd of [true, false]) {
      for (let a = from; a < to; a++) {
        const v = this.number[a];
        if (odd && (v - n) % 2) continue;
        if (v <= n && low < 0) low = a;
        else if (v <= n && v >= this.number[low]) low = a;
        if (v > n && high < 0) high = a;
      }
      if (low >= 0 || high >= 0) break;
    }
    return [low, high].filter((a) => a >= 0);
  }

  /** Whether names of streets end in a word like this. */
  private ending(word: string) {
    return word.length > 1 && [...this.ends].some((w) => w.startsWith(word));
  }
  /** Take what was typed apart into a number with its letter and the words after it. `also` is a second number that can be meant. */
  private read(text: string): { n: number; letter: string; words: string[]; also: number } {
    let also = 0;
    const pair = text.match(PAIR);
    // A house on several plots has numbers of one side of the road, close together. Otherwise the first number is that of a flat.
    if (pair) {
      const a = +pair[1],
        b = +pair[3],
        plots = b > a && b - a <= 8 && (b - a) % 2 === 0;
      also = plots ? b : a;
      text = `${plots ? `${a}${pair[2]}` : `${b}${pair[4]}`} ${text.slice(pair[0].length)}`;
    }
    const lead = text.match(LEAD);
    text = lead
      ? lead[0] + text.slice(lead[0].length).replace(FLAT, "").replace(SIGN, "")
      : text.replace(FLAT, "");
    const after = lead ? null : text.replace(REST, "").match(TAIL),
      tail = after && this.ending(wordsOf(after[1]).pop() ?? "") ? after : null;
    const m = lead ?? tail?.slice(1),
      ok = !!m && +m[1] < 65536,
      left = !ok ? text : lead ? text.slice(lead[0].length) : tail![1],
      short = wordsOf(left.replace(REST, "")),
      words = short.length ? short : wordsOf(left);
    return ok
      ? { n: +m[1], letter: m[3] ? "½" : (m[2] ?? "").toUpperCase(), words, also }
      : { n: 0, letter: "", words, also: 0 };
  }

  /** Everything on the map that fits what was typed, best first: addresses, then roads and buildings with a name. */
  find(text: string, most = 12): Found[] {
    const { n, letter, words, also } = this.read(text);
    if (words.join("").length < 2) return [];
    let roads = this.match(words),
      sign = letter;
    // "12 A Water Street".
    if (n && !roads.length && words[0].length === 1 && words.length > 1) {
      roads = this.match(words.slice(1));
      sign = words[0].toUpperCase();
    }
    let named = n ? [] : this.titled(words);
    const none = () => !roads.length && !named.length;
    // Nothing fits, so there may be a slip in it, such as Hopdale for Hopedale. A lone short word is more likely the name of a family.
    if (none()) {
      const least = n || words.length > 1 ? 4 : 6;
      roads = this.match(words, least);
      if (!n) named = this.titled(words, least);
    }
    // Or it is a place and not an avenue.
    if (none() && words.length > 1 && this.ending(words[words.length - 1]))
      roads = this.match(words.slice(0, -1));
    if (n) {
      const hits: Found[] = [],
        best = roads[0]?.r ?? 0,
        whole = (s: number) =>
          this.streets[s].words.every(
            (w, i, all) =>
              words.includes(w) ||
              (i > 0 && i === all.length - 1 && words.some((q) => q.length > 1 && w.startsWith(q))),
          );
      for (const [v, l] of also
        ? ([
            [n, sign],
            [also, ""],
          ] as const)
        : ([[n, sign]] as const))
        for (const { s } of roads.slice(0, 80))
          for (const a of this.withNumber(s, v, l))
            hits.push({
              kind: "address",
              title: this.said(a),
              note: this.streets[s].town,
              of: s,
              address: a,
              house: -1,
              exact: whole(s),
            });
      // A street that fits better than any with this number has no such number.
      const first = hits.length ? (roads.find((v) => v.s === hits[0].of)?.r ?? 0) : Infinity,
        lack = roads
          .filter(
            (v) =>
              v.r < Math.min(best + 0.3, first) && this.streets[v.s].to > this.streets[v.s].from,
          )
          .slice(0, 8)
          .sort((a, b) => a.r - b.r || this.away(a.s, n) - this.away(b.s, n))
          .slice(0, 3);
      return [
        ...lack.map(
          ({ s }): Found => ({
            kind: "missing",
            title: `${n}${sign} ${this.streets[s].name}`,
            note: this.streets[s].town,
            of: s,
            address: -1,
            house: -1,
            number: [n, sign],
            exact: whole(s),
          }),
        ),
        ...hits,
      ].slice(0, most);
    }
    return [
      ...roads.slice(0, most).map(({ s, r }) => ({
        r,
        f: {
          kind: "road" as const,
          title: this.streets[s].name,
          note: this.streets[s].town,
          of: s,
          address: -1,
          house: -1,
        },
      })),
      ...named,
    ]
      .sort((a, b) => a.r - b.r)
      .slice(0, most)
      .map(({ f }) => {
        if (f.kind !== "house") return f;
        const b = this.house(f.house),
          said = b.address < 0 ? b.street : this.said(b.address);
        return { ...f, note: said === f.title ? b.town : said };
      });
  }

  /** How far the nearest number on a street is from this one, or endless when the street has none. */
  private away(s: number, n: number) {
    return Math.min(...this.beside(s, n).map((a) => Math.abs(this.number[a] - n)));
  }
  /** What a line of the search leads to. */
  open(f: Found): Blank {
    return f.address >= 0
      ? this.address(f.address)
      : f.kind === "house"
        ? this.house(f.house)
        : f.kind === "missing"
          ? this.missing(f.of, ...f.number!)
          : this.road(f.of);
  }

  address(a: number): Blank {
    const s = this.streets[this.of[a]],
      x = this.ax[a],
      y = this.ay[a];
    return {
      kind: "address",
      title: this.said(a),
      town: s.town,
      street: s.name,
      x,
      y,
      house: this.loose(a) ? -1 : this.houseAt(x, y),
      address: a,
      of: this.of[a],
    };
  }
  /** A house that was pointed at. One with a number is that address: the surest one, when there are more. */
  house(box: number): Blank {
    const [i] = this.span(box),
      all = this.numbers(i).sort(
        (a, b) => +this.likely(a) - +this.likely(b) || +this.twin(a) - +this.twin(b),
      ),
      name = this.called.get(i);
    if (all.length && !name) return this.address(all[0]);
    const street = all.length
      ? this.streets[this.of[all[0]]].name
      : this.roadName(this.x[i], this.y[i]);
    return {
      kind: "house",
      title: name ?? (this.shed(i) ? "A shed or garage" : "A building with no number"),
      town: all.length ? this.streets[this.of[all[0]]].town : "",
      street,
      x: this.x[i],
      y: this.y[i],
      house: i,
      address: all[0] ?? -1,
      of: all.length ? this.of[all[0]] : -1,
    };
  }
  missing(s: number, n: number, letter: string): Blank {
    const v = this.streets[s],
      beside = this.beside(s, n),
      [a, b] = beside,
      title = `${n}${letter} ${v.name}`;
    // Between its neighbours, as far along as its number is; off the end of the road, beside the last house.
    const k =
        b === undefined ? 0 : (n - this.number[a]) / Math.max(1, this.number[b] - this.number[a]),
      x = b === undefined ? this.ax[a] : this.ax[a] + (this.ax[b] - this.ax[a]) * k,
      y = b === undefined ? this.ay[a] : this.ay[a] + (this.ay[b] - this.ay[a]) * k,
      spot = this.roadBy(x, y, 90, (r) => this.info.names[this.name[r]] === v.name);
    return {
      kind: "missing",
      title,
      town: v.town,
      street: v.name,
      x: spot?.x ?? x,
      y: spot?.y ?? y,
      house: -1,
      address: -1,
      of: s,
      beside,
    };
  }
  /** A whole road, looked at from over its middle. */
  road(s: number): Blank {
    const v = this.streets[s],
      name = this.info.names.indexOf(v.name);
    let x = 0,
      y = 0;
    if (v.to > v.from) {
      const all = Array.from({ length: v.to - v.from }, (_, i) => v.from + i),
        mid = (p: Float32Array) => all.map((a) => p[a]).sort((a, b) => a - b)[all.length >> 1],
        mx = mid(this.ax),
        my = mid(this.ay),
        a = all.reduce((p, q) =>
          Math.hypot(this.ax[q] - mx, this.ay[q] - my) <
          Math.hypot(this.ax[p] - mx, this.ay[p] - my)
            ? q
            : p,
        );
      x = this.ax[a];
      y = this.ay[a];
    } else {
      let long = 0;
      for (let r = 0; r < this.name.length; r++)
        if (this.name[r] === name) {
          const n = this.start[r + 1] - this.start[r];
          if (n > long) {
            long = n;
            const i = this.start[r] + (n >> 1);
            x = this.rx[i];
            y = this.ry[i];
          }
        }
    }
    const spot = this.roadBy(x, y, 90, (r) => this.name[r] === name);
    return {
      kind: "road",
      title: v.name,
      town: v.town,
      street: v.name,
      x: spot?.x ?? x,
      y: spot?.y ?? y,
      house: -1,
      address: -1,
      of: s,
    };
  }

  /** How a place is written in the address of the page, and back. */
  key(b: Blank) {
    const s = this.streets[b.of],
      same = s && this.streets.filter((v) => v.name === s.name).length > 1;
    return b.kind === "house" ? this.point(b) : `${b.title}${same && s.town ? `, ${s.town}` : ""}`;
  }
  /** A house without a number is written as its name when no other has it, and else as a point that lies on no other house. */
  private point(b: Blank) {
    if (this.byName.get(b.title) === b.house) return b.title;
    const [f, t] = this.span(b.house);
    for (const d of [0, 2])
      for (let i = f; i < t; i++) {
        const x = this.x[i].toFixed(d),
          y = this.y[i].toFixed(d);
        if (this.houseBy(+x, +y) === f) return `${x},${y}`;
      }
    return `${b.x.toFixed(0)},${b.y.toFixed(0)}`;
  }
  private houseBy(x: number, y: number) {
    const h = this.houseAt(x, y);
    return h < 0 ? this.houseAt(x, y, 1) : h;
  }
  from(key: string): Blank | null {
    const at = key.match(/^(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/);
    if (at) {
      const h = this.houseBy(+at[1], +at[2]);
      return h < 0 ? null : this.house(h);
    }
    const called = this.byName.get(key);
    if (called !== undefined && called >= 0) return this.house(called);
    // Every word must be there in full, and the town only when it is given. Without it, two towns can have such a road: then it is the one with the number, or with the nearest.
    const { n, letter, words } = this.read(key),
      all = words.join(" "),
      size = (s: number) => this.streets[s].to - this.streets[s].from,
      far = (s: number) => (!n || this.withNumber(s, n, letter).length ? 0 : 1 + this.away(s, n)),
      fits = this.streets
        .flatMap((v, s) =>
          [v.words, [...v.words, ...v.near]].some((w) => w.join(" ") === all) ? [s] : [],
        )
        .sort((a, b) => far(a) - far(b) || size(b) - size(a));
    if (!fits.length) return null;
    const [s] = fits;
    if (!n) return this.road(s);
    const hits = this.withNumber(s, n, letter),
      a = letter ? hits[0] : (hits.find((v) => !this.letter(v)) ?? hits[0]);
    if (a !== undefined) return this.address(a);
    return this.streets[s].to > this.streets[s].from ? this.missing(s, n, letter) : this.road(s);
  }
}

let city: Promise<City> | null = null;
/** The map, fetched when it is first wanted. One that did not come is asked for again the next time. */
export function loadCity(): Promise<City> {
  return (city ??= (async () => {
    const [info, ...files] = await Promise.all([
      fetch("today/today.json").then((r) => {
        if (!r.ok || !r.headers.get("content-type")?.includes("json"))
          throw new Error("No map of today");
        return r.json() as Promise<Index>;
      }),
      ...["addresses", "boxes", "roads"].map((f) => bytes(`today/${f}.bin`)),
    ]);
    return new City(info, files[0], files[1], files[2]);
  })().catch((e) => {
    city = null;
    throw e;
  }));
}
