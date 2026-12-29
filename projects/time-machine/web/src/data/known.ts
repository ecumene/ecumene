import { END } from "../years";
import type { Named } from "./name";
import { keepers, OPEN, type Shops } from "./shops";
import type { Basis, Building, Entry, Place } from "./types";

/** How a building is known in a year. The house panel and the key to the colours of "What is known" use the same words. */
export const EVIDENCE = [
  "On a plan within two years",
  "Between two plans that both show it",
  "Outside the years any plan shows it",
] as const;
export type Evidence = 0 | 1 | 2;

/** The map of today's buildings was read in this year. The data lists it under 2000, and not at all for old buildings that are still there. */
const TODAY = 2026;
/** Years of the plans and maps that show a building. */
export const plansOf = (b: Building) =>
  b.to < END ? b.shown : [...b.shown.filter((y) => y !== 2000), TODAY];

export function evidence(b: Building, year: number): Evidence {
  const p = plansOf(b),
    near = Math.min(...p.map((y) => Math.abs(y - year)));
  return near <= 2 ? 0 : year > Math.min(...p) && year < Math.max(...p) ? 1 : 2;
}

/** One person or firm at an address in one year. */
export interface Listing {
  year: number;
  who: string;
  work?: string;
  role: "home" | "lodger" | "staff";
  tenure?: string;
  src: string;
  page?: number;
  quote?: string;
  basis: Basis;
  why?: string;
  /** The name is made up. */
  made?: boolean;
}

export const NAMED = new Set<Entry["kind"]>(["directory", "telephone", "census", "survey"]);
const role = (e: Entry): Listing["role"] =>
  e.tenure === "boarder"
    ? "lodger"
    : /no address for the firm/.test(e.why ?? "")
      ? "staff"
      : "home";
