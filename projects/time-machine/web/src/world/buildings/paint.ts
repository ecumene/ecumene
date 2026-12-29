import { pick, rng, type Rng } from "./mesher";

type Shade = readonly [string, number];
interface Period {
  from: number;
  wall: Shade[];
  /** Colour of boards that have lost their paint, and how common they are on streets and in lanes. */ bare: readonly [
    string,
    number,
    number,
  ];
  trim: Shade[];
  /** Share of houses with casings and boards in the wall colour, on streets and in lanes. */ same: readonly [
    number,
    number,
  ];
  sash: Shade[];
  door: Shade[];
  shop: Shade[];
}

/**
 * House colours by period, after data/reference/house-types.json. No colour photograph of these streets is older than about 1952: before that the colours are
 * those later writers name, and before 1892 only light and dark are known, from one photograph, so the hues are guesses.
 */
const PERIODS: Period[] = [
  {
    from: 0,
    wall: [
      ["#d9d5c7", 4],
      ["#c9a86a", 2],
      ["#d6d0b7", 2],
      ["#aeb0aa", 1],
      ["#8a4a2c", 0.5],
    ],
    bare: ["#8a8274", 3, 7],
    trim: [
      ["#4b2f1c", 3],
      ["#4a1f1a", 2],
      ["#22382c", 2],
      ["#1d1a18", 1],
    ],
    same: [0.15, 0.15],
    sash: [["#d8d2c0", 1]],
    door: [
      ["#4b2f1c", 3],
      ["#22382c", 2],
      ["#4a1f1a", 2],
    ],
    shop: [
      ["#4b2f1c", 3],
      ["#4a1f1a", 2],
      ["#22382c", 2],
      ["#1d1a18", 1],
    ],
  },
  {
    from: 1892,
    wall: [
      ["#6a2a20", 5],
      ["#1f4433", 5],
      ["#5b3a22", 4],
      ["#77797a", 3],
      ["#c9ab7c", 2],
      ["#d9d8d0", 1.5],
      ["#6f8890", 0.5],
    ],
    bare: ["#7d766a", 2, 5],
    trim: [
      ["#dcd8ca", 3],
      ["#1d1a18", 1],
      ["#c9ab7c", 1],
    ],
    same: [0.5, 0.75],
    sash: [["#e0ddd2", 1]],
    door: [
      ["#592a06", 2],
      ["#22382c", 2],
      ["#4a1f1a", 2],
      ["#1d1a18", 1],
    ],
    shop: [
      ["#22382c", 3],
      ["#4a1f1a", 3],
      ["#1d1a18", 1.5],
      ["#5a4330", 1.5],
      ["#dcd8ca", 1],
    ],
  },
  {
    from: 1950,
    wall: [
      ["#8d372d", 5],
      ["#4f6350", 4],
      ["#e6e7e2", 3],
      ["#d6d0b7", 2],
      ["#6f4432", 2],
      ["#a99577", 2],
      ["#4a4c45", 1],
      ["#8b8d8c", 1],
      ["#7c928b", 1],
      ["#c09e93", 1],
    ],
    bare: ["#7f6a43", 3, 6],
    trim: [
      ["#e6e4da", 3],
      ["#30362a", 3],
      ["#2f4a3a", 2],
      ["#9d7161", 2],
    ],
    same: [0.6, 0.6],
    sash: [
      ["#e6e4da", 3],
      ["#6e3a2c", 1],
    ],
    door: [
      ["#30362a", 2],
      ["#2f4a3a", 2],
      ["#6e3a2c", 2],
      ["#e6e4da", 1],
    ],
    shop: [
      ["#2f4a3a", 2],
      ["#e6e4da", 2],
      ["#6e3a2c", 2],
      ["#30362a", 2],
    ],
  },
  {
    from: 1970,
    wall: [
      ["#6a2a20", 5],
      ["#e9e7e0", 2.5],
      ["#970304", 1],
      ["#d8c79c", 1.5],
      ["#4f6f58", 1.5],
      ["#5b7f95", 1.2],
      ["#b698b6", 0.5],
      ["#0d423f", 1],
    ],
    bare: ["#7f6a43", 0.4, 1],
    trim: [
      ["#e9e7e0", 4],
      ["#b897a1", 1],
      ["#09133c", 1],
    ],
    same: [0.25, 0.25],
    sash: [["#e9e7e0", 1]],
    door: [
      ["#09133c", 1],
      ["#0d423f", 1],
      ["#6a2a20", 1],
      ["#e9e7e0", 1],
    ],
    shop: [
      ["#e9e7e0", 2],
      ["#0d423f", 1],
      ["#09133c", 1],
      ["#6a2a20", 1],
    ],
  },
  // The Heritage Foundation began to paint the rows it restored in bright, contrasting colours in the later 1970s, and it spread; slides of the 1980s show pastel siding, white boards and red roofs.
  {
    from: 1979,
    wall: [
      ["#b23a2e", 2],
      ["#4f86b3", 2],
      ["#d9a93f", 1.6],
      ["#4d8a74", 1.8],
      ["#e6dcc0", 1.6],
      ["#7fa3bd", 1.4],
      ["#8fae8b", 1.4],
      ["#c9766b", 1],
      ["#efece2", 1.4],
      ["#6b5a86", 0.7],
      ["#2e5f63", 1],
      ["#9a9fa3", 1.2],
    ],
    bare: ["#7f6a43", 0, 0],
    trim: [
      ["#f0eee6", 6],
      ["#233a52", 0.6],
      ["#6b2a24", 0.5],
    ],
    same: [0, 0],
    sash: [["#f0eee6", 1]],
    door: [
      ["#8c2f28", 1.4],
      ["#1d3557", 1],
      ["#e9b93f", 0.7],
      ["#2f5a45", 1],
      ["#f0eee6", 0.6],
    ],
    shop: [
      ["#f0eee6", 1],
      ["#1d3557", 1],
      ["#2f5a45", 1],
      ["#8c2f28", 1],
    ],
  },
];
/** Old brick and stone shops on Water Street, painted by the 1970s: colours seen on photographs of 1984, 2005 and 2013. Which of the others were painted is a guess. */
const PAINTED: Shade[] = [
  ["#e8e4d6", 4],
  ["#e2bd4e", 1.6],
  ["#d3c08c", 1.8],
  ["#8b9091", 1.6],
  ["#7d4a3b", 1.4],
  ["#a8483c", 1],
  ["#6d7f8d", 1],
  ["#5f7468", 0.7],
  ["#6e5468", 0.5],
];
const RENDER: Shade[] = [
  ["#d9d5c7", 4],
  ["#c4bca6", 3],
  ["#b5ae9c", 2],
  ["#c9ab7c", 1],
];

