import { addressIn } from "../../data/load";
import type { Building, Look, Part, RoofShape } from "../../data/types";
import { likely, type Make } from "./front";
import {
  composition,
  fullStoreys,
  half,
  kindOf,
  KINDS,
  masonry,
  near,
  outhouse,
  type KindName,
} from "./kinds";
import { pick, rng, type Skin } from "./mesher";
import type { Head, Sash } from "./openings";
import { paint } from "./paint";

/** Everything the generator needs to know about a building, with nothing left open. Heights in metres. */
export interface Style {
  kind: KindName;
  /** A wooden house under a steep gable: narrow eaves, plain boards, squat windows, as in photographs 2714 and 2717. */
  old: boolean;
  masonry: boolean;
  /** Fronts on a lane were plainer and worse kept than fronts on a street. */
  lane: boolean;
  roof: RoofShape;
  pitch: number;
  /** Height of a mansard from its foot to the flat. */
  rise: number;
  heights: number[];
  siding: Skin;
  /** Covering of the side and back walls. */
  sides: Skin;
  cover: Skin;
  sash: Sash;
  rearSash: Sash;
  head: Head;
  /** Front windows of the upper floors and of the ground floor (width, height), and their sills above the floor. */
  win: [number, number];
  sill: number;
  ground: [number, number];
  groundSill: number;
  /** Least distance from the head of a top window to the eaves. */
  below: number;
  casing: number;
  bays: number;
  /** -1: as many as the front has room for. */
  dormers: number;
  dormer: "gable" | "hip" | "shed" | "bay" | "arched" | "wide";
  chimneys: number;
  stacks?: Look["stacks"];
  /** Chimneys of rough stone, as in Finn's Lane (photograph 10279). */
  rough: boolean;
  cornice: "plain" | "bracketed" | "dentil" | "none";
  /** Bay windows hung on the front: one storey high, or up to the eaves. */
  bay: "none" | "single" | "double";
  shop: boolean;
  step: number;
  colours: Record<"wall" | "trim" | "door" | "roof" | "sash" | "shop" | "accent", string>;
  /** How much paint is left on the boards, and how much of the roof's colour shows over its own. */
  coat: number;
  felt: number;
}

const SIDING: Partial<Record<Part["walls"], Skin>> = {
  shed: "clapWorn",
  brick: "brick",
  stone: "stone",
  concrete: "concrete",
  brickveneer: "brick",
  brickfront: "brick",
  ironclad: "ironclad",
  stucco: "render",
  asbestos: "asbestos",
  vinyl: "vinyl",
};
const LOOKS: Partial<Record<NonNullable<Look["siding"]>, Skin>> = {
  shingle: "shingleWall",
  board: "board",
  vinyl: "vinyl",
  asbestos: "asbestos",
  render: "render",
  clapboard: "clapWorn",
  brick: "brick",
};
export const COVER: Record<Part["cover"], Skin> = {
  shingle: "shingle",
  board: "roofBoard",
  slate: "slate",
  tar: "tar",
  felt: "tar",
  metal: "metal",
  asphalt: "asphaltShingle",
};

/** House numbers a front carries, from "57 and 59" or "47 to 53". Such rows had a door, a shopfront and paint of their own for each number (photograph 2714). */
export function units(b: Building, p: Part, width: number, year = b.from): number {
  if (b.look?.units) return b.look.units.length;
  if (
    p.kind !== "main" ||
    p.use === "warehouse" ||
    p.use === "factory" ||
    p.use === "public" ||
    p.use === "church" ||
    outhouse(p)
  )
    return 1;
  const a = Array.isArray(b.address) ? b.address[0][1] : b.address,
    m = a?.match(/^(\d+)\w? (and|to) (\d+)/);
  void year;
  if (!m)
    return b.shown.every((y) => y < 1880) && p.walls === "wood" && width > 11
      ? Math.round(width / 6.4)
      : 1; // the town plans of 1846 and 1856 draw a row of houses as one outline
  const lo = Number(m[1]),
    hi = Number(m[3]),
    n = m[2] === "and" ? 2 : Math.floor((hi - lo) / 2) + 1;
  return Math.max(1, Math.min(n, Math.floor(width / 3.3)));
}

