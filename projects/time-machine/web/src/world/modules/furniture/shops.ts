import * as THREE from "three";

import { keepers, type Shops } from "../../../data/shops";
import { END } from "../../../years";
import { pick, type Rng, type V3 } from "../../buildings/mesher";
import { shopCard } from "./cards";
import {
  bottleCrate,
  broomBundle,
  brooms,
  bootString,
  basket,
  carcass,
  cartons,
  chair,
  coil,
  crate,
  flourBarrel,
  hams,
  hung,
  keg,
  kettle,
  oilskin,
  openBarrel,
  pail,
  puncheon,
  rabbits,
  roll,
  sack,
  sackLying,
  saltFish,
  scrap,
  shovels,
  stove,
  stovePipes,
  table,
  teaChest,
  trunk,
  tub,
  wheel,
  type Heaped,
} from "./goods";
import { barberPole, clock, guard } from "./iron";
import { C, SURE, type RGB, type Shape } from "./mesh";
import { print, sizeOf } from "./paper";
import { awning, blind, board, easel, LEAN, rail, shutters } from "./shopware";
import type { Plan, Shopfront, Wall } from "./site";

/** What a shop sold, as far as it shows on the street. */
export type Trade =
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
  | "none";
const TRADES: [RegExp, Trade][] = [
  [/butch|meat|poultry/i, "butcher"],
  [/tinsm|plumb|hardware|stove|electric|fitter/i, "hardware"],
  [/shoe|boot|saddl|harness/i, "shoes"],
  [/blacksm|wheel|carriage/i, "smith"],
  [/sail/i, "sails"],
  [/bak|confect|fruit|candy|aerated|ice cream/i, "baker"],
  [/barber|hairdr/i, "barber"],
  [/watch|jewel/i, "watch"],
  [/drug|chemi/i, "drugs"],
  [/second.?hand|upholst|furniture|bedding|auction|undertak|funeral/i, "furniture"],
  [/wine|spirit|liquor|saloon|tavern|beer/i, "spirits"],
  [/print|station|book/i, "paper"],
  [/laundry|teacher|tuner|taxi|photo|beauty|insur|agent/i, "none"],
  [/boarding|restaur|lunch|caf[eé]|grill|hotel|, prop/i, "meals"],
  [/tailor|dry goods|draper|millin|cloth|ladies|gents|fancy|fashion/i, "cloth"],
];
const tradeOf = (text: string): Trade => TRADES.find(([r]) => r.test(text))?.[1] ?? "grocer";

type Way = { rise?: number; tip?: [number, number]; spin?: number; hue?: RGB; lie?: number };
/** Sets things out along one wall. Places are metres along it and out from it. */
export class Stall {
  constructor(
    readonly plan: Plan,
    readonly wall: Wall,
    readonly r: Rng,
    private sure: number,
  ) {}
  at(s: number, out: number): [number, number] {
    const { wall: w } = this;
    return [w.x + w.dx * s + w.nx * out, w.y + w.dy * s + w.ny * out];
  }
  /** On the ground, or `rise` above it on top of something. Gives where it stands. */
  stand(shape: Shape, s: number, out: number, o: Way = {}): THREE.Matrix4 {
    const [x, y] = this.at(s, out),
      { plan, wall } = this,
      at = plan.pose(x, y, wall.nx, wall.ny, { lie: 0.9, ...o });
    plan.put("small", shape, at, this.sure, {
      hue: o.hue,
      foot: plan.floor(x, y),
      own: wall.b.sid,
    });
    return at;
  }
  /** Lying on its side with its end to the right or left of whoever faces the wall, as casks lie along a kerb. */
  along(shape: Shape, s: number, out: number, rise: number) {
    return this.stand(shape, s, out, { rise, tip: [0, Math.PI / 2] });
  }
  /** Fixed to the wall at a height above sea level. */
  fix(shape: Shape, s: number, h: number, out = 0.05, o: Way = {}) {
    const [x, y] = this.at(s, out),
      { plan, wall } = this;
    plan.put("small", shape, plan.pose(x, y, wall.nx, wall.ny, { h, ...o }), this.sure, {
      hue: o.hue,
      own: wall.b.sid,
    });
  }
  /** A print on something that stands: where on it, tipped back by `tip` and turned by `turn`. */
  label(name: string, on: THREE.Matrix4, at: V3, tip = 0, turn = 0, k = 1) {
    this.plan.put(
      "paper",
      print(name, k === 1 ? {} : { k }),
      on
        .clone()
        .multiply(
          new THREE.Matrix4()
            .makeRotationFromEuler(new THREE.Euler(tip, 0, turn))
            .setPosition(...at),
        ),
      this.sure,
      { own: this.wall.b.sid },
    );
  }
  /** Iron rails along the wall, falling with the street, where nothing juts out of the house. Tells whether they were put up. */
  rails(a: number, b: number, out: number, spikes: boolean): boolean {
    const { plan, wall } = this,
      w = Math.round((b - a) * 10) / 10,
      mid = (a + b) / 2,
      foot = (s: number) => plan.floor(...this.at(s, out));
    for (let s = a + 0.1; s < b; s += 0.25)
      if (!plan.free(...this.at(s, out), 0.06, 0.55)) return false;
    const at = plan.pose(...this.at(mid, out), wall.nx, wall.ny, { h: (foot(a) + foot(b)) / 2 });
    at.elements[1] = (foot(b) - foot(a)) / (b - a);
    plan.put("small", guard(w, spikes), at, this.sure);
    for (const s of [a + w / 4, b - w / 4]) plan.hold(...this.at(s, out - 0.05), w / 4);
    return true;
  }
  /** Metres from the footway at a place up to a height above sea level. */
  high(s: number, h: number, out = 0.3) {
    const [x, y] = this.at(s, out);
    return h - this.plan.floor(x, y);
  }
}

