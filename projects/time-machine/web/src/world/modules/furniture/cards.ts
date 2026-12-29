import type { AlarmBox, Hydrant, PlanYear } from "./marks";
import type { Card } from "./site";

/** Pictures and papers cited more than once. */
const CITY = (no: string) => ({ id: `photo-city-${no}` }),
  NEWS = (date: string, page: number) => ({ id: `news-evening-telegram-${date}`, page });
const WATER_1904 = [CITY("13-01-009"), CITY("13-01-011")],
  GOWER_1925 = { id: "photo-mun-2715" };

/** What the viewer is told about a pole, by what it carries, where, and when. */
export function poleCard(
  kind: "telegraph" | "telephone" | "electric" | "steel",
  street: string,
  year: number,
): Card {
  const place =
    "Where each pole stood is worked out from the distances between them in photographs.";
  if (kind === "steel")
    return {
      title: "Steel lamp standard",
      text: `Photographs of the 1970s and 1980s show tall steel standards along the widened street. ${place}`,
      basis: "photo",
      cites: [CITY("04-14-009")],
    };
  if (kind === "telegraph")
    return {
      title: "Telegraph pole",
      text:
        year < 1880
          ? "The telegraph reached St. John’s in the 1850s, and its office was on Water Street. No photograph this early shows its poles, so their shape is taken from pictures of the 1880s and their places are a guess."
          : "Photographs of Water Street from the 1880s show short pale poles with one or two arms, in a single line on one side of the street.",
      basis: year < 1880 ? "guess" : "likely",
      cites: [CITY("04-21-012"), CITY("04-21-014")],
    };
  if (kind === "telephone" && street === "water" && year >= 1922 && year < 1936)
    return {
      title: "Cut-down telephone pole",
      text: `In January 1922 the Evening Telegram reported the telephone company’s men along Water Street taking the arms off these poles and cutting several feet from their tops.${year >= 1928 ? " In 1928 it noted that those on the south side had been painted." : ""} The wires went into a cable.`,
      basis: "printed",
      cites: [NEWS("19220128", 4), ...(year >= 1928 ? [NEWS("19280714", 6)] : [])],
    };
  if (kind === "telephone")
    return {
      title: "Telephone pole",
      text:
        street === "water" && year >= 1900 && year < 1922
          ? `Photographs of Water Street in 1904 show tall poles down the south side, each with four or five long arms of eight to ten insulators. ${place}`
          : `The telephone exchange opened on Water Street in 1885. Photographs show its lines on their own poles, across the street from the electric ones. ${place}`,
      basis: "likely",
      cites:
        street === "water" && year >= 1900
          ? WATER_1904
          : [{ id: "dir-1885-86", page: 197 }, GOWER_1925],
    };
  if (street === "water")
    return {
      title: "Electric light pole",
      text: `Electric light came to Water Street in 1885. ${year < 1936 ? "Photographs of 1904 show these poles down the north side, with long and short arms in turn." : "Photographs of the 1940s show big poles down the north side, with transformers and a light band painted round them at eye height."} ${place}`,
      basis: "likely",
      cites: year < 1936 ? WATER_1904 : [CITY("01-13-052")],
    };
  if (street === "new-gower")
    return year < 1893
      ? {
          title: "Pole",
          text: "Two photographs of New Gower Street from about 1890 show short plain poles without arms, carrying one to four wires.",
          basis: "likely",
          cites: [{ id: "photo-mun-2714" }],
        }
      : {
          title: "Electric light pole",
          text:
            year < 1936
              ? `A photograph of New Gower Street from about 1925 shows such a pole on the south side: arms of two, four, four and two insulators, and iron transformers half way up. ${place}`
              : `Photographs from the 1940s to the 1960s show these poles on the south side about every thirty metres, with three to five arms of four insulators. ${place}`,
          basis: "likely",
          cites: year < 1936 ? [GOWER_1925] : [CITY("04-14-001"), CITY("11-01-203")],
        };
  if (year >= 1966)
    return {
      title: "Electric light pole",
      text: `Photographs from the 1960s to the 1980s show wooden poles like this along these streets, with transformers and curved lamp arms. ${place}`,
      basis: "likely",
      cites: [CITY("11-03-117"), CITY("04-07-002")],
    };
  return {
    title: "Electric light pole",
    text: `Photographs of nearby lanes and side streets show rough round poles like this, with one or two short arms. ${year < 1940 ? "In 1921 the Evening Telegram gave their thickness as about ten inches." : ""} Where they stood here is a guess.`.replace(
      "  ",
      " ",
    ),
    basis: "guess",
    cites: [
      CITY("01-12-003"),
      CITY(year < 1945 ? "11-01-041" : "11-01-170"),
      ...(year < 1940 ? [NEWS("19210528", 4)] : []),
    ],
  };
}

