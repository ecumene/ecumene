/** Thin a mesh to several sizes, keeping its seams: node thin.mjs IN OUT. Used by herd.py; both files are plain numbers, see there. */
import { readFile, writeFile } from "node:fs/promises";

import { MeshoptSimplifier as M } from "../../../web/node_modules/meshoptimizer/index.js";
const [input, output] = process.argv.slice(2),
  raw = await readFile(input),
  b = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength),
  [verts, corners, wide, goals] = new Int32Array(b, 0, 4);
let o = 16;
const take = (T, n) => {
    const a = new T(b, o, n);
    o += n * 4;
    return a;
  },
  want = take(Int32Array, goals),
  weights = take(Float32Array, wide),
  P = take(Float32Array, verts * 3),
  A = take(Float32Array, verts * wide),
  F = take(Uint32Array, corners),
  out = [];
await M.ready;
for (const n of want) {
  const loose = n * 3 < corners * 0.5,
    [f] =
      n * 3 >= corners
        ? [F]
        : M.simplifyWithAttributes(
            F,
            P,
            3,
            A,
            wide,
            [...weights],
            null,
            n * 3,
            1,
            loose ? ["Permissive"] : [],
          );
  out.push(new Uint32Array([f.length]), f);
}
await writeFile(
  output,
  Buffer.concat(out.map((a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength))),
);
