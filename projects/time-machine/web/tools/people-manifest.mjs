#!/usr/bin/env node
/**
 * Checks every figure in public/models/people and keeps manifest.json beside them up to date.
 *   node tools/people-manifest.mjs [--check]        with --check nothing is written, and the exit code tells whether all is well
 *
 * To add a figure: put its .glb there and run this. The file is matched to its entry in data/reference/dress.json by asset.extras.dress or by its name
 * (1880-girl-pinafore.glb, 1880-girl-pinafore-b.glb); otherwise write the entry in `dress` of the new row and run this again.
 * Years, shares, card and colours then come from the entry, from src/world/modules/people/cards.json and from the file. What somebody has decided for one
 * figure goes in `set` of its row (kind, from, to, season, part, where, carries, colours, skin, `bright` and `tints` for clothes in one piece, and `stands`: years for which it is the stand-in though another is nearer in time) and wins. `part` is how many of the entry's people it dresses, 0 to 1.
 * A garment's colours are a list to choose from, or the name of another garment that is cut from the same cloth.
 */
import { readdir, readFile, writeFile } from "node:fs/promises";

import { build, Glb } from "../src/world/modules/people/body.ts";

const root = new URL("..", import.meta.url),
  dir = new URL("public/models/people/", root),
  mine = new URL("src/world/modules/people/", root),
  at = new URL("manifest.json", dir),
  check = process.argv.includes("--check");
const json = async (url, or) =>
  JSON.parse(
    await readFile(url, "utf8").catch((e) => {
      if (or) return or;
      throw e;
    }),
  );
const [old, dress, { cards, photographs }, known] = await Promise.all([
  json(at, '{"people":[]}'),
  json(new URL("../data/reference/dress.json", root)),
  json(new URL("cards.json", mine)),
  json(new URL("public/data/sources.json", root), "{}"),
]);
const entries = new Map(dress.map((e) => [e.id, e])),
  wrong = [],
  round = (v, k = 1000) => Math.round(v * k) / k,
  KINDS = ["man", "woman", "girl", "boy"];

/* Evidence */

const HOLDER = [
  [/arch_geog/, "Geography Collection, Archives and Special Collections, Memorial University"],
  [/archives\.stjohns/, "City of St. John’s Archives"],
  [/collections\.mun/, "Memorial University Digital Archives Initiative"],
  [/dai\.mun/, "Memorial University Digital Archives Initiative"],
  [/commons\.wikimedia/, "Wikimedia Commons"],
  [/heritagenl/, "The Rooms, shown by Heritage NL"],
  [/cbc\.ca/, "CBC News"],
  [/nqonline/, "Newfoundland Quarterly"],
  [/archive\.org/, "Internet Archive"],
];
/** Books, papers and web pages by the first words the evidence calls them by: id, title, year of print. */
const TEXT = [
  ["R. T. S. Lowell", "lowell-1858", "R. T. S. Lowell, The New Priest in Conception Bay", 1858],
  ["R. B. McCrea", "mccrea-1869", "R. B. McCrea, Lost Amid the Fogs", 1869],
  ["Bayard Taylor", "taylor-1859", "Bayard Taylor, At Home and Abroad", 1859],
  ["W. Wilson", "wilson-1866", "W. Wilson, Newfoundland and its Missionaries", 1866],
  ["Newfoundland Almanac 1868", "almanac-1868", "Newfoundland Almanac, 1868", 1868],
  [
    "Royal Newfoundland Constabulary monument",
    "constabulary-monument",
    "Text of the Royal Newfoundland Constabulary monument",
  ],
  ["Maritime Museum", "navy-uniform", "Uniform of Canadian naval ratings, on a museum’s page"],
  [
    "Salvation Army International",
    "salvation-army-uniform",
    "Salvation Army International Heritage Centre, on the uniform",
  ],
  ["Legion Magazine", "blue-puttees", "Legion Magazine, Blue Puttees"],
  [
    'Wikipedia, "Newfoundland Escort Force"',
    "escort-force",
    "Wikipedia, Newfoundland Escort Force",
  ],
  ['Wikipedia, "Pepperrell', "pepperrell", "Wikipedia, Pepperrell Air Force Base"],
];
const MONTHS = [
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
  ],
  sources = new Map();
