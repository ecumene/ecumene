// Names out of the directories: how one would write them, and when two of them mean the same person or firm.

/** From this year on the lists have people who can still be alive, or their children. The data gives them made-up names, and the names in older lists are not carried over into these years. */
export const OPEN = 1957;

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
    "MGCA",
  ]),
  SMALL = new Set(["AND", "OF", "THE", "FOR", "IN"]);
/** Names lettered in capitals, as on a sign, in ordinary letters: "J. McNAIRN" is J. McNairn. */
export function ordinary(s: string) {
  const t = s
    .replace(/\s+/g, " ")
    .replace(/^(.*), The$/, "The $1")
    .replace(/'/g, "’")
    .trim();
  if (!/[A-Z][A-Z’]{3}/.test(t) && /[a-z]/.test(t)) return t;
  return t.replace(/[A-Z][A-Z’]+/g, (w, at: number) =>
    KEEP.has(w)
      ? w
      : SMALL.has(w) && at
        ? w.toLowerCase()
        : w.toLowerCase().replace(/^([od]’)?[a-z]/, (v) => v.toUpperCase()),
  );
}

/** First names as the directories shorten them, which often stand after the surname. */
const SHORT: Record<string, string> = {
    Wm: "William",
    Chas: "Charles",
    Jas: "James",
    Geo: "George",
    Thos: "Thomas",
    Mich: "Michael",
    Jos: "Joseph",
    Frs: "Francis",
    Eliz: "Elizabeth",
  },
  short = Object.keys(SHORT).join("|");
const FIRST = new RegExp(`^(Mrs\\. )?(${short})\\b\\.?`),
  LAST = new RegExp(`^(\\S+) (${short}|Fred)(?=$| &)`);
/** A name as one would write it: first name first and in full, and no office after it. */
export const tidy = (s: string) =>
  ordinary(s)
    .replace(/^See |[\s,;]+$/g, "")
    .replace(/,? ?Mgr\.?\)?$/, "")
    .replace(LAST, "$2 $1")
    .replace(FIRST, (_, mrs = "", v: string) => mrs + SHORT[v])
    .replace(/,? (jr|sr)\.?$/i, (v) => ` ${v.replace(/^,? /, "")[0].toUpperCase()}r.`);

/** Words that make a name that of a shop, a firm or a hall and not of a person. */
const FIRM =
  /&|\d|^The |’s$|\b(Co|Coy|Company|Ltd|Limited|Inc|Bros|Brothers|Sons|Stores?|Shop|Shoppe|Mart|Market|Goods|Wholesale|Foods?|Products|Supplies|Snacks|Grocery|[Gg]rocery|[Bb]akery|Laundry|Pharmacy|Jewell(?:ery|ers)|Saddlery|Furniture|Clothing|Tailors?|Salon|Parlou?rs?|Service|Taxi|Cabs|Coach|Garage|Motors|Radio|Studio|Hotel|House|Home|Inn|Restaurant|Caf[eé]|Diner|Lunch|Bar|Pub|Tavern|Saloon|Lounge|Club|Hall|Theatre|Mission|Army|Church|School|Academy|Institute|Association|Society|Union|Federation|Syndicate|Council|Board|Agency|Agencies|Bank|Trust|Loans|Finance|Insurance|Estate|Building|Office|Depot|Station|Works|Factory|Warehouse|Press|Printing|Gazette|Chronicle|Advertising|Displays|Distributors|Games|Centre|Gardens|[Rr]ooms?)\b/;
export const isFirm = (s: string) => FIRM.test(s);