const GREENS: Heaped[] = ["potatoes", "turnips", "cabbage", "apples", "onions"],
  BOX: RGB = [0.3, 0.23, 0.14],
  CLOTH: RGB[] = [
    [0.42, 0.39, 0.33],
    [0.055, 0.075, 0.14],
    [0.21, 0.035, 0.03],
    [0.09, 0.085, 0.08],
    [0.24, 0.2, 0.14],
    [0.1, 0.13, 0.1],
  ],
  POP: RGB[] = [
    [0.055, 0.13, 0.08],
    [0.1, 0.045, 0.02],
    [0.2, 0.24, 0.24],
  ];
const STENCILS = ["biscuit", "milk", "soapbox"] as const,
  SIGNS: [string, number, number][] = [
    ["tobacco", 1880, 1950],
    ["tea", 1890, 1950],
    ["plug", 1885, 1950],
    ["soap", 1885, 1950],
    ["drinks", 1938, 1975],
  ];

/** Something set out against the wall: how much of it it takes, in metres, and how it stands. None comes further out than half a metre, which leaves the footway free. */
type Good = [wide: number, set: (t: Stall, s: number, year: number) => void];
/** Stencilled on the head of a flour barrel. */
const lid = (t: Stall, name: string, on: THREE.Matrix4) =>
  t.label(name, on, [0, 0.698, 0], -Math.PI / 2, t.r() * 6);
