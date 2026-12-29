import type { Body, Clip } from "./body";

type V = [number, number, number];

/** Bones the poser turns itself, each with everything that hangs from it. */
interface Leg {
  hip: number;
  knee: number;
  ankle: number;
  thigh: number[];
  calf: number[];
  foot: number[];
}
interface Arm {
  shoulder: number;
  elbow: number;
  wrist: number;
  finger: number;
  upper: number[];
  fore: number[];
  hand: number[];
  holds: Record<Hold, Grip>;
}
/** Ways to hold an arm that no clip shows; `carry` has something hanging from the hand, `knees` is for those who sit. */
export type Hold = "pocket" | "folded" | "behind" | "clasped" | "carry" | "umbrella" | "knees";
/** Where the wrist is then, seen from a joint of the trunk; which way the elbow points and the hand lies. */
interface Grip {
  from: number;
  at: V;
  elbow: V;
  hand: V;
}
export interface Limbs {
  legs: Leg[];
  arms: Arm[];
  pelvis: number;
  spine: number;
  neck: number;
  head: number;
  fromSpine: number[];
  fromNeck: number[];
  fromHead: number[];
  all: number[];
}

export function limbs(b: Body): Limbs {
  const j = (n: string) => b.names.indexOf(`Bip01_${n}`),
    under = (r: number) =>
      b.names.flatMap((_, k) => {
        let p = k;
        while (p >= 0 && p !== r) p = b.parent[p];
        return p === r && r >= 0 ? [k] : [];
      });
  const legs = ["L", "R"].map((s) => {
    const [hip, knee, ankle] = ["Thigh", "Calf", "Foot"].map((n) => j(`${s}_${n}`)),
      foot = under(ankle),
      calf = under(knee).filter((k) => !foot.includes(k));
    return {
      hip,
      knee,
      ankle,
      foot,
      calf,
      thigh: under(hip).filter((k) => !foot.includes(k) && !calf.includes(k)),
    };
  });
  const arms = [1, -1].map((side) => {
    const [shoulder, elbow, wrist, finger] = ["UpperArm", "Forearm", "Hand", "Finger2"].map((n) =>
      j(`${side > 0 ? "L" : "R"}_${n}`),
    );
    return {
      shoulder,
      elbow,
      wrist,
      finger,
      upper: under(shoulder),
      fore: under(elbow),
      hand: under(wrist),
      holds: holds(b, side, j("Pelvis"), j("Spine2"), legs[side > 0 ? 0 : 1].knee),
    };
  });
  return {
    legs,
    arms,
    pelvis: j("Pelvis"),
    spine: j("Spine"),
    neck: j("Neck"),
    head: j("Head"),
    fromSpine: under(j("Spine")),
    fromNeck: under(j("Neck")),
    fromHead: under(j("Head")),
    all: b.names.map((_, k) => k),
  };
}

/** Ways to hold the left (side 1) or right arm of someone of this build in these clothes. */
function holds(
  b: Body,
  side: number,
  hip: number,
  chest: number,
  knee: number,
): Record<Hold, Grip> {
  const m = b.clips.idle.pose,
    k = b.height / 1.69,
    g = b.girth,
    p = joint(m, 0, b, hip),
    c = joint(m, 0, b, chest),
    left = side > 0,
    grip = (from: number, x: number, y: number, z: number, elbow: V, hand: V): Grip => {
      const o = from === hip ? p : c;
      return {
        from,
        at: [x * side, y * k, z - o[2]],
        elbow: [elbow[0] * side, elbow[1], elbow[2]],
        hand: [hand[0] * side, hand[1], hand[2]],
      };
    };
  return {
    pocket: grip(hip, g.hip - 0.035 * k, 0.12, 0.06 * k, [0.55, 0.1, -0.85], [-0.25, -0.95, 0.2]),
    // One forearm lies on the other: the left hand on the right arm, the right hand tucked in.
    folded: left
      ? grip(chest, 0.0, -0.09, g.chest + 0.075 * k, [0.55, -0.8, 0.2], [-0.93, 0.12, -0.34])
      : grip(chest, 0.0, -0.13, g.chest + 0.035 * k, [0.55, -0.8, 0.1], [-0.9, 0.18, -0.4]),
    behind: grip(
      hip,
      left ? 0.02 : 0.05,
      0.1,
      -g.loins - (left ? 0.05 : 0.025) * k,
      [0.9, 0.1, -0.5],
      [-0.55, -0.83, -0.05],
    ),
    clasped: grip(
      hip,
      left ? 0.06 : 0.075,
      0.13,
      g.belly + (left ? 0.05 : 0.025) * k,
      [0.8, -0.2, -0.6],
      [-0.8, -0.55, 0.05],
    ),
    carry: grip(hip, g.hip + 0.06 * k, -0.06, 0.05 * k, [0.5, 0.1, -0.85], [-0.05, -0.99, 0.12]),
    umbrella: grip(
      chest,
      0.15 * k,
      -0.08,
      g.chest + 0.12 * k,
      [0.45, -0.88, 0.1],
      [-0.3, 0.6, 0.72],
    ),
    knees: {
      from: knee,
      at: [-0.01 * side, 0.085 * k, -0.01],
      elbow: [0.75 * side, -0.6, -0.2],
      hand: [-0.3 * side, -0.5, 0.8],
    },
  };
}

