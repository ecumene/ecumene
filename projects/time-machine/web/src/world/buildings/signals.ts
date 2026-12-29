import type { Channel } from "../../engine/materials";
import { solid } from "./letters";
import type { Frame, Mesher, V2 } from "./mesher";

/** Flags of the international code of signals, one to a letter, as boards on a wall. Colours by channel: wall red, trim yellow, door blue, sash white, shop black. */
const box = (a: number, b: number, c: number, d: number): V2[] => [
    [a, b],
    [c, b],
    [c, d],
    [a, d],
  ],
  all = box(0, 0, 1, 1),
  round: V2[] = Array.from({ length: 16 }, (_, k) => [
    0.5 + 0.27 * Math.cos((k * Math.PI) / 8),
    0.5 + 0.27 * Math.sin((k * Math.PI) / 8),
  ]);
const FLAG: Record<string, [Channel, V2[]][]> = {
  B: [
    [
      "wall",
      [
        [0, 0],
        [1, 0],
        [0.72, 0.5],
        [1, 1],
        [0, 1],
      ],
    ],
  ],
  O: [
    ["wall", all],
    [
      "trim",
      [
        [0, 0],
        [1, 0],
        [0, 1],
      ],
    ],
  ],
  W: [
    ["door", all],
    ["sash", box(0.19, 0.19, 0.81, 0.81)],
    ["wall", box(0.36, 0.36, 0.64, 0.64)],
  ],
  R: [
    ["wall", all],
    ["trim", box(0.4, 0, 0.6, 1)],
    ["trim", box(0, 0.4, 1, 0.6)],
  ],
  I: [
    ["trim", all],
    ["shop", round],
  ],
  G: [
    ["trim", all],
    ...[1, 3, 5].map((k): [Channel, V2[]] => ["door", box(k / 6, 0, (k + 1) / 6, 1)]),
  ],
  S: [
    ["sash", all],
    ["door", box(0.3, 0.3, 0.7, 0.7)],
  ],
  N: [
    ["sash", all],
    ...Array.from({ length: 16 }, (_, k) => k)
      .filter((k) => ((k >> 2) + k) % 2 === 1)
      .map((k): [Channel, V2[]] => [
        "door",
        box((k % 4) / 4, (k >> 2) / 4, ((k % 4) + 1) / 4, ((k >> 2) + 1) / 4),
      ]),
  ],
};

/** A word in signal flags, spread over a wall `L` metres long, with their feet at height `y` in its frame. */
export function signals(m: Mesher, f: Frame, L: number, y: number, size: number, word: string) {
  [...word].forEach((c, i) => {
    const x = (L * (i + 0.5)) / word.length - size / 2;
    FLAG[c]?.forEach(([ch, pts], k) =>
      solid(
        m,
        ch,
        f,
        pts.map(([a, b]): V2 => [x + a * size, y + b * size]),
        [],
        0.09 + (k ? 0.012 + (c === "R" ? k * 0.002 : 0) : 0),
      ),
    );
  });
}
