import { useSyncExternalStore } from "react";

import type { Blank } from "./data/today";
import type { XY } from "./data/types";
import type { Weather } from "./engine/weather";
import type { About } from "./world/layer";

/** In the street, going round a house, or up in the air. */
export type Mode = "walk" | "orbit" | "air";

export interface State {
  year: number;
  mode: Mode;
  /** Building id under the pointer, and the one whose history is open. */
  hover: string | null;
  selected: string | null;
  /** The place whose card is open when only today's map shows it, and the house of that map under the pointer. */
  blank: Blank | null;
  over: number | null;
  /** Something other than a building that was clicked. */
  thing: About | null;
  /** Open ground that was clicked, where a house used to stand. */
  spot: XY | null;
  /** Photograph being compared, and how far the slider is across it (0..1). */
  photo: string | null;
  wipe: number;
  weather: Weather;
  /** Snow on the ground. */
  winter: boolean;
  evidence: boolean;
  plate: boolean;
  sound: boolean;
  labels: boolean;
  /** Where the viewer stands, or what they look at from the air or go round: x east, y north, bearing in degrees. `eye` is where they look from when that is somewhere else. */
  here: { x: number; y: number; bearing: number; eye?: XY };
  street: string;
  /** The visitor is walking against the edge of the area. */
  edge: boolean;
  /** Something to be told that no card says. */
  notice: string;
  loading: number;
}

const start: State = {
  year: 1914,
  mode: "walk",
  hover: null,
  selected: null,
  blank: null,
  over: null,
  thing: null,
  spot: null,
  photo: null,
  wipe: 0.5,
  weather: "fair",
  winter: false,
  evidence: false,
  plate: false,
  sound: false,
  labels: false,
  here: { x: 0, y: 0, bearing: 0 },
  street: "",
  edge: false,
  notice: "",
  loading: 0,
};

let state = start;
const subs = new Set<() => void>();

export const get = () => state;
export function set(patch: Partial<State>) {
  if (Object.entries(patch).every(([k, v]) => Object.is(state[k as keyof State], v))) return;
  state = { ...state, ...patch };
  subs.forEach((f) => f());
}
export const subscribe = (f: () => void) => {
  subs.add(f);
  return () => void subs.delete(f);
};

/** Run f now and whenever the chosen value changes. */
export function watch<T>(pick: (s: State) => T, f: (v: T, old: T | undefined) => void) {
  let last = pick(state);
  f(last, undefined);
  return subscribe(() => {
    const v = pick(state);
    if (!Object.is(v, last)) {
      const old = last;
      last = v;
      f(v, old);
    }
  });
}

export const useStore = <T>(pick: (s: State) => T): T =>
  useSyncExternalStore(subscribe, () => pick(state));
