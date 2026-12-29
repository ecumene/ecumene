import * as THREE from "three";

import type { Weather } from "../../../engine/weather";
import { get, watch } from "../../../store";
import type { Cut } from "./bank";
import { Chain, gain, type Desk } from "./desk";
import type { Place } from "./place";

const some = (a: number, b: number) => a + Math.random() * (b - a);

/** The hour next to strike in each light, summer and winter. The viewer comes a little before it, and from then on the clock runs as clocks do. */
const HOUR: Record<Weather, [summer: number, winter: number]> = {
  morning: [7, 8],
  fair: [15, 14],
  evening: [19, 16],
  overcast: [12, 12],
  rain: [12, 12],
  fog: [12, 12],
};
const BEFORE = 70 / 3600;

/**
 * The great bell of the Roman Catholic Cathedral, two tons and 5 ft 2 in across, cast in Dublin in 1850, struck the hours and half-hours; the D bell beside it, first rung on
 * 26 November 1854, was "rung for the Angelus" (Archbishop Howley, Newfoundland Quarterly, October 1905). Its note is a guess from its size. The Anglican Cathedral never got its tower,
 * and nothing found speaks of bells at Gower Street or George Street.
 */
const CATHEDRAL = new THREE.Vector3(150, 85, -645),
  BELL = 1855;
/**
 * A gun was fired at noon "from the battery on the high cliffs above the entrance" (McCrea, Lost Amid the Fogs, 1869, p. 73; almanac of 1867, p. 67) and later "from the Cabot tower" (Newfoundland Quarterly 1914).
 * It was a 32-pounder until the early 1900s and then a lighter gun, and is fired to this day (marker "Noon Day Gun" on Signal Hill).
 */
const SIGNAL_HILL = new THREE.Vector3(1970, 120, -910),
  LIGHTER = 1905;
/** Fort Amherst, at the Narrows, spoke in fog: a gun "every hour, and upon the strike of the hour" (almanac 1867, Year Book 1896), gun-cotton every twenty minutes from 1901, from 1908 a diaphone, which by
 * the notice of 1912 gave two blasts of 2 1/2 seconds, ten seconds apart, then 55 seconds of silence. The horn now there "sounds for two seconds and then falls quiet for 18" (Canadian Press, 15 December 2021);
 * that it took over about 1970 is a guess. `signal` counts through them: 0 for the hourly gun. */
const AMHERST = new THREE.Vector3(2400, 30, -215),
  signal = (year: number) => [1901, 1908, 1912, 1970].filter((y) => year >= y).length;
/** Whistles of steamers at the piers; ships leave "amid the blowing of whistles" in the Newfoundland Quarterly of 1914. McCrea saw a small one among the wharves about 1862; the last year is a guess, and so are the ships' bells. */
const STEAM = 1862,
  DIESEL = 1957;
/**
 * Trains: the "Newfoundland Railway Depôt" was at Fort William (directory of 1885-86, p. 147) and from 1903 at 495 Water Street, in the west end (Parks Canada; "New Railway Station", directory of 1904, p. 112), about a
 * kilometre from New Gower Street. The line closed in 1988. That its whistles were heard over the roofs is likely; that they gave way to horns when the ships' did is a guess.
 */
const DEPOTS: [from: number, x: number, y: number][] = [
    [1882, 789, 1012],
    [1903, -421, -789],
  ],
  RAILS = 1988;
/**
 * The Harbour Symphony, "a series of pieces written for the horns and bells of the ships in St John's harbour", was "performed daily at 12:30 p.m." while the Sound Symposium was on: in July 1983, in 1984 "and every second
 * year thereafter" (Canadian Encyclopedia). The piece here is made up for this site. Each line is a ship: its horn, how fast that is played, where it lies, and a letter for each beat: L a long blast, s a short one, b a stroke of its bell.
 */
const symposium = (year: number) => year === 1983 || (year > 1983 && year % 2 === 0),
  NOON_TOOT = 12.5,
  BEAT = 0.8;
const PIECE: [horn: number, rate: number, x: number, y: number, line: string][] = [
  [
    0,
    0.84,
    560,
    -250,
    "L           L                               s   s   s   s   s   s   s   s   L       L         L",
  ],
  [
    0,
    1,
    335,
    45,
    "L       b b     L              b b b          s   s   s   s   s   s   s   s L       L       bb  b b",
  ],
  [
    1,
    1,
    420,
    170,
    "L                   L                   ss       s   s   s   s   s   s   s  L       L",
  ],
  [
    2,
    1,
    505,
    300,
    "L                       L             ss           s       s       s        L       L",
  ],
  [
    3,
    0.76,
    330,
    -300,
    "L                           L       ss                 ss      ss      ss           L               sss",
  ],
];
/**
 * Winter as McCrea heard it: "Not a breath of wind, nor a sound but of the distant sleigh-bells" (p. 91), and from the middle of February, when the sealing fleet was fitted out,
 * "the busy sound of axes and hammers reverberate hummingly from the hillsides around the snug harbour" (p. 182). How long either lasted is a guess.
 */
const SLEIGHS = 1946,
  SEALERS = 1915;
