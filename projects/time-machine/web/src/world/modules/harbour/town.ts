import * as THREE from "three";

import type { Basis, Cite, World } from "../../../data/types";
import { bytes } from "../../../engine/files";
import { share } from "../../../engine/globals";
import { STATIC } from "../../../engine/sun";
import { sendShape } from "../../../engine/upload";
import { END } from "../../../years";
import type { About, Great } from "../../layer";
import { farFog, NOISE } from "./glsl";
import { BASE } from "./land";
import { MIRRORED } from "./mirror";
import { within } from "./wharves";

const BYTES = 14,
  WALL = 0,
  ROOF = 1,
  CHIMNEY = 2,
  LANDMARK = 3;
/** Marks roofs.py puts in a house's first number; the first year, counted from 1850, of the buildings that came after the map of 1922; the fire of July 1892. */
const STONE = 4096,
  ROW = 8192,
  WATERSIDE = 16384,
  BURNT = 32768,
  LATER = 73,
  FIRE = 42;

const VERT_PARS = /* glsl */ `
attribute vec4 aWho, aWall;
uniform float uYear;
varying vec2 vWall; flat varying vec4 vWho, vSize; varying vec3 vUp;
`;
const VERT = /* glsl */ `
vWall = uv; vWho = aWho; vSize = aWall; vUp = normal;
if ( uYear < aWho.x || uYear >= aWho.y ) gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 );
`;
const PARS = /* glsl */ `
uniform float uYear, uSnow, uWet, uNight, uLamp;
varying vec2 vWall; flat varying vec4 vWho, vSize; varying vec3 vUp;
${NOISE}
vec3 gLit; float gGlass, gSnow;
/** Paint: limewash on nearly half the gables in photographs of the 1880s; then ochre, iron red, dark green, slate and weathered board, with white coming in again, and the bright colours of the 1970s and after. */
vec3 paint( float k, float y ) {
	float a = fract( k * 7.31 ), b = fract( k * 13.7 );
	vec3 old = a < 0.15 ? vec3( 0.40, 0.375, 0.315 ) : a < 0.33 ? vec3( 0.205, 0.150, 0.080 ) : a < 0.49 ? vec3( 0.100, 0.044, 0.032 ) : a < 0.64 ? vec3( 0.045, 0.058, 0.042 ) : a < 0.84 ? vec3( 0.135, 0.127, 0.112 ) : vec3( 0.082, 0.068, 0.052 );
	vec3 now = a < 0.40 ? vec3( 0.62, 0.62, 0.58 ) : a < 0.52 ? vec3( 0.42, 0.36, 0.18 ) : a < 0.64 ? vec3( 0.10, 0.18, 0.30 ) : a < 0.75 ? vec3( 0.34, 0.06, 0.045 ) : a < 0.86 ? vec3( 0.12, 0.24, 0.13 ) : vec3( 0.45, 0.27, 0.10 );
	if ( fract( k * 41.7 ) < 0.42 * smoothstep( 62.0, 40.0, y ) ) old = vec3( 0.47, 0.45, 0.395 );
	return ( fract( k * 23.1 ) < smoothstep( 90.0, 145.0, y ) ? now : old ) * ( 0.75 + 0.5 * b );
}
`;
const COLOUR = /* glsl */ `
{
	float seed = vWho.z / 255.0, kind = vSize.z, L = vSize.x * 0.25, H = vSize.y * 0.25, y = uYear, big = kind == 2.0 ? 1.0 : 0.0; vec2 w = max( fwidth( vWall ), 1e-3 );
	gLit = vec3( 0.0 ); gGlass = 0.0; vec3 col;
	if ( vWho.w == ${WALL}.0 ) {
		float rows = max( 1.0, floor( H / ( big > 0.0 ? 3.6 : 2.85 ) + 0.35 ) ), bays = max( 1.0, floor( L / ( kind == 1.0 || kind == 3.0 ? 3.3 : 2.6 ) ) ); vec2 bay = vec2( L / bays, H / rows ), at = vec2( vWall.x, vWall.y - bay.y * 0.04 );
		vec2 pane = big > 0.0 ? vec2( bay.x * ( seed < 0.5 ? 0.5 : 0.30 ), 0.85 ) : vec2( 0.44, kind == 1.0 ? 0.85 : 0.78 ), edge = pane + ( big > 0.0 ? 0.0 : 0.11 );
		float gl = strip( at.x, bay.x, pane.x, w.x ) * strip( at.y, bay.y, pane.y, w.y ), tr = strip( at.x, bay.x, edge.x, w.x ) * strip( at.y, bay.y, edge.y, w.y );
		float bars = 1.0 - ( 1.0 - strip( at.x + bay.x * 0.5, bay.x, 0.025, w.x ) ) * ( 1.0 - strip( at.y + bay.y * 0.5, bay.y, 0.03, w.y ) );
		col = kind == 1.0 ? mix( vec3( 0.122, 0.060, 0.045 ), vec3( 0.128, 0.119, 0.103 ), step( 0.55, seed ) ) * ( 0.8 + 0.4 * fract( seed * 31.0 ) ) : big > 0.0 ? mix( vec3( 0.33, 0.31, 0.28 ), vec3( 0.165, 0.080, 0.056 ), step( 0.6, seed ) ) : paint( seed, y );
		// Soot and rain streak the walls, most under the eaves and above the ground.
		float grey = vnoise( vec2( vWall.x * 0.7 + seed * 90.0, vWall.y * 0.25 ) ), fine = vnoise( vec2( vWall.x * 3.1, vWall.y * 0.5 ) + seed * 40.0 ); col *= 0.66 + 0.36 * grey + 0.24 * fine; col *= 1.0 - 0.38 * smoothstep( 0.9, 0.0, H - vWall.y ) * ( 1.0 - big );
		// Clapboards show as fine shadow lines until they are thinner than a pixel.
		if ( kind == 0.0 ) col *= 1.0 - 0.45 * strip( vWall.y, 0.115, 0.010, w.y );
		col = mix( col, col * vec3( 0.55, 0.50, 0.44 ), smoothstep( 1.4, 0.0, vWall.y ) * 0.5 );
		float bright = smoothstep( 90.0, 140.0, y ); vec3 trim = kind == 0.0 && fract( seed * 5.3 ) < mix( 0.55, 0.85, bright ) ? mix( vec3( 0.30, 0.285, 0.245 ), vec3( 0.55, 0.55, 0.52 ), bright ) * ( 0.75 + 0.4 * fine ) : col * 0.7;
		if ( kind == 0.0 ) { float side = 1.0 - smoothstep( 0.10, 0.10 + w.x, min( vWall.x, L - vWall.x ) ); col = mix( col, trim, max( side, smoothstep( H - 0.32, H - 0.30, vWall.y ) ) ); }
		col = mix( col, trim, tr - gl ); col = mix( col, mix( vec3( 0.022, 0.024, 0.026 ), trim, bars * ( 1.0 - big ) ), gl );
		if ( kind == 3.0 ) {
			// Stores by the water: limewash until well into the twentieth century, or bare boards and red ochre; few small windows, and loading doors one over another.
			vec2 spot = floor( at / bay ); float mid = step( abs( spot.x - floor( bays * 0.5 ) ), 0.5 ), some = step( hash12( spot + seed * 97.0 ), 0.55 ) * ( 1.0 - mid ), k = fract( seed * 7.31 ), lime = mix( 0.66, 0.20, smoothstep( 58.0, 95.0, y ) );
			vec3 wall = ( k < lime ? vec3( 0.52, 0.50, 0.445 ) : k < lime + ( 1.0 - lime ) * 0.4 ? vec3( 0.105, 0.043, 0.030 ) : vec3( 0.135, 0.127, 0.112 ) ) * ( 0.62 + 0.40 * grey + 0.22 * fine ) * ( 1.0 - 0.35 * strip( vWall.y, 0.15, 0.010, w.y ) ); wall *= mix( vec3( 1.0 ), vec3( 0.50, 0.47, 0.40 ), smoothstep( 1.8, 0.0, vWall.y ) * 0.7 );
			gl = strip( at.x, bay.x, 0.27, w.x ) * strip( at.y, bay.y, 0.36, w.y ) * some; float door = strip( at.x, bay.x, 0.62, w.x ) * strip( at.y + 0.25, bay.y, 0.92, w.y ) * mid; bars = 0.0;
			col = mix( mix( wall, vec3( 0.022, 0.024, 0.026 ), gl ), vec3( 0.055, 0.046, 0.036 ), door );
		}
		vec2 cell = floor( at / bay ); float lit = step( hash12( cell + seed * 311.0 ), kind == 3.0 ? 0.08 : 0.42 ); gGlass = gl * ( 1.0 - bars );
		gLit = vec3( 1.0, 0.56, 0.20 ) * gl * ( 1.0 - bars ) * lit * ( 0.10 + 0.28 * hash12( cell * 3.1 + seed * 77.0 ) );
	} else if ( vWho.w == ${ROOF}.0 ) {
		// Felt and tar on the flat roofs, shingles and slate on the others; paler grey asphalt from the middle of the twentieth century.
		float felt = vSize.w; vec3 old_ = mix( vec3( 0.048, 0.045, 0.041 ), vec3( 0.112, 0.106, 0.096 ), seed * seed ); col = mix( mix( old_, vec3( 0.036, 0.034, 0.032 ), felt * step( 0.25, fract( seed * 9.0 ) ) ), mix( vec3( 0.060, 0.058, 0.055 ), vec3( 0.150, 0.145, 0.136 ), seed ), smoothstep( 95.0, 130.0, y ) );
		col *= 0.75 + 0.5 * vnoise( vWall * vec2( 0.9, 0.35 ) + seed * 50.0 ); col *= 1.0 - 0.25 * strip( vWall.y, 0.6, 0.02, w.y ) * ( 1.0 - felt );
	} else if ( vWho.w == ${LANDMARK}.0 ) {
		// Churches and public buildings carry their own colours. Stone is streaked by rain; windows are darker than anything near them.
		col = vSize.rgb * vSize.rgb / 65025.0; float what = vSize.w, streak = vnoise( vec2( vWall.x * 0.8 + 7.0, vWall.y * 0.16 ) );
		if ( what < 2.0 ) col *= 0.72 + 0.34 * streak + 0.22 * vnoise( vWall * 1.7 );
		if ( what == 1.0 ) col *= 1.0 - 0.22 * strip( vWall.y, 0.9, 0.05, w.y );
		if ( what == 2.0 ) { gGlass = 0.7; gLit = vec3( 1.0, 0.56, 0.20 ) * step( hash12( vWho.zz * 0.37 ), 0.40 ) * step( vWho.z, 199.0 ) * 0.22; }
	} else col = mix( vec3( 0.140, 0.055, 0.038 ), vec3( 0.12, 0.11, 0.10 ), step( 0.7, seed ) ) * ( 0.55 + 0.45 * smoothstep( 1.4, 0.0, vWall.y ) );
	gSnow = uSnow * smoothstep( 0.35, 0.75, vUp.y ) * ( vWho.w == ${ROOF}.0 || vWho.w == ${LANDMARK}.0 ? smoothstep( 0.12, 0.35, vnoise( vWall * 0.35 + seed * 40.0 ) + 0.18 ) : 1.0 );
	col *= 1.0 - 0.36 * uWet * ( 1.0 - gSnow );
	diffuseColor.rgb = mix( col, vec3( 0.80, 0.83, 0.88 ), gSnow );
}
`;