/** Turns what a card names into a cite, if it stands in the evidence of the entry, and notes the source. */
function cite(e, key) {
  const v = e.evidence.find(
    (v) => v.photo_file?.split("/").at(-2) === key || v.source?.startsWith(key),
  );
  if (!v) {
    wrong.push(`cards.json: ${e.id} cites ${key}, which is not in its evidence`);
    return null;
  }
  const row = (id, title, year) => {
      if (!known[id])
        sources.set(id, {
          id,
          title,
          year,
          holder: HOLDER.find(([r]) => r.test(v.url))?.[1] ?? new URL(v.url).host,
          url: v.url,
          rights: v.rights ?? "No rights stated",
        });
      return id;
    },
    page = +(/p\. (\d+)/.exec(v.source ?? "")?.[1] ?? 0) || undefined;
  if (v.kind === "photo") {
    const [title, year] = photographs[key],
      id = `photo-${key.replace(/^arch-geog-/, "mun-")}`;
    return { id: row(id, title, year) };
  }
  const book = TEXT.find(([t]) => v.source.startsWith(t)),
    volume = /^Directory (\S+),/.exec(v.source),
    paper = /^Evening Telegram, (\d+) (\w+) (\d{4})/.exec(v.source);
  if (volume)
    return { id: row(`dir-${volume[1]}`, `Directory, ${volume[1]}`, +volume[1].slice(0, 4)), page };
  if (paper) {
    const [, d, m, y] = paper;
    return {
      id: row(
        `news-evening-telegram-${y}${String(MONTHS.indexOf(m) + 1).padStart(2, "0")}${d.padStart(2, "0")}`,
        `Evening Telegram, ${d} ${m} ${y}`,
        +y,
      ),
      page,
    };
  }
  if (book) return { id: row(book[1], book[2], book[3]) };
  wrong.push(`${e.id}: no source id for ${v.source}`);
  return null;
}
const about = new Map();
for (const e of dress) {
  const c = cards[e.id];
  if (!c) {
    wrong.push(`cards.json: no card for ${e.id}`);
    continue;
  }
  const how = e.garments.map((g) => g.colour_basis_type ?? ""),
    grey =
      how.filter((h) => h.startsWith("light or dark")).length > how.length / 2 &&
      !/colour/.test(c.text),
    photo = e.evidence.some((v) => v.kind === "photo");
  about.set(e.id, {
    title: c.title,
    text: grey
      ? `${c.text} Pictures of the time are black and white, so the colours are only likely.`
      : c.text,
    basis:
      e.confidence === "high"
        ? photo
          ? "photo"
          : "printed"
        : how.every((h) => h === "guess")
          ? "guess"
          : "likely",
    cites: c.cites.map((k) => cite(e, k)).filter(Boolean),
  });
}

/* Colours */

const CLOTH = {
  "near-black": "#2a292b",
  black: "#252425",
  charcoal: "#37363a",
  navy: "#272a33",
  "dark blue": "#2b3142",
  "royal blue": "#2d4a8f",
  "pale blue": "#9caebd",
  "light blue": "#9caebd",
  blue: "#43567a",
  "dark brown": "#3a2f27",
  brown: "#4d3d2f",
  tan: "#a08762",
  fawn: "#b3a387",
  beige: "#c2b59d",
  cream: "#d9d0bb",
  "off-white": "#cfcbc1",
  white: "#d8d5cb",
  "dark grey": "#474649",
  "pale grey": "#a8a59e",
  "light grey": "#a8a59e",
  grey: "#76746f",
  drab: "#7d715d",
  olive: "#5b593f",
  khaki: "#7b6e51",
  "bottle green": "#26382e",
  "dark green": "#2c3c30",
  green: "#48604a",
  scarlet: "#97282a",
  "dark red": "#5d2a2a",
  red: "#8b302c",
  wine: "#55262e",
  maroon: "#55292a",
  plum: "#4c2e40",
  purple: "#573a68",
  pink: "#c5929a",
  rose: "#a9616a",
  yellow: "#c4a74e",
  mustard: "#a37f33",
  orange: "#b2602f",
  magenta: "#a1306b",
  teal: "#2f6a6c",
  turquoise: "#4a9a9c",
};
const SHADES = new RegExp(
    `\\b(${Object.keys(CLOTH)
      .sort((a, b) => b.length - a.length)
      .join("|")})\\b`,
    "g",
  ),
  TRIM =
    /strip|trim|edg|collar|spot|check|peak|band|ribbon|badge|button|braid|tape|lettered|lines|seam/;