export const LAMP: Record<string, (year: number) => Card> = {
  gas: (year) => ({
    title: "Gas lamp",
    text: `Gas lit St. John’s from 1845. This is the pattern photographs show in the 1880s, with a bar for the lamplighter’s ladder. ${year < 1893 ? "No list of the lamps has been found, so their places are a guess." : "By now electric lamps did most of the work, and a few gas lamps were left on brackets."}`,
    basis: "guess",
    cites: [{ id: "photo-mun-gas-lamps" }, ...(year < 1893 ? [] : [CITY("01-41-137")])],
  }),
  arc: () => ({
    title: "Arc lamp",
    text: "An electric arc burned between two carbon rods inside the globe. The rods had to be changed every day or so, and the plank platform is where the trimmer stood. Photographs show such lamps at crossings from the 1900s to 1937; that one hung at this crossing is a guess.",
    basis: "guess",
    cites: [CITY("01-12-003"), CITY("11-01-041")],
  }),
  george: () => ({
    title: "Street lamp",
    text: "In December 1921 the Council agreed to have an electric light put up at the corner of George and Holdsworth Streets. The hooded lamp is the pattern a photograph shows in George Street in 1913.",
    basis: "printed",
    cites: [NEWS("19211210", 4), { id: "photo-mun-metropole" }],
  }),
  bulb: (year) =>
    year < 1936
      ? {
          title: "Street lamp",
          text: "A bare bulb under an enamel hood. A photograph shows one on a pole in George Street in 1913. Which poles carried them is a guess.",
          basis: "guess",
          cites: [{ id: "photo-mun-metropole" }],
        }
      : {
          title: "Street lamp",
          text: "A bulb under a wide white saucer, as photographs of the 1950s show on poles near Carter’s Hill. Which poles carried them is a guess.",
          basis: "guess",
          cites: [CITY("11-01-170"), CITY("11-02-019")],
        },
  globe: () => ({
    title: "Street lamp",
    text: "Glass globes on straight arms stand in photographs of Codner’s Lane in the 1950s and of Queen Street in 1962. Which poles carried them is a guess.",
    basis: "guess",
    cites: [CITY("11-02-074"), { id: "photo-mun-water-queen-1962" }],
  }),
  mercury: () => ({
    title: "Mercury street lamp",
    text: "From the middle of the 1960s photographs show these long flat lamps on curved pipes, fixed to the old wooden poles. They gave a greenish white light.",
    basis: "likely",
    cites: [CITY("11-03-117"), CITY("04-14-009")],
  }),
  sodium: () => ({
    title: "Sodium street lamp",
    text: "The same long lamps as in the 1960s, now with the orange light of sodium. The year of the change here is a guess.",
    basis: "guess",
    cites: [CITY("04-07-002")],
  }),
};

type Outside =
  | "grocer"
  | "butcher"
  | "hardware"
  | "shoes"
  | "smith"
  | "sails"
  | "baker"
  | "barber"
  | "watch"
  | "drugs"
  | "furniture"
  | "spirits"
  | "paper"
  | "meals"
  | "cloth"
  | "none"
  | "guard"
  | "blind"
  | "awning";