/** Ground whose old houses went, and the year: the slope beside City Hall, a car park where the first Convention Centre came, and the wooden houses west of that. The last two years are estimates from air photographs. */
const CLEARED: [number, [number, number][]][] = [
  [
    1966,
    [
      [-27, -87],
      [-66, -160],
      [-160, -108],
      [-121, -38],
      [-60, 20],
      [-20, 0],
    ],
  ],
  [
    1975,
    [
      [-39, -206],
      [-22, -170],
      [27, -200],
      [36, -212],
      [18, -246],
      [5, -252],
      [-20, -233],
    ],
  ],
  [
    1998,
    [
      [-82, -285],
      [-72, -250],
      [-46, -208],
      [-22, -232],
      [2, -236],
      [20, -248],
      [4, -262],
      [-20, -275],
    ],
  ],
];

/** One of the buildings that stand above the roofs, as landmarks.py writes it: its triangles, years, outline and card. */
interface Landmark {
  first: number;
  count: number;
  span: [number, number];
  ring: [number, number][];
  /** West, south, east and north end of the outline. */ box: [number, number, number, number];
  ground: number;
  top: number;
  title: string;
  text: string;
  cites: Cite[];
  basis: Basis;
  how: string;
}

/** The rest of the town, as plain houses: where the map of 1922 has a building, from the year the town had grown that far, and where later ones stand today; and the landmarks among them. */
export class FarTown {
  readonly mesh: THREE.BatchedMesh;
  private year = { value: 0 };
  private constructor(
    blocks: THREE.BufferGeometry[],
    private landmarks: Landmark[],
  ) {
    const m = new THREE.MeshStandardMaterial({ roughness: 0.92 });
    m.onBeforeCompile = (s) => {
      share(s);
      s.uniforms.uYear = this.year;
      s.vertexShader = s.vertexShader
        .replace("#include <common>", `#include <common>\n${VERT_PARS}`)
        .replace("#include <fog_vertex>", `#include <fog_vertex>\n${VERT}`);
      s.fragmentShader = s.fragmentShader
        .replace("#include <common>", `#include <common>\n${PARS}`)
        .replace("#include <color_fragment>", `#include <color_fragment>\n${COLOUR}`)
        .replace(
          "#include <normal_fragment_maps>",
          "roughnessFactor = mix( mix( mix( roughnessFactor, 0.5, uWet ), 0.12, gGlass ), 0.75, gSnow );",
        )
        .replace(
          "#include <emissivemap_fragment>",
          "#include <emissivemap_fragment>\ntotalEmissiveRadiance += gLit * uNight * uLamp;",
        )
        .replace("#include <fog_fragment>", farFog());
    };
    m.customProgramCacheKey = () => "harbour-town";
    const sum = (f: (g: THREE.BufferGeometry) => number) => blocks.reduce((s, g) => s + f(g), 0);
    this.mesh = new THREE.BatchedMesh(
      blocks.length,
      sum((g) => g.attributes.position.count),
      sum((g) => g.index!.count),
      m,
    );
    for (const g of blocks) {
      g.computeBoundingSphere();
      this.mesh.addInstance(this.mesh.addGeometry(g));
    }
    sendShape(this.mesh.geometry);
    this.mesh.sortObjects = false;
    this.mesh.receiveShadow = this.mesh.castShadow = true;
    this.mesh.layers.enable(STATIC);
    this.mesh.layers.enable(MIRRORED);
    this.mesh.customDepthMaterial = this.depth();
  }
  private depth() {
    const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    m.onBeforeCompile = (s) => {
      s.uniforms.uYear = this.year;
      s.vertexShader = s.vertexShader
        .replace(
          "#include <common>",
          "#include <common>\nattribute vec4 aWho; uniform float uYear;",
        )
        .replace(
          "#include <clipping_planes_vertex>",
          "#include <clipping_planes_vertex>\nif ( uYear < aWho.x || uYear >= aWho.y ) gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 );",
        );
    };
    m.customProgramCacheKey = () => "harbour-town-depth";
    return m;
  }

