import * as THREE from "three";

import type { Look, Piece, Spec, Stock } from "./stock";

/** Something carried: a part of the `loads` model (or another) set on the deck, moved forward, left and up from its middle, and turned. */
export interface Load {
  part: string;
  model?: string;
  at?: [number, number, number];
  turn?: number;
  tip?: number;
}

interface Bit {
  piece: Piece;
  lift: number;
  local: THREE.Matrix4;
  /** Goes round with the front axle. */ fore: boolean;
  wheel?: { x: number; z: number; y: number; r: number; steer: boolean };
}

const DEG = Math.PI / 180,
  M = new THREE.Matrix4(),
  N = new THREE.Matrix4(),
  E = new THREE.Euler();
/** A move given as forward, left, up in metres, then turn to the left and nose up in degrees. */
export const local = (f: number, l: number, u: number, turn = 0, pitch = 0) =>
  new THREE.Matrix4()
    .makeRotationFromEuler(E.set(0, turn * DEG, pitch * DEG, "YZX"))
    .setPosition(f, u, -l);

/** The parts of one vehicle and where each goes. */
export class Rig {
  private bits: Bit[] = [];
  private roll = [Math.random() * 6, Math.random() * 6];
  constructor(
    stock: Stock,
    readonly spec: Spec,
    look: Look,
    opt: { without?: string[]; loads?: Load[]; deck?: [number, number, number, number] } = {},
  ) {
    const wheels = new Set((spec.wheels ?? []).map((w) => w[0])),
      skip = new Set([...(spec.loose ?? []), ...(opt.without ?? [])]),
      fore = new Set((spec.turns as string[] | undefined) ?? []);
    const add = (
      model: string,
      part: string,
      m: THREE.Matrix4,
      lift: number,
      more: Partial<Bit> = {},
    ) => {
      const piece = stock.piece(model, part);
      if (!piece) return;
      piece.paint(look, lift);
      this.bits.push({ piece, lift, local: m, fore: false, ...more });
    };
    for (const p of spec.parts)
      if (!wheels.has(p) && !skip.has(p))
        for (const a of spec.at?.[p] ?? [[0, 0, 0]])
          add(spec.name, p, local(a[0], a[1], a[2], a[4] ?? 0, a[3] ?? 0), a[2], {
            fore: fore.has(p),
          });
    for (const w of spec.wheels ?? [])
      if (!skip.has(w[0])) {
        const r = w[3] ?? spec.radii?.[w[0]] ?? spec.radius ?? 0.5;
        add(spec.name, w[0], new THREE.Matrix4(), -1, {
          fore: spec.fore !== undefined && w[1] === spec.fore,
          wheel: {
            x: w[1],
            z: -w[2],
            y: r,
            r: spec.radii?.[w[0]] ?? spec.radius ?? r,
            steer: spec.steer !== undefined && Math.abs(w[1] - (spec.steer as number)) < 0.3,
          },
        });
      }
    // What is on the deck leans with the body.
    const deck = opt.deck ?? spec.deck,
      lean = spec.at?.body?.[0]?.[3] ?? 0;
    if (deck)
      for (const l of opt.loads ?? []) {
        const [f, s, u] = l.at ?? [0, 0, 0],
          m = local(deck[0], 0, deck[1], 0, lean).multiply(local(f, s, u, l.turn ?? 0, l.tip ?? 0));
        add(l.model ?? "loads", l.part, m, m.elements[13]);
      }
  }

  /** Put it all in the street. `left` and `right` are metres the wheels on each side have rolled; `steer` turns the front ones, in radians. */
  pose(world: THREE.Matrix4, left: number, right: number, steer: number) {
    const pivot = this.spec.fore ?? 0;
    for (const b of this.bits) {
      M.copy(world);
      if (b.fore && steer)
        M.multiply(N.makeRotationY(steer).setPosition(pivot, 0, 0)).multiply(
          N.makeTranslation(-pivot, 0, 0),
        );
      const w = b.wheel;
      if (!w) {
        b.piece.place(M.multiply(b.local));
        continue;
      }
      const far = w.z > 0;
      M.multiply(
        N.makeRotationY((w.steer ? steer : 0) + (far ? Math.PI : 0)).setPosition(w.x, w.y, w.z),
      ).multiply(N.makeRotationZ(this.roll[far ? 1 : 0] + (far ? right : -left) / w.r));
      b.piece.place(M);
    }
  }
  detail(n: number) {
    for (const b of this.bits) b.piece.detail(n);
  }
  show(on: boolean) {
    for (const b of this.bits) b.piece.show(on);
  }
  here(v: number) {
    for (const b of this.bits) b.piece.here(v);
  }
  paint(look: Look) {
    for (const b of this.bits) b.piece.paint(look, b.lift);
  }
  free() {
    for (const b of this.bits) b.piece.free();
    this.bits = [];
  }
}