/** Shopfronts a unit has had: [from, to, make, code]. The change from small panes to plate glass and then to plain modern fronts is general; its year at one house is a guess unless a photograph gives it. */
export function fronts(
  b: Building,
  unit: number,
  width: number,
  house: boolean,
): [number, number, Make, string][] {
  const r = rng(b.place + "front" + unit),
    look = b.look?.units?.[unit] ?? (unit === 0 || !b.look?.units ? b.look : undefined),
    built = b.since ?? b.from;
  const known = look?.fronts,
    plate = 1888 + r() * 20,
    modern = 1930 + r() * 22;
  let list: [number, Make, string][] = known
    ? known.map(([y, m, c]) => [y, m, c])
    : [
        [0, "old", likely(r, width, house, "old")],
        [Math.round(plate), "plate", likely(r, width, house, "plate")],
        [Math.round(modern), "modern", likely(r, width, house, "modern")],
      ];
  // A shop first built or fitted out in this record starts in the manner of its day.
  const start = b.change?.includes("shop") ? b.from : built;
  if (!known)
    list = list.filter(
      ([, m], i) =>
        i === list.length - 1 ||
        !((m === "old" && start >= 1885) || (m === "plate" && start >= 1928)),
    );
  const out = list
    .map(([y, m, c], i): [number, number, Make, string] => [
      i === 0 ? b.from : Math.max(b.from, y),
      i + 1 < list.length ? Math.min(b.to, list[i + 1][0]) : b.to,
      m,
      c,
    ])
    .filter(([f, t]) => t > f);
  return out.length ? out : [[b.from, b.to, "plate", likely(r, width, house, "plate")]];
}

const STREET = /new gower|water|duckworth|george|queen|adelaide|holdsworth|bishop/i;

