import type { About } from "../../layer";

export type Card = Omit<About, "distance">;
type Cite = NonNullable<About["cites"]>[number];
type Teller = (year: number, stands: boolean) => Card;

const MUN = (n: number): Cite => ({ id: `photo-mun-${n}` }),
  ICH = (n: number): Cite => ({ id: `photo-ich-avalon-${n}` }),
  CITY = (n: string): Cite => ({ id: `photo-city-${n}` }),
  CN = (n: number): Cite => ({ id: `photo-ingenium-x-${n}` });
const CAB_STAND: Cite = { id: "dir-1924", page: 67 },
  STOPS: Cite = { id: "news-evening-telegram-19200626", page: 12 },
  WATER_1962: Cite = { id: "photo-mun-water-queen-1962" };
/** Closing words where the thing is documented but this one of it is not. */
const TYPICAL = "Its colours and its load are typical, not recorded.",
  PAINT = "The colour is a guess.";

/** Ordinary cars and vans of a period, of no particular maker. */
const car =
  (title: string, text: string, basis: Card["basis"], ...cites: Cite[]): Teller =>
  () => ({ title, text: `${text} It is not a copy of any one make.`, basis, cites });

/** What the viewer is told about each kind. Nobody here is named after a real person, unless a photograph shows that person's own vehicle at that door. */
export const CARDS: Record<string, Teller> = {
  "long-cart": (year, stands) => ({
    title: "Long cart",
    basis: "photo",
    cites: year < 1893 ? [CITY("04-21-012"), MUN(2702)] : [CITY("01-13-065"), CN(31411)],
    text: `The two-wheeled cart that did the carrying of St. John’s: two heavy poles that are frame and shafts in one, a few bars across, and one horse. ${stands ? "Truckmen stood with them at the kerb and were hired by the load." : "Truckmen took barrels, fish and freight with them from the wharves to the shops and houses."} This one is built from photographs of Water Street and Duckworth Street; ${TYPICAL.charAt(0).toLowerCase()}${TYPICAL.slice(1)}`,
  }),
  "box-cart": () => ({
    title: "Box cart",
    basis: "guess",
    text: "A plank box on two wheels with a tail board that lifts out, for coal, earth, ashes and refuse. Carts like this were used in every town, and no clear picture of a local one has been found, so its shape is a guess.",
  }),
  wagon: () => ({
    title: "Delivery wagon",
    basis: "photo",
    cites: [MUN(2764), MUN(2763)],
    text: `Grocers, bakers and dairies sent their goods round in light four-wheeled wagons like this one, which follows photographs of a wagon and horse in St. John’s in the 1940s. ${TYPICAL}`,
  }),
  "bread-wagon": () => ({
    title: "Baker’s wagon",
    basis: "photo",
    cites: [CITY("01-13-047")],
    text: "A closed box on four light wheels, to keep bread dry. It follows a photograph of the 1910s of John B. Ayre’s bakery at 46 New Gower Street, with his wagon and horse at the door. The colour is a guess.",
  }),
  "bread-cart": () => ({
    title: "Baker’s hand cart",
    basis: "photo",
    cites: [CITY("01-13-047")],
    text: "A glazed cupboard on two wheels, pushed by hand from door to door. One like it stands beside the shop in a photograph of John B. Ayre’s bakery at 46 New Gower Street in the 1910s.",
  }),
  cab: (year, stands) => ({
    title: "Closed cab",
    basis: "photo",
    cites: [CITY("04-21-006"), CAB_STAND],
    text: `A closed carriage for hire, with the driver outside on the box. ${stands ? "A photograph of the 1900s shows a row of cabs waiting beside Water Street just west of Adelaide Street, and the directory of 1924 still names the West Cab Stand there." : "They waited in rows beside Water Street near the foot of Adelaide Street, where the directory of 1924 names the West Cab Stand."} ${year < 1890 ? "How common the closed kind was this early is a guess." : PAINT}`,
  }),
  carriage: () => ({
    title: "Open carriage",
    basis: "photo",
    cites: [CITY("04-21-022"), CITY("04-21-006")],
    text: `A four-wheeled carriage with a leather hood that folds down. Photographs of Water Street show many of them, waiting for hire or driven by their owners. ${PAINT}`,
  }),
  hearse: () => ({
    title: "Hearse",
    basis: "photo",
    cites: [CITY("01-12-019"), CITY("01-21-010")],
    text: "An open wagon on which the coffin rode in full view, with the driver in a top hat in front. It follows two photographs of the hearse of J. T. Martin, undertaker, whose shop stood on New Gower Street at the corner of Notre Dame Street.",
  }),
  "hand-cart": () => ({
    title: "Hand cart",
    basis: "likely",
    cites: [MUN(3932)],
    text: "For parcels and small loads, pushed by a shop boy or a porter. Photographs show hand carts and trolleys outside shops on Water Street; this one is a common pattern.",
  }),
  barrow: () => ({
    title: "Wheelbarrow",
    basis: "guess",
    text: "A plain wooden barrow, for coal, fish and refuse. No photograph shows one in these streets, but no wharf or yard was without one.",
  }),
  bicycle: (year) => ({
    title: "Bicycle",
    basis: year < 1940 ? "photo" : "likely",
    cites: [MUN(2790)],
    text: `The safety bicycle came in the 1890s. A photograph of about 1899 shows one leaning outside a shop at 143 Water Street. That one leaned here is a guess.`,
  }),
  slide: () => ({
    title: "Slide",
    basis: "photo",
    cites: [MUN(2706), MUN(2798)],
    text: `When snow lay, the truckmen took their carts off the road and put the horse to a slide: a flat deck on two low wooden runners. It follows photographs of a row of them on Duckworth Street in 1929. ${TYPICAL}`,
  }),
  catamaran: () => ({
    title: "Catamaran",
    basis: "photo",
    cites: [MUN(2765)],
    text: "A long low sled with upright stakes, for hauling firewood and logs out of the woods. Photographs show country people selling wood from them in the town in winter.",
  }),
  sleigh: () => ({
    title: "Sleigh",
    basis: "photo",
    cites: [MUN(2761), MUN(4009)],
    text: `In winter those who kept a carriage changed it for a sleigh, with fur robes and bells on the harness. It follows a photograph of about 1890. ${PAINT}`,
  }),
  "van-sleigh": () => ({
    title: "Delivery sleigh",
    basis: "likely",
    cites: [MUN(2715)],
    text: "A tradesman’s box on runners, which took the place of his wagon while the snow lay. A photograph of about 1925 shows a loaded sleigh in New Gower Street; the shape of the box is a common pattern.",
  }),
  tram: (year) =>
    year < 1926
      ? {
          title: "Streetcar",
          basis: "photo",
          cites: [MUN(2753), CITY("11-01-741"), STOPS],
          text: "The electric cars began to run on 1 May 1900. The Belt Line came down Queen’s Road and New Gower Street, turned into Adelaide Street and went east along Water Street; the other line kept to Water Street. This car follows photographs of the first type, with its raised roof and closed platforms; its colour is a guess.",
        }
      : {
          title: "Streetcar",
          basis: "photo",
          cites: [CITY("01-13-045"), CITY("01-12-009"), CITY("07-06-001")],
          text: "The later type of car, with a round roof, steel sides and bars at the windows, as photographs of the 1940s show it. The Belt Line came through New Gower Street and Adelaide Street until the cars stopped in September 1948. The colour is a guess.",
        },
  "car-05": () => ({
    title: "Early motor car",
    basis: "photo",
    cites: [MUN(3894)],
    text: "The first motor cars reached St. John’s in the 1900s and were a sight. This one follows a photograph of an open car of about 1905, with the driver on the right; how often one came through these streets is a guess.",
  }),
  "tourer-20": car(
    "Touring car",
    "An open car with a folding top, the usual kind in the 1910s and 1920s. Photographs of St. John’s show rows of them; its shape follows one taken on Springdale Street.",
    "photo",
    MUN(2766),
    MUN(2738),
  ),
  "van-20": car(
    "Delivery van",
    "A wooden box on a light car chassis. A photograph of Springdale Street in the 1920s shows a van of this kind beside open cars.",
    "photo",
    MUN(2766),
  ),
  "lorry-20": car(
    "Motor lorry",
    "Solid tyres, an open cab and chain-stout wheels. It follows a photograph of a British lorry loaded with relief goods in St. John’s in 1929.",
    "photo",
    MUN(2800),
  ),
  "lorry-30": car(
    "Lorry",
    "A light lorry with a closed cab, of the kind that took over from the long carts. A photograph of 1938 shows a truckman’s lorry like it in Beck’s Cove.",
    "photo",
    CITY("01-66-001"),
    MUN(2901),
  ),
  "sedan-35": car(
    "Saloon car",
    "By the middle of the 1930s most new cars were closed. Photographs of Water Street from these years show cars like this at the kerb.",
    "photo",
    MUN(2701),
    CN(31411),
  ),
  "sedan-40": car(
    "Saloon car",
    "A big car of the 1940s, as photographs of Water Street show them, driving on the left until 2 January 1947 and on the right after it.",
    "photo",
    CITY("01-13-083"),
    MUN(2698),
  ),
  "lorry-40": car(
    "Lorry",
    "Lorries carried the freight of the wharves after the war. Photographs of Water Street about 1950 show them loading between the parked cars.",
    "photo",
    MUN(2698),
    CN(31411),
  ),
  "army-lorry": car(
    "Army lorry",
    "St. John’s was full of Canadian and American forces from 1940 to 1945. A photograph of a funeral in December 1942 shows a line of service lorries in the streets; this is a common pattern of the time.",
    "likely",
    CITY("01-38-001"),
  ),
  "van-46": car(
    "Delivery van",
    "A panel van of the years after the war, of a kind seen in photographs of the town in the 1940s.",
    "photo",
    ICH(10263),
  ),
  bus: () => ({
    title: "Bus",
    basis: "photo",
    cites: [WATER_1962],
    text: "Buses took over from the streetcars in September 1948. This one follows a colour photograph of Water Street in 1962. No list of the routes has been found, so where it runs here is a guess.",
  }),
  "bus-75": () => ({
    title: "City bus",
    basis: "likely",
    text: "By the 1970s the city ran flat-fronted buses with big windows. The shape is a common one of the time, and the colours are a guess.",
  }),
  "sedan-50": car(
    "Car",
    "A rounded car of about 1950, such as fill the photographs of Water Street and George Street in the 1950s.",
    "photo",
    CITY("11-02-089"),
    CN(45259),
  ),
  "small-55": car(
    "Small British car",
    "Small British cars were common after the war. A colour photograph of Water Street in 1962 shows one among the big American ones.",
    "photo",
    WATER_1962,
  ),
  "mail-62": () => ({
    title: "Mail van",
    basis: "photo",
    cites: [WATER_1962],
    text: "After Confederation in 1949 the Canadian Post Office carried the mails. A colour photograph of Water Street in 1962 shows a red van like this one.",
  }),
  "sedan-60": car(
    "Car",
    "A long low car of about 1960. Colour photographs of New Gower Street and Water Street from the 1960s show many like it, often in two colours.",
    "photo",
    WATER_1962,
    ICH(10281),
  ),
  "estate-60": car(
    "Estate car",
    "The family car with a long roof. A colour photograph of Water Street in 1962 shows one in coral and white.",
    "photo",
    WATER_1962,
  ),
  "lorry-70": car(
    "Box lorry",
    "From the 1960s goods came to the shops in closed lorries like this.",
    "guess",
  ),
  "sedan-72": car(
    "Car",
    "A car of about 1972, in the browns, greens and yellows of the time.",
    "likely",
    { id: "photo-hfnl-arch-613" },
  ),
  "hatch-82": car("Small car", "Small cars with a door in the back spread after 1975.", "likely"),
  "pickup-85": car("Pickup", "Pickups became an everyday car in the 1970s and 1980s.", "likely"),
  "sedan-88": car(
    "Car",
    "A square-cut car of the late 1980s, as colour photographs of the city from those years show them.",
    "likely",
    { id: "photo-hfnl-arch-640" },
  ),
  "van-90": car(
    "Minivan",
    "The minivan took the place of the estate car in the late 1980s.",
    "likely",
  ),
  "sedan-96": car(
    "Car",
    "A rounded car of the 1990s. No later saloon has been drawn for this town, so it also stands for those of the years after 2000.",
    "likely",
  ),
  "cross-14": car(
    "Crossover",
    "A tall car of the 2010s, the shape that filled the streets in those years. It is a common pattern, not a copy of any one make.",
    "likely",
  ),
};