const box = (t: Stall, s: number, w = 0.56, h = 0.34, rise = 0, out = 0.27) => {
  const on = t.stand(crate(w, h, 0.38, BOX), s, out, { rise, spin: (t.r() - 0.5) * 0.16 });
  if (t.r() < 0.6)
    t.label(
      pick(
        t.r,
        [...STENCILS].map((n) => [n, 1] as const),
      ),
      on,
      [0, h * 0.5, 0.193],
      0,
      0,
      0.74,
    );
};
const GOODS = {
  barrels: [
    1.12,
    (t, s) => {
      const { r } = t;
      const on = t.stand(flourBarrel(), s - 0.28, 0.32, { spin: r() * 6 });
      if (r() < 0.6) lid(t, r() < 0.7 ? "flour" : "pork", on);
      t.stand(openBarrel(GREENS[Math.floor(r() * 5)]), s + 0.28, 0.33, { spin: r() * 6 });
    },
  ],
  barrel: [
    0.56,
    (t, s) => {
      const { r } = t;
      if (r() < 0.55) {
        const on = t.stand(flourBarrel(), s, 0.32, { spin: r() * 6 });
        if (r() < 0.5) lid(t, "flour", on);
        else if (r() < 0.6)
          t.stand(basket(0.2, r() < 0.5 ? "potatoes" : null), s, 0.32, {
            rise: 0.735,
            spin: r() * 6,
          });
      } else t.stand(openBarrel(GREENS[Math.floor(r() * 5)]), s, 0.32, { spin: r() * 6 });
    },
  ],
  sacks: [
    1.1,
    (t, s) => {
      const { r } = t;
      t.stand(sack(), s - 0.26, 0.25, { tip: [-0.12, 0.05], spin: (r() - 0.5) * 0.7 });
      if (r() < 0.6)
        t.stand(sack(C.sack, 0.93), s + 0.24, 0.26, {
          tip: [-0.1, -0.07],
          spin: (r() - 0.5) * 0.8,
        });
      else
        for (const h of [0, 0.19])
          t.stand(sackLying(), s + 0.26, 0.24, { rise: h, spin: (r() - 0.5) * 0.3 });
    },
  ],
  boxes: [
    0.75,
    (t, s) => {
      box(t, s, 0.62, 0.36);
      if (t.r() < 0.75) box(t, s + (t.r() - 0.5) * 0.1, 0.52, 0.3, 0.375, 0.25);
    },
  ],
  greens: [
    0.75,
    (t, s) => {
      const { r } = t;
      box(t, s, 0.6, 0.36, 0, 0.24);
      t.stand(crate(0.58, 0.2, 0.4, C.stave, 0, GREENS[Math.floor(r() * 5)]), s, 0.27, {
        rise: 0.38,
        tip: [0.2, 0],
      });
    },
  ],
  tea: [
    0.62,
    (t, s) => {
      t.stand(teaChest(), s, 0.27, { spin: (t.r() - 0.5) * 0.3 });
      if (t.r() < 0.5)
        t.stand(basket(0.19, GREENS[Math.floor(t.r() * 5)]), s, 0.27, { rise: 0.525 });
    },
  ],
  brooms: [0.46, (t, s) => t.stand(brooms(), s, 0.17, { tip: [-0.09, 0], lie: 0 })],
  shovels: [0.45, (t, s) => t.stand(shovels(), s, 0.2, { tip: [-0.13, 0], lie: 0 })],
  basket: [
    0.55,
    (t, s) => t.stand(basket(0.25, GREENS[Math.floor(t.r() * 5)]), s, 0.29, { spin: t.r() * 6 }),
  ],
  sign: [
    0.72,
    (t, s, year) => {
      const can = SIGNS.filter(([, a, b]) => year >= a && year < b);
      if (!can.length) return;
      leaning(t, can[Math.floor(t.r() * can.length)][0], s);
    },
  ],
  fish: [
    0.6,
    (t, s) => {
      box(t, s, 0.56, 0.32);
      t.stand(saltFish(), s, 0.27, { rise: 0.335, spin: t.r() * 3 });
    },
  ],
  tubs: [
    0.85,
    (t, s) => {
      t.stand(tub(), s - 0.05, 0.36, { spin: t.r() * 6 });
      t.stand(pail(), s + 0.02, 0.35, { rise: 0.02 });
      if (t.r() < 0.7) t.stand(pail(), s + 0.4, 0.22, { spin: t.r() * 6 });
    },
  ],
  pails: [
    0.62,
    (t, s) => {
      for (const [x, h] of [
        [-0.16, 0],
        [0.16, 0],
        [-0.16, 0.06],
        [-0.16, 0.12],
        [0.16, 0.06],
      ])
        t.stand(pail(), s + x, 0.2, { rise: h, spin: t.r() * 6 });
    },
  ],
  pipes: [0.5, (t, s) => t.stand(stovePipes(), s - 0.08, 0.16)],
  stove: [
    0.85,
    (t, s) => {
      t.stand(stove(), s, 0.29);
      if (t.r() < 0.7) t.stand(kettle(), s + 0.1, 0.29, { rise: 0.552, spin: t.r() * 6 });
    },
  ],
  rope: [
    0.66,
    (t, s) => {
      t.stand(coil(), s, 0.3);
      if (t.r() < 0.5) t.stand(coil(0.22), s + 0.02, 0.3, { rise: 0.33 });
    },
  ],
  duck: [
    1.1,
    (t, s) => {
      for (const [x, h, o] of [
        [0, 0, 0.14],
        [0.03, 0, 0.33],
        [-0.02, 0.165, 0.235],
      ])
        t.stand(roll([0.46, 0.42, 0.34]), s + x, o, { rise: h });
    },
  ],
  wheel: [
    1.25,
    (t, s) => {
      t.stand(wheel(), s, 0.3, { tip: [-0.15, 0], lie: 0 });
      if (t.r() < 0.5)
        t.stand(wheel(0.5, [0.05, 0.075, 0.12]), s + 0.12, 0.42, { tip: [-0.17, 0.3], lie: 0 });
    },
  ],
  scrap: [1.1, (t, s) => t.stand(scrap(), s, 0.36, { lie: 0 })],
  quench: [0.6, (t, s) => t.stand(openBarrel("none"), s, 0.32)],
  kegs: [
    0.95,
    (t, s) => {
      t.stand(keg(), s - 0.23, 0.27, { spin: t.r() * 6 });
      t.stand(keg(), s + 0.23, 0.27, { spin: t.r() * 6 });
      if (t.r() < 0.5) t.stand(keg(), s, 0.27, { rise: 0.565, spin: t.r() * 6 });
    },
  ],
  puncheon: [0.9, (t, s) => t.stand(puncheon(), s, 0.46, { spin: t.r() * 6 })],
  bottles: [
    0.55,
    (t, s) => {
      const n = 1 + Math.floor(t.r() * 3),
        hue = POP[Math.floor(t.r() * 3)];
      for (let i = 0; i < n; i++)
        t.stand(bottleCrate(hue), s + (t.r() - 0.5) * 0.04, 0.22, {
          rise: i * 0.265,
          spin: (t.r() - 0.5) * 0.1,
        });
    },
  ],
  cartons: [1.05, (t, s) => t.stand(cartons(), s + 0.18, 0.24)],
  chairs: [
    1.05,
    (t, s) => {
      t.stand(chair(), s - 0.25, 0.3, { spin: 0.2 });
      t.stand(chair([0.22, 0.14, 0.07]), s + 0.27, 0.3, { spin: -0.35 });
    },
  ],
  table: [
    1.15,
    (t, s) => {
      t.stand(table(), s, 0.34);
      if (t.r() < 0.6) t.stand(chair(), s, 0.36, { rise: 1.21, tip: [Math.PI, 0] });
    },
  ],
  trunks: [
    0.95,
    (t, s) => {
      t.stand(trunk(), s, 0.29);
      if (t.r() < 0.5) t.stand(crate(0.6, 0.26, 0.34, [0.07, 0.05, 0.04]), s, 0.28, { rise: 0.5 });
    },
  ],
  news: [
    0.6,
    (t, s, year) =>
      leaning(
        t,
        (year >= 1914 && year < 1919) || (year >= 1939 && year < 1946) ? "war" : "news",
        s,
      ),
  ],
  meals: [0.65, (t, s) => stands(t, "meals", s)],
  prices: [0.65, (t, s) => stands(t, "prices", s)],
  ices: [0.65, (t, s) => stands(t, "ices", s)],
  open: [0.65, (t, s) => stands(t, "open", s)],
} satisfies Record<string, Good>;
/** A painted board leaning on the wall. */
function leaning(t: Stall, name: string, s: number) {
  const [w, h] = sizeOf(name);
  t.label(name, t.stand(board(w, h), s, 0.17, { tip: [-0.2, 0], lie: 0 }), [
    0,
    h / 2 + 0.015,
    0.016,
  ]);
}
/** A board on legs. */
function stands(t: Stall, name: string, s: number) {
  const [w, h] = sizeOf(name),
    up = 0.16 + h / 2,
    a = Math.sin(LEAN),
    b = Math.cos(LEAN);
  t.label(
    name,
    t.stand(easel(w, h), s, 0.3, { lie: 0 }),
    [0, up * b + 0.016 * a, 0.21 - up * a + 0.016 * b],
    -LEAN,
  );
}