  static async load(world: World) {
    const info: { count: number; cuts: number[] } = await (await fetch(`${BASE}town.json`)).json(),
      raw = new DataView(await bytes(`${BASE}town.bin`)),
      early = covered(world, 1850, 1925),
      late = covered(world, 1950, END),
      [great, stones] = await monuments(world),
      out = [stones];
    for (let b = 0; b + 1 < info.cuts.length; b++) {
      const s = new Shape();
      for (let i = info.cuts[b]; i < info.cuts[b + 1]; i++) {
        const o = i * BYTES,
          x = raw.getInt16(o, true) / 4,
          y = raw.getInt16(o + 2, true) / 4,
          from = raw.getUint8(o + 12),
          a = raw.getUint16(o + 4, true),
          [near, gone] = (from < LATER ? early : late)(x, y);
        if (near) continue;
        const spare = beside(great, x, y, from);
        if (!spare) continue;
        // Where a building of the detailed streets came later, the survey measured that one's roof and not the old house's.
        const after = from < LATER ? late(x, y)[1] : 2105,
          tall =
            after < END && raw.getUint8(o + 13) >= END - 1850
              ? Math.min(8, raw.getUint8(o + 11) / 5)
              : raw.getUint8(o + 11) / 5;
        const to = Math.min(
            raw.getUint8(o + 13),
            gone - 1850,
            after - 1850,
            ...CLEARED.filter(([, ring]) => within(ring, x, y)).map(([year]) => year - 1850),
          ),
          house = (f: number, t: number, k: number, ruin = false) => {
            f = Math.max(f, spare[0]);
            t = Math.min(t, spare[1]);
            if (f < t)
              s.house(
                x,
                y,
                (a & 4095) / 10,
                raw.getUint8(o + 6) / 5,
                (raw.getUint8(o + 7) / 256) * Math.PI,
                raw.getInt16(o + 8, true) / 20,
                raw.getUint8(o + 10) / 10,
                tall,
                f,
                t,
                a,
                k,
                ruin,
              );
          };
        // What burnt was built again on the same plots within a few years.
        if (a & BURNT) {
          house(from, Math.min(FIRE, to), i, true);
          house(FIRE + 1 + (i % 4), to, i + info.count);
        } else house(from, to, i);
      }
      if (s.count) out.push(s.geometry());
    }
    return new FarTown(out, great);
  }
  setYear(year: number) {
    this.year.value = year - 1850;
  }
  /** Show the plain houses, or only the landmarks, which are the first block. */
  plain(on: boolean) {
    for (let i = 1; i < this.mesh.instanceCount; i++) this.mesh.setVisibleAt(i, on);
  }
  /** The landmark that stands at a point in a year. */
  covers(x: number, y: number, year: number): Great | null {
    const l = this.landmarks.find(
      ({ box: [w, s, e, n], span: [from, to], ring }) =>
        x >= w && x <= e && y >= s && y <= n && year >= from && year < to && within(ring, x, y),
    );
    return l
      ? {
          title: l.title,
          text: l.text,
          cites: l.cites,
          basis: l.basis,
          how: l.how,
          span: l.span,
          distance: 0,
        }
      : null;
  }
  outlines(year: number) {
    return this.landmarks.filter((l) => year >= l.span[0] && year < l.span[1]).map((l) => l.ring);
  }

