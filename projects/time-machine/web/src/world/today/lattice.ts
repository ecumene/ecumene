/** Heights on an even grid, laid over the triangles of a hillside. Where no triangle lies there is no height. */
export class Lattice {
  readonly data: Float32Array;
  constructor(
    readonly x0: number,
    readonly y0: number,
    readonly step: number,
    readonly nx: number,
    readonly ny: number,
  ) {
    this.data = new Float32Array(nx * ny).fill(NaN);
  }

  /** Lay triangles over it. `at` holds the corners as they are drawn: east, up, south. */
  lay(at: ArrayLike<number>, index: ArrayLike<number>, from: number, to: number) {
    const { x0, y0, step, nx, ny, data } = this,
      x1 = x0 + step * (nx - 1),
      y1 = y0 + step * (ny - 1);
    for (let k = from; k < to; k += 3) {
      const a = index[k] * 3,
        b = index[k + 1] * 3,
        c = index[k + 2] * 3,
        ax = at[a],
        ay = -at[a + 2],
        bx = at[b],
        by = -at[b + 2],
        cx = at[c],
        cy = -at[c + 2],
        l = Math.min(ax, bx, cx),
        r = Math.max(ax, bx, cx),
        d = Math.min(ay, by, cy),
        u = Math.max(ay, by, cy);
      if (r < x0 || l > x1 || u < y0 || d > y1) continue;
      const i0 = Math.max(0, Math.ceil((l - x0) / step - 1e-3)),
        i1 = Math.min(nx - 1, Math.floor((r - x0) / step + 1e-3)),
        j0 = Math.max(0, Math.ceil((d - y0) / step - 1e-3)),
        j1 = Math.min(ny - 1, Math.floor((u - y0) / step + 1e-3)),
        det = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
      if (i0 > i1 || j0 > j1 || Math.abs(det) < 1e-9) continue;
      for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++) {
          const px = x0 + i * step - ax,
            py = y0 + j * step - ay,
            s = (px * (cy - ay) - (cx - ax) * py) / det,
            t = ((bx - ax) * py - px * (by - ay)) / det;
          if (s < -1e-3 || t < -1e-3 || s + t > 1.002) continue;
          data[j * nx + i] = at[a + 1] + s * (at[b + 1] - at[a + 1]) + t * (at[c + 1] - at[a + 1]);
        }
    }
  }

  /** Height at a point, or NaN where there is none. */
  at(x: number, y: number) {
    const { nx, ny, data } = this,
      u = (x - this.x0) / this.step,
      v = (y - this.y0) / this.step;
    if (!(u >= 0 && v >= 0 && u <= nx - 1 && v <= ny - 1)) return NaN;
    const i = Math.min(nx - 2, Math.floor(u)),
      j = Math.min(ny - 2, Math.floor(v)),
      a = u - i,
      b = v - j,
      k = j * nx + i;
    return (
      (data[k] * (1 - a) + data[k + 1] * a) * (1 - b) +
      (data[k + nx] * (1 - a) + data[k + nx + 1] * a) * b
    );
  }
}
