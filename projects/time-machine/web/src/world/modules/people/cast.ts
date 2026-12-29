import type { Basis, Cite } from "../../../data/types";
import { place } from "../../../engine/files";
import type { Body, Piece } from "./body";
import type { Dressed, Order } from "./body.worker";
import type { Figures } from "./draw";
import { limbs, type Limbs } from "./pose";
import type { Thing } from "./things";

export const KINDS = ["man", "woman", "boy", "girl"] as const;
export type Kind = (typeof KINDS)[number];
/** Numbers for some years; a year between two of them gets what lies between. */
type ByYear<T = number> = Record<string, T>;

/** One dressed figure, a row of public/models/people/manifest.json, which tools/people-manifest.mjs keeps. */
export interface Role {
  file: string;
  /** Entry in data/reference/dress.json, and what such people were. */
  dress: string | null;
  who: string;
  kind: Kind;
  /** Seen from the start of `from` to the start of `to`. In the years of `also` it stands in for its kind, because nobody has been made for them. */
  from: number;
  to: number;
  also?: [from: number, to: number][];
  /** Out in one half of the year only. */
  season?: "winter" | "summer";
  /** Its part of everybody in the street, 0 to 1. */
  share: ByYear;
  /** Where most of them are: about the shops, in the lanes, down by the wharves, or at their own doors. */
  where?: "shops" | "lanes" | "wharves" | "doors";
  /** At least and at most how many of them go about together; others walk alone or in twos. */
  band?: [number, number];
  /** What some of them have with them, and how many of them do, 0 to 1. An umbrella is for rain; `shade` is how many have one up in the sun as well. */
  carries?: Partial<Record<Thing | "shade", number>>;
  /** Metres covered by two steps of the walk clip, and height with hat. */
  stride: number;
  height: number;
  /** Garments by place in the mesh, and the colours each was worn in; the name of a garment there means the same cloth as that. Others keep the colour of the picture. */
  pieces?: Piece[];
  colours: Record<string, string[] | string>;
  /** For clothes that are all in one piece: colours for the one bright garment, or tints for all of it. */
  bright?: string[];
  tints?: [number, number, number][];
  /** How much darker or lighter faces and hands may be. */
  skin: [number, number];
  about: { title: string; text: string; basis: Basis; cites?: Cite[] };
}
/** `crowd` is how many of everybody are men, women, boys and girls. */
export interface Manifest {
  crowd: ByYear<Record<Kind, number>>;
  people: Role[];
}
/** Somebody to be met in a year, and their part of everybody. */
export interface Member {
  role: Role;
  share: number;
}
export interface Outfit {
  role: Role;
  slot: number;
  body: Body;
  limbs: Limbs;
  mean: Dressed["mean"];
  /** Where in the walk the feet pass each other, 0 to 1: the place to start from. */ pass: number;
}

export const MODELS = "models/people/";

function between(by: ByYear, year: number) {
  const at = Object.keys(by)
      .map(Number)
      .sort((a, b) => a - b),
    k = at.findIndex((y) => y >= year);
  if (k <= 0) return by[at.at(k)!] ?? 0;
  const [a, b] = [at[k - 1], at[k]];
  return by[a] + ((by[b] - by[a]) * (year - a)) / (b - a);
}

/** Outfits on the graphics card, fetched as a year needs them. */
export class Wardrobe {
  private worker = new Worker(new URL("./body.worker.ts", import.meta.url), { type: "module" });
  private have = new Map<string, Outfit>();
  private wanted: Role[] = [];
  private busy: Promise<void> | null = null;
  private lost = new Set<string>();
  constructor(
    private figures: Figures,
    private list: Manifest,
  ) {}

  get(r: Role) {
    return this.have.get(r.file);
  }
  /** Who is about in a year, the most common first: those whose clothes belong to it, and stand-ins for a kind of people nobody has been made for. */
  cast(year: number, winter: boolean): Member[] {
    const { crowd, people } = this.list,
      here = people.filter(
        (r) => !this.lost.has(r.file) && (!r.season || (r.season === "winter") === winter),
      );
    const all = KINDS.flatMap((kind) => {
      const of = here.filter((r) => r.kind === kind),
        own = of.filter((r) => year >= r.from && year < r.to),
        some = own.length
          ? own.map((role) => ({ role, n: between(role.share, year) }))
          : of
              .filter((r) => r.also?.some(([a, b]) => year >= a && year < b))
              .map((role) => ({ role, n: 1 }));
      const whole = some.reduce((s, m) => s + m.n, 0) || 1,
        part = between(
          Object.fromEntries(Object.entries(crowd).map(([y, c]) => [y, c[kind]])),
          year,
        );
      return some.map(({ role, n }) => ({ role, share: (part * n) / whole }));
    });
    return all.sort((a, b) => b.share - a.share).slice(0, this.figures.slots);
  }
  /** Fetch these if they are not here. Resolves when the last has come. */
  want(list: Role[]) {
    this.wanted = list;
    return (this.busy ??= this.fetch().finally(() => {
      this.busy = null;
    }));
  }

  private async fetch() {
    for (let r = this.next(); r; r = this.next()) {
      try {
        const d = await this.ask({
            url: new URL(place(MODELS + r.file), document.baseURI).href,
            pieces: r.pieces,
            size: this.figures.size,
          }),
          slot = this.slot(),
          w = d.body.clips.walk;
        await this.figures.put(slot, d);
        let pass = 0,
          least = Infinity;
        if (w)
          for (let f = 0; f < w.frames; f++) {
            const gap = Math.abs(w.foot[f * 8 + 2] - w.foot[f * 8 + 6]);
            if (gap < least) {
              least = gap;
              pass = f / (w.frames - 1);
            }
          }
        this.have.set(r.file, {
          role: r,
          slot,
          body: d.body,
          limbs: limbs(d.body),
          mean: d.mean,
          pass,
        });
      } catch (e) {
        console.error(`The figure ${r.file} did not load.`, e);
        this.lost.add(r.file);
      }
    }
  }
  private next() {
    return this.wanted.find((r) => !this.have.has(r.file) && !this.lost.has(r.file));
  }
  /** An empty slot, or that of an outfit nobody needs now. */
  private slot() {
    const used = new Map([...this.have].map(([f, o]) => [o.slot, f]));
    for (let s = 0; s < this.figures.slots; s++) if (!used.has(s)) return s;
    const [slot, file] = [...used].find(([, f]) => !this.wanted.some((r) => r.file === f))!;
    this.have.delete(file);
    return slot;
  }
  private ask(o: Order) {
    return new Promise<Dressed>((done, fail) => {
      this.worker.onmessage = ({ data }: MessageEvent<Dressed | string>) =>
        typeof data === "string" ? fail(new Error(data)) : done(data);
      this.worker.onerror = (e) => fail(new Error(e.message));
      this.worker.postMessage(o);
    });
  }
}