  /** The first landmark along a ray, taken as an upright block over its outline. */
  pick(origin: THREE.Vector3, dir: THREE.Vector3, far: number): About | null {
    let best: Landmark | null = null,
      near = far;
    const y = this.year.value + 1850;
    for (const l of this.landmarks)
      if (y >= l.span[0] && y < l.span[1])
        l.ring.forEach(([ax, ay], i) => {
          const [bx, by] = l.ring[(i + 1) % l.ring.length],
            ex = bx - ax,
            ey = by - ay,
            dy = -dir.z,
            k = dir.x * ey - dy * ex;
          if (Math.abs(k) < 1e-9) return;
          const ox = ax - origin.x,
            oy = ay + origin.z,
            t = (ox * ey - oy * ex) / k,
            s = (ox * dy - oy * dir.x) / k,
            h = origin.y + dir.y * t;
          if (t > 0 && t < near && s >= 0 && s <= 1 && h > l.ground - 2 && h < l.top) {
            near = t;
            best = l;
          }
        });
    const l = best as Landmark | null;
    return (
      l && {
        title: l.title,
        text: l.text,
        cites: l.cites,
        basis: l.basis,
        how: l.how,
        distance: near,
      }
    );
  }
}

/** The years, counted from 1850, left to a plain house by the landmarks on its ground. A house that is on the map its kind was drawn from (1922, or the laser survey of 2020) while a landmark stood there is that landmark, so nothing is left. */
function beside(great: Landmark[], x: number, y: number, from: number): [number, number] | null {
  const seen = from < LATER ? 1922 : 2020;
  let first = 0,
    end = 255;
  for (const l of great)
    if (within(l.ring, x, y)) {
      if (l.span[0] <= seen && l.span[1] > seen) return null;
      if (l.span[0] > seen) end = Math.min(end, l.span[0] - 1850);
      else first = Math.max(first, l.span[1] - 1850);
    }
  return [first, end];
}

