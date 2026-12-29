import type { Basis, Cite } from "../../../data/types";

/** What a click on something in a yard says. `basis` is how sure it is that such a thing stood just here. */
export interface Card {
  title: string;
  text: string | ((year: number) => string);
  basis: Basis;
  cites?: Cite[];
}

/** Pages of the insurance plans that show these blocks, counted in the scanned files. */
const SHEET: Record<number, number> = {
  1880: 8,
  1889: 7,
  1893: 7,
  1914: 8,
  1925: 10,
  1946: 9,
  1968: 22,
};
const plan = (year: number): Cite => ({ id: `plan-${year}`, page: SHEET[year] }),
  telegram = (day: string, page: number): Cite => ({ id: `news-evening-telegram-${day}`, page });
const report = (page: number): Cite[] => [{ id: "sewerage-report-1889", page }],
  PHYNE: Cite[] = [{ id: "phyne-2014" }];
const only = (plain: string) => `${plain} That one stood in this yard is a guess.`;

export const CARDS = {
  privy: {
    title: "Privy",
    basis: "guess",
    cites: report(22),
    text: (y) =>
      y < 1900
        ? only(
            "Few houses in these lanes had a sewer. The rules printed with the sewerage report of 1889 speak of closets out in the yard, aired through slatted openings in the roof.",
          )
        : only(
            "Many houses up here still had no sewer. Night carts came round for the pails after dark.",
          ),
  },
  pail: {
    title: "Pails",
    basis: "likely",
    cites: [telegram("19300830", 6), ...PHYNE],
    text: "Pails stood at the doors for the night cart, which took away what other streets sent down a sewer. In August 1930 the Evening Telegram counted 900 houses in the West End still without one.",
  },
  water: {
    title: "Water barrel",
    basis: "guess",
    cites: PHYNE,
    text: only(
      "Water was carried up in buckets from a public tank in the lane, and rain was caught from the roof.",
    ),
  },
  slops: {
    title: "Slop barrel",
    basis: "guess",
    cites: report(16),
    text: only(
      "Without a drain, dirty water was kept in a barrel or thrown out. For houses that could not have water laid on, the report of 1889 wanted a trapped gully in the back yard to empty slops in.",
    ),
  },
  tub: {
    title: "Wash tub",
    basis: "guess",
    cites: [telegram("19220527", 10)],
    text: only(
      "Clothes were washed by hand in a tub with a board. In May 1922 a shop advertised galvanised tubs, wash boards and clothes pins.",
    ),
  },
  bucket: {
    title: "Buckets",
    basis: "guess",
    cites: PHYNE,
    text: only("Every bucket of water was carried home from a tank in the street."),
  },
  wood: {
    title: "Wood pile",
    basis: "guess",
    cites: [telegram("19220503", 1)],
    text: only(
      "Split wood stacked for the stove. In May 1922 birch junks were sold from a schooner at 80 cents a hundred.",
    ),
  },
  block: {
    title: "Chopping block",
    basis: "guess",
    text: only("Splits for lighting the fire were cut here every day."),
  },
  ash: {
    title: "Ash heap",
    basis: "guess",
    cites: [telegram("19231222", 11)],
    text: only(
      "Ashes and cinders from the coal fire went out in the yard. “Ashes in the back yard” were so usual that the Evening Telegram joked about them in December 1923.",
    ),
  },
  line: {
    title: "Clothes line",
    basis: "likely",
    text: (y) =>
      y < 1945
        ? "Photographs of these lanes from the 1940s on show lines from the house to a rough pole. Earlier ones are likely; the place is a guess."
        : "City photographs of these lanes show lines like this, from the house to a rough pole. The place is a guess.",
  },
  wash: {
    title: "Washing",
    basis: "guess",
    text: "Sheets, shirts and underclothes of the time. Whose they were nobody wrote down.",
  },
  hens: {
    title: "Hens",
    basis: "guess",
    cites: [telegram("19300405", 7)],
    text: only(
      "Hens were kept in the town. In April 1930 the Evening Telegram wrote that many people were thinking of keeping a few in the back yard.",
    ),
  },
  coop: {
    title: "Hen house",
    basis: "guess",
    cites: [telegram("19300405", 7)],
    text: only("Hens were kept in the town for eggs, and ate the scraps from the table."),
  },
  goat: {
    title: "Goat",
    basis: "guess",
    text: "Goats were common in Newfoundland and gave milk where there was no room for a cow. We found no record of one in these lanes.",
  },
  dog: {
    title: "Dog",
    basis: "guess",
    text: "A yard dog. A city photograph of James Street, taken perhaps in the 1950s, shows one sitting in the lane.",
  },
  cat: {
    title: "Cat",
    basis: "guess",
    text: "A house cat. A city photograph of James Street from 1953 or 1954 shows two of them.",
  },
  garden: {
    title: "Kitchen garden",
    basis: "guess",
    text: (y) =>
      only(
        y > 1920 && y < 1935
          ? "Potatoes and cabbage where there was open ground. From 1927 the Evening Telegram ran a competition for better back yards."
          : "Potatoes, cabbage and turnip where there was open ground.",
      ),
  },
  staves: {
    title: "Staves and casks",
    basis: "printed",
    cites: [plan(1893), plan(1914)],
    text: "The insurance plan marks a cooper’s shop here. The sheet of 1893 writes “Staves piled” beside another a few doors away. Fish went overseas in casks, and coopers made them.",
  },
  lumber: {
    title: "Lumber",
    basis: "likely",
    cites: [plan(1925)],
    text: "The plan marks a carpenter, a box store or a builder’s yard here. What lay in it is a guess.",
  },
  wheels: {
    title: "Wheels",
    basis: "likely",
    cites: [plan(1914)],
    text: "The plan marks a wheelwright here. The wheels waiting for him are a guess.",
  },
  dung: {
    title: "Dung heap",
    basis: "likely",
    cites: [plan(1914)],
    text: "The plan marks a stable here with a cross. Its muck was piled outside until it was carted away.",
  },
  ladder: {
    title: "Ladder to the roof",
    basis: "likely",
    text: "City photographs of the 1950s and 1960s show a ladder at the back of many houses here, up to the roof. Which houses had one is a guess.",
  },
  oil: {
    title: "Oil tank",
    basis: "guess",
    text: only("From the 1950s oil stoves took the place of coal."),
  },
  drum: {
    title: "Oil drum",
    basis: "guess",
    text: only("Steel drums from fuel oil were kept for water and rubbish."),
  },
  drums: {
    title: "Oil drums",
    basis: "photo",
    text: "City photographs of Codner’s Lane show steel drums stood on end along the edge of the bank. How many there were, and just where, is a guess.",
  },
  aerial: {
    title: "Television aerial",
    basis: "likely",
    text: "Television came to the city in the middle of the 1950s. City photographs of these lanes show aerials on the chimneys soon after. Which houses had one is a guess.",
  },
  dryer: {
    title: "Clothes dryer",
    basis: "guess",
    text: only("A city photograph of 1989 shows one in a garden off this hill."),
  },
  steps: {
    title: "Steps up the bank",
    basis: "guess",
    text: "People went up and down these banks between the lanes. That they had cut steps just here is a guess.",
  },
  barrel: {
    title: "Empty cask",
    basis: "guess",
    text: only("Flour, meat, molasses and fish all came and went in casks."),
  },
  box: { title: "Boxes", basis: "guess", text: only("Packing cases were kept for kindling.") },
  car: {
    title: "Parked car",
    basis: "likely",
    text: "City photographs of the 1950s and 1960s show cars left on empty lots and behind the houses here. This one is typical of the years; its place is a guess.",
  },
  bus: {
    title: "Buses",
    basis: "photo",
    cites: [plan(1968)],
    text: "City photographs of 1968 show buses lettered “United” in a row on this ground behind New Gower Street. The insurance plan of that year marks a bus waiting room beside it. The pictures are black and white, so the paint is a guess.",
  },
  site: { title: "Empty lot", basis: "likely", text: "A building stood here until lately." },
} satisfies Record<string, Card>;
export type Kind = keyof typeof CARDS;