/** Mixes clips. Call add() for each with its share, then write(). Sharing in proportion keeps feet from sliding: see life.ts. */
export class Mixer {
  private from: Float32Array[] = [];
  private at: number[] = [];
  private share: number[] = [];
  private n = 0;
  /** Middle of each sole to the side and ahead, its height, and how firmly it is down, left then right. */
  readonly foot = new Float32Array(8);
  begin() {
    this.n = 0;
    this.foot.fill(0);
  }
  /** `t` runs from 0 to 1 through the clip. */
  add(c: Clip, bones: number, t: number, share: number, smooth: boolean) {
    if (share < 0.004) return;
    const f = (t - Math.floor(t)) * (c.frames - 1),
      i = Math.floor(f),
      u = smooth ? f - i : Math.round(f - i);
    for (const [k, w] of [
      [i, (1 - u) * share],
      [i + 1, u * share],
    ])
      if (w > 0) {
        this.from[this.n] = c.pose;
        this.at[this.n] = k * bones * 12;
        this.share[this.n++] = w;
        for (let q = 0; q < 8; q++) this.foot[q] += w * c.foot[k * 8 + q];
      }
  }
  write(out: Float32Array, o: number, bones: number) {
    const n = bones * 12;
    for (let k = 0; k < this.n; k++) {
      const a = this.from[k],
        b = this.at[k],
        w = this.share[k];
      if (k) for (let i = 0; i < n; i++) out[o + i] += w * a[b + i];
      else for (let i = 0; i < n; i++) out[o + i] = w * a[b + i];
    }
  }
}

const turned = new Float64Array(9);
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  size = (a: V) => Math.hypot(a[0], a[1], a[2]),
  scaled = (a: V, k: number): V => [a[0] * k, a[1] * k, a[2] * k],
  plus = (a: V, b: V): V => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Where a joint is in the pose. */
function joint(m: Float32Array, o: number, b: Body, k: number): V {
  const q = o + k * 12,
    [x, y, z] = [b.origin[k * 3], b.origin[k * 3 + 1], b.origin[k * 3 + 2]];
  return [
    m[q] * x + m[q + 1] * y + m[q + 2] * z + m[q + 3],
    m[q + 4] * x + m[q + 5] * y + m[q + 6] * z + m[q + 7],
    m[q + 8] * x + m[q + 9] * y + m[q + 10] * z + m[q + 11],
  ];
}
/** Turns some bones around a point by `turned`. */
function turn(m: Float32Array, o: number, bones: number[], p: V) {
  const r = turned;
  for (const k of bones) {
    const q = o + k * 12;
    for (let c = 0; c < 4; c++) {
      const x = m[q + c] - (c === 3 ? p[0] : 0),
        y = m[q + 4 + c] - (c === 3 ? p[1] : 0),
        z = m[q + 8 + c] - (c === 3 ? p[2] : 0);
      m[q + c] = r[0] * x + r[1] * y + r[2] * z + (c === 3 ? p[0] : 0);
      m[q + 4 + c] = r[3] * x + r[4] * y + r[5] * z + (c === 3 ? p[1] : 0);
      m[q + 8 + c] = r[6] * x + r[7] * y + r[8] * z + (c === 3 ? p[2] : 0);
    }
  }
}
const shift = (m: Float32Array, o: number, bones: number[], d: V) => {
  for (const k of bones) {
    const q = o + k * 12;
    m[q + 3] += d[0];
    m[q + 7] += d[1];
    m[q + 11] += d[2];
  }
};
function around(axis: V, angle: number) {
  const [x, y, z] = axis,
    c = Math.cos(angle),
    s = Math.sin(angle),
    t = 1 - c;
  turned.set([
    t * x * x + c,
    t * x * y - s * z,
    t * x * z + s * y,
    t * x * y + s * z,
    t * y * y + c,
    t * y * z - s * x,
    t * x * z - s * y,
    t * y * z + s * x,
    t * z * z + c,
  ]);
}
/** The smallest turn that brings one direction to another. */
function between(a: V, b: V) {
  const x: V = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
    s = size(x),
    c = dot(a, b);
  if (s < 1e-9) turned.set([1, 0, 0, 0, 1, 0, 0, 0, 1]);
  else around(scaled(x, 1 / s), Math.atan2(s, c));
}

