import { END } from "../years";
import type { Named } from "./name";
import { alike, OPEN, same, tidy } from "./spell";
import type { Basis, Building, Entry, Place } from "./types";

/** How a building is known in a year. The house panel and the key to the colours of "What is known" use the same words. */
export const EVIDENCE = [
  "On a plan within two years",
  "Between two plans that both show it",
  "Outside the years any plan shows it",
] as const;
export type Evidence = 0 | 1 | 2;

/** The map of today's buildings was read in this year, and no list is newer. The data has the map under 2000, and not at all for old buildings that are still there. */
export const TODAY = 2026;
/** Years of the plans and maps that show a building. To those it was drawn from come the plans its sources name for a year in which it stood; only one named for a printed end shows it gone. (2000 is no plan: it marks the later buildings, drawn after photographs and reports.) */
export function plansOf(b: Building): number[] {
  const named = [b.lookSrc, b.fromSrc, b.toBasis === "guess" ? b.toSrc : null]
    .flatMap((l) => l ?? [])
    .map((s) => (s.id.startsWith("plan-") ? +s.id.slice(5) : 0))
    .filter((y) => y >= b.from && y < b.to);
  return [
    ...[...new Set([...b.shown, ...named])].filter((y) => y !== 2000).sort((a, c) => a - c),
    ...(b.to < END ? [] : [TODAY]),
  ];
}

/** Stands for the slips pasted over the plan of 1893. They are from some time between 1902 and about 1911, so no year is known to be within two years of them. */
const SLIPS = 1907;

export function evidence(b: Building, year: number): Evidence {
  if (b.standin) return 2;
  const p = plansOf(b),
    near = Math.min(...p.filter((y) => y !== SLIPS).map((y) => Math.abs(y - year)));
  return near <= 2 ? 0 : year > Math.min(...p) && year < Math.max(...p) ? 1 : 2;
}

/** One line of print, and where it stands. */
export interface Line {
  src: string;
  page?: number;
  quote?: string;
}
/** One person or firm at an address in one year. */
export interface Listing extends Line {
  year: number;
  who: string;
  work?: string;
  role: "home" | "lodger" | "staff";
  tenure?: string;
  basis: Basis;
  why?: string;
  /** The name is made up. */ made?: boolean;
  /** The other lines of that year that name them. */ more?: Line[];
}
export const lines = (l: Listing): Line[] => [l, ...(l.more ?? [])];

export const NAMED = new Set<Entry["kind"]>(["directory", "telephone", "census", "survey"]);
/** Servants lived in, so they count as lodgers. */
const role = (e: Entry): Listing["role"] =>
  e.tenure === "boarder" || e.work === "domestic"
    ? "lodger"
    : /no address for the firm/.test(e.why ?? "")
      ? "staff"
      : "home";
/** One line of print sometimes brought the next ones with it. */
const trade = (s?: string) =>
  s
    ?.split("•")[0]
    .replace(/ !/g, " ")
    .replace(/[\s.]+$/, "") || undefined;

/** Lines of print taken for a name: a street on its own, several streets, the end of an advertisement. */
const NOBODY = /^(St\.?|Street)$|Street .*Street|\balso at\b|\bphone$|^St\. St\. /i;
/** "Baggs Joseph, Sr, fisherman": a line says itself whether it means the father or the son. In the data both can have the longest name of all their lines. */
const SON = /^(?:[^\s,]+,? ){1,3}(jr|jun|sr|sen)\b/i,
  son = (q?: string) => {
    const m = q?.match(SON);
    return m ? (/^j/i.test(m[1]) ? " Jr." : " Sr.") : "";
  };
const ORDER = { householder: 0, "living here": 1 } as Record<string, number>,
  differ = (a?: string, b?: string) => !!a && !!b && a !== b;
/** Two lines on one page are two people, father and son perhaps, unless they say the same. A made-up name is given to one person only. */
const others = (o: Listing, l: Listing) =>
  !l.made &&
  lines(o).some((v) => v.src === l.src && v.page === l.page) &&
  (o.who !== l.who || differ(o.work, l.work) || differ(o.tenure, l.tenure));