const GOWER_SHOPS = [CITY("01-23-002"), CITY("01-23-003")];
/** Title, what is known, and pictures of the same thing elsewhere in the town. */
const OUTSIDE: Record<Outside, [title: string, text: string, cites?: ReturnType<typeof CITY>[]]> = {
  grocer: [
    "Goods outside a shop",
    "Two photographs of grocers on New Gower Street in the 1910s show flour barrels standing and lying in the street, casks along the kerb, brooms and rabbits hung by the door.",
    GOWER_SHOPS,
  ],
  butcher: [
    "Meat outside a butcher’s",
    "Meat was hung at the shopfront in the open air. No photograph of a butcher’s in these streets has been found.",
  ],
  hardware: [
    "Tinware and tools",
    "Pails, tubs, stove pipe and tools are what tinsmiths and hardware shops sold. No photograph shows how they were set out here.",
  ],
  shoes: [
    "Boots on a string",
    "Shoemakers hung their work at the window. No photograph of a shoemaker’s in these streets has been found.",
  ],
  smith: [
    "Outside the forge",
    "Wheels waited at a forge for new tyres, and old iron was kept for use again. No photograph shows this one.",
  ],
  sails: [
    "Canvas and rope",
    "A sailmaker worked in canvas and rope, and often in oiled clothing. No photograph shows this shop.",
  ],
  baker: [
    "Boxes and bottles",
    "Bakers, confectioners and makers of mineral water sent out their goods in boxes like these.",
  ],
  barber: [
    "Barber’s pole",
    "A photograph of Water Street in the 1880s shows a barber’s striped pole over the footway, and an electric one hung at 24 New Gower Street in the 1960s.",
    [CITY("04-21-014"), CITY("11-03-441")],
  ],
  watch: [
    "Watchmaker’s clock",
    "A big dummy clock hung over a watchmaker’s door on Water Street in the 1910s, as a sign of the trade.",
    [CITY("01-13-002")],
  ],
  drugs: [
    "Druggist’s window",
    "Channing’s drug store at 145 New Gower Street had an iron rail before its window in the 1900s.",
    [CITY("01-29-006")],
  ],
  furniture: [
    "Furniture outside a shop",
    "Second-hand dealers and furniture shops stood part of their stock on the footway. No photograph shows this shop.",
  ],
  spirits: [
    "Casks",
    "Rum, beer and wine came in casks like these. Newfoundland had prohibition from 1917.",
  ],
  paper: [
    "Newspaper board",
    "Printers and stationers put the day’s news on a board. The words here are made up.",
  ],
  meals: [
    "Outside an eating house",
    "Boarding houses and restaurants stood close together here. The words on the board are made up.",
  ],
  cloth: [
    "Cloth hung out",
    "Photographs of Water Street about 1900 show hats and clothing hung before the shop windows.",
    [CITY("04-21-006")],
  ],
  none: ["Shop", "Nothing is known of what stood outside."],
  guard: [
    "Window guard",
    "Iron rails kept people and barrows off the plate glass. Photographs show them before a watchmaker’s on Water Street and a drug store on New Gower Street.",
    [CITY("01-13-002"), CITY("01-29-006")],
  ],
  blind: [
    "Window blind",
    "Photographs of Water Street in the 1880s show white canvas let down from the shopfronts almost to the footway on the sunny side.",
    [CITY("04-21-003"), CITY("04-21-012")],
  ],
  awning: [
    "Awning",
    "Photographs of Water Street about 1900 show scalloped awnings on the sunny side. In 1928 a St. John’s sailmaker advertised drop and roller awnings.",
    [CITY("04-21-006")],
  ],
};
/** What the viewer is told about whatever is outside a shop. `known` is true when a directory gives the trade, `named` when it gives at least a shopkeeper. */
export function shopCard(what: Outside, known: boolean, named: boolean, year: number): Card {
  const [title, text, cites] = OUTSIDE[what],
    from = known
      ? "The directories give this trade for the shop here."
      : named
        ? "The directories name a shopkeeper here but not the trade."
        : year < 1880
          ? "No list says who kept shop here so early."
          : "No list says who kept the shop here.";
  return {
    title,
    text: `${text} ${from} What stood outside it is a guess.`,
    basis: "guess",
    cites: [...(cites ?? []), ...(what === "awning" ? [{ id: "dir-1928", page: 331 }] : [])],
  };
}

const PLANS_AT: Partial<Record<PlanYear, number>> = { 1914: 8, 1925: 10 },
  HOSES = ["", "one hose", "two hoses", "three hoses"];
