import { cross, Frame, sub, unit, type Mesher, type Skin, type V2, type V3 } from "./mesher";
import type { Placements, WindowSpec } from "./openings";

export interface Oriel {
  /** Middle along the wall and height of its foot. */ x: number;
  y: number;
  heights: number[];
  sill: number;
  win: [number, number];
  sash: WindowSpec["sash"];
  skin: Skin;
  sid: number;
}
/** Width at the wall, width of the front pane and how far it stands out, metres. */
export const ORIEL = { wide: 1.95, face: 1.08, out: 0.62 };

/** A bay window hung on the front above the ground floor: three sides, a tapered foot and a small hipped cap. Shape after photograph 2762 (Bates Hill, about 1930); a photograph of Livingstone Street in 2009 shows the same. */
export function oriel(m: Mesher, places: Placements, f: Frame, o: Oriel) {
  const { wide, face, out } = ORIEL,
    top = o.y + o.heights.reduce((s, v) => s + v, 0);
  const plan: V2[] = [
      [-wide / 2, 0],
      [-face / 2, out],
      [face / 2, out],
      [wide / 2, 0],
    ],
    at = (p: V2, y: number, grow = 0): V3 =>
      f.at(o.x + p[0] * (1 + grow / (wide / 2)), y, p[1] + (p[1] > 0 ? grow : 0));
  const skin: Skin =
    o.skin === "render" || o.skin === "brick" || o.skin === "stone" ? "clapWorn" : o.skin;
  for (let i = 0; i < 3; i++) {
    const a = at(plan[i], 0),
      b = at(plan[i + 1], 0),
      L = Math.hypot(...sub(b, a)),
      x = unit(sub(b, a)),
      F = new Frame(a, x, f.y, cross(x, f.y));
    let y = o.y;
    const holes: V3[][] = [];
    for (const h of o.heights) {
      const w = i === 1 ? Math.min(o.win[0], face - 0.22) : 0.44,
        tall = Math.min(o.win[1], h - o.sill - 0.42),
        s = y + o.sill;
      holes.push([
        F.at(L / 2 - w / 2, s),
        F.at(L / 2 - w / 2, s + tall),
        F.at(L / 2 + w / 2, s + tall),
        F.at(L / 2 + w / 2, s),
      ]);
      places.add(
        {
          kind: "window",
          w,
          h: tall,
          sash: i === 1 ? o.sash : "1/1",
          head: "none",
          depth: 0.06,
          casing: 0.07,
        },
        F,
        L / 2,
        s,
        0,
        o.sid,
      );
      m.box("paint", "trim", F, -0.02, s - 0.14, 0, L + 0.04, 0.09, 0.05, "k", 0.12);
      m.box("paint", "trim", F, -0.02, y + h - 0.2, 0, L + 0.04, 0.16, 0.05, "k", 0.1);
      y += h;
    }
    m.face(
      skin,
      "wall",
      [F.at(0, o.y), F.at(L, o.y), F.at(L, top), F.at(0, top)],
      F.z,
      F.at(0, 0),
      F.x,
      F.y,
      () => 0.1,
      holes,
    );
    for (const s of [0, L - 0.075])
      m.box("paint", "trim", F, s, o.y, 0, 0.075, top - o.y, 0.022, "kbt", 0.1);
    // The foot tapers back to the wall, and the cap runs up to it.
    const u = plan[i],
      v = plan[i + 1],
      low = (p: V2): V3 => f.at(o.x + p[0] * 0.62, o.y - 0.38, 0.02);
    m.quad("paint", "trim", low(u), low(v), at(v, o.y), at(u, o.y), 0.3);
    m.box("paint", "trim", F, -0.03, o.y - 0.05, 0, L + 0.06, 0.12, 0.06, "k", 0.2);
    const e = (p: V2) => at(p, top + 0.02, 0.13),
      r = (p: V2): V3 => f.at(o.x + p[0] * 0.55, top + 0.42, 0.0);
    m.quad("paint", "trim", at(u, top - 0.06, 0.13), at(v, top - 0.06, 0.13), e(v), e(u), 0.2);
    m.quad(
      "paint",
      "trim",
      at(u, top - 0.06),
      at(v, top - 0.06),
      at(v, top - 0.06, 0.13),
      at(u, top - 0.06, 0.13),
      0.35,
    );
    m.quad("shingle", "roof", e(u), e(v), r(v), r(u), 0.2);
  }
}