/** Moves a foot by `d` and bends hip and knee to suit, the knee toward `bend` if that is given. The foot itself keeps its tilt. */
export function step(m: Float32Array, o: number, b: Body, l: Leg, d: V, bend?: V) {
  if (l.ankle < 0 || size(d) < 1e-4) return;
  const hip = joint(m, o, b, l.hip),
    knee = joint(m, o, b, l.knee),
    ankle = joint(m, o, b, l.ankle),
    a = size(sub(knee, hip)),
    c = size(sub(ankle, knee)),
    aim = sub(plus(ankle, d), hip),
    far = Math.min(size(aim), (a + c) * 0.999),
    u = scaled(aim, 1 / size(aim)),
    t = sub(knee, hip);
  let w = sub(bend ?? t, scaled(u, dot(bend ?? t, u)));
  if (size(w) < 0.01) w = sub([0, 0, 1], scaled(u, u[2]));
  w = scaled(w, 1 / size(w));
  const cos = Math.min(1, (a * a + far * far - c * c) / (2 * a * far)),
    to = plus(hip, plus(scaled(u, a * cos), scaled(w, a * Math.sqrt(1 - cos * cos)))),
    end = plus(hip, scaled(u, far));
  between(t, sub(to, hip));
  turn(m, o, l.thigh, hip);
  turn(m, o, l.calf, hip);
  const r = turned,
    q = sub(ankle, hip),
    moved = plus(hip, [
      r[0] * q[0] + r[1] * q[1] + r[2] * q[2],
      r[3] * q[0] + r[4] * q[1] + r[5] * q[2],
      r[6] * q[0] + r[7] * q[1] + r[8] * q[2],
    ]);
  between(sub(moved, to), sub(end, to));
  turn(m, o, l.calf, to);
  shift(m, o, l.foot, sub(end, ankle));
}

/** Takes an arm `share` of the way to where it is held. */
export function holdArm(m: Float32Array, o: number, b: Body, a: Arm, how: Hold, share: number) {
  const { from, at, elbow, hand } = a.holds[how],
    s = joint(m, o, b, a.shoulder),
    e = joint(m, o, b, a.elbow),
    w = joint(m, o, b, a.wrist),
    up = size(sub(e, s)),
    low = size(sub(w, e)),
    mix = (p: V, q: V): V => plus(scaled(p, 1 - share), scaled(q, share));
  const aim = sub(mix(w, plus(joint(m, o, b, from), at)), s),
    far = Math.min(size(aim), (up + low) * 0.998),
    u = scaled(aim, 1 / size(aim)),
    side = mix(scaled(sub(e, s), 1 / up), elbow),
    off = sub(side, scaled(u, dot(side, u))),
    cos = Math.min(1, (up * up + far * far - low * low) / (2 * up * far));
  const bend = plus(
    s,
    plus(scaled(u, up * cos), scaled(off, (up * Math.sqrt(1 - cos * cos)) / (size(off) || 1))),
  );
  between(sub(e, s), sub(bend, s));
  turn(m, o, a.upper, s);
  between(sub(joint(m, o, b, a.wrist), bend), sub(plus(s, scaled(u, far)), bend));
  turn(m, o, a.fore, bend);
  const q = o + a.wrist * 12,
    [x, y, z] = [0, 1, 2].map((c) => b.origin[a.finger * 3 + c] - b.origin[a.wrist * 3 + c]),
    now: V = [
      m[q] * x + m[q + 1] * y + m[q + 2] * z,
      m[q + 4] * x + m[q + 5] * y + m[q + 6] * z,
      m[q + 8] * x + m[q + 9] * y + m[q + 10] * z,
    ];
  between(now, mix(scaled(now, 1 / size(now)), hand));
  turn(m, o, a.hand, joint(m, o, b, a.wrist));
}

