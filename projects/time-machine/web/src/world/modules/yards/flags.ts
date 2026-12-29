import * as THREE from "three";

import { share } from "../../../engine/globals";
import { WIND, WIND_GLSL } from "../air/wind";
import { swap } from "./skins";

/** A cloth at the top of a mast; `still` nails it flat along that direction, as a board. */
export interface Flag {
  x: number;
  y: number;
  h: number;
  flag: string;
  wide: number;
  still?: [number, number];
}
type C2 = OffscreenCanvasRenderingContext2D;
const W = 256,
  H = 128,
  LEAF =
    "M4890 4430l-45-863a95 95 0 0 1 111-98l859 151-116-320a65 65 0 0 1 20-73l941-762-212-99a65 65 0 0 1-34-79l186-572-542 115a65 65 0 0 1-73-38l-105-247-423 454a65 65 0 0 1-111-57l204-1052-327 189a65 65 0 0 1-91-27l-332-652-332 652a65 65 0 0 1-91 27l-327-189 204 1052a65 65 0 0 1-111 57l-423-454-105 247a65 65 0 0 1-73 38l-542-115 186 572a65 65 0 0 1-34 79l-212 99 941 762a65 65 0 0 1 20 73l-116 320 859-151a95 95 0 0 1 111 98l-45 863z";
const RED = "#c4202c",
  BLUE = "#1f3f86",
  GOLD = "#e0b02e",
  GREEN = "#1f6b43",
  WHITE = "#efede6";