/** Which words in the evidence speak of a garment of a mesh. */
const SAME = {
  jacket: /jacket|coat|tunic|parka|anorak|blouse \(most/,
  coat: /coat|raincoat|jacket/,
  trousers: /trousers|breeches|jeans|overalls|corduroy|shorts/,
  shirt: /shirt|blouse/,
  blouse: /blouse|shirt/,
  bodice: /bodice|blouse|gown|dress|frock/,
  skirt: /skirt|gown|dress|frock/,
  dress: /dress|frock|gown/,
  frock: /frock|gown|dress/,
  jersey: /jersey|guernsey|jumper|pullover|sweat|cardigan/,
  collar: /collar/,
  shawl: /shawl|mantle/,
  neckerchief: /kerchief|silk/,
  petticoat: /petticoat/,
  stockings: /stocking|socks|tights/,
  mantle: /mantle|shawl/,
};
const HAT = /^(cap|hat|bowler|bonnet|cloche|beret|tam|toque|sennet)$/,
  SHOE = /^(boots|shoes)$/;
function colours(e, garment, all) {
  // A brim is cut from the same cloth as its hat, and a collar that the evidence does not name is part of what it is sewn to.
  const [whole, part] = garment.split("_");
  if (part === "brim" && all.includes(whole)) return whole;
  if (garment === "collar" && !e.garments.some((g) => SAME.collar.test(g.item)))
    return ["bodice", "shirt", "blouse", "dress"].find((n) => all.includes(n)) ?? null;
  const own = HAT.test(garment)
    ? e.hat
    : SHOE.test(garment)
      ? e.shoes
      : (e.garments.find((g) => g.item === garment) ??
        e.garments.find((g) => SAME[garment]?.test(g.item)) ??
        e.garments.find((g) => g.item.includes(garment)));
  if (!own?.hex_estimate) return null;
  const cloth = /^as the (\w+)/.exec(own.colour)?.[1];
  if (cloth) return cloth;
  const words = own.colour
    .toLowerCase()
    .replace(/\([^)]*\)/g, "")
    .replace(/\bwith\b[^,;]*/g, "")
    .split(/,|;|\bor\b|\band\b/)
    .filter((s) => !TRIM.test(s))
    .join(" | ");
  return [
    ...new Set([own.hex_estimate, ...[...words.matchAll(SHADES)].map(([w]) => CLOTH[w])]),
  ].slice(0, 6);
}

/* What they carry */

/** Words in the evidence for things there are models of (see things.ts). How many people have one is a guess, but that in the rain of 1997 one in six on Water Street had an umbrella up. */
const THINGS = [
  [/water pails/, "water", 0.12],
  [/\bpail|bucket/, "pail", 0.1],
  [/basket/, "basket", 0.16],
  [/parcel|brown paper/, "parcel", 0.12],
  [/handbag|purse|shoulder bag/, "handbag", 0.5],
  [/plastic|shopping bag/, "bag", 0.16],
];
function carries(e, young) {
  const out = {},
    k = young ? 0.4 : 1;
  for (const text of e.carries) {
    const t = THINGS.find(([r]) => r.test(text));
    if (t) out[t[1]] = round(t[2] * k);
  }
  const own = e.carries.filter((t) => /umbrella/.test(t));
  if (own.length) out.umbrella = e.from < 1972 ? 0.75 : e.from < 1992 ? 0.3 : 0.17;
  else if (!young && /^black umbrella/i.test(e.rain)) out.umbrella = 0.45;
  if (own.some((t) => /\bsun\b/.test(t))) out.shade = 0.12;
  return Object.keys(out).length ? out : undefined;
}