/** Landmarks that the plans of the streets do not already give, and their mesh. */
async function monuments(world: World): Promise<[Landmark[], THREE.BufferGeometry]> {
  const [info, raw] = await Promise.all([
      fetch(`${BASE}landmarks.json`).then((r) => r.json()) as Promise<{
        vertices: number;
        list: Landmark[];
      }>,
      bytes(`${BASE}landmarks.bin`),
    ]),
    n = info.vertices,
    uv = new Float32Array(n * 2),
    pos = new Float32Array(n * 3),
    idx: number[] = [];
  // Corners (64ths of a metre), texture places and the order of the corners are each stored as steps from the one before.
  const steps = new Int32Array(raw.slice(0, n * 12)),
    half = new Int16Array(raw.slice(n * 16, n * 20)),
    all = new Uint32Array(raw.slice(n * 28));
  for (let i = 0; i < n * 3; i++) {
    if (i > 2) steps[i] += steps[i - 3];
    pos[i] = steps[i] / 64;
  }
  for (let i = 2; i < n * 2; i++) half[i] += half[i - 2];
  for (let i = 1; i < all.length; i++) all[i] += all[i - 1];
  // Where a building of the detailed streets stands on the same ground, the landmark keeps only the years before it or after it.
  const list = info.list.filter((l) => {
    const x = l.ring.reduce((s, p) => s + p[0], 0) / l.ring.length,
      y = l.ring.reduce((s, p) => s + p[1], 0) / l.ring.length;
    for (const b of world.buildings)
      if (b.from < l.span[1] && b.to > l.span[0] && b.parts.some((p) => within(p.poly, x, y)))
        l.span = b.from > l.span[0] ? [l.span[0], b.from] : [b.to, l.span[1]];
    const xs = l.ring.map((p) => p[0]),
      ys = l.ring.map((p) => p[1]);
    l.box = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
    return l.span[0] < Math.min(l.span[1], END);
  });
  const who = new Uint8Array(raw.slice(n * 20, n * 24));
  for (const l of list)
    for (let i = l.first * 3; i < (l.first + l.count) * 3; i++) {
      idx.push(all[i]);
      who[all[i] * 4] = l.span[0] - 1850;
      who[all[i] * 4 + 1] = Math.min(255, l.span[1] - 1850);
    }
  for (let i = 0; i < n * 2; i++) uv[i] = half[i] / 128;
  const g = new THREE.BufferGeometry(),
    at = (from: number, size: number) => raw.slice(n * from, n * (from + size));
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(new Int8Array(at(12, 4)), 4, true));
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  g.setAttribute("aWho", new THREE.BufferAttribute(who, 4));
  g.setAttribute("aWall", new THREE.BufferAttribute(new Uint8Array(at(24, 4)), 4));
  g.setIndex(idx);
  return [list, g];
}