const box = (c: C2, f: string, x: number, y: number, w: number, h: number) => {
  c.fillStyle = f;
  c.fillRect(x * W, y * H, w * W, h * H);
};
const poly = (c: C2, f: string, ...p: [number, number][]) => {
  c.fillStyle = f;
  c.beginPath();
  p.forEach(([x, y]) => c.lineTo(x * W, y * H));
  c.closePath();
  c.fill();
};
const line = (c: C2, f: string, w: number, ...p: [number, number][]) => {
  c.strokeStyle = f;
  c.lineWidth = w * H;
  c.beginPath();
  p.forEach(([x, y]) => c.lineTo(x * W, y * H));
  c.stroke();
};
const shield = (c: C2, x: number, y: number, s: number, top: string, low: string) => {
  poly(
    c,
    low,
    [x - s / 2, y - s],
    [x + s / 2, y - s],
    [x + s / 2, y + s * 0.3],
    [x, y + s * 1.2],
    [x - s / 2, y + s * 0.3],
  );
  box(c, top, x - s / 2, y - s, s, s * 0.7);
};
const jack = (c: C2, x: number, y: number, w: number, h: number) => {
  c.save();
  c.translate(x * W, y * H);
  c.scale(w, h);
  c.beginPath();
  c.rect(0, 0, W, H);
  c.clip();
  box(c, BLUE, 0, 0, 1, 1);
  for (const [col, t] of [
    [WHITE, 0.2],
    [RED, 0.07],
  ] as const) {
    line(c, col, t, [0, 0], [1, 1]);
    line(c, col, t, [0, 1], [1, 0]);
  }
  box(c, WHITE, 0, 0.33, 1, 0.34);
  box(c, WHITE, 0.415, 0, 0.17, 1);
  box(c, RED, 0, 0.4, 1, 0.2);
  box(c, RED, 0.45, 0, 0.1, 1);
  c.restore();
};
/** Flags drawn simply, as they look from the street. */
const DRAW: Record<string, (c: C2) => void> = {
  canada: (c) => {
    box(c, RED, 0, 0, 1, 1);
    box(c, WHITE, 0.25, 0, 0.5, 1);
    c.save();
    c.scale(W / 9600, H / 4800);
    c.fillStyle = RED;
    c.fill(new Path2D(LEAF));
    c.restore();
  },
  union: (c) => jack(c, 0, 0, 1, 1),
  province(c) {
    box(c, WHITE, 0, 0, 1, 1);
    for (const s of [0, 1]) {
      const y = (v: number) => (s ? 1 - v : v);
      poly(c, BLUE, [0.05, y(0)], [0.47, y(0)], [0.47, y(0.42)]);
      poly(c, BLUE, [0, y(0.09)], [0, y(0.45)], [0.36, y(0.45)]);
      line(c, RED, 0.055, [0.53, y(0.03)], [0.965, y(0.03)], [0.53, y(0.44)], [0.53, y(0.02)]);
    }
    poly(
      c,
      GOLD,
      [0.45, 0.47],
      [0.9, 0.47],
      [0.9, 0.4],
      [1, 0.5],
      [0.9, 0.6],
      [0.9, 0.53],
      [0.45, 0.53],
      [0.49, 0.5],
    );
  },
  ns: (c) => {
    box(c, WHITE, 0, 0, 1, 1);
    line(c, BLUE, 0.17, [0, 0], [1, 1]);
    line(c, BLUE, 0.17, [0, 1], [1, 0]);
    shield(c, 0.5, 0.48, 0.16, GOLD, GOLD);
    poly(c, RED, [0.46, 0.4], [0.54, 0.4], [0.52, 0.58], [0.48, 0.58]);
  },
  pe: (c) => {
    box(c, WHITE, 0, 0, 1, 1);
    for (let i = 0; i < 10; i++) {
      box(c, RED, i / 10, 0, 0.06, 0.07);
      box(c, RED, i / 10, 0.93, 0.06, 0.07);
    }
    box(c, RED, 0.03, 0.1, 0.94, 0.26);
    box(c, GOLD, 0.35, 0.17, 0.3, 0.12);
    poly(c, GREEN, [0.15, 0.82], [0.85, 0.82], [0.7, 0.7], [0.3, 0.7]);
    poly(c, GREEN, [0.55, 0.7], [0.65, 0.45], [0.75, 0.7]);
  },
  nb: (c) => {
    box(c, GOLD, 0, 0, 1, 1);
    box(c, RED, 0, 0, 1, 0.34);
    box(c, "#eac65a", 0.36, 0.1, 0.28, 0.12);
    poly(c, "#3a2a1c", [0.2, 0.62], [0.8, 0.62], [0.7, 0.78], [0.3, 0.78]);
    poly(c, WHITE, [0.35, 0.42], [0.65, 0.42], [0.6, 0.6], [0.4, 0.6]);
    box(c, BLUE, 0, 0.84, 1, 0.06);
  },
  qc: (c) => {
    box(c, BLUE, 0, 0, 1, 1);
    box(c, WHITE, 0, 0.4, 1, 0.2);
    box(c, WHITE, 0.42, 0, 0.16, 1);
    for (const x of [0.21, 0.79])
      for (const y of [0.2, 0.8]) {
        poly(c, WHITE, [x, y - 0.14], [x + 0.035, y], [x, y + 0.13], [x - 0.035, y]);
        line(c, WHITE, 0.05, [x - 0.07, y + 0.02], [x + 0.07, y + 0.02]);
      }
  },
  on: (c) => {
    box(c, RED, 0, 0, 1, 1);
    jack(c, 0, 0, 0.5, 0.5);
    shield(c, 0.75, 0.5, 0.17, WHITE, GREEN);
  },
  mb: (c) => {
    box(c, RED, 0, 0, 1, 1);
    jack(c, 0, 0, 0.5, 0.5);
    shield(c, 0.75, 0.5, 0.17, WHITE, GREEN);
    poly(c, "#4a3420", [0.7, 0.62], [0.8, 0.62], [0.78, 0.5], [0.72, 0.5]);
  },
  sk: (c) => {
    box(c, GOLD, 0, 0, 1, 1);
    box(c, GREEN, 0, 0, 1, 0.5);
    shield(c, 0.13, 0.22, 0.1, GOLD, GREEN);
    poly(c, "#d5502c", [0.66, 0.2], [0.8, 0.35], [0.72, 0.55], [0.6, 0.4]);
    line(c, GREEN, 0.04, [0.72, 0.55], [0.6, 0.86]);
  },
  ab: (c) => {
    box(c, BLUE, 0, 0, 1, 1);
    shield(c, 0.5, 0.48, 0.22, WHITE, GOLD);
    box(c, "#5f93b8", 0.39, 0.4, 0.22, 0.14);
  },
  bc: (c) => {
    jack(c, 0, 0, 1, 0.45);
    for (let i = 0; i < 6; i++) box(c, i % 2 ? BLUE : WHITE, 0, 0.45 + i * 0.092, 1, 0.093);
    poly(
      c,
      GOLD,
      ...Array.from({ length: 17 }, (_, i): [number, number] => {
        const t = Math.PI + (i / 16) * Math.PI,
          r = i % 2 ? 0.26 : 0.17;
        return [0.5 + Math.cos(t) * r, 1 + Math.sin(t) * r * 1.9];
      }),
    );
  },
  sign(c) {
    box(c, "#3d2c1e", 0, 0, 1, 1);
    c.strokeStyle = WHITE;
    c.lineWidth = 3;
    c.strokeRect(6, 6, W - 12, H - 12);
    c.fillStyle = WHITE;
    c.textAlign = "center";
    c.textBaseline = "middle";
    ["City Hall", "Public Library", "Tourist Information"].forEach((t, i) => {
      c.font = `600 ${i ? 21 : 31}px "Josefin Sans Variable", sans-serif`;
      c.fillText(t, W / 2, 34 + i * 31 + (i ? 3 : 0));
    });
  },
};
const NAMES = Object.keys(DRAW),
  COLS = 4,
  ROWS = Math.ceil(NAMES.length / COLS);

