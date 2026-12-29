import * as THREE from "three";

import type { XY } from "../../../data/types";
import { share } from "../../../engine/globals";
import { texture } from "../../../engine/materials";
import type { Ctx } from "../../layer";
import { resample } from "../../paths";
import { Trail } from "./track";

/** Cars ran from 1 May 1900 to September 1948; the rails were laid the year before and taken up when the street was paved in 1949. */
const CARS = [1900, 1949],
  RAILS = [1899, 1950];
export const railed = (year: number) => year >= RAILS[0] && year < RAILS[1];
export const running = (year: number) => year >= CARS[0] && year < CARS[1];
/** Metres the lanes of a street are moved out from its middle to leave room for the rails. */
const OUT: Record<string, number> = { water: 0.35, "new-gower": 0.24, gower: 0.24, adelaide: 0.3 };
/** Streets go on past the first plan in parts named a-water-1 and so on. */
export const outward = (street: string, year: number) =>
  railed(year) ? (OUT[street.replace(/^a-|-\d$/g, "")] ?? 0) : 0;

const hyp = Math.hypot,
  closest = (l: XY[], [x, y]: XY) =>
    l.reduce((b, p, i) => (hyp(p[0] - x, p[1] - y) < hyp(l[b][0] - x, l[b][1] - y) ? i : b), 0);
/** Half the gauge of 3 feet 6 inches, the width of a rail's head and of the groove beside it, and of the stones that hold them. */
const HALF = 0.5335,
  HEAD = 0.058,
  GROOVE = 0.036,
  STONES = 0.62;

/** One line of rails: its middle for every metre, and where the cars stopped. */
export interface Line {
  id: "water" | "belt";
  pts: XY[];
  stops: number[];
}

/**
 * The Water Street line, and the Belt Line down Queen's Road, New Gower Street and Adelaide Street until it joins it, each a single track in the middle
 * of the street, as photographs of the 1900s and 1940s show it. The wires over them (furniture/cars.ts) are worked out the same way.
 */
function lines(ctx: Ctx): Line[] {
  const [x0, y0, x1, y1] = ctx.world.bounds,
    centre = (id: string) => ctx.world.streets.find((s) => s.id === id)?.centre ?? [],
    mid = (id: string) =>
      centre(id).length
        ? resample(centre(id), 1).filter(([x, y]) => x > x0 && y > y0 && x < x1 && y < y1)
        : [];
  /** Where a street meets a line: at whichever of its ends lies nearer. */
  const meets = (id: string, l: XY[]) => {
    const c = centre(id),
      [a, b] = [c[0], c[c.length - 1]].map((p) => {
        const i = closest(l, p);
        return { i, d: hyp(l[i][0] - p[0], l[i][1] - p[1]) };
      });
    return a.d < b.d ? a.i : b.i;
  };
  /** Round the corner where one line ends and the next begins, or ease from one part of a street into the next, which overlap a little. */
  const turn = (a: XY[], b: XY[], cut = 11): XY[] => {
    const p = a[a.length - 1 - cut],
      q = b[cut],
      c = b[0];
    return [
      ...a.slice(0, -cut - 1),
      ...Array.from({ length: 17 }, (_, i): XY => {
        const t = i / 16,
          u = 1 - t;
        return [
          u * u * p[0] + 2 * u * t * c[0] + t * t * q[0],
          u * u * p[1] + 2 * u * t * c[1] + t * t * q[1],
        ];
      }),
      ...b.slice(cut + 1),
    ];
  };
  const whole = (...parts: XY[][]) =>
    parts
      .filter((l) => l.length > 24)
      .reduce((a, b) => turn(a.slice(0, closest(a, b[0]) + 1), b, 9));
  const main = mid("water"),
    queens = mid("gower").reverse(),
    gower = mid("new-gower").reverse(),
    adelaide = mid("adelaide");
  if (![main, queens, gower, adelaide].every((l) => l.length > 30)) return [];
  const water = resample(whole(mid("a-water-1"), main, mid("a-water-2")), 1),
    belt = resample(
      turn(
        turn(
          turn(
            whole(mid("a-gower-1").reverse(), queens),
            gower.slice(0, closest(gower, adelaide[0]) + 1),
            6,
          ),
          adelaide,
        ),
        water.slice(closest(water, adelaide[adelaide.length - 1])),
      ),
      1,
    );
  // Stops named in the Evening Telegram of 26 June 1920; those nearer the edge of the map than a car is long are left out.
  const stops = (l: XY[], ids: string[]) =>
    ids
      .filter((id) => centre(id).length)
      .map((id) => meets(id, l))
      .filter((i) => i > 16 && i < l.length - 16);
  return [
    {
      id: "water",
      pts: water,
      stops: stops(water, ["queen", "adelaide", "becks-cove"]).sort((a, b) => a - b),
    },
    {
      id: "belt",
      pts: belt,
      stops: [
        ...stops(belt, ["a-bates-1", "lime"]),
        closest(belt, adelaide[0]),
        closest(belt, adelaide[adelaide.length - 1]),
      ].sort((a, b) => a - b),
    },
  ];
}

