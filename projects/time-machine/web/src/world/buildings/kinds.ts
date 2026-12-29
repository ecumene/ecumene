import type { Building, Part } from "../../data/types";
import type { Rng, V2 } from "./mesher";

/** Low, usual and high value. */
export type Range = readonly [number, number, number];
export type KindName =
  | "gabledShop"
  | "gabledHouse"
  | "gabledTall"
  | "mansardSmall"
  | "mansardLarge"
  | "flatShop"
  | "flatHouse"
  | "flatTwo"
  | "stone"
  | "brick"
  | "flatMasonry"
  | "yard"
  | "warehouse"
  | "wharf"
  | "ext";

/**
 * The kinds of building on the sheet and their sizes in metres. Most were measured on photographs tied to the plans, some on the laser survey, a few are guesses:
 * data/reference/house-types.json says which, with the sources. Every house draws its own value near the usual one, from its place, so it keeps its size as the years pass.
 */
export interface Kind {
  /** Height of the floor above the highest ground along the front. */
  step: Range;
  /** Floor to floor from the ground up; the last runs up to the eaves or the foot of a mansard. A building with more storeys repeats the one before the last. */
  storeys: Range[];
  pitch: Range;
  /** Opening of the upper windows (width, height), their sill above the floor and the least distance from the head to the eaves, boards included. */
  upper: readonly [Range, Range];
  sill: Range;
  below: number;
  /** Ground floor windows of a house, where they differ. */
  ground?: readonly [Range, Range];
  groundSill?: Range;
}

