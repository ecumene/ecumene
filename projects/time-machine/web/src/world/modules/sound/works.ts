import * as THREE from "three";

import { get } from "../../../store";
import { rng } from "../../buildings/mesher";
import type { Ctx, Mover } from "../../layer";
import type { Heard, Kind } from "./near";

/**
 * Where the noise of work came from. The plans of 1914 and 1925 mark each of these, or the directories put a man of the trade there:
 *  forges: 2-4 Holdsworth Street (directories 1864-65 p. 68, 1885-86 p. 62, 1924 p. 38), 22-24 George Street (1864-65 p. 171, 1890 p. 281, 1936 p. 69),
 *    24 Adelaide Street ("Carriage Shop; Dwg over; Forge", plan of 1925), 6 George Street (carriage shop on both plans, blacksmith 1928 and 1932)
 *  coopers: marked "Cooper" on the plan of 1914 behind 24 Adelaide Street, off James Street and Moore Street and over the fish stores; Hampton's, 6 Holdsworth Street (1915 p. 37, 1919 p. 91)
 *  marble cutters: 361 Duckworth Street (1904 to 1936) and 326-328 Water Street (plan of 1914)
 * That the merchants' stores had coopers in the same places before the plans is a guess; the directory of 1864-65 lists about three hundred in the town.
 */
const TRADES: [tool: string, from: number, to: number, x: number, y: number][] = [
  ["anvil", 1860, 1934, 85, -72],
  ["anvil", 1860, 1940, 77, -8],
  ["anvil", 1916, 1936, 11, 10],
  ["anvil", 1910, 1935, 113, 49],
  ["cask", 1905, 1936, 26, 43],
  ["cask", 1905, 1936, 16, 117],
  ["cask", 1905, 1920, 2, 143],
  ["cask", 1912, 1924, 82, -70],
  ["cask", 1850, 1930, 130, -196],
  ["cask", 1850, 1930, 152, -119],
  ["cask", 1850, 1930, 210, -12],
  ["cask", 1850, 1930, 221, -9],
  ["chisel", 1900, 1938, 108, 62],
  ["chisel", 1905, 1924, 123, -14],
];
/**
 * Lanes full of families until they were cleared. That children played there needs no source; just where they stood is a guess, and so are the places of the dogs, with which the streets were "beset at all
 * hours of the night and day" (Mullaly, A Trip to Newfoundland, 1855, p. 41) and of which the Evening Telegram still complained in 1926. On winter nights nobody heard "the bark of a dog, or the whine of a
 * restless child" (McCrea, Lost Amid the Fogs, 1869, p. 279).
 */
const LANES: [Kind, number, number][] = [
  ["child", -26, -30],
  ["child", -15, -50],
  ["child", -59, -60],
  ["child", 78, 99],
  ["child", 16, 66],
  ["child", 22, 154],
  ["dog", -45, -46],
  ["dog", 112, -190],
  ["dog", 60, 128],
  ["dog", 146, -66],
];
const CLEARED = 1962,
  HORSES = 1942;
/**
 * A motor boat goes to and fro across the harbour. "The Ferry Service by Motor Boat across the Harbor of St. John's" was running again in September 1913 (Newfoundland Quarterly, autumn 1913, p. 25), the directory of
 * 1908-09 has a man who built such boats, and most in Newfoundland kept to their engines of one cylinder "up until the early 60s" (Max Clarke, Memorial University folklore collections). Where it crossed, and how
 * often, is a guess. In winter it lies up.
 */
const FERRY = {
  from: 1908,
  to: 1962,
  shores: [new THREE.Vector3(370, 1, -40), new THREE.Vector3(700, 1, 170)],
  cross: 150,
  wait: 190,
};
/** They cannot be seen, so they fall quiet as the viewer comes near: metres at which they are silent, and from which they are heard in full. */
const SHY = 8,
  BOLD = 22;
/** The yards let hens and goats walk about without a sound of their own. They are known here by the width of the disc each is given to stand on. */
const KEPT: Record<number, "hens" | "goat"> = { 0.17: "hens", 0.4: "goat" };
/**
 * Each bird has its own chimney. "The song of the robin has been heard this week", wrote the Evening Telegram on 5 April 1930 (p. 7); it sings early and late while there is no snow. The sparrows and the pigeons are those
 * the air layer shows in the street, and the year sparrows came is its guess. Which houses they chose is chance.
 */
const SPARROWS = 1885;
const perched = (chance: number): Kind | null =>
  chance < 0.04 ? "robin" : chance < 0.14 ? "sparrow" : chance < 0.2 ? "pigeon" : null;

