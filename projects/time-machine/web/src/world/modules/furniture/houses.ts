import * as THREE from "three";

import { HOUSE } from "./cards";
import { ashBarrel, ashCan, binBags, butt, milkBottles, milkCan, spout } from "./goods";
import { coalPlate, hatch, scraper } from "./iron";
import type { Shape } from "./mesh";
import { Stall } from "./shops";
import type { Plan } from "./site";

/** What stood at the doors of dwellings: irons for muddy boots, milk in the morning, ashes for the cart, coal holes, rain butts, railings. */
export function* houses(plan: Plan): Generator<void> {
  const { year, winter, weather } = plan,
    morning = weather === "morning";
  let n = 0;
  for (const wall of plan.walls) {
    const r = plan.random(`house ${wall.b.b.id}${wall.first}`),
      t = new Stall(plan, wall, r, 1),
      { walk } = wall.side,
      lane = !walk,
      own = wall.doors.filter((d) => !wall.shops.some((s) => d > s.s0 && d < s.s1));
    const room = (s: number, out: number, q: number, door = 0.5) =>
        s > q && s < wall.L - q && plan.free(...t.at(s, out), q, door),
      tell = (
        s: number,
        out: number,
        wide: number,
        h: number,
        what: keyof typeof HOUSE,
        deep = wide / 2,
      ) => {
        const [x, y] = t.at(s, out);
        plan.tell(x, y, plan.floor(x, y), h, deep, HOUSE[what](), [wall.dx, wall.dy, wide / 2]);
      };
    const small = (
      shape: Shape,
      s: number,
      out: number,
      q: number,
      h: number,
      what: keyof typeof HOUSE,
      solid = true,
      door = 0.55,
    ) => {
      if (!room(s, out, q, door)) return false;
      t.stand(shape, s, out, { spin: solid ? s * 7 : 0 });
      plan.hold(...t.at(s, out), q, solid);
      tell(s, out, q * 2 + 0.1, h, what);
      return true;
    };
    for (const d of own) {
      const q = r() < 0.5 ? -1 : 1,
        [iron, milk, ash, hole, coal] = Array.from({ length: 5 }, r);
      if (year < 1936 && iron < 0.24)
        small(scraper(), d + q * 0.76, 0.17, 0.14, 0.25, "scraper", false);
      if (morning && milk < 0.42) {
        if (year >= 1880 && year < 1938) small(milkCan(), d - q * 0.74, 0.16, 0.09, 0.32, "can");
        else if (year >= 1938 && year < 1976)
          small(milkBottles(), d - q * 0.74, 0.17, 0.12, 0.32, "bottles");
      }
      // Ashes and refuse at the edge of the footway, or by the wall in a lane.
      if (ash < (year >= 1972 ? 0.16 : 0.13) && weather !== "evening") {
        const [shape, h, what] =
          year >= 1974 && ash < 0.11
            ? ([binBags(), 0.5, "bags"] as const)
            : year >= 1930
              ? ([ashCan(), 0.62, "ashcan"] as const)
              : ([ashBarrel(), 0.7, "ashes"] as const);
        small(
          shape,
          d + q * 1.25,
          walk ? walk - 0.34 : 0.34,
          what === "bags" ? 0.42 : 0.27,
          h,
          what,
          true,
          0.95,
        );
      }
      if (walk && !wall.side.raised && year < 1928 && hole < 0.1)
        small(hatch(), d - q * 1.45, 0.38, 0.45, 0.12, "hatch", false, 0.9);
      if (wall.side.raised && year < 1968 && coal < 0.16)
        small(coalPlate(), d - q * 1.2, 0.72, 0.24, 0.08, "plate", false, 0.8);
    }
    // Spiked railings before the plain front of a better house.
    if (
      walk &&
      wall.first &&
      !wall.shops.length &&
      own.length === 1 &&
      wall.L > 4.6 &&
      year >= 1855 &&
      year < 1941 &&
      r() < 0.16
    ) {
      const d = own[0],
        [a, b] = d > wall.L / 2 ? [0.25, d - 0.75] : [d + 0.75, wall.L - 0.25];
      if (b - a > 1.4 && t.rails(a, b, 0.44, true))
        tell((a + b) / 2, 0.44, b - a, 0.9, "rails", 0.04);
    }
    // A butt under a spout at the end of a wall in the lanes; behind the houses the yards have their own.
    if (lane && wall.first && year < 1914 && !winter && wall.L > 3.4 && r() < 0.17) {
      const s = r() < 0.5 ? 0.42 : wall.L - 0.42,
        [x, y] = t.at(s, 0.04),
        h = plan.eave(wall, s) - 0.12 - plan.floor(...t.at(s, 0.4));
      if (h > 2.2 && h < 9 && small(butt(), s, 0.4, 0.34, 1, "butt", true, 1.05))
        plan.put(
          "small",
          spout(),
          plan
            .pose(x, y, wall.nx, wall.ny, { h: plan.floor(...t.at(s, 0.4)) + 1.02 })
            .multiply(new THREE.Matrix4().makeScale(1, h - 1.02, 1)),
          1,
        );
    }
    if (++n % 24 === 0) yield;
  }
}