/** Whether the plans give a building within about 10 m of a point that stood at some time in those years, and the year the first one came to that very spot. */
function covered(world: World, from: number, to: number) {
  const cell = 4,
    reach = 10,
    near = new Set<number>(),
    here = new Map<number, number>(),
    key = (x: number, y: number) => Math.floor(x / cell) * 4096 + Math.floor(y / cell);
  for (const b of world.buildings)
    if (b.from < to && b.to > from)
      for (const p of b.parts) {
        const xs = p.poly.map((q) => q[0]),
          ys = p.poly.map((q) => q[1]),
          x0 = Math.min(...xs),
          x1 = Math.max(...xs),
          y0 = Math.min(...ys),
          y1 = Math.max(...ys);
        for (let x = x0 - reach; x <= x1 + reach; x += cell)
          for (let y = y0 - reach; y <= y1 + reach; y += cell) near.add(key(x, y));
        for (let x = x0; x <= x1 + cell; x += cell)
          for (let y = y0; y <= y1 + cell; y += cell)
            here.set(key(x, y), Math.min(b.from, here.get(key(x, y)) ?? Infinity));
        // The survey the later houses were drawn from took the roofs of the covered walkways for houses too.
        for (const { path } of p.modern?.bridges ?? [])
          for (let i = 0; i + 1 < path.length; i++)
            for (let t = 0; t <= 1; t += 0.04)
              for (const u of [-cell, 0, cell])
                for (const v of [-cell, 0, cell])
                  near.add(
                    key(
                      path[i][0] + (path[i + 1][0] - path[i][0]) * t + u,
                      path[i][1] + (path[i + 1][1] - path[i][1]) * t + v,
                    ),
                  );
      }
  return (x: number, y: number): [boolean, number] => [
    near.has(key(x, y)),
    here.get(key(x, y)) ?? 2105,
  ];
}