export function hydrantCard(h: Hydrant, year: number): Card {
  const [a, b] = h.plans,
    inside = year >= a && year <= b,
    years =
      a === b ? `The insurance plan of ${a} marks` : `The insurance plans from ${a} to ${b} mark`;
  return {
    title: "Fire hydrant",
    text: `${years} a hydrant here${h.ways > 1 ? `, with couplings for ${HOSES[h.ways]}` : ""}. ${inside ? "" : `That it was here in ${year} is likely, not certain. `}Its shape is taken from photographs of ${year < 1935 ? "Casey Street in the 1900s" : "Barter’s Hill in the 1960s"}.`,
    basis: inside ? "printed" : "likely",
    cites: [
      ...([a, ...(b === a ? [] : [b])] as PlanYear[]).map((y) => ({
        id: `plan-${y}`,
        page: PLANS_AT[y],
      })),
      CITY(year < 1935 ? "01-12-003" : "11-03-303"),
    ],
  };
}
export const fountainCard = (seen: string): Card => ({
  title: "Public water fountain",
  text: `Houses without a tap fetched their water from fountains like this one, worked by a lever. Photographs show one ${{ "11-03-303": "beside the hydrant at the top of Barter’s Hill", "11-02-019": "on Wickford Street", "11-03-382": "behind 46 New Gower Street", "11-03-424": "behind 30 Adelaide Street" }[seen] ?? "here"}. The years it stood are a guess.`,
  basis: "photo",
  cites: [CITY(seen), CITY("01-12-003")],
});
export function alarmCard(a: AlarmBox, year: number): Card {
  return {
    title: `Fire-alarm box ${a.no}`,
    text: `The lists of the Gamewell fire alarm put box ${a.no} at ${a.where}. Instructions of 1897 say to break the glass, take the key, open the door and pull the hook down once. The look of the box is the usual one of the maker, not taken from a photograph here.`,
    basis: "printed",
    cites:
      year < 1935
        ? [
            { id: "dir-1897", page: 292 },
            { id: "dir-1924", page: 5 },
          ]
        : [{ id: "tel-1935", page: 14 }],
  };
}

/** The wire the streetcars took their current from. */
export const carWireCard = (line: "water" | "belt"): Card =>
  line === "water"
    ? {
        title: "Streetcar wire",
        text: "The streetcars ran from 1900 to 1948. Photographs of Water Street in 1904 show one bare wire over the track, held by thin wires across the street from pole to pole. Where each of these hung is worked out from the poles.",
        basis: "photo",
        cites: [CITY("13-01-009"), CITY("13-01-026")],
      }
    : {
        title: "Streetcar wire",
        text: "The belt line of the streetcars ran through New Gower Street and Adelaide Street: a list of its stops from 1920 and the directory of 1924 name both. The wire is hung as photographs show it on Water Street.",
        basis: "printed",
        cites: [NEWS("19200626", 12), { id: "dir-1924", page: 11 }],
      };

export type Plate =
  | "carstop"
  | "busstop"
  | "noparking"
  | "stop"
  | "name"
  | "meter"
  | "pump"
  | "letters"
  | "drums"
  | "bill"
  | "lattice"
  | "signal";
