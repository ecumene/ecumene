/** From scripts/publish_histories.py: who kept shop at each place, [from, to, name, trade, printed on a source as a sign?]. */
export type Shop = [number, number, string, string, boolean?];
export type Shops = Record<string, Shop[]>;

/** Who kept shop at a place in a year: whoever is recorded nearest it, if within a few years, and each of them once. */
export function keepers(shops: Shops, place: string, year: number, n: number) {
  const gap = (s: Shop) => (year < s[0] ? s[0] - year : year > s[1] ? year - s[1] : 0);
  return (shops[place] ?? [])
    .map((s) => ({ s, d: gap(s) }))
    .filter((v) => v.d <= 6)
    .sort((a, b) => a.d - b.d || b.s[1] - b.s[0] - (a.s[1] - a.s[0]))
    .filter(
      (v, i, all) => all.findIndex((o) => o.s[2].toLowerCase() === v.s[2].toLowerCase()) === i,
    )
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