/** Middle of the palm of a hand. */
export function palm(m: Float32Array, o: number, b: Body, a: Arm): V {
  const q = o + a.wrist * 12,
    [x, y, z] = [0, 1, 2].map(
      (c) => b.origin[a.wrist * 3 + c] * 0.3 + b.origin[a.finger * 3 + c] * 0.7,
    );
  return [
    m[q] * x + m[q + 1] * y + m[q + 2] * z + m[q + 3],
    m[q + 4] * x + m[q + 5] * y + m[q + 6] * z + m[q + 7],
    m[q + 8] * x + m[q + 9] * y + m[q + 10] * z + m[q + 11],
  ];
}

/** Makes a head broader, higher or deeper than it was modelled, so that two in the same clothes are not twins. */
export function shape(m: Float32Array, o: number, b: Body, l: Limbs, by: V) {
  const [x, y, z] = [0, 1, 2].map((c) => (1 - by[c]) * b.origin[l.head * 3 + c]);
  for (const k of l.fromHead)
    for (let q = o + k * 12, r = 0; r < 3; r++, q += 4) {
      m[q + 3] += m[q] * x + m[q + 1] * y + m[q + 2] * z;
      m[q] *= by[0];
      m[q + 1] *= by[1];
      m[q + 2] *= by[2];
    }
}

/** Sits a figure `share` of the way down on the edge it stands on, with its feet `ahead` metres in front and `drop` below. */
export function sit(
  m: Float32Array,
  o: number,
  b: Body,
  l: Limbs,
  share: number,
  drop: number,
  ahead: number,
) {
  const k = b.height / 1.69,
    feet = l.legs.map((g) => joint(m, o, b, g.ankle)),
    hips = joint(m, o, b, l.pelvis),
    mix = (p: V, q: V): V => plus(scaled(p, 1 - share), scaled(q, share));
  shift(m, o, l.all, scaled([0, 0.13 * k - hips[1], -hips[2]], share));
  around([1, 0, 0], 0.2 * share);
  turn(m, o, l.fromSpine, joint(m, o, b, l.spine));
  l.legs.forEach((g, i) =>
    step(
      m,
      o,
      b,
      g,
      sub(
        mix(feet[i], [(i ? -0.12 : 0.12) * k, 0.075 * k - drop, ahead - 0.03]),
        joint(m, o, b, g.ankle),
      ),
      share > 0.05 ? [i ? -0.12 : 0.12, 0.7, 0.7] : undefined,
    ),
  );
}

/** Turns head and eyes some of the way (`share`) toward a direction, given as an angle from straight ahead and one up, as far as a neck goes. */
export function look(
  m: Float32Array,
  o: number,
  b: Body,
  l: Limbs,
  aside: number,
  up: number,
  share: number,
) {
  if (l.head < 0 || share < 0.01) return;
  const q = o + l.head * 12,
    now = Math.atan2(m[q + 2], m[q + 10]),
    tilt = Math.asin(Math.max(-1, Math.min(1, m[q + 6]))),
    y = Math.max(-1.15, Math.min(1.15, aside)) - now,
    p = Math.max(-0.5, Math.min(0.5, up)) - tilt;
  around([0, 1, 0], y * share * 0.4);
  turn(m, o, l.fromNeck, joint(m, o, b, l.neck));
  around([0, 1, 0], y * share * 0.55);
  turn(m, o, l.fromHead, joint(m, o, b, l.head));
  const f = now + y * share * 0.95;
  around([Math.cos(f), 0, -Math.sin(f)], -p * share);
  turn(m, o, l.fromHead, joint(m, o, b, l.head));
}

/** Tips the whole body back by an angle, as against a wall, with the feet `ahead` metres in front. */
export function lean(m: Float32Array, o: number, b: Body, l: Limbs, angle: number, ahead: number) {
  const feet = l.legs.map((g) => joint(m, o, b, g.ankle));
  around([1, 0, 0], -angle);
  turn(m, o, l.all, [0, 0, 0]);
  l.legs.forEach((g, i) => {
    const now = joint(m, o, b, g.ankle);
    around([1, 0, 0], angle);
    turn(m, o, g.foot, now);
    step(m, o, b, g, plus(sub(feet[i], now), [0, 0, ahead]));
  });
}