export const KINDS: Record<KindName, Kind> = {
  gabledShop: {
    step: [0.05, 0.1, 0.15],
    storeys: [
      [2.3, 2.4, 2.65],
      [1.9, 2.1, 2.35],
    ],
    pitch: [38, 42, 46],
    upper: [
      [0.61, 0.66, 0.72],
      [0.94, 1.05, 1.3],
    ],
    sill: [0.45, 0.52, 0.6],
    below: 0.4,
  },
  gabledHouse: {
    step: [0.06, 0.16, 0.6],
    storeys: [
      [2.05, 2.15, 2.4],
      [1.85, 2.0, 2.25],
    ],
    pitch: [38, 42, 46],
    upper: [
      [0.55, 0.62, 0.7],
      [1.05, 1.13, 1.25],
    ],
    sill: [0.4, 0.5, 0.6],
    below: 0.25,
    ground: [
      [0.55, 0.6, 0.67],
      [1.05, 1.1, 1.16],
    ],
    groundSill: [0.45, 0.65, 0.9],
  },
  gabledTall: {
    step: [0.05, 0.16, 0.6],
    storeys: [
      [2.3, 2.4, 2.65],
      [2.1, 2.2, 2.4],
      [1.9, 2.1, 2.3],
    ],
    pitch: [38, 42, 46],
    upper: [
      [0.58, 0.64, 0.72],
      [1.0, 1.12, 1.3],
    ],
    sill: [0.45, 0.52, 0.6],
    below: 0.35,
  },
  mansardSmall: {
    step: [0.1, 0.3, 0.7],
    storeys: [[2.5, 2.7, 2.9]],
    pitch: [63, 68, 72],
    upper: [
      [0.63, 0.74, 0.81],
      [1.35, 1.4, 1.5],
    ],
    sill: [0.45, 0.5, 0.6],
    below: 0.3,
    ground: [
      [0.65, 0.74, 0.8],
      [1.35, 1.48, 1.55],
    ],
    groundSill: [0.45, 0.5, 0.6],
  },
  mansardLarge: {
    step: [0.05, 0.15, 0.3],
    storeys: [
      [2.4, 2.65, 2.9],
      [2.3, 2.45, 2.6],
    ],
    pitch: [63, 68, 72],
    upper: [
      [0.63, 0.74, 0.81],
      [1.35, 1.4, 1.5],
    ],
    sill: [0.45, 0.55, 0.65],
    below: 0.3,
    ground: [
      [0.7, 0.74, 0.8],
      [1.4, 1.48, 1.55],
    ],
    groundSill: [0.45, 0.5, 0.6],
  },
  flatShop: {
    step: [0.05, 0.1, 0.2],
    storeys: [
      [2.9, 3.1, 3.3],
      [2.2, 2.75, 3.0],
      [2.2, 2.6, 2.9],
    ],
    pitch: [1.4, 2, 2.4],
    upper: [
      [0.75, 0.8, 0.95],
      [1.35, 1.6, 1.75],
    ],
    sill: [0.5, 0.6, 0.7],
    below: 0.5,
  },
  flatHouse: {
    step: [0.1, 0.3, 0.8],
    storeys: [
      [2.3, 2.45, 2.7],
      [2.25, 2.4, 2.6],
      [2.2, 2.5, 2.7],
    ],
    pitch: [1.4, 2, 2.4],
    upper: [
      [0.62, 0.72, 0.85],
      [1.2, 1.38, 1.6],
    ],
    sill: [0.5, 0.6, 0.7],
    below: 0.42,
    ground: [
      [0.65, 0.74, 0.8],
      [1.25, 1.45, 1.55],
    ],
    groundSill: [0.5, 0.6, 0.7],
  },
  flatTwo: {
    step: [0.08, 0.25, 0.7],
    storeys: [
      [2.2, 2.4, 2.6],
      [2.2, 2.5, 2.7],
    ],
    pitch: [1.4, 2, 2.4],
    upper: [
      [0.62, 0.72, 0.85],
      [1.15, 1.35, 1.5],
    ],
    sill: [0.5, 0.6, 0.7],
    below: 0.42,
    ground: [
      [0.65, 0.74, 0.85],
      [1.2, 1.4, 1.55],
    ],
    groundSill: [0.5, 0.6, 0.7],
  },
  stone: {
    step: [0.05, 0.1, 0.2],
    storeys: [
      [3.7, 4.0, 4.3],
      [3.0, 3.4, 3.6],
      [2.9, 3.4, 3.6],
    ],
    pitch: [24, 32, 40],
    upper: [
      [0.95, 1.05, 1.14],
      [1.5, 2.1, 2.4],
    ],
    sill: [0.55, 0.65, 0.75],
    below: 0.35,
  },
  brick: {
    step: [0.05, 0.1, 0.2],
    storeys: [
      [3.4, 3.6, 4.2],
      [2.9, 3.1, 3.5],
      [2.6, 2.8, 3.3],
    ],
    pitch: [23, 32, 40],
    upper: [
      [0.95, 1.02, 1.1],
      [1.75, 1.95, 2.1],
    ],
    sill: [0.5, 0.58, 0.7],
    below: 0.3,
  },
  flatMasonry: {
    step: [0.05, 0.1, 0.2],
    storeys: [
      [3.6, 3.9, 4.2],
      [2.9, 3.1, 3.4],
      [2.9, 3.1, 3.4],
    ],
    pitch: [1.4, 2, 2.4],
    upper: [
      [0.95, 1.1, 1.6],
      [1.6, 1.85, 2.1],
    ],
    sill: [0.6, 0.75, 0.9],
    below: 0.45,
  },
  yard: {
    step: [0, 0.05, 0.15],
    storeys: [
      [2.05, 2.35, 2.7],
      [1.9, 2.2, 2.4],
    ],
    pitch: [20, 32, 45],
    upper: [
      [0.45, 0.55, 0.65],
      [0.45, 0.6, 0.75],
    ],
    sill: [0.9, 1.05, 1.2],
    below: 0.2,
  },
  warehouse: {
    step: [0, 0.12, 0.4],
    storeys: [
      [2.8, 3.1, 3.5],
      [2.7, 3.0, 3.4],
    ],
    pitch: [25, 30, 34],
    upper: [
      [0.77, 0.9, 1.1],
      [1.3, 1.5, 1.65],
    ],
    sill: [0.7, 0.85, 1.0],
    below: 0.25,
  },
  wharf: {
    step: [0.05, 0.15, 0.4],
    storeys: [[2.9, 3.45, 4.2]],
    pitch: [10, 15, 22],
    upper: [
      [0.6, 0.8, 1.0],
      [0.7, 0.9, 1.1],
    ],
    sill: [1.0, 1.2, 1.4],
    below: 0.3,
  },
  ext: {
    step: [0.05, 0.12, 0.2],
    storeys: [
      [2.0, 2.2, 2.45],
      [2.0, 2.15, 2.4],
    ],
    pitch: [8, 14, 25],
    upper: [
      [0.5, 0.58, 0.68],
      [0.7, 0.85, 1.05],
    ],
    sill: [0.6, 0.75, 0.9],
    below: 0.2,
  },
};

/** A value between the ends, most often near the usual one. */
export function near(r: Rng, [a, m, b]: Range): number {
  const u = r(),
    f = b > a ? (m - a) / (b - a) : 0;
  return b <= a
    ? m
    : u < f
      ? a + Math.sqrt(u * (b - a) * (m - a))
      : b - Math.sqrt((1 - u) * (b - a) * (b - m));
}

const MASONRY = ["brick", "stone", "concrete", "brickveneer", "brickfront", "stucco"];
export const masonry = (p: Part) => MASONRY.includes(p.walls);
export const outhouse = (p: Part) =>
  p.kind === "out" || p.walls === "shed" || p.use === "shed" || p.use === "stable";
export const composition = (p: Part) => p.cover === "tar" || p.cover === "felt";
const shopLike = (p: Part) => p.use === "S" || p.use === "S+D";
export const half = (p: Part) => p.storeys % 1 >= 0.4;