/** What each trade set out, and in which years. */
const WALL: Record<Trade, [name: keyof typeof GOODS, from: number, to: number, share?: number][]> =
  {
    grocer: [
      ["barrels", 1850, 1934, 2],
      ["barrel", 1850, 1942, 2],
      ["sacks", 1850, 1946, 1.5],
      ["boxes", 1850, 1960, 2],
      ["greens", 1850, 1968, 1.6],
      ["tea", 1850, 1938],
      ["brooms", 1850, 1938],
      ["basket", 1850, 1940],
      ["sign", 1885, 1960, 1.2],
      ["fish", 1850, 1938, 0.7],
      ["bottles", 1925, 1985, 1.4],
      ["cartons", 1945, END],
      ["prices", 1925, 1965],
      ["ices", 1912, 1975, 0.6],
      ["open", 1975, END, 1.6],
    ],
    butcher: [
      ["quench", 1850, 1930],
      ["barrel", 1850, 1930],
      ["tubs", 1880, 1935, 0.5],
      ["boxes", 1850, 1955],
      ["prices", 1920, 1970],
    ],
    hardware: [
      ["tubs", 1865, 1965, 2],
      ["pails", 1865, 1965, 2],
      ["pipes", 1850, 1950, 1.5],
      ["stove", 1850, 1940],
      ["shovels", 1850, 1975],
      ["rope", 1850, 1950, 0.7],
      ["brooms", 1870, 1960, 0.6],
    ],
    shoes: [["boxes", 1850, 1930, 0.5]],
    smith: [
      ["wheel", 1850, 1938, 2],
      ["scrap", 1850, 1950, 1.5],
      ["quench", 1850, 1935],
    ],
    sails: [
      ["duck", 1850, 1945],
      ["rope", 1850, 1945, 1.4],
    ],
    baker: [
      ["boxes", 1850, 1960],
      ["bottles", 1890, 1975, 1.6],
      ["basket", 1850, 1930],
      ["ices", 1908, 1975, 1.4],
      ["sign", 1885, 1955],
    ],
    barber: [],
    watch: [],
    drugs: [],
    furniture: [
      ["chairs", 1850, 1985, 1.6],
      ["table", 1850, 1985],
      ["trunks", 1850, 1945],
      ["stove", 1860, 1955],
      ["duck", 1860, 1930, 0.5],
    ],
    spirits: [
      ["kegs", 1850, 1917, 1.5],
      ["puncheon", 1850, 1917],
      ["bottles", 1885, 1917],
    ],
    paper: [
      ["news", 1880, 1955, 2],
      ["boxes", 1850, 1940, 0.6],
    ],
    meals: [
      ["meals", 1905, 1985, 1.6],
      ["boxes", 1880, 1955, 0.6],
      ["bottles", 1930, 1985],
    ],
    cloth: [
      ["trunks", 1850, 1940],
      ["boxes", 1850, 1945],
    ],
    none: [],
  };
