/** From scripts/publish_histories.py: who kept shop at each place, [from, to, name, trade, printed on a source as a sign?]. From 1957 on the name of a person is left out: it is empty, and the trade stands alone. */
export type Shop = [number, number, string, string, boolean?];
export type Shops = Record<string, Shop[]>;

/** From this year on the lists have people who can still be alive, or their children. The data gives them made-up names, and the names in older lists are not carried over into these years. */
export const OPEN = 1957;
/** What stands on the board of a shop. */
export const called = (s: Shop) => s[2] || s[3];
/** Words that make a name that of a shop, a firm or a hall and not of a person. */
export const isFirm = (s: string) =>
  /&|\d|^The |[’']s$|\b(Co|Coy|Company|Ltd|Limited|Inc|Bros|Brothers|Sons|Stores?|Shop|Shoppe|Mart|Market|Goods|Wholesale|Foods?|Products|Supplies|Snacks|Grocery|Bakery|Laundry|Pharmacy|Jewell(?:ery|ers)|Saddlery|Furniture|Clothing|Tailors?|Salon|Parlou?rs?|Service|Taxi|Cabs|Coach|Garage|Motors|Radio|Studio|Hotel|House|Home|Inn|Restaurant|Caf[eé]|Diner|Lunch|Bar|Pub|Tavern|Saloon|Lounge|Club|Hall|Theatre|Mission|Army|Church|School|Academy|Institute|Association|Society|Union|Federation|Syndicate|Council|Board|Agency|Agencies|Bank|Trust|Loans|Finance|Insurance|Estate|Building|Office|Depot|Station|Works|Factory|Warehouse|Press|Printing|Gazette|Chronicle|Advertising|Displays|Distributors|Games|Centre|Gardens|Rooms?)\b/i.test(
    s,
  );
/** A second line that says whose shop it is: "G. Brownrigg, Prop.", "Miss Helen Furlong". */
const WHOSE = /\b[Pp]rop\b|^(Mrs|Miss|Mr|[A-Z])\.? [A-Z]/;
/** What an older list still tells from 1957 on: firms and trades, but no person. */
const nameless = (s: Shop): Shop => [
  s[0],
  s[1],
  isFirm(s[2]) ? s[2] : "",
  WHOSE.test(s[3]) ? "" : s[3],
  s[4],
];
/** Whether two rows are one shop. Where a name is left out, it is one with a shop of the same trade. */
const one = (a: Shop, b: Shop) => {
  const k = a[2] && b[2] ? 2 : 3;
  return !!a[k] && a[k].toLowerCase() === b[k].toLowerCase();
};

/** Who kept shop at a place in a year: whoever is recorded nearest it, if within a few years, and each of them once. Before 1957 a trade without a name comes last. */
export function keepers(shops: Shops, place: string, year: number, n: number) {
  const gap = (s: Shop) => (year < s[0] ? s[0] - year : year > s[1] ? year - s[1] : 0),
    last = (s: Shop) => +(year < OPEN && !s[2]);
  return (shops[place] ?? [])
    .map((s) => ({ s: year >= OPEN && s[1] < OPEN ? nameless(s) : s, d: gap(s) }))
    .filter((v) => v.d <= 6 && called(v.s))
    .sort((a, b) => last(a.s) - last(b.s) || a.d - b.d || b.s[1] - b.s[0] - (a.s[1] - a.s[0]))
    .filter((v, i, all) => all.findIndex((o) => one(o.s, v.s)) === i)
    .slice(0, n)
    .map((v) => v.s);
}

/** What is on show in the window. The order is the one the glass shader uses. */
export const STOCK = [
  "groceries",
  "cloth",
  "boots",
  "curtain",
  "bread",
  "drugs",
  "metal",
  "meat",
] as const;
const TRADES: [RegExp, (typeof STOCK)[number]][] = [
  [
    /tailor|dry goods|draper|millin|second.?hand|dress|upholst|cloth|furrier|gents|fancy|bedding|ladies|wear/i,
    "cloth",
  ],
  [/shoe|boot|saddl|harness|leather/i, "boots"],
  [/drug|chemi|pharm/i, "drugs"],
  [/butch|meat|fish|victual|poultry/i, "meat"],
  [/bak|confect|fruit|candy|aerated|ice cream/i, "bread"],
  [/groc|provis|tobac/i, "groceries"],
  [
    /barber|hair|restaur|lunch|caf[eé]|grill|saloon|wine|spirit|liquor|hotel|boarding|laundry|office|tavern|beer|photo|print|agent|piano|club|billiard|pool|taxi|insur|dentist|doctor|physician|house/i,
    "curtain",
  ],
  [
    /hardware|tin|plumb|smith|sail|wheel|undertak|funeral|furniture|electric|stove|cooper|jewel|watch|wire|paint|harness|cabinet|carriage|fitter/i,
    "metal",
  ],
];
export const stockOf = (trade: string) =>
  STOCK.indexOf(TRADES.find(([r]) => r.test(trade))?.[1] ?? "groceries");