const TAXI =
  (text: string, basis: Card["basis"], ...cites: Cite[]): Teller =>
  () => ({ title: "Taxi", text, basis, cites });
/** Cars for hire, which look like the others but for the sign on the roof. */
export const TAXIS: Record<string, Teller> = {
  "sedan-35": TAXI(
    "Taxis took over the old cab stands: the directory of 1924 lists the West End Taxi Service beside the West Cab Stand on Water Street, and that of 1936 the Star Taxi at 9 Adelaide Street. How they were marked is a guess.",
    "likely",
    CAB_STAND,
    { id: "dir-1936", page: 38 },
  ),
  "sedan-50": TAXI(
    "A photograph of 1952 shows the six cabs of the O.K. Taxi stand on George Street, all big pale cars of the year with a sign on the roof. This is not a copy of any one make.",
    "photo",
    CITY("01-22-001"),
  ),
  "sedan-60": TAXI(
    "A colour photograph of Water Street in 1962 shows a red taxi with a sign on its roof. This is not a copy of any one make.",
    "photo",
    WATER_1962,
  ),
  "sedan-72": TAXI(
    "The directory of 1970 lists Dave Gulliver’s cabs at 3 Adelaide Street. This is not a copy of any one make.",
    "likely",
    { id: "dir-1970", page: 619 },
  ),
  "sedan-88": TAXI("Taxis stood downtown day and night. The look of this one is a guess.", "guess"),
};
