import type { Grid } from "../../data/types";
import { bytes } from "../../engine/files";

/** Height of the land, once for every time it was reshaped. Bilinear lookup in a height grid; rows run south to north. */
export class Heights {
  private now: Uint16Array;
  private constructor(
    readonly grid: Grid,
    private eras: [number, Uint16Array][],
  ) {
    this.now = eras[0][1];
  }

  static async load(base: string, name: string) {
    const grid: Grid = await (await fetch(`${base}${name}.json`)).json(),
      get = async (file: string) => new Uint16Array(await bytes(base + file));
    return new Heights(
      grid,
      await Promise.all(
        (grid.eras ?? [[0, grid.file!]]).map(
          async ([y, f]) => [y, await get(f)] as [number, Uint16Array],
        ),
      ),
    );
  }
  static slope(x0: number, y0: number, x1: number, y1: number) {
    const step = 2,
      nx = Math.ceil((x1 - x0) / step) + 1,
      ny = Math.ceil((y1 - y0) / step) + 1,
      data = new Uint16Array(nx * ny);
    for (let j = 0; j < ny; j++)
      data.fill(
        Math.round(Math.max(0, 7 + Math.max(0, y0 + j * step + 70) * 0.11) / 0.002),
        j * nx,
        (j + 1) * nx,
      );
    return new Heights({ x0, y0, step, nx, ny, scale: 0.002, offset: 0 }, [[0, data]]);
  }

  private era(year: number) {
    return (this.eras.findLast(([y]) => y <= year) ?? this.eras[0])[1];
  }
  /** Show the ground of a year. True if it is not the one shown before. */
  setYear(year: number) {
    const was = this.now;
    this.now = this.era(year);
    return was !== this.now;
  }

  /** Height at a grid point, held at the edges. */
  node = (i: number, j: number) => {
    const { nx, ny, scale, offset } = this.grid;
    return (
      offset +
      scale * this.now[Math.max(0, Math.min(ny - 1, j)) * nx + Math.max(0, Math.min(nx - 1, i))]
    );
  };
  /** Height now, and height during some other year. */
  at = (x: number, y: number) => this.look(this.now, x, y);
  during = (x: number, y: number, year: number) => this.look(this.era(year), x, y);
  /** The same for one year, when many are asked for. */
  over(year: number) {
    const d = this.era(year);
    return (x: number, y: number) => this.look(d, x, y);
  }

  private look(d: Uint16Array, x: number, y: number) {
    const { x0, y0, step, nx, ny, scale, offset } = this.grid;
    const u = Math.max(0, Math.min(nx - 1.001, (x - x0) / step)),
      v = Math.max(0, Math.min(ny - 1.001, (y - y0) / step)),
      i = Math.floor(u),
      j = Math.floor(v),
      a = u - i,
      b = v - j,
      k = j * nx + i;
    return (
      offset +
      scale *
        ((d[k] * (1 - a) + d[k + 1] * a) * (1 - b) + (d[k + nx] * (1 - a) + d[k + nx + 1] * a) * b)
    );
  }
}