/** What is hung from a rail under the name board, and how far apart. */
const HANG: Partial<
  Record<
    Trade,
    {
      from: number;
      to: number;
      gap: number;
      odds: number;
      set: (t: Stall, s: number, h: number, i: number) => void;
    }
  >
> = {
  butcher: {
    from: 1850,
    to: 1945,
    gap: 0.42,
    odds: 0.8,
    set: (t, s, h, i) =>
      t.fix(i % 3 === 1 ? hams(2) : carcass(i % 2 ? 0.8 : 1), s, h, 0.24, { spin: t.r() * 3 }),
  },
  cloth: {
    from: 1850,
    to: 1955,
    gap: 0.62,
    odds: 0.6,
    set: (t, s, h) =>
      t.fix(
        hung(
          0.52,
          [0.9, 1.1, 1.25][Math.floor(t.r() * 3)],
          CLOTH[Math.floor(t.r() * CLOTH.length)],
        ),
        s,
        h,
        0.24,
      ),
  },
  shoes: {
    from: 1850,
    to: 1935,
    gap: 0.8,
    odds: 0.7,
    set: (t, s, h) => t.fix(bootString(3), s, h, 0.24),
  },
  hardware: {
    from: 1860,
    to: 1950,
    gap: 0.36,
    odds: 0.55,
    set: (t, s, h, i) =>
      t.fix(i % 2 ? kettle() : pail(), s, h - (i % 2 ? 0.27 : 0.42), 0.24, { spin: t.r() * 6 }),
  },
  sails: {
    from: 1885,
    to: 1945,
    gap: 0.7,
    odds: 0.6,
    set: (t, s, h) => t.fix(oilskin(), s, h, 0.24),
  },
};

/** Goods along the kerb, where carts were loaded: how far they reach along it, and how they lie. */
function atKerb(t: Stall, s: number, out: number, year: number) {
  const { r } = t,
    turn = r();
  if (turn < 0.45) {
    // Three casks on their sides end to end, one on its end, and a box on top (W. Bowman's, 51 New Gower Street, 1910s).
    for (let i = 0; i < 3; i++) {
      const on = t.along(
        i === 1 ? openBarrel("none") : flourBarrel(),
        s - 0.42 + i * 0.75,
        out + (r() - 0.5) * 0.06,
        0.262,
      );
      if (!i) lid(t, r() < 0.5 ? "pork" : "flour", on);
    }
    t.stand(crate(0.5, 0.26, 0.36, BOX), s - 0.1, out, { rise: 0.525, spin: 0.2 });
    if (r() < 0.7) t.stand(flourBarrel(), s + 1.42, out + 0.02, { spin: r() * 6 });
  } else if (turn < 0.8 || year > 1930) {
    // A cart-load of boxes, and a barrel by them (B. & T. Mitchell's, 318 Water Street, 1880s).
    for (const [x, h] of [
      [-0.62, 0],
      [0, 0],
      [0.61, 0],
      [-0.6, 0.35],
      [0.02, 0.35],
      [-0.3, 0.7],
    ])
      if (h < 0.6 || r() < 0.6) box(t, s + x, 0.58, 0.33, h, out);
    if (r() < 0.6) t.stand(flourBarrel(), s + 1.2, out, { spin: r() * 6 });
  } else
    for (const [x, h] of [
      [-0.4, 0],
      [0.42, 0],
      [0, 0.18],
      [-0.4, 0.19],
      [0.36, 0.36],
      [-0.32, 0.38],
    ])
      t.stand(sackLying(r() < 0.3 ? C.canvas : C.sack), s + x, out, {
        rise: h,
        spin: (r() - 0.5) * 0.25,
      });
}