/** Flags in the wind, and boards with words on them. */
export class Flags {
  readonly mesh: THREE.Mesh;
  constructor() {
    const c = new OffscreenCanvas(W * COLS, H * ROWS).getContext("2d")!;
    NAMES.forEach((n, i) => {
      c.save();
      c.translate((i % COLS) * W, Math.floor(i / COLS) * H);
      c.beginPath();
      c.rect(0, 0, W, H);
      c.clip();
      DRAW[n](c);
      c.restore();
    });
    const map = new THREE.CanvasTexture(c.canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;
    const m = new THREE.MeshStandardMaterial({ map, side: THREE.DoubleSide, roughness: 0.85 });
    m.onBeforeCompile = (s) => {
      share(s);
      Object.assign(s.uniforms, WIND);
      s.vertexShader = swap(
        s.vertexShader,
        [
          "#include <common>",
          `#include <common>\nattribute vec4 aCloth; attribute vec2 aStill;\n${WIND_GLSL}`,
        ],
        [
          "#include <beginnormal_vertex>",
          /* glsl */ `
	vec2 w = windAt( position.xz, 9.0 ); float sp = length( w ); vec2 d = w / max( sp, 0.05 ); float L = aCloth.x, own = aCloth.z, hang = 0.10 + 1.15 * ( 1.0 - smoothstep( 0.3, 5.0, sp ) ), t = uWindRun.z * ( 2.2 + sp * 0.5 );
	float wave = ( 0.10 * sin( L * 3.4 - t + own ) + 0.035 * sin( L * 7.1 - t * 1.9 + aCloth.y * 1.4 ) ) * L, bend = ( 0.34 * cos( L * 3.4 - t + own ) + 0.25 * cos( L * 7.1 - t * 1.9 + aCloth.y * 1.4 ) ) * min( L, 1.0 );
	vec3 cloth = position + vec3( d.x, 0.0, d.y ) * L * cos( hang ) + vec3( - d.y, 0.0, d.x ) * wave - vec3( 0.0, L * sin( hang ) + aCloth.y, 0.0 ), objectNormal = normalize( vec3( - d.y, 0.0, d.x ) - vec3( d.x, 0.0, d.y ) * bend );
	if ( aCloth.w > 0.5 ) { cloth = position + vec3( aStill.x, 0.0, aStill.y ) * ( L - 0.9 ) - vec3( 0.0, aCloth.y, 0.0 ); objectNormal = vec3( - aStill.y, 0.0, aStill.x ); }`,
        ],
        ["#include <begin_vertex>", "vec3 transformed = cloth;"],
      );
    };
    m.customProgramCacheKey = () => "yard-flags";
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), m);
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.mesh.visible = false;
  }
  put(all: Flag[]) {
    const p: number[] = [],
      a: number[] = [],
      b: number[] = [],
      u: number[] = [],
      i: number[] = [],
      NX = 14,
      NY = 3;
    all.forEach((f, k) => {
      const n = NAMES.indexOf(f.flag),
        s = p.length / 3,
        tall = f.wide / 2;
      for (let y = 0; y <= NY; y++)
        for (let x = 0; x <= NX; x++) {
          p.push(f.x, f.h, -f.y);
          a.push(
            (x / NX) * f.wide,
            (y / NY) * tall * (f.still ? 0.9 : 1),
            k * 1.7,
            f.still ? 1 : 0,
          );
          b.push(f.still?.[0] ?? 0, -(f.still?.[1] ?? 0));
          u.push(
            ((n % COLS) + 0.004 + (x / NX) * 0.992) / COLS,
            1 - (Math.floor(n / COLS) + 0.008 + (y / NY) * 0.984) / ROWS,
          );
        }
      for (let y = 0; y < NY; y++)
        for (let x = 0; x < NX; x++) {
          const q = s + y * (NX + 1) + x;
          i.push(q, q + NX + 1, q + 1, q + 1, q + NX + 1, q + NX + 2);
        }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(new Float32Array(p.length), 3));
    g.setAttribute("aCloth", new THREE.Float32BufferAttribute(a, 4));
    g.setAttribute("aStill", new THREE.Float32BufferAttribute(b, 2));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(u, 2));
    g.setIndex(i);
    this.mesh.geometry.dispose();
    this.mesh.geometry = g;
    this.mesh.visible = all.length > 0;
  }
}
