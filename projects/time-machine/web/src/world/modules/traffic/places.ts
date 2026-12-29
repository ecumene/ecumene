import type { XY } from "../../../data/types";
import type { Card } from "./cards";
import { CARDS } from "./cards";
import type { Dress } from "./dress";

/** A vehicle known, or likely, to have stood at a certain spot: `at` is the id of a house whose door it stood by, or a point on the plan. */
export interface Place {
  kind: string;
  at: string | XY;
  from: number;
  to: number;
  /** Only on wheels, or only once snow lies. */ when?: "wheels" | "snow";
  dress?: Partial<Dress>;
  about?: Card;
}

/** Post Office Square, on the north side of Water Street just west of Holdsworth Street, where the cabs waited. */
const STAND: XY[] = [
  [95, -109],
  [92, -115],
  [89, -121],
  [86, -127],
  [83, -133],
  [80, -139],
];
const TAXI_STAND: Card = {
  ...CARDS["tourer-20"](1920, true),
  title: "Taxi",
  text: "The directory of 1924 lists the West End Taxi Service on Post Office Square, beside the West Cab Stand. An open touring car was the usual taxi of the time; nothing is known of the cars that stood here.",
  basis: "likely",
  cites: [{ id: "dir-1924", page: 67 }],
};
const FORGE =
  "The directories list a blacksmith here in these years. That a cart waited at his door is a guess.";
const smithy = (at: string, from: number, to: number, r = 0): Place => ({
  kind: "long-cart",
  at,
  from: from - 3,
  to: to + 3,
  when: "wheels",
  dress: r ? { loose: true, crew: [], loads: [], over: 0 } : { loads: [], over: 0, laden: 0.2 },
  about: { title: "Cart at the forge", text: FORGE, basis: "guess" },
});

export const PLACES: Place[] = [
  // A photograph of the 1900s shows them in a row; the directory of 1924 still has the stand.
  ...STAND.map(
    (at, i): Place => ({
      kind: i % 3 === 1 ? "carriage" : "cab",
      at,
      from: 1893,
      to: i < 3 ? 1925 : 1920,
      when: "wheels",
    }),
  ),
  ...STAND.slice(0, 4).map(
    (at): Place => ({ kind: "sleigh", at, from: 1893, to: 1922, when: "snow" }),
  ),
  ...[3, 4, 5].map(
    (i): Place => ({ kind: "tourer-20", at: STAND[i], from: 1921, to: 1934, about: TAXI_STAND }),
  ),
  ...[0, 1].map(
    (i): Place => ({ kind: "tourer-20", at: STAND[i], from: 1926, to: 1934, about: TAXI_STAND }),
  ),
  { kind: "hearse", at: [6, -41], from: 1900, to: 1945, when: "wheels" },
  {
    kind: "long-cart",
    at: "46-newgower-57-59",
    from: 1921,
    to: 1937,
    when: "wheels",
    dress: {
      coat: [
        [0.42, 0.41, 0.38],
        [0.27, 0.26, 0.24],
        [0.5, 0.48, 0.45],
      ],
      loose: false,
    },
    about: {
      title: "Grocer’s cart",
      text: "A photograph of the 1920s shows William Bowman’s grocery on New Gower Street with his white cart horse at the door and barrels in the street. The directories list him at a few doors along here between 1913 and 1936.",
      basis: "photo",
      cites: [{ id: "photo-city-11-01-731" }, { id: "dir-1919", page: 97 }],
    },
  },
  {
    kind: "lorry-30",
    at: [218, 66],
    from: 1934,
    to: 1943,
    about: {
      title: "Truckman’s lorry",
      text: "A photograph of 1938 shows a truckman, his son and his lorry in Beck’s Cove. This one follows it, though the lorry is not a copy of any one make.",
      basis: "photo",
      cites: [{ id: "photo-city-01-66-001" }],
    },
  },
  ...[0, 1].map(
    (): Place => ({ kind: "taxi-sedan-35", at: "48-adelaide-7-9", from: 1933, to: 1940 }),
  ),
  { kind: "taxi-sedan-35", at: "41-newgower-50-52", from: 1931, to: 1937 },
  ...[0, 1].map(
    (): Place => ({ kind: "taxi-sedan-72", at: "48-adelaide-7-9", from: 1970, to: 1978 }),
  ),
  {
    kind: "box-cart",
    at: "46-queen-8-10",
    from: 1910,
    to: 1932,
    when: "wheels",
    dress: { loads: [{ part: "coal", at: [0, 0, 0.24] }], loose: false, laden: 1 },
    about: {
      title: "Coal cart",
      text: "The directories of 1919 to 1928 list coal merchants here. A plank cart like this was the usual one for coal; no photograph shows theirs, so its shape is a guess.",
      basis: "guess",
      cites: [{ id: "dir-1919" }],
    },
  },
  smithy("49-george-22", 1864, 1864),
  smithy("52a-duckworth-339", 1864, 1864, 1),
  smithy("44-lime-28", 1890, 1890, 1),
  smithy("49-george-18-20", 1894, 1904),
  smithy("46-george-36-38", 1894, 1894, 1),
  smithy("44-james-11-13", 1894, 1897),
  smithy("42-simms-11-13", 1897, 1897, 1),
  smithy("55-duckworth-342-348", 1898, 1898),
  smithy("46-george-34", 1904, 1904, 1),
  smithy("52a-duckworth-343-345", 1904, 1904),
  smithy("42-newgower-44", 1908, 1919),
  smithy("49-newgower-1-5", 1913, 1924, 1),
  smithy("43B-adelaide-24", 1928, 1932, 1),
  smithy("51a-george-a102", 1928, 1932),
  smithy("48-holdsworth-a12", 1928, 1928, 1),
  smithy("45-cartershill-15", 1928, 1928),
];