const STRIPES: [RGB, RGB | null][] = [
  [[0.6, 0.56, 0.47], null],
  [
    [0.6, 0.56, 0.47],
    [0.045, 0.085, 0.06],
  ],
  [
    [0.6, 0.57, 0.5],
    [0.2, 0.035, 0.03],
  ],
  [
    [0.62, 0.59, 0.52],
    [0.05, 0.07, 0.15],
  ],
  [[0.5, 0.45, 0.36], null],
];
const by = (list: [number, number][], year: number) =>
  list.filter(([y]) => y <= year).pop()?.[1] ?? 0;

type Keeper = Shops[string][number];
/** How much is put out of doors this year and in this weather. */
interface Sky {
  out: number;
  wet: boolean;
  dark: boolean;
}

/** Everything outside the shops of one year: goods by trade, what hangs over the windows, and the signs some trades put out. */
export function* shops(plan: Plan, names: Shops): Generator<void> {
  const { year, winter, weather } = plan,
    dark = weather === "evening",
    sky = {
      wet: weather === "rain",
      dark,
      out:
        by(
          [
            [1850, 0.5],
            [1880, 0.62],
            [1922, 0.5],
            [1940, 0.36],
            [1958, 0.26],
            [1972, 0.18],
          ],
          year,
        ) *
        (winter ? 0.6 : 1) *
        (dark ? 0.55 : 1),
    };
  let n = 0;
  for (const wall of plan.walls) {
    if (!wall.shops.length) continue;
    const list = keepers(names, wall.b.b.place, year, wall.b.signs.length);
    for (const shop of wall.shops) {
      new Front(
        plan,
        wall,
        shop,
        list[shop.board] ?? (shop.board ? undefined : list[0]),
        sky,
      ).dress();
      if (++n % 6 === 0) yield;
    }
  }
}

/** One shopfront being dressed. Each kind of thing has dice of its own, so that a shower or nightfall does not shuffle the rest. */
class Front {
  private name: string;
  private trade: Trade;
  private known: boolean;
  private walk: number;
  private door: number | undefined;
  private shut: boolean;
  constructor(
    private plan: Plan,
    private wall: Wall,
    private shop: Shopfront,
    private keeper: Keeper | undefined,
    private sky: Sky,
  ) {
    this.name = `shop ${wall.b.b.place}${shop.board}${wall.first}${keeper?.[2] ?? Math.floor(plan.year / 12)}`;
    const { r } = this.stall("trade");
    this.trade = keeper ? tradeOf(keeper[3]) : r() < 0.5 ? "grocer" : "none";
    this.known = !!keeper?.[3];
    this.walk = wall.side.walk;
    this.door = wall.doors.find((d) => d > shop.s0 && d < shop.s1);
    this.shut = sky.dark && plan.year < 1912 && this.stall("shut").r() < 0.45;
  }

  dress() {
    this.goods();
    this.hanging();
    this.jambs();
    this.kerb();
    this.signs();
    this.rails();
    if (this.shut) this.shutters();
    else this.shade();
  }

  private stall(part: string) {
    return new Stall(
      this.plan,
      this.wall,
      this.plan.random(`${this.name}${part}`),
      this.known ? SURE.likely : SURE.guess,
    );
  }
  private card(what: Parameters<typeof shopCard>[0] = this.trade) {
    return shopCard(what, this.known, !!this.keeper, this.plan.year);
  }
  /** What can be clicked: `wide` along the wall and from the wall to twice `out`, from the ground or from the height `h0` above sea level. */
  private tell(
    t: Stall,
    s: number,
    out: number,
    wide: number,
    h: number,
    card = this.card(),
    h0?: number,
    deep = out,
  ) {
    const [x, y] = t.at(s, out);
    this.plan.tell(x, y, h0 ?? this.plan.floor(x, y), h, deep, card, [
      this.wall.dx,
      this.wall.dy,
      wide / 2,
    ]);
  }
  /** The wall between the doors, less what the steps take, and less the corner where somebody may lean. */
  private stretches(gap: number, end: number) {
    const {
        wall,
        shop: { s0, s1 },
      } = this,
      a = Math.max(s0, end),
      b = Math.min(s1, wall.L - end),
      out: [number, number][] = [];
    let from = a;
    for (const d of wall.doors.filter((q) => q > s0 - 1 && q < s1 + 1).sort((p, q) => p - q)) {
      if (d - gap - from > 0.4) out.push([from, d - gap]);
      from = Math.max(from, d + gap);
    }
    if (b - from > 0.4) out.push([from, b]);
    return out;
  }

