import type { XY } from "../../../data/types";
import { rng, type V3 } from "../../buildings/mesher";
import { along, HALF, LONG, RISE, stairs, TREADS, TURN } from "../../ground/stairs";
import type { Card } from "./cards";
import type { Flag } from "./flags";
import { ASPHALT, at, CAST, CONCRETE, PLAIN, stand, type Pen, type RGB } from "./mesh";
import type { Props } from "./props";
import type { Tree } from "./trees";

/** City Hall went up on the cleared ground in 1970. */
const FROM = 1970,
  ALONG = 1.094;
const ABOUT_1980 = [{ id: "look-hf613" }],
  LATER = [{ id: "look-hf632" }, { id: "look-hf628" }],
  TODAY = [{ id: "listing-3-queen-2026" }, { id: "plan-2000" }];
const DECK: Card = {
  title: "City Hall’s car deck",
  basis: "photo",
  cites: ABOUT_1980,
  text: "A photograph of about 1980 shows cars parked on two levels beside City Hall, behind raw concrete with long dark openings. Its outline and height come from the laser survey of today’s ground.",
};
const clockCard = (y: number): Card => ({
  title: "Clock and thermometer",
  basis: "photo",
  cites: y < 1996 ? ABOUT_1980 : TODAY,
  text: `A pillar of raw concrete, 15 metres tall, with ${y < 1996 ? "the time and the temperature in lights at its head, as on a photograph of about 1980" : "a small red display at its head, as on a picture of April 2026. When the old lamps went is a guess"}. ${y < 1988 ? "" : "The covered walkway over New Gower Street rests on it. "}Its place and height come from the laser survey. What the lamps said is a guess.`,
});
const GUN: Card = {
  title: "Old gun",
  basis: "photo",
  cites: ABOUT_1980,
  text: "Two old guns from a ship or a fort point over the edge of City Hall’s car deck on a photograph of about 1980. They are not on the pictures of 2026; when they went is a guess.",
};
const SIGN: Card = {
  title: "Sign",
  basis: "photo",
  cites: LATER,
  text: "A sign for City Hall, the library and tourist information, as on a photograph of the late 1980s or 1990s. Its place is a guess.",
};
const flags = (y: number): Card =>
  y < 1987
    ? {
        title: "Flags",
        basis: "photo",
        cites: ABOUT_1980,
        text:
          y < 1980
            ? "Flag masts stand in front of City Hall on a photograph of about 1980. Which flags flew is a guess: the Canadian flag, and the Union Jack, which was the flag of the province until 1980."
            : "Flag masts stand in front of City Hall on a photograph of about 1980. Which flags flew is a guess: the Canadian flag, and the flag of the province, new in 1980.",
      }
    : {
        title: "Flags of the provinces",
        basis: "photo",
        cites: LATER,
        text: "A row of flags stands on the deck in photographs of the late 1980s or 1990s. They are drawn simply here, and their order is a guess.",
      };

/** Foot of the deck's wall, from City Hall round to where it runs into the hill. Its top is 16.1 m above the sea. */
const WALL: XY[] = [
    [-0.4, 9.4],
    [3.8, 11],
    [15.5, 14],
    [29.8, 19.2],
    [33.2, 23.6],
    [35.9, 30.4],
    [42.2, 41],
    [46.3, 48.6],
    [52.4, 60],
    [55.9, 70],
    [55.4, 75.6],
    [48, 79.5],
  ],
  TOP = 16.13,
  RAIL = 0.92;
const DARK: RGB = [0.012, 0.012, 0.013],
  IRON: RGB = [0.03, 0.03, 0.032];
const SEGMENT: Record<string, string> = {
  0: "abcdef",
  1: "bc",
  2: "abged",
  3: "abgcd",
  4: "fgbc",
  5: "afgcd",
  6: "afgedc",
  7: "abc",
  8: "abcdefg",
  9: "abcdfg",
  C: "afed",
};

const STEPS: Card = {
  title: "Public steps",
  basis: "likely",
  cites: [{ id: "plan-2000" }, { id: "city-air" }],
  text: "Seventy-six concrete steps, about seven metres wide, climb beside the arena from its lane to the street called Barter’s Hill Place. They are on the air photograph of 2003 and on today’s map, and not on an air photograph of about 1989. Their place, width and height are measured; the landings and rails are close, not counted.",
};