/** "Every fine morning comes the cheerful racket from my neighbor's, as well as my own, small flocks of hens" (Evening Telegram, 5 April 1930, p. 7). That a cock among them crowed is a guess, and so is the last year. */
const HENS = 1950;

/** Something far off: where, how loud, and whether the hills answer it. Most keep their level wherever one stands. What is `near` enough to walk towards has the level it would have at a hundred metres, and falls off slowly, being made to carry. */
interface Far {
  at: THREE.Vector3;
  db: number;
  hills?: boolean;
  near?: boolean;
}
type Note = [cut: Cut | null, when: number, by?: number, rate?: number];

/** What marks the hours, and what is heard from across the harbour or some streets away. */
export class Hours {
  private time = 0;
  private fog = 0;
  private blast = -1e3;
  private pipe = 0;
  private faint = 0;
  private far: (Far & { chain: Chain })[] = [];
  private later: (() => void)[] = [];

  constructor(
    private desk: Desk,
    private place: Place,
  ) {
    // On a grey summer noon while the symposium is on, the viewer comes in time for the ships.
    watch(
      (s) => `${s.weather} ${s.winter} ${symposium(s.year)}`,
      () => {
        const { weather, winter, year } = get();
        this.time =
          (weather === "overcast" && !winter && symposium(year)
            ? NOON_TOOT
            : HOUR[weather][winter ? 1 : 0]) - BEFORE;
      },
    );
    watch(
      (s) => (s.weather === "fog" ? signal(s.year) : 0),
      (n) => {
        this.fog = n ? desk.now + 12 : Infinity;
      },
    );
    this.pipe = desk.now + some(35, 90);
    this.faint = desk.now + some(4, 12);
  }

  tick(dt: number) {
    const was = Math.floor(this.time * 2),
      now = this.desk.now;
    this.time += dt / 3600;
    if (Math.floor(this.time * 2) !== was) this.strike((Math.floor(this.time * 2) / 2) % 24);
    // The far sounds are fetched a little before they are due.
    if ((this.time * 2) % 1 > 0.97 || now > this.fog - 10) {
      this.desk.bank.take("great", 0);
      if (symposium(get().year)) this.desk.bank.take("blow", 0);
    }
    if (now > this.fog) this.warn(now);
    if (now > this.pipe) {
      this.pipe = now + some(110, 330);
      this.whistle(now);
    }
    if (now > this.faint) {
      this.faint = now + some(8, 26);
      this.afar(now);
    }
    // A piece for five ships is a hundred notes, so each ship is given its own frame.
    this.later.shift()?.();
    for (const f of this.far) this.aim(f);
    this.far = this.far.filter((f) => now < f.chain.until);
  }

  /** The houses round the viewer take the edge off what comes from far away. */
  private aim({ chain, at, db, hills, near }: Far & { chain: Chain }) {
    const h = this.place.hear(at, 0),
      { closed } = this.place;
    chain.set(
      {
        ...h,
        level: near ? gain(db) * (100 / Math.max(30, h.d)) ** 0.7 : gain(db - 3 * closed),
        tone: near ? 0.6 * h.tone : 3800 - 1900 * closed,
        wet: hills ? 0.9 : 0.25 * closed,
      },
      0.08,
    );
  }
  private play(far: Far, notes: Note[]) {
    const chain = new Chain(this.desk, true, far.hills),
      f = { ...far, chain };
    this.aim(f);
    let end = 0;
    for (const [cut, when, by = 0, rate = 1] of notes)
      end = Math.max(end, this.desk.hit(chain.in, cut, by - 20, when, rate));
    chain.close(end);
    this.far.push(f);
  }

  private strike(hour: number) {
    const { year, weather, winter } = get(),
      { bank, now } = this.desk,
      whole = hour % 1 === 0,
      n = whole ? ((hour + 11) % 12) + 1 : 1;
    if (year >= BELL) {
      const great = bank.take("great", 0),
        angelus = bank.take("angelus", 0),
        rung: Note[] = [];
      let t = now + 1.9;
      for (let i = 0; i < n; i++, t += 2.9) rung.push([great, t]);
      // Three strokes, three, three, and then nine, morning, noon and evening.
      if (whole && n % 6 === 0) {
        t += 7;
        for (const k of [3, 3, 3, 9]) {
          for (let i = 0; i < k; i++, t += k === 9 ? 1.7 : 2.3) rung.push([angelus, t]);
          t += 5;
        }
      }
      this.play({ at: CATHEDRAL, db: -37 }, rung);
    }
    if (hour === 12)
      this.play({ at: SIGNAL_HILL, db: year < LIGHTER ? -29 : -33 }, [
        [bank.take("gun", 0), now + 6.3],
      ]);
    else if (whole && weather === "fog" && !signal(year))
      this.play({ at: AMHERST, db: -34 }, [[bank.take("gun", 0), now + 7]]);
    if (hour === NOON_TOOT && !winter && symposium(year)) this.symphony(now + 11);
    // Ships strike the half-hours of a watch in pairs, up to eight.
    if (this.place.shore.d < 90 && year < DIESEL) {
      const bells = ((hour * 2 + 7) % 8) + 1;
      this.play(
        { at: new THREE.Vector3(this.place.shore.x + 25, 5, -this.place.shore.y), db: -38 },
        Array.from({ length: bells }, (_, i) => [
          bank.take("ship", 0),
          now + 3 + Math.floor(i / 2) * 1.7 + (i % 2) * 0.5,
        ]),
      );
    }
  }