/** Sounds that no other layer has: hammers, children, dogs, stabled horses, what is kept in the yards, birds, and a boat on the harbour. */
export class Works {
  private fixed: { s: Heard; from: number; to: number }[];
  private gulls: Heard[];
  private kept = new WeakMap<Mover, Heard>();
  private birds: Heard[] = [];
  private built = 0;
  private boat: Heard = { kind: "boat", at: new THREE.Vector3(), level: 0 };
  private wheel = [
    { x: 205, y: -70, r: 55, up: 24, w: 0.11 },
    { x: 70, y: 0, r: 95, up: 36, w: -0.06 },
    { x: 245, y: 60, r: 40, up: 13, w: 0.09 },
    { x: 170, y: -170, r: 60, up: 30, w: -0.08 },
  ];

  constructor(private ctx: Ctx) {
    const at = (x: number, y: number, up: number) =>
      new THREE.Vector3(x, ctx.ground(x, y) + up, -y);
    this.fixed = [
      ...TRADES.map(([tool, from, to, x, y]) => ({
        s: { kind: "hammer" as const, tool, at: at(x, y, 1.2), level: 1 },
        from,
        to,
      })),
      ...LANES.map(([kind, x, y]) => ({
        s: { kind, at: at(x, y, 1), level: 0.9 },
        from: 1850,
        to: CLEARED,
      })),
      ...ctx.world.buildings.flatMap((b) =>
        b.parts
          .filter((p) => p.use === "stable")
          .map((p) => {
            const n = p.poly.length;
            return {
              s: {
                kind: "stable" as const,
                at: at(
                  p.poly.reduce((s, q) => s + q[0], 0) / n,
                  p.poly.reduce((s, q) => s + q[1], 0) / n,
                  1.4,
                ),
                level: 0.8,
              },
              from: b.from,
              to: Math.min(b.to, HORSES),
            };
          }),
      ),
    ];
    this.gulls = this.wheel.map(() => ({ kind: "gulls", at: new THREE.Vector3(), level: 0.9 }));
  }

  /** What is sounding now. `others` are the kinds that other layers already see to. */
  *now(others: Set<string>, t: number): Generator<Heard> {
    const { year, weather, winter } = get(),
      wet = weather === "rain",
      dusk = weather === "evening",
      shut = dusk && winter,
      eye = this.ctx.engine.camera.position;
    for (const { s, from, to } of this.fixed) {
      if (year < from || year >= to || (others.has(s.kind) && s.kind !== "hammer")) continue;
      if (s.kind === "child" || s.kind === "dog")
        s.level = 0.9 * THREE.MathUtils.clamp((s.at.distanceTo(eye) - SHY) / (BOLD - SHY), 0, 1);
      if (
        s.kind === "hammer"
          ? !dusk || winter
          : s.kind === "child"
            ? !wet && !shut && weather !== "morning"
            : s.kind !== "dog" || !shut
      )
        yield s;
    }
    for (const m of this.ctx.movers.all) {
      const kind = m.kind === "animal" ? KEPT[m.r] : undefined;
      if (!kind || dusk || others.has(kind)) continue;
      let s = this.kept.get(m);
      if (!s) this.kept.set(m, (s = { kind, at: new THREE.Vector3(), level: 1 }));
      s.at.set(m.x, this.ctx.ground(m.x, m.y) + 0.4, -m.y);
      yield s;
    }
    for (const s of this.roofs(year))
      if (
        s.kind === "robin"
          ? !winter && (dusk || weather === "morning")
          : !wet && !dusk && (s.kind === "pigeon" || year >= SPARROWS)
      )
        yield s;
    if (year >= FERRY.from && year < FERRY.to && !winter) yield this.ferry(t);
    this.wheel.forEach((g, i) => {
      const a = g.w * t + i * 2;
      this.gulls[i].at.set(
        g.x + g.r * Math.cos(a) + 12 * Math.sin(0.31 * a),
        g.up + 5 * Math.sin(0.23 * t + i),
        -(g.y + g.r * Math.sin(a)),
      );
    });
    // Gulls close by are for the layer that shows them; those too far off to be missed cry all the same.
    for (const s of wet || weather === "fog" ? this.gulls.slice(0, 2) : this.gulls)
      if (!others.has("gulls") || s.at.distanceTo(eye) > 70) yield s;
  }

  /** Where the boat is, its engine still while it waits at either side. */
  private ferry(t: number) {
    const { shores, cross, wait } = FERRY,
      trip = Math.floor(t / (cross + wait)) % 2,
      s = t % (cross + wait);
    this.boat.at.lerpVectors(shores[trip], shores[1 - trip], Math.min(1, s / cross));
    this.boat.level = THREE.MathUtils.clamp(Math.min(s, cross - s) / 3, 0, 1);
    return this.boat;
  }

  private roofs(year: number) {
    if (year !== this.built) {
      this.built = year;
      this.birds = this.ctx.built().flatMap(({ b, smoke }) => {
        const r = rng(`${b.id}bird`),
          kind = perched(r()),
          p = smoke[Math.floor(r() * smoke.length)];
        return kind && p ? [{ kind, at: new THREE.Vector3(...p), level: 0.9 }] : [];
      });
    }
    return this.birds;
  }
}