/**
 * Which kind a part is, from what the plans print: storeys, walls, roof mark and use. "2½" is two full storeys under a steep gable whatever the roof is covered with;
 * a whole number with P is a flat roof; a mansard symbol counts the storey in the roof. `coin` settles the wooden two-storey houses whose roof no plan describes.
 */
export function kindOf(b: Building, p: Part, coin: number): KindName {
  if (p.kind === "ext") return "ext";
  if (p.use === "stable" || p.kind === "out") return "yard";
  const works = p.use === "warehouse" || p.use === "factory";
  if (
    p.storeys <= 1 &&
    (works || p.use === "shed" || p.use === "other") &&
    (p.walls === "shed" || p.walls === "ironclad")
  )
    return "wharf";
  if (works) return "warehouse";
  if (outhouse(p)) return "yard";
  if (p.walls === "ironclad") return "warehouse";
  if (p.mansard) return p.storeys <= 2 ? "mansardSmall" : "mansardLarge";
  if (masonry(p))
    return composition(p) || p.walls === "concrete"
      ? "flatMasonry"
      : p.walls === "stone"
        ? "stone"
        : "brick";
  if (p.storeys >= 2.9)
    return half(p) || (b.born[1] < 1893 && !composition(p)) || (!composition(p) && !p.unmarked)
      ? "gabledTall"
      : shopLike(p) || p.use === "public" || p.use === "church" || p.use === "other"
        ? "flatShop"
        : "flatHouse";
  if (half(p)) return shopLike(p) ? "gabledShop" : "gabledHouse";
  if (p.storeys <= 1 || composition(p) || (p.unmarked && b.born[1] >= 1893 && coin < 0.5))
    return "flatTwo";
  return shopLike(p) ? "gabledShop" : "gabledHouse";
}

/** Full storeys below the roof. The number printed beside a mansard symbol counts the storey inside it. */
export const fullStoreys = (p: Part, mansard: boolean) =>
  Math.max(1, mansard ? Math.ceil(p.storeys - 0.1) - 1 : Math.floor(p.storeys + 0.1));

/** Outline of a mansard from the eave to the flat, as fractions of its run and its rise: flared at the foot, steeper as it goes up. Drawn by eye from the photographs. */
export const FLARE: V2[] = [
  [0, 0],
  [0.25, 0.1],
  [0.45, 0.25],
  [0.65, 0.47],
  [0.85, 0.77],
  [1, 1],
];

/** Middles of the windows of one floor of a house, as fractions of its front. */
export function middles(n: number, r: Rng, regular: boolean): number[] {
  const at =
    n === 1
      ? [0.5]
      : regular
        ? Array.from({ length: n }, (_, i) => (i + 0.5) / n)
        : n === 2
          ? [0.3, 0.74]
          : n === 3
            ? [0.2, 0.51, 0.835]
            : n === 4
              ? [0.17, 0.37, 0.67, 0.815]
              : Array.from({ length: n }, (_, i) => (i + 0.5) / n);
  const turn = !regular && r() < 0.5,
    k = regular ? 0 : Math.min(0.05, 0.16 / n);
  return at.map((v) => (turn ? 1 - v : v) + (r() - 0.5) * 2 * k).sort((a, b) => a - b);
}

/** How many windows an upper floor has across a front of this width. */
export function windowsAcross(kind: KindName, shop: boolean, w: number): number {
  if (kind === "warehouse") return Math.max(1, Math.round(w / 3.9));
  if (kind === "wharf" || kind === "yard") return Math.max(1, Math.round(w / 5));
  if (kind === "stone" || kind === "brick" || kind === "flatMasonry")
    return w < 3.6 ? 1 : w < 7 ? 2 : w < 10 ? 3 : w < 13 ? 4 : Math.round(w / 2.9);
  if (shop) return w < 2.6 ? 1 : w < 5 ? 2 : w < 8 ? 3 : w < 11 ? 4 : Math.round(w / 2.5);
  return w < 2.9 ? 1 : w < 6.6 ? 2 : w < 9 ? 3 : Math.round(w / 2.7);
}

/** Letters of front.ts for the ground floor of a house without a shop. Neighbours in a row mirror each other, so their doors stand side by side. */
export function houseFront(r: Rng, w: number, unit: number, units: number): string {
  const of = (...a: string[]) => a[Math.floor(r() * a.length)];
  if (units > 1) {
    const left = unit % 2 === 1;
    return w < 2.9 ? (left ? "DW" : "WD") : w < 5 ? (left ? "DW" : "WD") : left ? "DWW" : "WWD";
  }
  if (w < 2.3) return "D";
  if (w < 4.5) return of("DW", "WD");
  if (w < 6.6) return of("WD", "DW", "WDW", "WWD");
  return w < 9 ? of("WDW", "WWD", "DWW") : of("WWDW", "WDWW", "WDWWDW");
}