  /** Set out along the foot of the wall. */
  private goods() {
    const { plan, trade, sky } = this,
      { year } = plan,
      t = this.stall("goods"),
      { r } = t,
      list = WALL[trade].filter(([, a, b]) => year >= a && year < b),
      room = this.walk ? 0.55 : 0.42;
    if (!list.length || this.shut || r() > sky.out * (this.keeper ? 1.25 : 0.7)) return;
    for (const [a, b] of this.stretches(0.82, 0.62))
      for (let s = a, last = ""; b - s > 0.45 && r() < 0.8;) {
        const fits = list.filter(
          ([k]) => GOODS[k][0] <= b - s && k !== last && (room > 0.5 || GOODS[k][0] < 0.8),
        );
        if (!fits.length) break;
        const name = pick(
            r,
            fits.map(([k, , , q]) => [k, q ?? 1] as const),
          ),
          [w, set] = GOODS[name],
          mid = s + w / 2;
        if (plan.free(...t.at(mid, 0.45), 0.2, 0.6)) {
          set(t, mid, year);
          plan.hold(...t.at(mid, 0.28), 0.3, false);
          for (const q of [-1, 1]) plan.solid.push([...t.at(mid + q * w * 0.25, 0.2), w * 0.28]);
          this.tell(t, mid, 0.27, w, 1.1);
          last = name;
        }
        s += w + 0.06 + r() * 0.5;
      }
  }

  /** Hung from a rail under the name board. */
  private hanging() {
    const {
        trade,
        sky,
        plan: { year },
      } = this,
      t = this.stall("hang"),
      { r } = t,
      h = HANG[trade],
      y = this.shop.head - 0.05;
    if (!h || year < h.from || year >= h.to || sky.wet || sky.dark || r() > h.odds) return;
    for (const [a, b] of this.stretches(0.66, 0.35)) {
      const w = Math.min(2.4, b - a - 0.1),
        mid = (a + b) / 2,
        k = Math.floor(w / h.gap);
      if (k < 1 || t.high(mid, y) < 1.75) continue;
      t.fix(rail(w), mid, y);
      for (let i = 0; i < k; i++) if (r() < 0.85) h.set(t, mid + (i - (k - 1) / 2) * h.gap, y, i);
      this.tell(t, mid, 0.2, Math.min(w, 1.2), 1.1, this.card(), y - 1.05);
    }
  }

  /** By the door: a bundle of brooms (W. Bowman's, 51 New Gower Street), and in winter rabbits (J. Nugent's, 65 New Gower Street). */
  private jambs() {
    const {
        door,
        trade,
        plan: { year, winter },
        wall,
        shop: { head },
      } = this,
      t = this.stall("jambs"),
      { r } = t;
    if (door === undefined || this.shut) return;
    const broom = r(),
      side = r() < 0.5 ? -1 : 1,
      h = head - 0.05,
      s = door + side * 0.7;
    if (trade === "grocer" && winter && year < 1938 && r() < 0.35) {
      for (const q of [-1, 1])
        if (r() < 0.8 && t.high(door + q * 0.68, head) > 1.7) {
          t.fix(rabbits(2), door + q * 0.68, head - 0.12, 0.1);
          this.tell(t, door + q * 0.68, 0.1, 0.3, 0.7, this.card(), head - 0.8);
        }
    } else if (
      (trade === "grocer" || trade === "hardware") &&
      year < 1940 &&
      broom < this.sky.out * 0.45 &&
      s > 0.15 &&
      s < wall.L - 0.15 &&
      t.high(s, h) > 1.9
    ) {
      t.fix(broomBundle(), s, h, 0.06);
      this.tell(t, s, 0.12, 0.35, 1.4, this.card(), h - 1.35);
    }
  }

  /** At the kerb, where carts were loaded. */
  private kerb() {
    const {
        plan,
        walk,
        wall,
        shop: { s0, s1 },
      } = this,
      t = this.stall("kerb"),
      { r } = t;
    if (
      !["grocer", "spirits", "cloth", "furniture"].includes(this.trade) ||
      walk < 1.8 ||
      plan.year >= 1944 ||
      this.shut ||
      r() > this.sky.out * 0.42
    )
      return;
    const o = walk - 0.16,
      s = s0 + 1 + r() * Math.max(0, s1 - s0 - 2.4);
    if (
      ![-0.9, -0.3, 0.3, 0.9, 1.5].every((d) => {
        const p = t.at(s + d, o);
        return plan.free(...p, 0.28, 1.85) && plan.ctx.street(...p)[0] === wall.side.street;
      })
    )
      return;
    atKerb(t, s, o, plan.year);
    for (const d of [-0.8, -0.1, 0.6, 1.3]) plan.hold(...t.at(s + d, o), 0.34);
    for (const d of [-0.5, 0.7]) this.tell(t, s + d, o, 1.2, 1, this.card(), undefined, 0.3);
  }