const words = (s: string) =>
  s
    .toLowerCase()
    .replace(/[’'.]/g, "")
    .replace(/\b(miss|mr|jr|sr)\b/g, "")
    .split(/[^a-z0-9&]+/)
    .filter(Boolean);

/** Whether two names can be one person: the same surname, and first names that are equal or shortened to a letter. Firms have to match in full. */
export function same(a: string, b: string) {
  const p = words(a),
    q = words(b);
  if (p.join(" ") === q.join(" ")) return true;
  if (/&|\d/.test(a + b) || p.length < 2 || q.length < 2 || p.at(-1) !== q.at(-1)) return false;
  return p[0] === q[0] || ((p[0].length === 1 || q[0].length === 1) && p[0][0] === q[0][0]);
}

const KEEP = new Set([
    "BMO",
    "NONIA",
    "LIV",
    "CBC",
    "NLC",
    "TV",
    "NL",
    "YMCA",
    "LSPU",
    "USA",
    "MIX",
  ]),
  SMALL = new Set(["AND", "OF", "THE", "FOR", "IN"]);
/** Names lettered in capitals, as on a sign, in ordinary letters: "J. McNAIRN" is J. McNairn. */
export function ordinary(s: string) {
  const t = s
    .replace(/\s+/g, " ")
    .replace(/^(.*), The$/, "The $1")
    .replace(/'/g, "’")
    .trim();
  if (!/[A-Z][A-Z’]{3}/.test(t) && (/[a-z]/.test(t) || !/[A-Z]{2}/.test(t) || KEEP.has(t)))
    return t;
  return t.replace(/[A-Z][A-Z’]+/g, (w, at: number) =>
    KEEP.has(w)
      ? w
      : SMALL.has(w) && at
        ? w.toLowerCase()
        : w.toLowerCase().replace(/^([od]’)?[a-z]/, (v) => v.toUpperCase()),
  );
}

/** First names as the directories shorten them. */
const SHORT: Record<string, string> = {
    Wm: "William",
    Chas: "Charles",
    Jas: "James",
    Geo: "George",
    Thos: "Thomas",
    Mich: "Michael",
  },
  short = Object.keys(SHORT).join("|");
/** A name as one would write it: first name first and in full, and no office after it. */
const tidy = (s: string) =>
  ordinary(s)
    .replace(/,? ?Mgr\.?\)?$/, "")
    .replace(new RegExp(`^(\\S+) (${short}|Fred)$`), "$2 $1")
    .replace(new RegExp(`^(${short})\\b\\.?`), (v) => SHORT[v.replace(".", "")])
    .replace(/ (jr|sr)\.?$/i, (v) => ` ${v.trim()[0].toUpperCase()}r.`);
/** One line of print sometimes brought the next ones with it. */
const trade = (s?: string) =>
  s
    ?.split("•")[0]
    .replace(/ !/g, " ")
    .replace(/[\s.]+$/, "") || undefined;

/** Lines of print taken for a name: a street on its own, several streets, the end of an advertisement. */
const NOBODY = /^(\w+ )?(St\.?|Street)$|Street .*Street|\balso at\b|\bphone$|^St\. St\. /i;
const ORDER = { householder: 0, "living here": 1 } as Record<string, number>;
/** Everybody the records of a place name, year by year, and each of them once a year: directories often print a person twice. */
export function listings(place: Place | null | undefined): Listing[] {
  const all = (place?.entries ?? []).flatMap((e): Listing[] => {
    if (!e.who || !NAMED.has(e.kind) || NOBODY.test(e.who)) return [];
    const base = {
      who: tidy(e.who),
      role: role(e),
      tenure: e.tenure,
      basis: e.basis,
      why: e.why,
      made: e.made,
    };
    return e.seen?.length
      ? e.seen.map(([year, src, page, quote, work]) => ({
          ...base,
          year,
          src,
          page: page ?? undefined,
          quote: quote ?? undefined,
          work: trade(work),
        }))
      : [{ ...base, year: e.year, src: e.src, page: e.page, quote: e.quote, work: trade(e.work) }];
  });
  const out: Listing[] = [];
  // Full names first, so that "A. Scott" joins "Alexander Scott" and not the other way round.
  for (const l of all.sort((a, b) => a.year - b.year || b.who.length - a.who.length)) {
    const twins = out.filter((o) => o.year === l.year && same(o.who, l.who)),
      had = twins[0];
    if (twins.length !== 1) {
      out.push({ ...l });
      continue;
    }
    had.work ??= l.work;
    had.tenure ??= l.tenure;
    if (l.basis === "printed" && had.basis !== "printed")
      Object.assign(had, {
        basis: l.basis,
        why: undefined,
        src: l.src,
        page: l.page,
        quote: l.quote,
      });
    if (l.role === "home") had.role = "home";
  }
  return out.sort(
    (a, b) => a.year - b.year || (ORDER[a.tenure ?? ""] ?? 2) - (ORDER[b.tenure ?? ""] ?? 2),
  );
}

/** How sure we are of one thing, from 0 to 1, in words and as one of the three colours of the evidence. */
export interface Part {
  share: number;
  text: string;
  colour: Evidence;
}
/** How sure we are who is in a building in a year: one quarter of the score is for the building and three quarters for the names. */
export interface Certainty {
  score: number;
  word: string;
  house: Part;
  who: Part;
}

const colour = (v: number): Evidence => (v >= 0.8 ? 0 : v >= 0.4 ? 1 : 2);
const apart = (n: number) => `${n} ${n === 1 ? "year" : "years"}`;
/** Two names in full, more by number. */
export const people = (names: string[]) =>
  names.length < 3 ? names.join(" and ") : `${names[0]} and ${names.length - 1} others`;

function house(b: Building, year: number): Part {
  const k = evidence(b, year),
    p = plansOf(b),
    away = Math.min(...p.map((y) => Math.abs(y - year))),
    dated = year < Math.min(...p) ? b.fromBasis : b.toBasis;
  return {
    share: b.standin
      ? 0.1
      : k === 0
        ? 0.99
        : k === 1
          ? 0.9
          : dated === "printed"
            ? 0.9
            : Math.max(0.25, 0.85 * 0.97 ** away),
    text: EVIDENCE[k],
    colour: k,
  };
}

function who(
  b: Building,
  year: number,
  place: Place | null | undefined,
  shops: Shops,
  { name, how, made, nameless }: Named,
): Part {
  if (made)
    return {
      share: 0,
      text: `The real name is redacted, like all names of people from ${OPEN} on. The one shown is made up`,
      colour: 2,
    };
  const all = listings(place),
    homes = all.filter((l) => l.role === "home"),
    list = (homes.length ? homes : all).filter((l) => !l.made),
    best: { share: number; text: string }[] = [],
    at = (y: number) => list.filter((l) => l.year === y),
    likely = (l: Listing[]) => l.every((v) => v.basis === "likely" || v.basis === "guess");
  // Whoever the property is named after comes first.
  const now = at(year).sort((x, y) => +same(y.who, name) - +same(x.who, name));
  if (now.length)
    best.push({
      share: likely(now) ? 0.8 : 0.97,
      text: `${people(now.map((l) => l.who))} ${now.length > 1 ? "are" : "is"} ${likely(now) ? "most likely " : ""}listed here in ${year}`,
    });
  // The same name before and after: most likely there in between.
  for (const l of list)
    if (l.year < year) {
      const later = list.find((o) => o.year > year && same(o.who, l.who));
      if (later)
        best.push({
          share:
            Math.max(0.45, 0.92 - 0.03 * Math.min(year - l.year, later.year - year)) *
            (likely([l, later]) ? 0.8 : 1),
          text: `${l.who} is listed here in ${l.year} and again in ${later.year}`,
        });
    }
  const near = [...new Set(list.map((l) => l.year))].sort(
      (x, y) => Math.abs(x - year) - Math.abs(y - year),
    )[0],
    d = Math.abs(near - year);
  if (near !== undefined && d)
    best.push({
      share: 0.75 * 0.85 ** d * (likely(at(near)) ? 0.8 : 1),
      text: `The nearest list with a name here is ${apart(d)} ${near < year ? "earlier" : "later"}, in ${near}`,
    });
  const row = how === "shop" ? keepers(shops, b.place, year, 1)[0] : undefined;
  if (nameless)
    best.push({
      share: 0.4,
      text: `A shop of this kind is listed here. Whose it was is redacted, like all names of people from ${OPEN} on`,
    });
  else if (row && year >= row[0] && year <= row[1])
    best.push({
      share: 0.85,
      text: `${ordinary(row[2])} is known here ${row[0] < row[1] ? `from ${row[0]} to ${row[1]}` : `in ${row[0]}`}`,
    });
  if (how === "own")
    best.push(
      /^probably/i.test(name)
        ? { share: 0.4, text: "Its name is worked out from other sources" }
        : { share: 0.85, text: "The building is known by its name" },
    );
  const top = best.sort((x, y) => y.share - x.share)[0] ?? {
    share: 0,
    text:
      b.around && !all.length
        ? "Nobody has looked up who was here yet"
        : "No name has been tied to this address yet",
  };
  return { ...top, colour: colour(top.share) };
}

/** The score for a building in a year when it stands, and what it is called then. */
export function certainty(
  b: Building,
  year: number,
  place: Place | null | undefined,
  shops: Shops,
  name: Named,
): Certainty {
  const h = house(b, year),
    w = b.standin
      ? {
          share: 0,
          text: "The plans from before the fire of 1892 have not been traced here",
          colour: 2 as const,
        }
      : who(b, year, place, shops, name),
    score = Math.round(100 * (0.25 * h.share + 0.75 * w.share));
  return {
    score,
    word: name.made
      ? "Redacted name"
      : score >= 85
        ? "Well documented"
        : score >= 60
          ? "Fairly sure"
          : score >= 35
            ? "Patchy"
            : "Little known",
    house: h,
    who: w,
  };
}

/** Years one after the other in which the same people had the place. `people` are those, each under the fullest form of the name; `lists` has everybody of each year, with lodgers and staff. */
export interface Run {
  from: number;
  to: number;
  people: Listing[];
  lists: { year: number; all: Listing[] }[];
}
const homes = (l: Listing[]) => l.filter((v) => v.role === "home");
const alike = (a: Listing[], b: Listing[]) =>
  a.length > 0 && a.length === b.length && a.every((x) => b.some((y) => same(x.who, y.who)));
/** Trades one after the other, leaving out those that another one says better: "dry goods" goes when there is "dry goods merchant". */
const trades = (all: (string | undefined)[]) => {
  const list = [...new Set(all.filter((w) => !!w) as string[])].filter(
    (w, _, a) => !a.some((v) => v !== w && v.toLowerCase().includes(w.toLowerCase())),
  );
  return list.length ? list.slice(0, 3).join(", later ") : undefined;
};

/** Everybody the records of a place name, with the years taken together in which the same people had it. */
export function runs(all: Listing[]): Run[] {
  const lists: Run["lists"] = [],
    out: Run[] = [];
  for (const l of all) {
    if (lists.at(-1)?.year !== l.year) lists.push({ year: l.year, all: [] });
    lists.at(-1)!.all.push(l);
  }
  // A year that only names lodgers or staff does not end a run when the same people are there again after it.
  lists.forEach((q, i) => {
    const last = out.at(-1),
      next = lists
        .slice(i)
        .map((v) => homes(v.all))
        .find((v) => v.length);
    if (last?.people.length && next && alike(last.people, next)) {
      last.lists.push(q);
      last.to = q.year;
    } else out.push({ from: q.year, to: q.year, people: homes(q.all), lists: [q] });
  });
  for (const r of out)
    r.people = r.people.map((l) => {
      const own = r.lists.flatMap((q) => homes(q.all).filter((v) => same(v.who, l.who)));
      return {
        ...own.reduce((a, b) => (b.who.length > a.who.length ? b : a)),
        year: l.year,
        tenure: own.find((v) => v.tenure)?.tenure,
        work: trades(own.map((v) => v.work)),
        basis: own.some((v) => v.basis === "printed") ? "printed" : l.basis,
        why: own.find((v) => v.why)?.why,
      };
    });
  return out;
}
