import { listings, ordinary, people, same, type Listing } from "./known";
import { addressIn } from "./load";
import { isFirm, keepers, OPEN, type Shops } from "./shops";
import type { Building, Place, Use, World } from "./types";

/** What a property is called, and how that is known: by the shop there, by a name of its own, by who lived there, or not at all, when it can only be described. */
export interface Named {
  name: string;
  trade?: string;
  how: "shop" | "own" | "home" | "plain";
  /** The name is made up, because the real one is left out. */
  made?: boolean;
  /** The name of whoever kept the shop is left out, and the trade stands for it. */
  nameless?: boolean;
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
    /^(later|first|called|building|house|store|street|offices?|rooms?|company|limited|city|hall|saint|johns|with|probably|works?|the|and)$/,
  bare = (s: string) =>
    s
      .toLowerCase()
      .replace(/[’']s\b/g, "")
      .replace(/[’']/g, "");
/** The names people knew a place by have no dates. Take the first and last year the records use a word of it; null when none does. */
function known(place: Place, shops: Shops): [number, number] | null {
  const keys = (bare(place.name!).match(/[a-z]{4,}/g) ?? []).filter((w) => !COMMON.test(w)),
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
  return y.length ? [Math.min(...y), Math.max(...y)] : null;
}

const surname = (who: string) => who.replace(/,.*$/, "").split(" ").at(-1)!;
const FIRM =
  /&|^The |’s$|\b(Co|Ltd|Bros|Company|Stores?|Hotel|House|Home|Mission|Hall|School|Agency|Agencies|Building|Wholesale|Goods|Press|Printing|Mart|Laundry|Bakery|Restaurant|Caf[eé]|Club|Office|Tailor|Grocery|Works)\b/;
/** Those at home in a year, or in the nearest list within three years of it. The oldest directories do not say who was a householder. Real names of people are not carried over into the years with made-up ones, nor the other way round. */
function home(
  all: Listing[],
  year: number,
): { name: string; firm?: boolean; made?: boolean } | null {
  const homes = all.filter(
      (l) => l.role === "home" && (l.year < OPEN === year < OPEN || isFirm(l.who)),
    ),
    told = new Set(homes.filter((l) => l.tenure).map((l) => l.year)),
    list = homes.filter((l) => l.tenure || !told.has(l.year)),
    stay = list.filter(
      (l) => l.year < year && list.some((o) => o.year > year && same(o.who, l.who)),
    ),
    near = [...new Set(list.map((l) => l.year))]
      .filter((y) => Math.abs(y - year) <= 3)
      .sort((a, b) => Math.abs(a - year) - Math.abs(b - year))[0];
  const now = near === year || !stay.length ? list.filter((l) => l.year === near) : stay,
    names = now.map((l) => l.who).filter((w, i, a) => a.findIndex((v) => same(v, w)) === i);
  if (!names.length) return null;
  const firm = names.find((n) => FIRM.test(n));
  if (firm) return { name: firm, firm: true };
  return {
    name:
      names.length > 1 && new Set(names.map(surname)).size === 1
        ? `Home of the ${surname(names[0])} family`
        : `Home of ${people(names)}`,
    made: now.some((l) => l.made),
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
  const y = Math.max(b.from, Math.min(b.to - 1, year)),
    own = parted(addressIn(b, y), b.around);
  if (b.standin) return { name: "An older house, not traced yet", how: "plain" };
  // A shop can be listed under two forms of one name: "Gear & Co" and "Gear & Company".
  const key = (s: string) =>
    bare(s)
      .replace(/\b(the|co|company|ltd|limited)\b/g, "")
      .replace(/[^a-z0-9]+/g, "");
  const shop = (gap: number): Named | null => {
    const all = keepers(shops, b.place, y, 6).filter((s) => y >= s[0] - gap && y <= s[1] + gap),
      list = all
        .filter((s) => s[2])
        .filter(
          (s, i, all) =>
            all.findIndex(
              (o) => key(o[2]).startsWith(key(s[2])) || key(s[2]).startsWith(key(o[2])),
            ) === i,
        );
    if (!list.length)
      return all[0]
        ? { name: all[0][3][0].toUpperCase() + all[0][3].slice(1), how: "shop", nameless: true }
        : null;
    const [, , said, trade] = list[0],
      name = ordinary(said);
    return list.length > 1
      ? { name: people(list.map((s) => ordinary(s[2]))), how: "shop" }
      : {
          name,
          how: "shop",
          trade: trade && !bare(name).includes(bare(trade)) ? ordinary(trade) : undefined,
        };
  };
  const board = b.signs?.find((s) => !s.on && y >= s.from && y < s.to),
    lettered = b.parts.flatMap((p) => p.modern?.names ?? []).find(([f, t]) => y >= f && y < t)?.[2];
  const now = shop(0);
  if (now && !now.nameless) return now;
  if (lettered)
    return {
      name: lettered.replace("/", " ").replace(/(^| )[a-z]/g, (v) => v.toUpperCase()),
      how: "own",
    };
  if (board) return { name: ordinary(board.text), trade: board.sub, how: "own" };
  const span = place?.name ? known(place, shops) : null;
  if (place?.name && (!span || (y >= span[0] - 1 && y <= span[1] + 1)))
    return { name: place.name, how: "own" };
  if (own.name && !b.around) return { name: own.name, how: "own" };
  // Where the name of the shop is left out, a firm in the lists goes before the trade, and the trade before a made-up name.
  const near = shop(3),
    lived = place && home(listings(place), y);
  if (near && !(near.nameless && lived?.firm)) return near;
  if (lived) return { name: lived.name, how: "home", made: lived.made };
  // With nobody listed, a building that still stands is called what it was called last.
  if (place?.name && span && y > span[1] && b.from <= span[1])
    return {
      name: place.name,
      trade: `Under this name in the records ${span[0] < span[1] ? `from ${span[0]} to ${span[1]}` : `of ${span[1]}`}`,
      how: "plain",
    };
  return { name: own.name && Math.abs(y - 1914) <= 12 ? own.name : USE[main(b).use], how: "plain" };
}