  /** The barber's pole and the watchmaker's clock. */
  private signs() {
    const {
        plan,
        trade,
        wall,
        door,
        shop: { s0, s1, head, slot },
      } = this,
      t = this.stall("signs");
    if (door === undefined) return;
    if (trade === "barber") {
      const s = Math.min(wall.L - 0.2, Math.max(0.2, door + (door > (s0 + s1) / 2 ? -0.66 : 0.66))),
        y = head - 0.75;
      if (t.high(s, y) > 1.1) {
        t.fix(barberPole(1), s, y);
        this.tell(t, s, 0.29, 0.2, 1.2, this.card(), y - 0.1, 0.08);
      }
    }
    if (trade === "watch" && plan.year < 1965) {
      const y = slot.at[1] + slot.h / 2 + 0.75,
        [x, z] = t.at(door, 0.45),
        { dx, dy } = wall;
      t.fix(clock(), door, y);
      for (const q of [-1, 1])
        plan.put(
          "paper",
          print("dial"),
          plan.pose(x + dx * q * 0.056, z + dy * q * 0.056, dx * q, dy * q, { h: y }),
          this.known ? SURE.likely : SURE.guess,
        );
      this.tell(t, door, 0.45, 0.12, 0.6, this.card(), y - 0.3, 0.32);
    }
  }

  /** Rails that kept people off the plate glass. */
  private rails() {
    const { year } = this.plan,
      t = this.stall("rails"),
      { r } = t;
    if (year < 1894 || year >= 1932 || !this.walk || (r() > 0.07 && this.trade !== "drugs")) return;
    for (const [a, b] of this.stretches(0.62, 0.05))
      if (b - a > 1 && t.rails(a, b - 0.05, 0.27, r() < 0.4))
        this.tell(t, (a + b) / 2, 0.27, b - a, 0.9, this.card("guard"), undefined, 0.04);
  }

  /** Boards over the windows for the night. They have no card, so that a click still finds the house. */
  private shutters() {
    const {
        wall,
        shop: { head },
      } = this,
      t = this.stall("shutters"),
      foot = wall.b.floor + 0.55,
      tint = pick<RGB>(t.r, [
        [[0.028, 0.045, 0.036], 3],
        [[0.05, 0.032, 0.022], 2],
        [[0.11, 0.105, 0.09], 2],
        [[0.09, 0.025, 0.018], 1],
      ]);
    if (head - foot < 0.9) return;
    for (const [a, b] of this.stretches(0.62, 0.2))
      if (b - a > 0.6) t.fix(shutters(b - a - 0.1, head - foot, tint), a + 0.05, foot, 0.055);
  }

  /** Blinds and awnings against the sun, on fronts that it reaches. */
  private shade() {
    const {
        plan: { year, winter, weather },
        trade,
        wall,
        sky,
        shop: { s0, s1, head },
      } = this,
      t = this.stall("shade"),
      { r } = t,
      mid = (s0 + s1) / 2,
      y = head + 0.04,
      high = t.high(mid, y, 1),
      odds = r();
    if (
      wall.ny > 0.15 ||
      winter ||
      sky.wet ||
      (weather !== "fair" && weather !== "morning") ||
      !this.walk ||
      ["smith", "none", "barber"].includes(trade) ||
      high < 2.15 ||
      s1 - s0 < 1.8
    )
      return;
    if (year >= 1868 && year < 1896 && odds < 0.3) {
      for (const [a, b] of this.stretches(0.66, 0.1))
        if (b - a > 0.8) {
          t.fix(blind(b - a, high - 0.5), (a + b) / 2, y, 0.05);
          this.tell(t, (a + b) / 2, 0.35, b - a, high - 0.5, this.card("blind"), y - high + 0.5);
        }
    } else if (
      year >= 1896 &&
      year < 1972 &&
      odds < (year < 1930 ? 0.3 : year < 1958 ? 0.34 : 0.16)
    ) {
      const drop = Math.min(0.62, Math.max(0.2, high - 2.12)),
        [tint, stripe] = STRIPES[Math.floor(r() * STRIPES.length)];
      t.fix(awning(s1 - s0 - 0.25, 1.25, drop, tint, stripe), mid, y, 0.03);
      this.tell(t, mid, 0.63, s1 - s0 - 0.25, drop + 0.25, this.card("awning"), y - drop - 0.2);
    }
  }
}
