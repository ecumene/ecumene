import { fading, holders, listings, people, rooms, stays, TODAY, type Listing } from "./known";
import { addressIn } from "./load";
import { keepers, type Shop, type Shops } from "./shops";
import { alike, bare, isFirm, OPEN, ordinary, same, tidy } from "./spell";
import type { Building, Place, Use, World } from "./types";

/** What a property is called, and how that is known: by the shop there, by a name of its own, by its sign in a photograph, by the map of today, by who lived there, or not at all, when it can only be described. */
export interface Named {
  name: string;
  trade?: string;
  how: "shop" | "own" | "sign" | "map" | "home" | "plain";
  /** Those the name speaks of, each in full. */ who?: string[];
  /** The row of the data with the shop, which can end or begin a few years away. */ row?: Shop;
  /** The last year in which the records have the name, when that is over. */ last?: number;
  /** The name is made up, because the real one is left out. */ made?: boolean;
}

const WAY = /\b(Street|Hill|Road|Lane|Cove|Drive|Square|Place|Row|Court)\b/;
/** Take a name printed with the address apart from it: "Cabot Place, 100 New Gower Street", or a use read off a plan: "Tailor on Gower Street". */
export function parted(
  raw: string | undefined,
  around = false,
): { name?: string; address?: string } {
  const s = raw?.replace(/(\d)1\/2\b/g, "$1½").replace(/^(\d+)-(\d+) /, "$1 to $2 ");
  if (!s) return {};
  const use = around && s.match(/^(.+) (on|behind) (.+)$/);
  if (use) return { name: use[1], address: use[2] === "on" ? use[3] : `Behind ${use[3]}` };
  const own = s.match(/^(\D[^,]*), (.*\b(?:Street|Hill|Road|Lane|Cove|Drive)\b.*)$/);
  if (own && !/\b(Street|Hill|Road|Lane|Cove|Drive)\b/.test(own[1]))
    return { name: own[1], address: own[2] };
  return WAY.test(s) || /^\d/.test(s) ? { address: s } : { name: s };
}
/** Remarks about walls and floors, which the plans print where a trade would stand: "Old, iron clad", "Offices 2nd". */
const REMARK =
  /\b(iron ?clad|roughcast|nogged|stor(e?y|i?es)|floors?|1st|2nd|3rd|4th|inch|concrete)\b|^old$/i;

const main = (b: Building) => b.parts.find((p) => p.kind === "main") ?? b.parts[0];
/** Name of the street nearest to a building. */
export function streetBy(world: World, b: Building, year: number) {
  const P = main(b).poly,
    x = P.reduce((s, p) => s + p[0], 0) / P.length,
    y = P.reduce((s, p) => s + p[1], 0) / P.length;
  let near = Infinity,
    name = "";
  for (const s of world.streets)
    if (year >= s.from && year < s.to)
      s.centre.forEach((a, i) => {
        const c = s.centre[i + 1];
        if (!c) return;
        const u = c[0] - a[0],
          v = c[1] - a[1],
          k = Math.max(0, Math.min(1, ((x - a[0]) * u + (y - a[1]) * v) / (u * u + v * v || 1))),
          d = Math.hypot(a[0] + u * k - x, a[1] + v * k - y) - s.half;
        if (d < near) {
          near = d;
          name = s.names?.find(([f, t]) => year >= f && year < t)?.[2] ?? s.name;
        }
      });
  return near < 120 ? name : "";
}

/** Where a building is in a year. One without a number is placed by its street. */
export function addressOf(world: World, b: Building, year: number, place?: Place | null): string {
  const a = parted(
    place?.addresses?.find(([f, t]) => year >= f && year <= t)?.[2] ?? addressIn(b, year),
    b.around,
  ).address;
  if (a && !/^\d+$/.test(a)) return a;
  const street = streetBy(world, b, year);
  return a ? `${a} ${street}` : street ? `No number, near ${street}` : "No number";
}

const COMMON =
  /^(later|first|called|building|house|store|street|offices?|rooms?|company|limited|city|hall|saint|johns|with|probably|works?|the|and)$/;
