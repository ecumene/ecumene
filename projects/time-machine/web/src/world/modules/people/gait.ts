import type { Ctx } from "../../layer";
import type { Outfit } from "./cast";
import { chance, type Person } from "./life";
import { tread } from "./places";
import { holdArm, lean, look, Mixer, palm, shape, sit, step, type Hold } from "./pose";
import type { Thing } from "./things";

const mixer = new Mixer();
const ease = (now: number, to: number, by: number) =>
  now < to ? Math.min(to, now + by) : Math.max(to, now - by);

/** How the left and right arm are held by people who let them hang in no clip: how common each way is, standing and walking. */
const HABITS: Record<
  string,
  { stand: [number, Hold | null, Hold | null][]; walk: [number, Hold | null, Hold | null][] }
> = {
  man: {
    stand: [
      [0.3, "pocket", "pocket"],
      [0.2, "folded", "folded"],
      [0.15, "behind", "behind"],
      [0.18, null, "pocket"],
    ],
    walk: [
      [0.12, "pocket", "pocket"],
      [0.1, "pocket", null],
      [0.05, "behind", "behind"],
    ],
  },
  woman: {
    stand: [
      [0.38, "folded", "folded"],
      [0.36, "clasped", "clasped"],
    ],
    walk: [[0.24, "clasped", "clasped"]],
  },
  boy: {
    stand: [
      [0.36, "pocket", "pocket"],
      [0.2, "behind", "behind"],
      [0.12, null, "pocket"],
    ],
    walk: [[0.16, "pocket", "pocket"]],
  },
  girl: {
    stand: [
      [0.3, "behind", "behind"],
      [0.25, "clasped", "clasped"],
    ],
    walk: [],
  },
};
/** Which way that is for one person now. Whoever is speaking uses both hands. */
function habit(p: Person, walks: boolean): [Hold | null, Hold | null] {
  let t = chance(p.seed, walks ? 41 : 40);
  for (const [n, l, r] of HABITS[p.role!.kind][walks ? "walk" : "stand"])
    if ((t -= n) < 0) return [l, r];
  return [null, null];
}

/**
 * How one person moves: which clips play and how far along they are, and for anyone near enough to be watched, where each foot stands.
 * A walk slower than the clip is a mix with standing still. Mixed by share k and played at rate r, feet go back at k * r of the clip's speed,
 * so with k = r = the root of the wanted speed over the clip's they never slide.
 */
export class Gait {
  private phase = 0;
  private walk = 0;
  private clip = "idle";
  private clock: number;
  private old = "idle";
  private oldClock = 0;
  private fresh = 1;
  private back = 0;
  private down = 0;
  private gaze = 0;
  private aside = 0;
  private up = 0;
  private near = false;
  private h = 0;
  /** How each arm is held, and how far it has got there. */
  private held: (Hold | null)[] = [null, null];
  private grip = [0, 0];
  /** For each foot: how far it is held from where the clip has it, where the clip had it last, the height of the ground under it, and how much of a step to a better place is left. */
  private hold = new Float32Array(4);
  private last = new Float32Array(4);
  private under = new Float32Array(2);
  private step = new Float32Array(2);
  private from = new Float32Array(4);
  constructor(seed: number) {
    this.clock = seed;
  }