/* Figures */

const rows = new Map(old.people.map((r) => [r.file, r])),
  files = (await readdir(dir)).filter((f) => f.endsWith(".glb")).sort(),
  people = [];
for (const file of files) {
  const say = (t) => wrong.push(`${file}: ${t}`),
    data = await readFile(new URL(file, dir)),
    bytes = data.buffer.slice(data.byteOffset, data.byteOffset + data.length),
    was = rows.get(file) ?? {},
    set = was.set ?? {};
  let glb, b;
  try {
    glb = new Glb(bytes);
    b = await build(glb, was.pieces);
  } catch (e) {
    say(`cannot be read: ${e.message}`);
    continue;
  }
  const [full, ...less] = b.levels,
    clothes = full.part.filter((v, k) => k % 4 === 0 && v === 0).length,
    { walk, idle } = b.clips,
    tris = (l) => l.index.length / 3;
  if (!walk || !idle) {
    say("needs the clips walk and idle");
    continue;
  }
  // Feet that are down must go back as fast as the walker goes on, or they would slide.
  let slip = 0;
  const step = walk.seconds / (walk.frames - 1);
  for (let f = 1; f < walk.frames; f++)
    for (const s of [0, 4])
      if (walk.foot[f * 8 + s + 3] && walk.foot[f * 8 - 8 + s + 3])
        slip = Math.max(
          slip,
          Math.abs(walk.foot[f * 8 + s + 2] - walk.foot[f * 8 - 8 + s + 2] + walk.speed * step),
        );
  if (slip > 0.02) say(`a foot slides ${Math.round(slip * 1000)} mm in a frame of the walk`);
  for (const n of ["L_Thigh", "L_Calf", "L_Foot", "R_Thigh", "R_Calf", "R_Foot", "Neck", "Head"])
    if (!b.names.includes(`Bip01_${n}`)) say(`has no bone Bip01_${n}`);
  if (full.position.length / 3 > 27000 || tris(full) > 31000)
    say(
      `${full.position.length / 3} vertices and ${tris(full)} triangles are more than the 27000 and 31000 there is room for (see ROOM in draw.ts)`,
    );
  const { pieces } = b;
  if (!pieces?.length)
    say(
      "does not say which vertices are which garment (extras.pieces of the mesh node), so it cannot change colour",
    );
  else if (pieces.at(-1)[2] !== clothes)
    say(`garments end at ${pieces.at(-1)[2]}, clothes at ${clothes}`);
  const plain = file.replace(/\.glb$/, ""),
    id =
      was.dress ??
      glb.json.asset?.extras?.dress ??
      [plain, plain.replace(/-[a-z]$/, "")].find((n) => entries.has(n)) ??
      null,
    e = entries.get(id),
    card = cards[id];
  if (!e)
    say(
      id
        ? `dress.json has no entry ${id}`
        : "is in no crowd yet: write its entry of dress.json in `dress`",
    );
  const kind =
    set.kind ??
    (e?.people.length === 1
      ? e.people[0]
      : KINDS.find((k) => new RegExp(`(^|[^a-z])${k}([^a-z]|$)`).test(plain)));
  if (e && !kind) say(`${id} is about ${e.people.join(" and ")}: write set.kind`);
  const worn = Object.fromEntries(
    (pieces ?? [])
      .filter(([n]) => n !== "hands")
      .map(([n]) => [
        n,
        set.colours?.[n] ??
          (e &&
            colours(
              e,
              n,
              pieces.map(([m]) => m),
            )),
      ])
      .filter(([, c]) => c),
  );
  for (const n of Object.keys(set.colours ?? {}))
    if (!worn[n]) say(`colours are set for ${n}, which it does not wear`);
  people.push({
    file,
    dress: id,
    set,
    who: card?.title ?? plain,
    kind: kind ?? "man",
    from: set.from ?? e?.from ?? 0,
    to: set.to ?? (e ? e.to + 1 : 0),
    season: set.season,
    share: { ...e?.share_by_year },
    where: set.where ?? card?.where,
    band: card?.band,
    carries: set.carries ?? (e && carries(e, kind === "boy" || kind === "girl")),
    colours: worn,
    bright: set.bright,
    tints: set.tints,
    skin: set.skin ?? [0.86, 1.06],
    about: about.get(id) ?? { title: plain, text: "Not described yet.", basis: "guess" },
    pieces,
    stride: round(walk.speed * walk.seconds),
    height: round(b.height),
    triangles: [tris(full), ...less.map(tris)],
    clips: Object.fromEntries(Object.entries(b.clips).map(([n, c]) => [n, round(c.seconds, 100)])),
    megabytes: round(data.length / 1e6, 100),
  });
}
for (const f of rows.keys())
  if (!files.includes(f)) wrong.push(`${f}: in the manifest, but there is no such file`);
