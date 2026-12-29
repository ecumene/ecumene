import type { XY } from "../../data/types";

/** The public steps beside the arena: 76 steps in flights of eleven with landings between them. Place, width, and height at foot and head are measured; the landings are close, not counted. */
const FROM = 2001,
  FOOT: XY = [-127.3, -160.3],
  HEAD: XY = [-157.8, -150],
  LOW = 12.85,
  HIGH = 26.5,
  STEPS = 76,
  FLIGHT = 11,
  REST = 1.6;
export const HALF = 3.5,
  LONG = Math.hypot(HEAD[0] - FOOT[0], HEAD[1] - FOOT[1]),
  TURN = Math.atan2(HEAD[1] - FOOT[1], HEAD[0] - FOOT[0]),
  RISE = (HIGH - LOW) / STEPS;
const RUN = (LONG - Math.floor((STEPS - 1) / FLIGHT) * REST) / STEPS,
  c = Math.cos(TURN),
  s = Math.sin(TURN);
/** Every tread: where it starts, how long it is and how high it lies; `last` ends a flight. */
export const TREADS = (() => {
  let at = 0;
  return Array.from({ length: STEPS }, (_, k) => {
    const last = k % FLIGHT === FLIGHT - 1 || k === STEPS - 1,
      t = { at, long: RUN + (last && k < STEPS - 1 ? REST : 0), h: LOW + RISE * (k + 1), last };
    at += t.long;
    return t;
  });
})();
/** A point `d` metres up the steps from their foot. */
export const along = (d: number): XY => [FOOT[0] + c * d, FOOT[1] + s * d];

/** Height a foot would stand at on the steps, or undefined beside them and before they were there. */
export function stairs(x: number, y: number, year: number): number | undefined {
  if (year < FROM || x > -124 || x < -161 || y > -145 || y < -165) return;
  const dx = x - FOOT[0],
    dy = y - FOOT[1],
    d = dx * c + dy * s;
  if (Math.abs(dy * c - dx * s) > HALF || d < 0 || d > LONG) return;
  const t = TREADS.findLast((q) => q.at <= d)!;
  return t.h - RISE * Math.max(0, 1 - (d - t.at) / RUN);
}