  /** Moves the clips on. `talking` is whether this person has the word; `at` is what they look at, as angles aside and up. */
  advance(p: Person, o: Outfit, dt: number, talking: boolean, at: [number, number] | null) {
    const { clips } = o.body,
      w = clips.walk,
      own = w ? w.speed * p.size : 1,
      k = Math.sqrt(p.v / own),
      want = talking && clips.talk ? "talk" : clips[p.how] && p.how !== "talk" ? p.how : "idle";
    if (p.v === 0) this.phase = o.pass;
    this.walk = Math.min(1, k);
    if (w)
      this.phase = (this.phase + (dt * p.v) / (own * Math.max(this.walk, 0.05)) / w.seconds) % 1;
    if (want !== this.clip) {
      this.old = this.clip;
      this.oldClock = this.clock;
      this.clip = want;
      this.clock = p.seed;
      this.fresh = 0;
    }
    this.fresh = Math.min(1, this.fresh + dt / 0.6);
    this.clock = (this.clock + dt / clips[this.clip].seconds) % 1;
    this.oldClock = (this.oldClock + dt / clips[this.old].seconds) % 1;
    const arms: (Hold | null)[] =
        p.how === "sit"
          ? ["knees", "knees"]
          : this.clip === "talk" || p.plan[0]?.do === "play"
            ? [null, null]
            : habit(p, p.v > 0.3),
      full = p.load || p.up;
    // Whoever has something in one hand does not fold the other.
    if (full)
      arms.forEach((h, s) => {
        arms[s] =
          p.load === "water" || (p.load && s === p.hand)
            ? "carry"
            : p.up && s
              ? "umbrella"
              : h === "pocket"
                ? h
                : null;
      });
    arms.forEach((h, s) => {
      if (this.grip[s] <= 0) this.held[s] = h;
      this.grip[s] = ease(this.grip[s], h && h === this.held[s] ? 1 : 0, dt * 1.7);
    });
    this.back = ease(this.back, p.how === "lean" && !clips.lean ? 1 : 0, dt * 1.6);
    this.down = ease(this.down, p.how === "sit" && !clips.sit ? 1 : 0, dt * 1.1);
    this.gaze = ease(this.gaze, at ? 1 : 0, dt * 2.6);
    if (at) {
      const f = Math.min(1, dt * 6);
      this.aside += (at[0] - this.aside) * f;
      this.up += (at[1] - this.up) * f;
    }
  }

  /** What is in someone's hands in the pose at `out[at]`: calls back with the place of the hand and how far the thing is out. */
  carried(
    p: Person,
    o: Outfit,
    out: Float32Array,
    at: number,
    show: (what: Thing, hand: ArrayLike<number>, open: number, swing: number) => void,
  ) {
    const { arms } = o.limbs,
      hand = (s: number) => palm(out, at, o.body, arms[s]);
    if (this.held[1] === "umbrella" && this.grip[1] > 0.05)
      show("umbrella", hand(1), this.grip[1], 0);
    if (p.load) {
      const h = hand(p.hand),
        q = hand(1 - p.hand);
      show(
        p.load,
        p.load === "water" ? h.map((v, k) => (v + q[k]) / 2) : h,
        1,
        0.09 * this.walk * Math.sin((this.phase + p.hand * 0.5) * Math.PI * 2),
      );
    }
  }

