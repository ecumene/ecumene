import type { Shops } from "../../../data/shops";
import { carWires } from "./cars";
import { Fixtures, water } from "./fixtures";
import { houses } from "./houses";
import { Lines } from "./lines";
import { shops } from "./shops";
import type { Plan } from "./site";

/** Everything of one year, in the order in which it takes its places: what cannot be moved comes first. */
export function* fill(plan: Plan, names: Shops): Generator<void> {
  water(plan);
  yield;
  const lines = new Lines(plan);
  yield* lines.build();
  yield* carWires(plan, lines.poles);
  yield* new Fixtures(plan, lines).build();
  yield* shops(plan, names);
  yield* houses(plan);
}