/** Boxes with roofs, gathered into one mesh. */
class Shape {
  private pos: number[] = [];
  private nor: number[] = [];
  private uv: number[] = [];
  private who: number[] = [];
  private wall: number[] = [];
  private idx: number[] = [];
  get count() {
    return this.idx.length;
  }

  house(
    x: number,
    y: number,
    a: number,
    b: number,
    turn: number,
    z: number,
    drop: number,
    h: number,
    from: number,
    to: number,
    marks: number,
    i: number,
    ruin: boolean,
  ) {
    const r = (k: number) => {
        const s = Math.sin((i + 1) * 12.9898 + k * 78.233) * 43758.5453;
        return s - Math.floor(s);
      },
      c = Math.cos(turn),
      s = Math.sin(turn),
      seed = Math.floor(r(1) * 255),
      stone = (marks & STONE) > 0,
      row = (marks & ROW) > 0,
      store = (marks & WATERSIDE) > 0,
      big = from >= LATER && (h > 11.5 || a * b > 160),
      kind = store ? 3 : stone ? 1 : big ? 2 : 0;
    const flat =
        big ||
        (store
          ? r(2) < 0.12
          : r(2) < (from < FIRE && !stone ? 0.3 : 1) * (stone ? 0.35 : row ? 0.62 : 0.22)),
      rise = flat ? 0 : Math.min(b * (0.55 + 0.4 * r(3)), h * 0.45),
      eave = h - rise,
      at = (u: number, v: number, up: number): V => [
        x + u * c - v * s,
        z + up,
        -(y + u * s + v * c),
      ],
      who = [from, to, seed];
    const side = (p: V, q: V, L: number, n: V) =>
        this.quad(
          [p, q, [q[0], z + eave, q[2]], [p[0], z + eave, p[2]]],
          [
            [0, -drop],
            [L, -drop],
            [L, eave],
            [0, eave],
          ],
          n,
          [...who, WALL],
          [L * 4, eave * 4, kind, 0],
        ),
      g = -drop;
    side(at(-a, -b, g), at(a, -b, g), 2 * a, [s, 0, c]);
    side(at(a, -b, g), at(a, b, g), 2 * b, [c, 0, -s]);
    side(at(a, b, g), at(-a, b, g), 2 * a, [-s, 0, -c]);
    side(at(-a, b, g), at(-a, -b, g), 2 * b, [-c, 0, s]);
    if (flat)
      this.quad(
        [at(-a, -b, eave), at(a, -b, eave), at(a, b, eave), at(-a, b, eave)],
        [
          [0, 0],
          [2 * a, 0],
          [2 * a, 2 * b],
          [0, 2 * b],
        ],
        [0, 1, 0],
        [...who, ROOF],
        [0, 0, kind, 1],
      );
    else {
      const k = Math.hypot(b, rise),
        o = 0.22,
        lo = eave - (o * rise) / b,
        up = b / k,
        out = rise / k;
      this.quad(
        [at(-a, -b - o, lo), at(a, -b - o, lo), at(a, 0, h), at(-a, 0, h)],
        [
          [0, 0],
          [2 * a, 0],
          [2 * a, k],
          [0, k],
        ],
        [s * out, up, c * out],
        [...who, ROOF],
        [0, 0, kind, 0],
      );
      this.quad(
        [at(a, b + o, lo), at(-a, b + o, lo), at(-a, 0, h), at(a, 0, h)],
        [
          [0, 0],
          [2 * a, 0],
          [2 * a, k],
          [0, k],
        ],
        [-s * out, up, -c * out],
        [...who, ROOF],
        [0, 0, kind, 0],
      );
      // Gable ends stand above the windows' grid, so they stay blank.
      for (const e of [1, -1])
        this.tri(
          [at(e * a, -e * b, eave), at(e * a, e * b, eave), at(e * a, 0, h)],
          [e * c, 0, -e * s],
          [...who, WALL],
          [200, 255, kind, 0],
        );
    }
    // After the fire the chimneys were left standing by themselves.
    if (!big && !store && from < 105 && r(4) < 0.6) {
      const u = (r(5) < 0.5 ? -1 : 1) * a * (row ? 0.94 : 0.5),
        v = flat ? b * 0.3 : 0,
        t = h + 1.1,
        foot = ruin ? g : h - 0.5,
        years = [from, ruin ? to + 1 + Math.floor(r(6) * 2) : to, seed],
        p = [
          at(u - 0.4, v - 0.3, foot),
          at(u + 0.4, v - 0.3, foot),
          at(u + 0.4, v + 0.3, foot),
          at(u - 0.4, v + 0.3, foot),
        ],
        n: V[] = [
          [s, 0, c],
          [c, 0, -s],
          [-s, 0, -c],
          [-c, 0, s],
        ];
      n.forEach((m, k) => {
        const p0 = p[k],
          p1 = p[(k + 1) % 4];
        this.quad(
          [p0, p1, [p1[0], z + t, p1[2]], [p0[0], z + t, p0[2]]],
          [
            [0, t - foot],
            [1, t - foot],
            [1, 0],
            [0, 0],
          ],
          m,
          [...years, CHIMNEY],
          [0, 0, 0, 0],
        );
      });
    }
  }
  private put(p: V, u: number[], n: V, who: number[], wall: number[]) {
    this.pos.push(...p);
    this.nor.push(...n.map((v) => Math.round(v * 127)), 0);
    this.uv.push(u[0], u[1]);
    this.who.push(...who);
    this.wall.push(...wall.map((v) => Math.min(255, Math.round(v))));
    return this.pos.length / 3 - 1;
  }
  private quad(p: V[], uv: number[][], n: V, who: number[], wall: number[]) {
    const k = p.map((q, i) => this.put(q, uv[i], n, who, wall));
    this.idx.push(k[0], k[1], k[2], k[0], k[2], k[3]);
  }
  private tri(p: V[], n: V, who: number[], wall: number[]) {
    const k = p.map((q) => this.put(q, [2.6, 0.2], n, who, wall));
    this.idx.push(k[0], k[1], k[2]);
  }

  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("normal", new THREE.BufferAttribute(new Int8Array(this.nor), 4, true));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute("aWho", new THREE.BufferAttribute(new Uint8Array(this.who), 4));
    g.setAttribute("aWall", new THREE.BufferAttribute(new Uint8Array(this.wall), 4));
    g.setIndex(this.idx);
    return g;
  }
}
type V = [number, number, number];