// Several figures of one entry divide its people among them; those of one half of the year count beside each other only.
for (const r of people) {
  const twins = people.filter(
    (o) => o.dress === r.dress && (!o.season || !r.season || o.season === r.season),
  );
  for (const y in r.share) r.share[y] = round(r.share[y] * (r.set.part ?? 1 / twins.length));
}

/** How many of each kind are in the crowd, by the years for which the evidence gives shares. */
const crowd = {};
for (const e of dress)
  for (const [y, s] of Object.entries(e.share_by_year)) {
    crowd[y] ??= Object.fromEntries(KINDS.map((k) => [k, 0]));
    for (const k of e.people) crowd[y][k] = round(crowd[y][k] + s / e.people.length, 1e4);
  }
// In years for which nobody of a kind has been made, the figure nearest in time stands in; but nobody in the clothes of 1980 and later is seen before 1970, unless its row says so.
for (const k of KINDS) {
  const all = people.filter((r) => r.kind === k && r.to);
  let last = null;
  if (!all.length) {
    wrong.push(`nobody has been made for any ${k}`);
    continue;
  }
  for (let y = 1850; y <= 2027; y++) {
    const off = (r) =>
        Math.max(r.from - y, y - r.to + 1, 0) + (r.from >= 1980 && y < 1970 ? 1000 : 0),
      own = all.some((q) => !off(q)),
      r =
        (!own && all.find((q) => q.set?.stands?.some(([a, b]) => y >= a && y < b))) ||
        all.reduce((a, b) => (off(b) < off(a) ? b : a));
    if (!off(r)) {
      last = null;
      continue;
    }
    if (last === r) r.also.at(-1)[1] = y + 1;
    else (r.also ??= []).push([y, y + 1]);
    last = r;
  }
}
const note = people
    .filter((r) => r.also)
    .map(
      (r) =>
        `${r.file} stands in for every ${r.kind} of ${r.also.map(([a, b]) => `${a} to ${b - 1}`).join(" and ")}`,
    )
    .join("; "),
  flat = (v) =>
    JSON.stringify(v, null, 1).replace(/([[{])\n\s+([^[\]{}]*?)\n\s+([\]}])/g, (_, a, s, b) =>
      s.length < 220 ? `${a}${s.replace(/\n\s+/g, " ")}${b}` : _,
    );
if (!check) {
  await writeFile(at, `${flat({ note: note && `${note}. Their cards say so.`, crowd, people })}\n`);
  await writeFile(
    new URL("sources.json", mine),
    `${flat([...sources.values()].sort((a, b) => (a.id < b.id ? -1 : 1)))}\n`,
  );
}
console.log(`${people.length} figures${check ? "" : ", manifest written"}`);
for (const w of wrong) console.log("-", w);
const made = new Set(people.map((r) => r.dress)),
  rest = dress
    .filter((e) => !made.has(e.id))
    .map((e) => [e, Object.values(e.share_by_year).reduce((s, v) => s + v, 0)])
    .sort((a, b) => b[1] - a[1]);
if (rest.length)
  console.log(
    `${rest.length} entries of dress.json have no figure yet, the most common first: ${rest.map(([e]) => e.id).join(", ")}`,
  );
process.exit(check && wrong.length ? 1 : 0);