const across = (l: XY[], i: number): XY => {
  const a = l[Math.max(0, i - 1)],
    b = l[Math.min(l.length - 1, i + 1)],
    L = hyp(b[0] - a[0], b[1] - a[1]) || 1;
  return [-(b[1] - a[1]) / L, (b[0] - a[0]) / L];
};

/** The rails, let into a strip of granite setts, and the way a car goes along them. */
export class Rails {
  readonly mesh: THREE.Mesh;
  readonly lines: Line[];
  constructor(private readonly ctx: Ctx) {
    this.lines = lines(ctx);
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), paving(ctx));
    this.mesh.receiveShadow = true;
    this.mesh.renderOrder = 0;
    this.lay();
  }

  /** Lay the strip on the ground as it is now. */
  lay() {
    const at = [
        -HALF - STONES,
        -HALF - HEAD,
        -HALF,
        -HALF + GROOVE,
        0,
        HALF - GROOVE,
        HALF,
        HALF + HEAD,
        HALF + STONES,
      ],
      pos: number[] = [],
      lie: number[] = [],
      index: number[] = [],
      up: number[] = [],
      n = new THREE.Vector3();
    for (const { id, pts } of this.lines) {
      // The Belt Line runs into the rails of Water Street and shares them from there.
      const from = pos.length / 3,
        water = this.lines[0].pts,
        own =
          id === "water"
            ? pts
            : pts.slice(
                0,
                pts.findIndex((p) => {
                  const w = water[closest(water, p)];
                  return hyp(w[0] - p[0], w[1] - p[1]) < 0.12;
                }) + 1 || pts.length,
              );
      own.forEach((p, i) => {
        const [nx, ny] = across(own, i);
        for (const k of at) {
          const x = p[0] + nx * k,
            y = p[1] + ny * k,
            g = (a: number, b: number) => this.ctx.ground(a, b);
          pos.push(x, g(x, y) + 0.016, -y);
          lie.push(k, i);
          n.set(g(x - 0.5, y) - g(x + 0.5, y), 1, g(x, y + 0.5) - g(x, y - 0.5)).normalize();
          up.push(n.x, n.y, n.z);
        }
      });
      for (let i = 0; i + 1 < own.length; i++)
        for (let k = 0; k + 1 < at.length; k++) {
          const a = from + i * at.length + k,
            b = a + at.length;
          index.push(a, b, a + 1, a + 1, b, b + 1);
        }
    }
    const g = this.mesh.geometry;
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(up, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(lie, 2));
    g.setIndex(index);
    g.computeBoundingSphere();
  }

  /** The whole way of a car along a line, and where on it the car stops. `back` is against the order of the points. */
  way(line: Line, back: boolean): { trail: Trail; stops: number[] } {
    const pts = back ? [...line.pts].reverse() : line.pts,
      trail = new Trail();
    for (const [x, y] of pts) trail.add(x, y);
    return {
      trail,
      stops: line.stops
        .map((i) => trail.s[Math.min(trail.s.length - 1, back ? pts.length - 1 - i : i)] - 4)
        .sort((a, b) => a - b),
    };
  }
}