  /** Writes the pose at `out[o]` for the first `bones` bones and returns the height the figure stands at. `sx`, `sy` is the slope of the ground, metres a metre east and north. */
  write(
    p: Person,
    o: Outfit,
    out: Float32Array,
    at: number,
    bones: number,
    close: boolean,
    dt: number,
    ctx: Ctx,
    sx: number,
    sy: number,
  ) {
    const { clips, bones: all } = o.body,
      soft = this.fresh * this.fresh * (3 - 2 * this.fresh),
      rest = 1 - this.walk,
      m = mixer;
    m.begin();
    if (clips.walk) m.add(clips.walk, all, this.phase, this.walk, close);
    m.add(clips[this.clip], all, this.clock, rest * soft, close);
    if (soft < 1) m.add(clips[this.old], all, this.oldClock, rest * (1 - soft), close);
    m.write(out, at, bones);
    const down = this.down * this.down * (3 - 2 * this.down);
    if (down > 0 && p.seat)
      sit(out, at, o.body, o.limbs, down, p.seat.drop / p.size, p.seat.ahead / p.girth);
    this.held.forEach((h, s) => {
      const k = this.grip[s];
      if (h && k > 0) holdArm(out, at, o.body, o.limbs.arms[s], h, k * k * (3 - 2 * k));
    });
    shape(out, at, o.body, o.limbs, [
      0.93 + 0.13 * chance(p.seed, 50),
      0.965 + 0.08 * chance(p.seed, 51),
      0.97 + 0.07 * chance(p.seed, 52),
    ]);
    if (!close || bones < all || down > 0) {
      this.near = false;
      if (close && this.gaze > 0)
        look(out, at, o.body, o.limbs, this.aside, this.up, this.gaze * 0.85);
      return p.h;
    }
    if (this.back > 0) lean(out, at, o.body, o.limbs, 0.075 * this.back, 0.2 * this.back);
    const cos = Math.cos(p.face),
      sin = Math.sin(p.face),
      foot = m.foot,
      { hold, last, under } = this,
      ahead = this.back * 0.2 + 0.24 * this.walk;
    const ground = (x: number, y: number) => {
      const g = ctx.floor(x, y);
      return (p.door ? tread(p.door, x, y, g) : g) - (x - p.x) * sx - (y - p.y) * sy;
    };
    for (const s of [0, 1]) {
      const q = s * 2,
        x = foot[s * 4],
        z = foot[s * 4 + 2] + this.back * 0.2,
        ex = p.x + p.girth * (z * cos - x * sin),
        ey = p.y + p.girth * (z * sin + x * cos),
        down = foot[s * 4 + 3] > 0.5;
      if (!this.near || Math.hypot(ex - last[q], ey - last[q + 1]) > 0.6) {
        hold[q] = hold[q + 1] = this.step[s] = 0;
        under[s] = ground(ex, ey);
      } else if (this.step[s] > 0) {
        this.step[s] = Math.max(0, this.step[s] - dt / 0.36);
        const e = this.step[s] * this.step[s] * (3 - 2 * this.step[s]);
        hold[q] = this.from[q] * e;
        hold[q + 1] = this.from[q + 1] * e;
      } else if (down) {
        hold[q] += last[q] - ex;
        hold[q + 1] += last[q + 1] - ey;
        const far = Math.hypot(hold[q], hold[q + 1]),
          most = 0.22;
        if (far > most) {
          hold[q] *= most / far;
          hold[q + 1] *= most / far;
        }
      } else {
        const f = Math.exp(-dt * 9);
        hold[q] *= f;
        hold[q + 1] *= f;
      }
      last[q] = ex;
      last[q + 1] = ey;
      // A foot in the air is already on its way to the height it will land at.
      const fx = ex + hold[q],
        fy = ey + hold[q + 1],
        here = ground(fx, fy);
      under[s] = ease(
        under[s],
        down ? here : Math.max(here, ground(fx + cos * ahead, fy + sin * ahead)),
        dt * 1.2,
      );
    }
    // Someone who turns on the spot steps round, one foot and then the other.
    if (this.walk < 0.12 && !this.step[0] && !this.step[1]) {
      const a = Math.hypot(hold[0], hold[1]),
        b = Math.hypot(hold[2], hold[3]),
        s = a > b ? 0 : 1;
      if (Math.max(a, b) > 0.05) {
        this.step[s] = 1;
        this.from[s * 2] = hold[s * 2];
        this.from[s * 2 + 1] = hold[s * 2 + 1];
      }
    }
    const low = Math.min(under[0], under[1]);
    this.h = this.near ? ease(this.h, low, dt * 0.8) : low;
    this.near = true;
    o.limbs.legs.forEach((leg, s) => {
      const dx = hold[s * 2],
        dy = hold[s * 2 + 1],
        up = Math.sin(Math.PI * this.step[s]) * 0.05;
      step(out, at, o.body, leg, [
        (-dx * sin + dy * cos) / p.girth,
        (under[s] - this.h) / p.size + up,
        (dx * cos + dy * sin) / p.girth,
      ]);
    });
    if (this.gaze > 0) look(out, at, o.body, o.limbs, this.aside, this.up, this.gaze * 0.85);
    return this.h;
  }
}