const read = new WeakMap<Place, Listing[]>();
/** Everybody the records of a place name, year by year. Directories often have a person twice, by name and by street: here they are once, with both lines. */
export function listings(place: Place | null | undefined): Listing[] {
  if (!place) return [];
  const had = read.get(place);
  if (had) return had;
  const all = (place.entries ?? []).flatMap((e): Listing[] => {
    if (!e.who || !NAMED.has(e.kind) || NOBODY.test(e.who)) return [];
    const who = tidy(e.who),
      base = { who, role: role(e), tenure: e.tenure, basis: e.basis, why: e.why, made: e.made },
      seen = e.seen ?? [],
      told = seen.some((v) => son(v[3] ?? "")),
      name = who.replace(/ (Jr|Sr)\.$/, "");
    return seen.length
      ? seen.map(([year, src, page, quote, work]) => ({
          ...base,
          who: told ? name + son(quote ?? "") : who,
          year,
          src,
          page: page ?? undefined,
          quote: quote ?? undefined,
          work: trade(work),
        }))
      : [
          {
            ...base,
            who: son(e.quote) ? name + son(e.quote) : who,
            year: e.year,
            src: e.src,
            page: e.page,
            quote: e.quote,
            work: trade(e.work),
          },
        ];
  });
  const out: Listing[] = [];
  // Full names first, so that "A. Scott" joins "Alexander Scott" and not the other way round.
  for (const l of all.sort((a, b) => a.year - b.year || b.who.length - a.who.length)) {
    const twins = out.filter((o) => o.year === l.year && same(o.who, l.who) && !others(o, l)),
      twin = twins.find((o) => o.who === l.who) ?? twins[0];
    if (!twin) {
      out.push({ ...l });
      continue;
    }
    twin.work ??= l.work;
    twin.tenure ??= l.tenure;
    if (l.role === "home") twin.role = "home";
    if (lines(twin).some((v) => v.src === l.src && v.page === l.page && v.quote === l.quote))
      continue;
    const line = { src: l.src, page: l.page, quote: l.quote };
    if (l.basis === "printed" && twin.basis !== "printed") {
      twin.more = [{ src: twin.src, page: twin.page, quote: twin.quote }, ...(twin.more ?? [])];
      Object.assign(twin, line, { basis: l.basis, why: undefined });
    } else (twin.more ??= []).push(line);
  }
  out.sort(
    (a, b) => a.year - b.year || (ORDER[a.tenure ?? ""] ?? 2) - (ORDER[b.tenure ?? ""] ?? 2),
  );
  read.set(place, out);
  return out;
}
/** Those who had the place in each year. Lodgers and staff count in the years that name nobody else. */
export const holders = (all: Listing[]) => {
  const told = new Set(all.filter((l) => l.role === "home").map((l) => l.year));
  return all.filter((l) => l.role === "home" || !told.has(l.year));
};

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
    dated = !p.length
      ? b.fromBasis === "printed"
        ? b.toBasis
        : b.fromBasis
      : year < Math.min(...p)
        ? b.fromBasis
        : b.toBasis;
  // Where no plan shows it, the years count that a source gives for its beginning and end.
  const known = p.length
      ? p
      : [...(b.fromBasis === "guess" ? [] : [b.from]), ...(b.toBasis === "guess" ? [] : [b.to])],
    away = Math.min(...known.map((y) => Math.abs(y - year)));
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

const BLOCK =
  /\b(Block|Building|Premises|Residences)$|^[^’]+ Place$|^(\d.*|Scotia Centre|Mix|Yellow Belly Corner)$/;
/** Whether a name is that of a whole house of shops, offices or flats. It does not say who had the rooms; the name of a public building does. */
export const rooms = (b: Building, said: string) =>
  BLOCK.test(said) && b.parts.every((p) => p.use !== "public");