/** What stands in front of City Hall, and the public steps on the other side of the arena. */
export class Hall {
  readonly flags: Flag[] = [];
  readonly trees: Tree[] = [];
  /** The raw concrete, the same as City Hall's: buff when new, greyer later. */
  private get raw(): RGB {
    return this.year < 2000 ? [0.39, 0.345, 0.275] : [0.31, 0.265, 0.212];
  }
  /** `built` tells whether a building stands on a spot in this year. */
  constructor(
    private props: Props,
    private ground: (x: number, y: number) => number,
    private pen: (x: number, y: number) => Pen,
    private year: number,
    private built: (x: number, y: number) => boolean,
  ) {}

  *lay() {
    const { year } = this;
    if (year < FROM) return;
    if (year >= 2001) this.steps();
    yield;
    this.deck();
    yield;
    this.clock([4.6, -16.6]);
    if (year < 1999)
      for (const p of [
        [8.6, 17.2],
        [51.2, 70.6],
      ] as XY[])
        this.gun(p);
    if (year < 1987) {
      const own = year < 1980 ? "union" : "province";
      [
        [0.6, -26.6],
        [2, -23.9],
        [3.4, -21.2],
      ].forEach(([x, y], i) =>
        this.mast([x, y], this.ground(x, y), 8.5, ["canada", own, "canada"][i]),
      );
    } else
      [
        "canada",
        "province",
        "ns",
        "pe",
        "nb",
        "qc",
        "on",
        "mb",
        "sk",
        "ab",
        "bc",
        "canada",
      ].forEach((f, i) => {
        const t = i / 11;
        this.mast([5 + 23.4 * t, 13.1 + 8.1 * t], TOP, 7.2, f);
      });
    if (year >= 1985) this.sign([9.6, -7.5]);
    yield;
    this.plant();
  }

  private thing(
    card: Card,
    x: number,
    y: number,
    r: number,
    low: number,
    tall: number,
    solid = true,
  ) {
    this.props.things.push({ kind: "site", x, y, r, low, tall, solid, card });
  }