/** A colour greyed and darkened by a share k. */
const aged = (c: string, k: number) => {
  const v = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)),
    g = 0.3 * v[0] + 0.59 * v[1] + 0.11 * v[2];
  return (
    "#" +
    v
      .map((x) =>
        Math.round((x + (g - x) * k * 1.6) * (1 - k * 0.55))
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")
  );
};

export interface Coat {
  wall: string;
  trim: string;
  door: string;
  sash: string;
  shop: string;
  /** 1 freshly painted, 0 bare boards. */ coat: number;
  /** The same for the front of a brick or stone house: 0 is bare masonry. */ over: number;
  /** Colour of mineral felt and how much of it shows; 0 leaves the covering its own colour. */ roof: [
    string,
    number,
  ];
}

/** Paint of a house in a year. It was painted about every 24 years, in its own years, in the colours then in use. */
export function paint(
  place: string,
  year: number,
  built: number,
  lane: boolean,
  masonry: boolean,
): Coat {
  const first: Rng = rng(place + "cycle"),
    at = first() * 24,
    turn = Math.floor((year - at) / 24),
    done = Math.max(built, at + turn * 24),
    age = Math.min(1, Math.max(0, (year - done) / 24)),
    r = rng(place + "paint" + turn);
  const p = PERIODS.filter((q) => q.from <= Math.max(done, year >= 1892 ? 1892 : 0)).at(-1)!,
    L = lane ? 1 : 0,
    all = p.wall.reduce((s, v) => s + v[1], 0),
    share = lane ? p.bare[2] : p.bare[1],
    bare = !masonry && r() < share / (all + share);
  const later =
      masonry && year >= 1968 && rng(place + "over")() * 100 < Math.min(55, (year - 1960) * 2.4),
    wall = masonry ? pick(r, year >= 1968 ? PAINTED : RENDER) : bare ? p.bare[0] : pick(r, p.wall),
    trim = r() < p.same[L] ? wall : pick(r, p.trim),
    felt = year >= 1921 && r() < 0.2;
  // Coal smoke and weather take the edge off every colour; after the 1950s there was less smoke, and paint that held.
  const oil = Math.min(1, Math.max(0, (year - 1950) / 20)),
    worn = (c: string) => aged(c, (0.12 + 0.14 * age) * (1 - 0.6 * oil));
  return {
    over: later ? 0.95 : 0,
    wall: worn(wall),
    trim: worn(trim),
    door: worn(pick(r, p.door)),
    sash: worn(pick(r, p.sash)),
    shop: worn(pick(r, p.shop)),
    coat: bare
      ? 0.1 + 0.15 * r() + 0.35 * oil
      : 1 - (lane ? 0.55 : 0.32) * age * (0.5 + r()) * (1 - 0.7 * oil),
    roof: felt ? [r() < 0.5 ? "#5f3a30" : "#3f4a3f", 0.8] : ["#ffffff", 0],
  };
}