export const bare = (s: string) =>
  s
    .toLowerCase()
    .replace(/[’']s\b/g, "")
    .replace(/[’']/g, "");
const LONG: Record<string, string> = {
  wm: "william",
  geo: "george",
  thos: "thomas",
  am: "american",
  amer: "american",
  nfld: "newfoundland",
  nfd: "newfoundland",
  bros: "brothers",
  ass: "association",
};
/** The words of a firm's name in the order of the alphabet, without those that only say what it is: "House London" is London House. */
const kept = (s: string) =>
  bare(s)
    .split(/[^a-z0-9]+/)
    .map((w) => LONG[w] ?? w)
    .filter((w) => w && !/^(the|and|co|coy|company|ltd|limited|inc|stores?)$/.test(w))
    .sort();

/** Women's first names. "Mrs." before one of them says nothing new; before her husband's it makes her somebody else. */
const HERS =
  /^(ada|agnes|alice|am(elia|y)|ann?(a|e|ie)?|beatrice|bertha|bessie|bridget|caroline|cath[ae]rine|clara|edith|ella|ellen|eliza(beth)?|emily|emma|ethel|fann(y|ie)|florence|frances|gertrude|hannah|harriet|helen|honora|ida|isabel(la)?|jane|janet|jean|jessie|johannah?|josephine|julia|kat(e|herine)|lillian|lizzie|lou?isa|lucy|mabel|margaret|maria|marion|martha|mary|maud|may|minnie|nellie|norah?|olive|rachel|rebecca|rose|ruth|sarah|selina|sophia|stella|susan(nah)?|th?eresa|violet|winifred)$/;
/** A person's name in its parts. */
function person(s: string) {
  const w = s
      .toLowerCase()
      .replace(/[’'.]/g, "")
      .replace(/ (jr|sr)$/, "")
      .split(/[^a-z]+/)
      .filter((v) => v && !/^(mr|dr|rev|capt|hon|sir)$/.test(v)),
    title = /^(mrs|miss)$/.test(w[0]) ? w.shift()! : "";
  return { title, first: w.length > 1 ? w[0] : "", last: w.at(-1) ?? "", all: w.join(" ") };
}
/** Father or son, where a name says so. */
const born = (s: string) => s.match(/ (Jr|Sr)\.$/)?.[1];

/** One first name, written in full or cut short: Fred and Frederick, Sam and Samuel. */
const given = (a: string, b: string) =>
  a === b || (Math.min(a.length, b.length) > 2 && (a.startsWith(b) || b.startsWith(a)));
/** How many letters to change, add or leave out to make one word of another. */
function letters(a: string, b: string) {
  let p = [...b, ""].map((_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const q = [i];
    for (let j = 1; j <= b.length; j++)
      q.push(Math.min(p[j] + 1, q[j - 1] + 1, p[j - 1] + +(a[i - 1] !== b[j - 1])));
    p = q;
  }
  return p[b.length];
}
/** One surname, as printed in two years: Trelegan, Trelligan, Treligan. */
const spelt = (a: string, b: string) => {
  const n = Math.min(a.length, b.length);
  return (
    a === b ||
    (n > 4 &&
      a[0] === b[0] &&
      Math.abs(a.length - b.length) < 3 &&
      letters(a, b) <= (n > 5 ? 2 : 1))
  );
};

/**
 * Whether two names can be one: a person with the same surname, perhaps spelled a little differently, and a first name that is equal or cut short, down to a letter; or a firm with the same words.
 * Father and son are two people, and so are the widows of two men.
 */
export function same(a: string, b: string) {
  if (a === b) return true;
  const firm = isFirm(a);
  if (firm !== isFirm(b)) return false;
  if (firm) {
    const p = kept(a).join(" "),
      q = kept(b).join(" ");
    return p === q || (Math.min(p.length, q.length) > 8 && letters(p, q) < 2);
  }
  const p = person(a),
    q = person(b),
    f = p.first,
    g = q.first;
  if ((born(a) && born(b) && born(a) !== born(b)) || (p.title && q.title && p.title !== q.title))
    return false;
  if (p.title !== q.title)
    return (
      f === g &&
      f.length > 1 &&
      spelt(p.last, q.last) &&
      ((p.title || q.title) === "miss" || HERS.test(f))
    );
  if (!f || !g) return p.last === q.last && (f === g || !!p.title);
  return given(f, g) && f.length > 1
    ? spelt(p.last, q.last)
    : p.last === q.last && f[0] === g[0] && (f.length === 1 || g.length === 1);
}

/** Whether two names on one shop are forms of one: "Gear & Co" and "Gear & Company", "The Popular" and "The Popular Clothing Store", "Alexander House" and "Alexandra House". */
export function alike(a: string, b: string) {
  if (same(a, b)) return true;
  const [p, q] = [kept(a), kept(b)].sort((x, y) => x.length - y.length),
    s = p.join(""),
    t = q.join("");
  return (
    (s.length > 3 && isFirm(a) && isFirm(b) && p.every((w) => q.includes(w))) ||
    (Math.min(s.length, t.length) > 8 && Math.abs(s.length - t.length) < 3 && letters(s, t) < 3)
  );
}