/** What people called a place, with the years for each name. Where the data gives none, they are the first and last year in which the records use a word of the name, or all years when none does. */
function called(place: Place | null | undefined, shops: Shops): [number, number, string][] {
  if (place?.names || !place?.name) return place?.names ?? [];
  const keys = (bare(place.name).match(/[a-z]{4,}/g) ?? []).filter((w) => !COMMON.test(w)),
    says = (...t: (string | undefined)[]) => {
      const s = bare(t.join(" ")).split(/[^a-z]+/);
      return keys.some((k) => s.includes(k));
    };
  const y = [
    ...(place.entries ?? [])
      .filter((e) => says(e.who, e.work, e.text))
      .flatMap((e) => [e.year, e.to ?? e.year]),
    ...(shops[place.id] ?? []).filter((s) => says(s[2], s[3])).flatMap((s) => [s[0], s[1]]),
  ];
  return [y.length ? [Math.min(...y), Math.max(...y), place.name] : [0, 9999, place.name]];
}

const surname = (who: string) =>
  who
    .replace(/ (Jr|Sr)\.$/, "")
    .split(" ")
    .at(-1)!;
/** Those at a place in a year, or in the nearest list within three years of it, and how many years away that is: none when they are listed before and after. The oldest directories do not say who was a householder. Real names of people are not carried over into the years with made-up ones, nor the other way round. */
function home(
  all: Listing[],
  year: number,
  dwelling: boolean,
): {
  name: string;
  trade?: string;
  off: number;
  who: string[];
  firm?: boolean;
  made?: boolean;
} | null {
  const here = holders(all).filter(
      (l) => l.role !== "staff" && (l.year < OPEN === year < OPEN || isFirm(l.who)),
    ),
    told = new Set(here.filter((l) => l.tenure).map((l) => l.year)),
    list = here.filter((l) => l.tenure || !told.has(l.year));
  const near = [...new Set(list.map((l) => l.year))]
      .filter((y) => Math.abs(y - year) <= 3)
      .sort((a, b) => Math.abs(a - year) - Math.abs(b - year))[0],
    away = Math.abs(near - year);
  // Those listed before and after, unless the nearest list says more.
  const kept = stays(list, year),
    both = kept.length ? kept : stays(here, year),
    top = Math.max(0, ...both.map((s) => s.share)),
    stay =
      top < (near === undefined ? 0.4 : fading(away))
        ? []
        : both.filter((s) => s.share > top * 0.8).map((s) => s.l);
  // In one list two equal surnames are two people; from one list to the next they are one.
  const now = (near === year || !stay.length ? list.filter((l) => l.year === near) : stay).filter(
      (l, i, a) =>
        a.findIndex((v) => (v.year === l.year ? v.who === l.who : same(v.who, l.who))) === i,
    ),
    names = now.map((l) => l.who),
    off = stay.length ? 0 : away,
    made = now.some((l) => l.made);
  if (!names.length) return null;
  // A hall or a house is no householder, but Leo Hall and Fred House were.
  const firm = now.find(
    (l) =>
      isFirm(l.who) && !(l.tenure && /^\S+( \S+)? (Hall|House|Home|Church|Bank|Inn)$/.test(l.who)),
  );
  if (firm) return { name: firm.who, off, who: names, firm: true };
  // Without a word on who lived there, a name in a house of shops can as well be that of a shop.
  if (!dwelling && !now.some((l) => l.tenure))
    return {
      name: people(names),
      trade: now.length > 1 ? undefined : now[0].work,
      off,
      who: names,
      made,
    };
  return {
    name:
      names.length > 1 && new Set(names.map(surname)).size === 1
        ? `Home of the ${surname(names[0])} family`
        : `Home of ${people(names)}`,
    off,
    who: names,
    made,
  };
}

const USE: Record<Use, string> = {
  D: "House",
  S: "Shop",
  "S+D": "Shop and home",
  stable: "Stable",
  warehouse: "Warehouse",
  factory: "Workshop",
  public: "Public building",
  shed: "Shed",
  church: "Church",
  other: "Building",
};

/**
 * The name of a property in a year: whose shop the directories and signs give for it, else the name people knew it by, else who lived there, else the name it had before, else what the plan calls it.
 * Without `place` only names that need no history file are looked up, for the label under the pointer.
 */