const NAMES: Record<string, string> = {
  boards: "Board fence",
  palings: "Paling fence",
  pickets: "Picket fence",
  sticks: "Stick fence",
  rails: "Rail fence",
  chain: "Chain-link fence",
  pipe: "Iron railing",
  wall: "Retaining wall",
  snow: "Snow fence",
};
/** What the plan says about a fence, or that it says nothing. */
export function fenceCard(
  style: string,
  line: { year: number; kind: string; ink: string; note: string } | null,
  year: number,
): Card {
  const title = NAMES[style] ?? "Fence";
  if (style === "snow")
    return {
      title,
      basis: "likely",
      cites: PHYNE,
      text: "In the winters of the early 1970s children went sledding down the steep slope beside City Hall. The council put up snow fences to keep them out of the traffic on New Gower Street, John Phyne writes. Just where they stood is a guess.",
    };
  if (!line)
    return {
      title,
      basis: "guess",
      text: `The insurance plans draw no line here. Backyards were fenced off from each other in photographs of the ${year < 1950 ? "1940s" : "time"}, so a fence is a fair guess.`,
    };
  const cites = [plan(line.year)],
    note = line.note ? ` (${line.note})` : "",
    far = Math.abs(year - line.year) > 12 ? ` It is used here for ${year}, which is a guess.` : "";
  if (line.kind === "wall")
    return {
      title,
      basis: "printed",
      cites,
      text:
        "The plan of 1968 prints “Concrete wall” along this line. Its height is not given, and the rail on top is a guess." +
        far,
    };
  if (line.kind === "bank")
    return {
      title,
      basis: "likely",
      cites,
      text: `The plan of ${line.year} draws a steep bank here. City photographs of about 1960 show ${year < 1950 ? "a railing" : "an iron railing set in concrete"} along the top.${far}`,
    };
  if (line.kind === "gate")
    return {
      title: "Gate",
      basis: "likely",
      cites,
      text: `The plan of ${line.year} closes this gap with a line. Its key does not say with what; a board gate is the likeliest thing.${far}`,
    };
  if (line.kind === "street")
    return {
      title,
      basis: "likely",
      cites,
      text: `The plan of ${line.year} draws the edge of the street here, with open ground behind it. Its key does not say if that was fenced; most such ground was.${far}`,
    };
  return {
    title,
    basis: "likely",
    cites,
    text: `The plan of ${line.year} draws a ${line.ink} line here between the yards${note}. Its key does not say what the line was. A fence is the likeliest thing; its boards are a guess.${far}`,
  };
}