/** Plates, posts and single things the town or a company put up. */
export const PLATE: Record<Plate, (year: number) => Card> = {
  carstop: () => ({
    title: "Streetcar stop",
    text: "From 1 July 1920 the streetcars stopped only at places marked by a sign on a pole. The Evening Telegram listed them, and this was one. The look of the sign is a guess.",
    basis: "printed",
    cites: [NEWS("19200626", 12)],
  }),
  busstop: () => ({
    title: "Bus stop",
    text: "Buses took the place of the streetcars in 1948. No list of their stops has been found, so they are put near the old car stops.",
    basis: "guess",
  }),
  noparking: (year) => ({
    title: "Parking sign",
    text: `Photographs of New Gower Street in the 1960s show parking signs on the poles. ${year < 1960 ? "That they were up already is likely." : "Which poles had them is a guess."}`,
    basis: "likely",
    cites: [CITY("04-14-001"), { id: "photo-mun-water-queen-1962" }],
  }),
  stop: () => ({
    title: "Stop sign",
    text: "Red eight-sided stop signs were usual in Canada by 1960. No photograph shows one at this corner.",
    basis: "guess",
  }),
  name: () => ({
    title: "Street name",
    text: "A photograph of 1962 shows a white board with black capitals on the corner of Queen Street. That other corners had the same, and had it earlier, is a guess.",
    basis: "guess",
    cites: [{ id: "photo-mun-water-queen-1962" }],
  }),
  meter: () => ({
    title: "Parking meter",
    text: "Photographs show meters before the post office on Water Street in 1962, at 110 New Gower Street in 1968 and on George Street in the 1980s. How many there were is worked out from the length of a parked car.",
    basis: "likely",
    cites: [{ id: "photo-mun-water-queen-1962" }, CITY("18-02-002"), CITY("04-07-002")],
  }),
  pump: () => ({
    title: "Petrol pump",
    text: "A photograph of New Gower Street from about 1925 shows a pump with a round glass globe at the kerb. The stretch it shows lies west of here, so this place is a guess.",
    basis: "guess",
    cites: [GOWER_1925],
  }),
  letters: () => ({
    title: "Letter box",
    text: "After Confederation in 1949 the Canadian Post Office took over the mails. The town lists of letter boxes from 1890 to 1919 name none in these streets, and no later list has been found: this one is a guess.",
    basis: "guess",
    cites: [{ id: "dir-1919", page: 34 }],
  }),
  drums: () => ({
    title: "Oil drums",
    text: "Two photographs of Codner’s Lane in the 1950s show a row of old oil drums along its open side. They may have been for ashes and refuse. The spot is a guess.",
    basis: "likely",
    cites: [CITY("11-02-074"), CITY("11-02-081")],
  }),
  bill: (year) => ({
    title: "Handbills",
    text: `${year < 1890 ? "Sales, sailings and meetings were advertised on bills like these." : "In September 1923 the Council forbade the posting of bills on walls, fences and poles without leave, so it must have been common."} No bill from these streets survives that we know of: the words are made up and name nobody.`,
    basis: "guess",
    ...(year < 1890 ? {} : { cites: [NEWS("19230901", 3)] }),
  }),
  lattice: () => ({
    title: "Steel lattice pole",
    text: "A photograph of the 1940s shows a thin pole of laced steel with two arms here, at the corner of Adelaide Street, among the wooden ones.",
    basis: "photo",
    cites: [CITY("01-11-013")],
  }),
  signal: (year) =>
    year < 1975
      ? {
          title: "Traffic signal",
          text: "A photograph of 1962 shows signals fixed low on the wooden poles at this crossing of Water Street and Queen Street. When they were put up is not known.",
          basis: "photo",
          cites: [{ id: "photo-mun-water-queen-1962" }],
        }
      : {
          title: "Traffic signal",
          text: "Signals stood at the main crossings of the widened streets. Where exactly they were fixed here is a guess.",
          basis: "guess",
        },
};

const HOUSEHOLD = (title: string, text: string) => (): Card => ({
  title,
  text: `${text} That one stood at this house is a guess.`,
  basis: "guess",
});
/** What stood at the doors of houses. Little of it was worth a photograph, so all of it is supposed. */
export const HOUSE = {
  scraper: HOUSEHOLD(
    "Boot scraper",
    "The streets were mud for most of the year, and an iron blade by the step took the worst of it off.",
  ),
  can: HOUSEHOLD(
    "Milk can",
    "Milk came round by cart from farms near the town and was poured into the household’s own can.",
  ),
  bottles: HOUSEHOLD(
    "Milk bottles",
    "By the middle of the century dairies left milk at the door in glass bottles.",
  ),
  ashes: HOUSEHOLD(
    "Ash barrel",
    "Every house burned coal or wood. Its ashes were put out in an old barrel for the scavenger’s cart.",
  ),
  ashcan: (): Card => ({
    title: "Ash can",
    text: "Galvanised cans took the place of old barrels. A photograph of 1965 shows one by a pole in this part of the town. That one stood at this house is a guess.",
    basis: "guess",
    cites: [{ id: "photo-jim-gay-laundry" }],
  }),
  bags: HOUSEHOLD(
    "Refuse bags",
    "Plastic bags were put out at the kerb for collection from the 1970s.",
  ),
  hatch: (): Card => ({
    title: "Cellar hatch",
    text: "A photograph of J. Nugent’s shop at 65 New Gower Street in the 1910s shows a small boarded hatch in the ground before it. This one is a guess.",
    basis: "guess",
    cites: [CITY("01-23-003")],
  }),
  plate: HOUSEHOLD(
    "Coal plate",
    "Coal was tipped through a hole in the footway into the cellar, and an iron plate closed it.",
  ),
  rails: HOUSEHOLD(
    "Iron railings",
    "Better houses kept the street off their front with a low iron railing.",
  ),
  butt: HOUSEHOLD(
    "Rain butt",
    "Many houses in the lanes had no tap. Rain from the roof was kept for washing.",
  ),
};