export function nameIn(b: Building, year: number, shops: Shops, place?: Place | null): Named {
  if (b.standin) return { name: "An older house, not traced yet", how: "plain" };
  const y = Math.max(b.from, Math.min(b.to - 1, TODAY, year)),
    own = parted(addressIn(b, y), b.around),
    when = (s: { from: number; to: number }) => y >= s.from && y < s.to;
  const rows = keepers(shops, b.place, y, 6),
    off = (s: Shop) => Math.max(s[0] - y, y - s[1], 0);
  /** Those who kept shop in the year or, with a gap, nearest to it. When one closed as long ago as the next opened, the old name was still the one people used. */
  const shop = (gap: number): Named | null => {
    const near = rows.filter((s) => off(s) === off(rows[0])),
      old = near.filter((s) => s[1] < y),
      said = old.length ? old : near,
      list = said
        .filter((s) => s[2])
        .filter((s, i, all) => all.findIndex((o) => alike(tidy(o[2]), tidy(s[2]))) === i),
      row = list[0] ?? said[0];
    if (!row || off(row) > gap) return null;
    if (!row[2]) return { name: row[3][0].toUpperCase() + row[3].slice(1), how: "shop", row };
    const name = tidy(row[2]),
      trade = row[3];
    const who = list.map((s) => tidy(s[2]));
    return list.length > 1
      ? { name: people(who), who, how: "shop", row }
      : {
          name,
          who,
          how: "shop",
          row,
          trade:
            /\D/.test(trade) && !bare(name).includes(bare(trade))
              ? ordinary(trade).replace(/\bprop\.$/, "proprietor")
              : undefined,
        };
  };
  const now = shop(0);
  if (now?.row![2]) return now;
  const all = called(place, shops),
    known = all.find(([f, t]) => y >= f && y <= t);
  if (place?.names && known) return { name: known[2], how: "own" };
  const lettered = b.parts
    .flatMap((p) => p.modern?.names ?? [])
    .find(([f, t]) => y >= f && y < t)?.[2];
  if (lettered)
    return {
      name: lettered.replace("/", " ").replace(/(^| )[a-z]/g, (v) => v.toUpperCase()),
      how: "own",
    };
  const board = b.signs?.find((s) => !s.on && when(s));
  if (board) return { name: ordinary(board.text), trade: board.sub, how: "sign" };
  if (known) return { name: known[2], how: "own" };
  if (own.name && !b.around && !place?.name) return { name: own.name, how: "map" };
  // A list nearer to the year than the shop goes first, unless it only has the shopkeeper again. So does a firm in a list as near where the name of the shop is left out; a trade says more than a made-up name.
  const near = shop(3),
    listed = listings(place),
    dwelling = /D/.test(main(b).use),
    lived =
      home(
        listed.filter((l) => !rooms(b, l.who)),
        y,
        dwelling,
      ) ?? home(listed, y, dwelling);
  if (
    near &&
    !(
      lived &&
      (lived.off < off(near.row!)
        ? !lived.who.some((w) => alike(w, tidy(near.row![2])))
        : lived.firm && !near.row![2] && lived.off === off(near.row!))
    )
  )
    return near;
  if (lived)
    return {
      name: lived.name,
      who: lived.who,
      trade: lived.trade && ordinary(lived.trade),
      how: "home",
      made: lived.made,
    };
  // With nobody listed, a building that still stands is called what it was called last. One that never had a name goes by the heading of its history.
  const before = all.filter(([, t]) => t < y).at(-1);
  if (before && b.from <= before[1])
    return {
      name: before[2],
      trade: `Under this name in the records ${before[0] < before[1] ? `from ${before[0]} to ${before[1]}` : `of ${before[1]}`}`,
      how: "plain",
      last: before[1],
    };
  if (place?.name && !all.length) return { name: place.name, how: "plain" };
  const label = own.name
    ?.split(", ")
    .filter((s) => !REMARK.test(s))
    .join(", ");
  return { name: label && Math.abs(y - 1914) <= 12 ? label : USE[main(b).use], how: "plain" };
}