export function resolve(b: Building, p: Part, whole: Look = {}, year = b.from, unit = 0): Style {
  const look = { ...whole, ...whole.units?.[unit] },
    tag = unit ? `/${unit}` : "",
    built = b.since ?? b.from,
    r = rng(b.place + p.kind),
    kind = kindOf(b, p, r()),
    K = KINDS[kind],
    heavy = masonry(p),
    shed = outhouse(p);
  const steep = kind === "gabledShop" || kind === "gabledHouse" || kind === "gabledTall",
    lane = !STREET.test(addressIn(b, year) ?? ""),
    shop = look.shopfront ?? (p.kind === "main" && (p.use === "S" || p.use === "S+D")),
    works = p.use === "warehouse" || p.use === "factory";
  const u = Array.from({ length: 12 }, r),
    flat = kind.startsWith("flat") || (works && composition(p) && !half(p));
  const roof: RoofShape =
      look.roof ??
      (p.mansard
        ? "mansard"
        : p.kind === "ext"
          ? "lean"
          : flat
            ? "flat"
            : kind === "yard"
              ? composition(p) || u[0] < 0.5
                ? "lean"
                : "gable"
              : kind === "wharf" && composition(p)
                ? "lean"
                : "gable"),
    mansard = roof === "mansard",
    M = mansard ? KINDS.mansardSmall : K;
  const tall = rng(b.place + p.kind + "h"),
    heights =
      look.storeyHeights ??
      Array.from({ length: fullStoreys(p, mansard) }, (_, i) =>
        near(tall, K.storeys[Math.min(i, K.storeys.length - 1)]),
      );
  const at = rng(b.place + "win" + tag),
    win: [number, number] = look.win ?? [near(at, K.upper[0]), near(at, K.upper[1])],
    ground: [number, number] = K.ground ? [near(at, K.ground[0]), near(at, K.ground[1])] : win,
    sill = near(at, K.sill),
    groundSill = K.groundSill ? near(at, K.groundSill) : Math.max(sill, 0.6);
  const sash =
    (look.windows as Sash) ??
    (heavy && built < 1925
      ? "6/6"
      : built < 1890 && (b.from < 1915 || at() < 0.4)
        ? "6/6"
        : b.from >= 1925
          ? pick(at, [
              ["2/2", 4],
              ["1/1", 3],
              ["6/6", 1],
            ])
          : pick(at, [
              ["2/2", 5],
              ["6/6", 2],
              ["1/1", 1],
            ]));
  const c = paint(b.place + tag, year, built, lane || shed, heavy),
    rendered = heavy && u[1] < (p.walls === "stone" ? 0.6 : 0.2),
    siding: Skin =
      LOOKS[look.siding!] ??
      (rendered
        ? "render"
        : (SIDING[p.walls] ?? (u[2] < (lane ? 0.15 : 0.4) ? "clapboard" : "clapWorn")));
  const plain = lane || steep || shed || works,
    trim = look.trim ?? (shed || works ? c.wall : c.trim);
  return {
    kind,
    old: steep && !heavy,
    masonry: heavy,
    lane,
    roof,
    heights,
    win,
    sill,
    ground,
    groundSill,
    sash,
    siding,
    shop,
    pitch:
      look.pitch ??
      (roof === "flat"
        ? near(rng(b.place + "fall"), [1.4, 2, 2.4])
        : near(
            rng(b.place + p.kind + "pitch"),
            roof === "gable" && M.pitch[2] < 5 ? [36, 40, 44] : M.pitch,
          )),
    rise: 2.05 + u[3] * 0.5,
    sides:
      p.walls === "brickfront" || p.walls === "brickveneer"
        ? "clapWorn"
        : heavy && siding === "render" && p.walls === "stone"
          ? "stone"
          : heavy && siding === "render"
            ? (SIDING[p.walls] ?? "render")
            : siding,
    cover: COVER[p.cover] ?? "shingle",
    rearSash: sash === "1/1" ? "2/2" : sash,
    head: heavy
      ? "none"
      : plain
        ? "plain"
        : pick(at, [
            ["plain", 3],
            ["cap", 3],
            ["cornice", 2],
          ]),
    below: K.below,
    casing: heavy ? 0.05 : lane || shed ? 0.1 : 0.14,
    bays: look.bays ?? 0,
    dormers:
      look.dormers ??
      (mansard
        ? -1
        : steep && half(p) && p.kind === "main"
          ? pick(rng(b.place + "dormer"), [
              [0, 3],
              [1, 1.2],
              [2, 1.8],
            ])
          : 0),
    dormer:
      look.dormer ??
      (mansard
        ? pick(rng(b.place + "hood"), [
            ["arched", 3],
            ["gable", 2],
          ])
        : "gable"),
    chimneys:
      look.chimneys ??
      (shed || kind === "wharf"
        ? 0
        : p.kind === "ext"
          ? u[4] < 0.2
            ? 1
            : 0
          : works
            ? u[4] < 0.4
              ? 1
              : 0
            : -1),
    stacks: look.stacks,
    rough: !heavy && lane && built < 1892 && u[5] < 0.3,
    cornice:
      look.cornice ??
      (shed || works || p.kind !== "main"
        ? "none"
        : plain
          ? "plain"
          : pick(rng(b.place + "cornice"), [
              ["bracketed", 4],
              ["dentil", 1],
              ["plain", 3],
            ])),
    // Bays came in with the houses built after the fire of 1892. Which houses had one is a guess, except where a photograph shows it.
    bay:
      look.bayWindow ??
      (p.kind === "main" &&
      !heavy &&
      !lane &&
      !works &&
      p.use !== "public" &&
      p.use !== "church" &&
      !shop &&
      /^(mansard|flatHouse|flatTwo|flatShop)/.test(kind) &&
      built >= 1888 &&
      built < 1930
        ? pick(rng(b.place + "bay"), [
            ["none", 5],
            ["double", 4],
            ["single", 1.5],
          ])
        : "none"),
    step: look.step ?? near(rng(b.place + p.kind + "step"), K.step),
    colours: {
      wall: look.wall ?? c.wall,
      trim,
      door: look.doorColour ?? (shed || works ? c.wall : c.door),
      roof: look.roofColour ?? c.roof[0],
      sash: look.sash ?? c.sash,
      shop: look.shopColour ?? (look.trim && year < 1892 ? look.trim : c.shop),
      accent: look.glass ?? "#c9a24a",
    },
    coat: look.wall ? 0.97 : heavy && siding !== "render" ? c.over : c.coat,
    felt: look.roofColour ? 0.85 : c.roof[1],
  };
}