/** What a list tells of a year that is so many years away. */
export const fading = (years: number) => 0.75 * 0.85 ** years;
const likely = (l: Listing[]) => l.every((v) => v.basis === "likely" || v.basis === "guess");
/** The longest time one person is taken to have been in one place without a list in between. */
const LONGEST = 32;
/** Those listed before and after a year: most likely they were there in between. That is less sure the further away the nearer list is, and with every directory in between that only has others. */
export function stays(list: Listing[], year: number) {
  const out: { l: Listing; later: Listing; share: number }[] = [];
  for (const l of list.filter((v) => v.year < year).reverse()) {
    if (out.some((s) => same(s.l.who, l.who))) continue;
    const later = list.find((o) => o.year > year && same(o.who, l.who));
    if (!later || later.year - l.year > LONGEST) continue;
    const silent = new Set(
      list
        .filter((o) => o.year > l.year && o.year < later.year && o.src.startsWith("dir-"))
        .map((o) => o.year),
    ).size;
    out.push({
      l,
      later,
      share:
        Math.max(0.45, 0.92 - 0.03 * Math.min(year - l.year, later.year - year)) *
        0.85 ** silent *
        (likely([l, later]) ? 0.8 : 1),
    });
  }
  return out;
}

function who(
  b: Building,
  slider: number,
  place: Place | null | undefined,
  { name, who: said = [name], how, row, last, made }: Named,
): Part {
  if (made)
    return {
      share: 0,
      text: `The real ${said.length > 1 ? "names are" : "name is"} redacted, like all names of people from ${OPEN} on. ${said.length > 1 ? "These are" : "This one is"} made up`,
      colour: 2,
    };
  const year = Math.min(slider, TODAY),
    all = listings(place),
    list = holders(all.filter((l) => !rooms(b, l.who))).filter((l) => !l.made),
    best: { share: number; text: string; on: boolean }[] = [],
    at = (y: number) => list.filter((l) => l.year === y),
    was = year === TODAY ? "is" : "was",
    were = (n: number) => (n > 1 ? "were" : "was");
  /** Whether a finding speaks of those the heading names. */
  const on = (...who: string[]) => who.some((w) => said.some((s) => alike(s, w)));
  /** A name that is known for some years. */
  const known = (name: string, text: string, share = 0.85) =>
      best.push(
        rooms(b, name)
          ? {
              share: Math.min(share, 0.4),
              text: `That is the name of the building; who ${was} in it is not known`,
              on: true,
            }
          : { share, text, on: on(name) },
      ),
    span = (name: string, from: number, to: number) => {
      const off = Math.max(from - year, year - to),
        when = from < to ? `from ${from} to ${to}` : `in ${from}`;
      known(
        name,
        `${name} is known here ${when}${off > 0 ? `, ${apart(off)} ${to < year ? "earlier" : "later"}` : ""}`,
        off > 0 ? fading(off) : undefined,
      );
    };
  // Whoever the property is named after comes first.
  const now = at(year).sort((x, y) => +on(y.who) - +on(x.who)),
    names = people(now.map((l) => l.who));
  if (now.length)
    best.push({
      share: likely(now) ? 0.8 : 0.97,
      text:
        now[0].basis === "photo"
          ? `${names} ${were(now.length)} photographed here in ${year}`
          : `${names} ${now.length > 1 ? "are" : "is"} ${likely(now) ? "most likely " : ""}listed here in ${year}`,
      on: on(...now.map((l) => l.who)),
    });
  for (const { l, later, share } of stays(list, year))
    best.push({
      share,
      text: `${l.who} is listed here in ${l.year} and again in ${later.year}`,
      on: on(l.who),
    });
  const dated = place?.names?.find(([f, t]) => year >= f && year <= t);
  if (dated) span(dated[2], dated[0], dated[1]);
  // The years of a shop that come from the lists above say no more than those lists. The board of a shop seen in one photograph hangs for years in the street, which is no proof either.
  const seen = (y: number) =>
    list.some(
      (l) =>
        l.year === y &&
        (alike(l.who, tidy(row![2])) || row![3].includes(l.who) || l.work?.includes(row![2])),
    );
  if (row && !row[2]) {
    const off = Math.max(row[0] - year, year - row[1], 0);
    best.push({
      share: off ? fading(off) / 2 : 0.4,
      text: `A shop of this kind is listed here${off ? ` ${apart(off)} ${row[1] < year ? "earlier" : "later"}` : ""}. Whose it was is redacted, like all names of people from ${OPEN} on`,
      on: true,
    });
  } else if (
    row &&
    !(seen(row[0]) && seen(row[1])) &&
    !list.some(
      (l) =>
        l.basis === "photo" && l.year >= row[0] && l.year <= row[1] && alike(l.who, tidy(row[2])),
    )
  )
    span(tidy(row[2]), row[0], row[1]);
  const near = [...new Set(list.map((l) => l.year))].sort(
      (x, y) => Math.abs(x - year) - Math.abs(y - year),
    )[0],
    d = Math.abs(near - year),
    then = near < year ? "earlier" : "later";
  if (near !== undefined && d) {
    const l = at(near);
    best.push({
      share: fading(d) * (likely(l) ? 0.8 : 1),
      text:
        l[0].basis === "photo"
          ? `${people(l.map((v) => v.who))} ${were(l.length)} photographed here in ${near}, ${apart(d)} ${then}`
          : `The nearest list with a name here is ${apart(d)} ${then}, in ${near}`,
      on: on(...l.map((v) => v.who)),
    });
  }
  if (how === "own" && !dated) {
    if (/^probably/i.test(name))
      best.push({ share: 0.4, text: "Its name is worked out from other sources", on: true });
    else known(name, "The building is known by its name");
  }
  if (how === "sign")
    best.push({ share: 0.7, text: `A sign in a photograph names ${name}`, on: true });
  if (how === "map")
    known(name, `The map of today calls it ${name}`, 0.85 * 0.95 ** (TODAY - year));
  if (how === "home" && rooms(b, name)) known(name, "");
  // A name of the past only goes before other findings when it says more.
  if (last && last < year) {
    known(
      name,
      `This name was last recorded here ${apart(year - last)} earlier, in ${last}`,
      fading(year - last),
    );
    best.at(-1)!.on = false;
  }
  // Of two findings that say about as much, the one on the heading goes first.
  const worth = (v: { share: number; on: boolean }) => v.share + (v.on ? 0.1 : 0),
    top = best.sort((x, y) => worth(y) - worth(x))[0] ?? {
      share: 0,
      text:
        b.around && !all.length
          ? "Nobody has looked up who was here yet"
          : "No name has been tied to this address yet",
    };
  return { share: top.share, text: top.text, colour: colour(top.share) };
}