/** Setts with worn steel between them. The outer stones end in the mud of the street unevenly; snow is kept off the rails by the cars. */
function paving(ctx: Ctx) {
  const set = ctx.sets["granite-setts"],
    m = new THREE.MeshStandardMaterial({
      map: texture(set.color, true),
      normalMap: texture(set.normal, false),
      roughnessMap: texture(set.arm, false),
      aoMap: texture(set.arm, false),
      metalness: 0,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    });
  m.onBeforeCompile = (s) => {
    share(s);
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vLie; varying vec3 vAt;")
      .replace(
        "#include <uv_vertex>",
        `#include <uv_vertex>\n\tvLie = uv; vec2 stone = uv.yx / ${set.size.toFixed(2)}; vMapUv = vNormalMapUv = vRoughnessMapUv = vAoMapUv = stone;`,
      )
      .replace("#include <begin_vertex>", "#include <begin_vertex>\n\tvAt = position;");
    s.fragmentShader = s.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
uniform float uSnow, uWet; varying vec2 vLie; varying vec3 vAt;
float h21( vec2 p ) { vec3 q = fract( vec3( p.xyx ) * 0.1031 ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }
float smooth21( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( h21( i ), h21( i + vec2( 1, 0 ) ), f.x ), mix( h21( i + vec2( 0, 1 ) ), h21( i + 1.0 ), f.x ), f.y ); }`,
      )
      .replace(
        "#include <color_fragment>",
        `
	float off = abs( vLie.x ), steel = step( ${HALF.toFixed(4)}, off ) * step( off, ${(HALF + HEAD).toFixed(4)} ), groove = step( ${(HALF - GROOVE).toFixed(4)}, off ) * step( off, ${HALF.toFixed(4)} );
	float cloud = smooth21( vAt.xz * 1.7 ) * 0.6 + smooth21( vAt.xz * 5.3 ) * 0.4, edge = ( ${(HALF + STONES).toFixed(4)} - off ) / 0.34; if ( edge < cloud ) discard;
	diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.075, 0.058, 0.043 ), smoothstep( 0.35, 0.8, cloud ) * 0.72 );
	diffuseColor.rgb = mix( diffuseColor.rgb, mix( vec3( 0.42, 0.40, 0.38 ), vec3( 0.12, 0.066, 0.036 ), smoothstep( 0.45, 0.85, cloud ) * 0.6 ), steel ); diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.018, 0.015, 0.012 ), groove );
	float lies = uSnow * ( 1.0 - 0.92 * max( steel, groove ) ) * smoothstep( 0.12, 0.42, cloud + 0.25 * smoothstep( 0.62, 1.0, off ) );
	diffuseColor.rgb = mix( diffuseColor.rgb, mix( vec3( 0.62, 0.62, 0.63 ), vec3( 0.3, 0.27, 0.24 ), smoothstep( 0.5, 0.9, cloud ) * 0.6 ), lies );
	diffuseColor.rgb *= 1.0 - 0.35 * uWet * ( 1.0 - lies );`,
      )
      .replace(
        "#include <roughnessmap_fragment>",
        "#include <roughnessmap_fragment>\n\troughnessFactor = mix( mix( mix( roughnessFactor, 0.95, groove ), 0.34, steel ), 0.8, lies ); roughnessFactor *= 1.0 - 0.45 * uWet * ( 1.0 - lies );",
      )
      .replace(
        "#include <metalnessmap_fragment>",
        "#include <metalnessmap_fragment>\n\tmetalnessFactor = 0.85 * steel * ( 1.0 - lies );",
      )
      .replace(
        "#include <normal_fragment_maps>",
        "\tvec3 flatN = normal;\n#include <normal_fragment_maps>\n\tnormal = normalize( mix( normal, flatN, max( max( steel, groove ), 0.7 * lies ) ) );",
      );
  };
  m.customProgramCacheKey = () => "rails";
  return m;
}