  private symphony(now: number) {
    const { bank } = this.desk,
      notes = ([horn, rate, , , line]: (typeof PIECE)[number]) =>
        [...line].flatMap((c, i): Note[] => {
          const at = now + i * BEAT;
          return c === " "
            ? []
            : [
                c === "b"
                  ? [bank.take("ship", 0), at, -3]
                  : [bank.take(c === "L" ? "blow" : "toot", horn), at, 0, rate],
              ];
        });
    this.later = PIECE.map(
      (ship) => () =>
        this.play(
          { at: new THREE.Vector3(ship[2], 9, -ship[3]), db: -32, hills: true, near: true },
          notes(ship),
        ),
    );
  }

  private warn(now: number) {
    const n = signal(get().year),
      give = (name: string, take: number, db: number, again: number, at = [0]) => {
        this.play(
          { at: AMHERST, db },
          at.map((t) => [this.desk.bank.take(name, take), now + t]),
        );
        this.fog = now + again;
      };
    if (n === 1) {
      give("gun", 0, -34, 1200);
      return;
    }
    this.blast = now;
    if (n === 2) give("diaphone", 0, -38, 69.5);
    else if (n === 3) give("diaphone", 1, -38, 70, [0, 12.5]);
    else give("electric", 0, -42, 20);
  }

  /** One of the things that come over the roofs now and then. */
  private afar(now: number) {
    const { year, winter, weather } = get(),
      can: ((now: number) => void)[] = [];
    if (winter && year < SEALERS && weather !== "evening") can.push(this.shipwrights);
    if (winter && year < SLEIGHS) can.push(this.sleigh);
    if (weather === "morning" && year < HENS) can.push(this.cock, this.racket);
    can[Math.floor(Math.random() * can.length)]?.(now);
  }
  private streetsAway(d: number) {
    const { ear } = this.place,
      a = some(0, 2 * Math.PI);
    return new THREE.Vector3(ear.x + d * Math.cos(a), 10, ear.z + d * Math.sin(a));
  }
  /** Two men at one ship, each at his own pace. */
  private shipwrights = (now: number) => {
    const at = new THREE.Vector3(some(250, 400), 4, some(-120, 160)),
      strokes = [0, 1].flatMap(() => {
        let t = now + some(0, 4);
        const pace = some(0.5, 0.75);
        return Array.from(
          { length: Math.floor(some(7, 18)) },
          (): Note => [this.desk.bank.shot("cask"), (t += pace * some(0.95, 1.06))],
        );
      });
    this.play(
      { at, db: -49 - 20 * Math.log10(at.distanceTo(this.place.ear) / 200), hills: true },
      strokes,
    );
  };
  private sleigh = (now: number) => {
    const n = Math.floor(some(20, 34));
    let t = now;
    this.play(
      { at: this.streetsAway(140), db: -36 },
      Array.from({ length: n }, (_, i) => [
        this.desk.bank.shot("shake"),
        (t += some(0.38, 0.44)),
        -16 * ((2 * i) / (n - 1) - 1) ** 2,
      ]),
    );
  };
  private cock = (now: number) => {
    this.play({ at: this.streetsAway(110), db: some(-46, -39) }, [
      [this.desk.bank.shot("cock"), now + 0.1],
    ]);
  };
  /** A hen that has laid tells the others, and they join in. */
  private racket = (now: number) => {
    let t = now;
    this.play(
      { at: this.streetsAway(50), db: some(-46, -40) },
      Array.from({ length: Math.floor(some(4, 9)) }, (): Note => {
        const cut = this.desk.bank.shot("hen"),
          at = t;
        t += (cut?.length ?? 1) + some(0.02, 0.4);
        return [cut, at];
      }),
    );
  };

  /** A ship in the harbour or a train at the station. */
  private whistle(now: number) {
    const { year } = get(),
      { bank } = this.desk,
      steam = year < DIESEL;
    if (year < STEAM || now - this.blast < 5) return;
    const depot = year < RAILS && Math.random() < 0.35 && DEPOTS.findLast(([from]) => year >= from),
      cut = bank.shot(depot ? (steam ? "train" : "diesel") : steam ? "whistle" : "blow");
    if (!cut) {
      this.pipe = now + 2;
      return;
    }
    if (depot)
      this.play({ at: new THREE.Vector3(depot[1], 12, -depot[2]), db: -34, hills: true }, [
        [cut, now + 0.1],
      ]);
    else
      this.play(
        {
          at: new THREE.Vector3(some(230, 420), 12, some(-90, 230)),
          db: -34,
          hills: true,
          near: true,
        },
        [[cut, now + 0.1, 0, some(0.88, 1.1)]],
      );
  }
}