/** The score for a building in a year when it stands, and what it is called then. */
export function certainty(
  b: Building,
  year: number,
  place: Place | null | undefined,
  name: Named,
): Certainty {
  const h = house(b, year),
    w = b.standin
      ? {
          share: 0,
          text: "The plans from before the fire of 1892 have not been traced here",
          colour: 2 as const,
        }
      : who(b, year, place, name),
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
/** The same people in another year, in the order of the first; null when one of them is missing or new. Equal names are matched first, so that father and son stay apart. */
function matched(a: Listing[], b: Listing[]): Listing[] | null {
  if (!a.length || a.length !== b.length) return null;
  const left = [...b],
    take = (f: (v: Listing) => boolean) => {
      const i = left.findIndex(f);
      return i < 0 ? undefined : left.splice(i, 1)[0];
    },
    equal = a.map((x) => take((y) => y.who === x.who)),
    all = equal.map((v, i) => v ?? take((y) => same(y.who, a[i].who)));
  return all.every((v) => v) ? (all as Listing[]) : null;
}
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
    out: (Run & { own: Listing[][] })[] = [];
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
        .find((v) => v.length),
      also = last && next && matched(last.people, next);
    if (!also) {
      const here = homes(q.all);
      out.push({ from: q.year, to: q.year, people: here, lists: [q], own: here.map((l) => [l]) });
      return;
    }
    last.lists.push(q);
    last.to = q.year;
    if (homes(q.all).length)
      last.people = last.people.map((l, k) => {
        last.own[k].push(also[k]);
        return also[k].who.length > l.who.length ? also[k] : l;
      });
  });
  return out.map(({ own, ...r }) => ({
    ...r,
    people: r.people.map((l, k) => ({
      ...l,
      year: own[k][0].year,
      tenure: own[k].find((v) => v.tenure)?.tenure,
      work: trades(own[k].map((v) => v.work)),
      basis: own[k].some((v) => v.basis === "printed") ? "printed" : l.basis,
      why: own[k].find((v) => v.why)?.why,
    })),
  }));
}