  /** Two decks of cars behind a wall of rough concrete with long openings. */
  private deck() {
    const { ground } = this,
      S = (x: number, y: number, h: number): V3 => [x, h, -y];
    const inner = WALL.map((p, i): XY => {
      const a = WALL[Math.max(0, i - 1)],
        b = WALL[Math.min(WALL.length - 1, i + 1)],
        L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      return [p[0] - ((b[1] - a[1]) / L) * 6, p[1] + ((b[0] - a[0]) / L) * 6];
    });
    WALL.slice(1).forEach((b, i) => {
      const a = WALL[i],
        L = Math.hypot(b[0] - a[0], b[1] - a[1]),
        d: XY = [(b[0] - a[0]) / L, (b[1] - a[1]) / L],
        n: XY = [d[1], -d[0]],
        bays = Math.max(1, Math.round(L / 5.2)),
        w = L / bays,
        p = (s: number, h: number, out = 0) =>
          S(a[0] + d[0] * s + n[0] * out, a[1] + d[1] * s + n[1] * out, h),
        g: V3 = [d[0], 0, -d[1]];
      const pen = this.pen((a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
      pen.foot = -1e9;
      // The upper deck, over the slope that the survey took for ground.
      pen
        .ink([0.16, 0.157, 0.15], ASPHALT)
        .face(
          [
            p(0, TOP),
            p(L, TOP),
            S(inner[i + 1][0], inner[i + 1][1], TOP),
            S(inner[i][0], inner[i][1], TOP),
          ],
          g,
        );
      const wall = (s0: number, s1: number, h0: number, h1: number, out = 0) => {
        if (h1 - h0 > 0.02)
          pen.face([p(s0, h0, out), p(s1, h0, out), p(s1, h1, out), p(s0, h1, out)], g);
      };
      for (let k = 0; k < bays; k++) {
        const s0 = k * w,
          s1 = s0 + w,
          low = [0, 0.5, 1].map((t) =>
            ground(
              a[0] + d[0] * (s0 + w * t) + n[0] * 0.5,
              a[1] + d[1] * (s0 + w * t) + n[1] * 0.5,
            ),
          ),
          top = Math.max(...low);
        let y = Math.min(...low) - 0.5;
        pen.shift(i * 1.7 + k * 0.83, k * 0.4).ink(this.raw, CAST);
        for (const [h0, h1] of [
          [12.45, 13.5],
          [14.6, 15.62],
        ]) {
          if (top > h0 - 0.1) continue;
          const e = 0.24,
            z = -1.1;
          pen.ink(this.raw, CAST);
          wall(s0, s1, y, h0);
          wall(s0, s0 + e, h0, h1);
          wall(s1 - e, s1, h0, h1);
          y = h1;
          // Inside: a sill, a dark ceiling, and night behind.
          pen.face([p(s0 + e, h0), p(s1 - e, h0), p(s1 - e, h0, z), p(s0 + e, h0, z)], g, 0.55);
          pen.face(
            [p(s1 - e, h0), p(s1 - e, h1), p(s1 - e, h1, z), p(s1 - e, h0, z)],
            [0, 1, 0],
            0.4,
          );
          pen.face(
            [p(s0 + e, h1), p(s0 + e, h0), p(s0 + e, h0, z), p(s0 + e, h1, z)],
            [0, 1, 0],
            0.4,
          );
          pen.ink(DARK, PLAIN);
          wall(s0 + e, s1 - e, h0, h1, z);
        }
        pen.ink(this.raw, CAST);
        wall(s0, s1, y, TOP + RAIL);
      }
      pen.face(
        [p(0, TOP + RAIL), p(L, TOP + RAIL), p(L, TOP + RAIL, -0.24), p(0, TOP + RAIL, -0.24)],
        g,
        1.12,
      );
      pen.face(
        [p(L, TOP, -0.24), p(0, TOP, -0.24), p(0, TOP + RAIL, -0.24), p(L, TOP + RAIL, -0.24)],
        [-g[0], 0, -g[2]],
        0.9,
      );
      for (let s = 0.5; s < L; s += 1.2) {
        const x = a[0] + d[0] * s - n[0] * 0.5,
          y = a[1] + d[1] * s - n[1] * 0.5;
        this.thing(
          DECK,
          x,
          y,
          0.8,
          ground(a[0] + d[0] * s + n[0], a[1] + d[1] * s + n[1]) - 0.3,
          7,
        );
      }
    });
  }

  /** The public steps, with rails up both sides and between. */
  private steps() {
    const P = stand(...along(0), 0, TURN),
      pen = (d: number) => {
        const p = this.pen(...along(d));
        p.foot = -1e9;
        return p;
      },
      rows: [number, number][] = [[0, TREADS[0].h - RISE]],
      ends: number[] = [0];
    TREADS.forEach((q, k) => {
      pen(q.at)
        .shift(k * 0.7, k * 0.3)
        .ink([0.42, 0.4, 0.35], CAST)
        .box(P, q.at, q.at + q.long + 0.03, q.h - 1.2, q.h, -HALF, HALF, "z", "y0x1");
      if (q.last) {
        rows.push([q.at + q.long, q.h]);
        ends.push(k < TREADS.length - 1 ? q.at + q.long - 1.6 : q.at + q.long);
      }
    });
    for (const z of [0.12 - HALF, -1.2, 1.2, HALF - 0.12])
      for (let i = 1; i < rows.length; i++) {
        const [a, ha] = rows[i - 1],
          [b, hb] = rows[i],
          e = ends[i],
          q = pen((a + b) / 2),
          rail = (s0: number, h0: number, s1: number, h1: number) =>
            q.rod(at(P, s0, h0, z), at(P, s1, h1, z), 0.024, 0.024, 6, false);
        q.ink([0.34, 0.35, 0.36], PLAIN, 0, 0.4, 0.4);
        for (const up of [0.92, 0.5]) {
          rail(a, ha + up, e, hb + up);
          if (e < b) rail(e, hb + up, b, hb + up);
        }
        for (const [d, h] of [
          [a, ha],
          [(a + e) / 2, (ha + hb) / 2],
          [e, hb],
        ])
          rail(d, h - 0.15, d, h + 0.92);
      }
    for (let d = 1.5; d < LONG; d += 3) {
      const [x, y] = along(d);
      this.thing(STEPS, x, y, 3.4, stairs(x, y, this.year)! - 0.4, 1.2, false);
    }
  }

  /** A thick square pillar of concrete, wider at its head, with the time on one side and the temperature on the other. The walkway to the Annex rests on it. */
  private clock([x, y]: XY) {
    const low = this.ground(x, y),
      pen = this.pen(x, y),
      P = stand(x, y, low, ALONG - Math.PI / 2),
      top = 28 - low,
      neck = 23.3 - low,
      dial = top - 4.35,
      new_ = this.year >= 1996;
    pen.foot = low;
    pen.ink(this.raw, CAST).box(P, -1.52, 1.52, -0.6, neck, -1.52, 1.52, "y");
    pen.foot = -1e9;
    pen.box(P, -1.74, 1.74, neck, top, -1.74, 1.74, "y");
    // Marks of the boards it was cast in, and the dark band the lamps sit in.
    pen.ink([0.26, 0.225, 0.18], CAST);
    for (let h = 2.4; h < neck; h += 2.4) pen.box(P, -1.535, 1.535, h, h + 0.035, -1.535, 1.535);
    pen
      .ink([0.018, 0.018, 0.02], PLAIN, 0, 0.35)
      .box(P, -1.6, 1.6, dial - 0.62, dial + 0.62, -1.78, 1.78);
    const lamp: RGB = new_ ? [1.0, 0.06, 0.03] : [1.0, 0.52, 0.07],
      small = new_ ? 0.62 : 1;
    for (const [side, words] of [
      [1, ["1", "2", ":", "4", "0"]],
      [-1, ["1", "3", "°", "C"]],
    ] as const) {
      const w = 0.42 * small,
        h = 0.78 * small,
        step = 0.56 * small,
        x0 = (-(words.length - 1) * step) / 2,
        foot = dial - h / 2,
        bar = (a: number, b: number, c: number, e: number) =>
          pen
            .ink(lamp, PLAIN, 0, 0.5)
            .box(
              P,
              side > 0 ? a : -b,
              side > 0 ? b : -a,
              foot + c,
              foot + e,
              side > 0 ? 1.78 : -1.8,
              side > 0 ? 1.8 : -1.78,
            );
      words.forEach((c, i) => {
        const m = x0 + i * step,
          t = 0.07 * small;
        if (c === ":") {
          bar(m - t / 2, m + t / 2, h * 0.26, h * 0.36);
          bar(m - t / 2, m + t / 2, h * 0.64, h * 0.74);
          return;
        }
        if (c === "°") {
          bar(m - w * 0.28, m + w * 0.1, h * 0.77, h * 0.97);
          return;
        }
        const l = m - w / 2,
          r = m + w / 2,
          mid = h / 2;
        for (const s of SEGMENT[c])
          bar(
            ...(
              {
                a: [l, r, h - t, h],
                b: [r - t, r, mid, h],
                c: [r - t, r, 0, mid],
                d: [l, r, 0, t],
                e: [l, l + t, 0, mid],
                f: [l, l + t, mid, h],
                g: [l, r, mid - t / 2, mid + t / 2],
              } as Record<string, [number, number, number, number]>
            )[s],
          );
      });
    }
    this.thing(clockCard(this.year), x, y, 1.9, low, top);
  }

  /** A cast-iron gun on a block of concrete. */
  private gun([x, y]: XY) {
    const low = TOP,
      pen = this.pen(x, y),
      P = stand(x, y, low, ALONG - Math.PI * 0.5);
    pen.foot = low;
    pen.ink(this.raw, CAST).box(P, -0.9, 0.9, -0.3, 0.32, -0.45, 0.45);
    pen.foot = -1e9;
    pen.ink([0.07, 0.05, 0.035]);
    for (const q of [-1, 1]) {
      pen.box(P, -0.75, 0.62, 0.32, 0.62, q * 0.26 - 0.05, q * 0.26 + 0.05);
      pen.box(P, -0.2, 0.3, 0.62, 0.8, q * 0.26 - 0.05, q * 0.26 + 0.05);
    }
    const up = (a: number) => 0.9 + a * 0.2,
      line: [number, number][] = [
        [-1.0, 0.05],
        [-0.92, 0.09],
        [-0.86, 0.06],
        [-0.8, 0.2],
        [-0.7, 0.215],
        [-0.66, 0.2],
        [0.05, 0.175],
        [0.08, 0.185],
        [0.12, 0.17],
        [1.05, 0.125],
        [1.12, 0.16],
        [1.22, 0.15],
      ];
    pen.ink(IRON, PLAIN, 0.2, 0.7, 0.3);
    line
      .slice(1)
      .forEach(([b, rb], i) =>
        pen.rod(
          at(P, line[i][0], up(line[i][0]), 0),
          at(P, b, up(b), 0),
          line[i][1],
          rb,
          12,
          i === 0,
        ),
      );
    pen
      .ink([0.004, 0.004, 0.004], PLAIN)
      .rod(at(P, 1.2, up(1.2), 0), at(P, 1.225, up(1.225), 0), 0.07, 0.07, 10);
    this.thing(GUN, x, y, 0.9, low, 1.4, false);
  }

  private mast([x, y]: XY, low: number, tall: number, flag: string) {
    const pen = this.pen(x, y);
    pen.foot = -1e9;
    pen
      .ink([0.62, 0.63, 0.63], PLAIN, 0, 0.35, 0.4)
      .rod([x, low - 0.3, -y], [x, low + tall, -y], 0.055, 0.03, 7);
    pen.turn(
      stand(x, y, low + tall),
      [
        [0, 0.16],
        [0.06, 0.1],
        [0.07, 0.05],
        [0, 0],
      ],
      7,
    );
    pen
      .ink([0.3, 0.29, 0.27], CONCRETE)
      .box(stand(x, y, low, ALONG), -0.2, 0.2, -0.3, 0.12, -0.2, 0.2);
    this.flags.push({ x, y, h: low + tall - 0.25, flag, wide: 1.8 });
    this.thing(flags(this.year), x, y, 0.3, low, tall + 0.2, low < TOP);
  }

  private sign([x, y]: XY) {
    const low = this.ground(x, y),
      pen = this.pen(x, y),
      P = stand(x, y, low, ALONG + Math.PI);
    pen.foot = low;
    pen.ink([0.08, 0.055, 0.035]);
    for (const q of [-0.92, 0.92]) pen.box(P, q - 0.06, q + 0.06, -0.3, 2.35, -0.06, 0.06, "y");
    for (const turn of [ALONG + Math.PI, ALONG]) {
      const Q = stand(x, y, low, turn);
      this.flags.push({
        x: x + Q.z[0] * 0.075,
        y: y - Q.z[2] * 0.075,
        h: low + 2.28,
        flag: "sign",
        wide: 1.8,
        still: [Q.x[0], -Q.x[2]],
      });
    }
    this.thing(SIGN, x, y, 0.9, low, 2.4);
  }

  /** The maple and the bushes in front, and what came up on the bank. */
  private plant() {
    const { year, ground } = this,
      r = rng("hall trees"),
      age = year - 1971,
      put = (x: number, y: number, tall: number, kind: Tree["kind"], seed: number) => {
        this.trees.push({ x, y, tall, seed, kind });
      };
    if (year >= 1975) {
      put(1.4, -6.5, Math.min(9.5, 3.4 + age * 0.26), "hall", 0);
      put(6.6, -27, Math.min(6.4, 2.6 + age * 0.17), "hall", 1);
      put(4.4, -37.4, Math.min(6.8, 2.8 + age * 0.17), "hall", 2);
    }
    if (year < 1980) return;
    const wild: XY[] = [
      [-14, 47],
      [-4, 53],
      [9, 56],
      [18, 63],
      [2, 66],
      [-20, 58],
      [28, 78],
      [14, 77],
      [-28, 40],
      [-33, 22],
      [-10, 74],
      [38, 84],
      [-6, 88],
      [6, 97],
      [-24, 78],
      [41, 107],
      [33, 128],
      [52, 122],
      [64, 148],
      [30, 104],
    ];
    // Twenty years is time enough for a few to come up by themselves.
    wild.forEach(([x, y], i) => {
      const born = 1974 + Math.floor(r() * 20),
        tall = 2.2 + (year - born) * (0.2 + r() * 0.16);
      const u = x + r() * 3 - 1.5,
        v = y + r() * 3 - 1.5;
      if (year > born + 3 && ground(x, y) > 11 && !this.built(u, v))
        put(u, v, Math.min(8.5, tall), "slope", 3 + i);
    });
  }
}
