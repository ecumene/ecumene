import * as THREE from "three";

import { bytes } from "../../../engine/files";
import { share } from "../../../engine/globals";
import { texture } from "../../../engine/materials";
import type { Lattice } from "../../today/lattice";
import { MAP, MAP_PARS } from "../../today/roads";
import { farFog, NOISE } from "./glsl";
import { MIRRORED } from "./mirror";

export const BASE = "models/harbour/";
/** How a shape is packed: `cuts` is the first triangle of each block of about 900 m, so what is out of sight is not drawn. */
export interface Shape {
  vertices: number;
  triangles: number;
  cuts: number[];
}
interface State extends Shape {
  file: string;
}
interface Info {
  states: [number, State][];
  scale: [number, number, number];
  offset: [number, number, number];
  pictures: [number, number, number];
}

const PARS = /* glsl */ `
uniform sampler2D uRelief, uCover;
uniform vec3 uPictures;
uniform float uSnow, uWet, uTown, uUnder;
varying vec3 vAt, vFar;
${NOISE}
${MAP_PARS}
vec3 gFar; float gSunk, gLie;
`;
/** Heath, turf and the bare sandstone of the hills; gardens and streets in the town. Slopes come from the lidar picture, so the crags keep their shape on a coarse mesh. */
const COLOUR = /* glsl */ `
{
	if ( uUnder > 0.5 && vAt.y < - 0.05 ) discard;
	vec2 p = vec2( vAt.x, - vAt.z ), uv = ( p - uPictures.xy ) / uPictures.z, e = min( uv, 1.0 - uv );
	float inside = smoothstep( 0.0, 0.03, min( e.x, e.y ) ), n1 = cloud( p * 0.012 ), n2 = cloud( p * 0.09 + 17.0 ), n3 = cloud( p * 0.7 + 5.0 );
	vec3 r = texture2D( uRelief, uv ).rgb, c = texture2D( uCover, uv ).rgb * inside;
	vec2 slope = tan( clamp( r.rg * 2.0 - 1.0, - 0.93, 0.93 ) * 1.5708 );
	gFar = normalize( vec3( - slope.x, 1.0, slope.y ) ); gFar = mix( normalize( vFar ), gFar, inside ); gSunk = mix( 0.5, r.b, inside );
	float hill = smoothstep( - 40.0, 60.0, - p.y + p.x * 0.83 - 930.0 ); hill = max( hill, smoothstep( 1300.0, 1420.0, p.x ) * smoothstep( 560.0, 700.0, p.y ) );
	float steep = smoothstep( 0.86, 0.6, gFar.y ), paved = smoothstep( 0.35, 0.7, c.g ), edge = 0.0, wide = 1.0;
	if ( uToday > 0.5 ) { edge = roadEdge( p ); wide = max( fwidth( edge ), 0.03 ); paved = smoothstep( - wide, wide, edge ); }
	// Boulders, tufts and joints in the rock, down to a pixel or two at the far shore.
	vec2 rough = vec2( cloud( p * 0.33 ), cloud( p * 0.33 + 60.0 ) ) - 0.5; gFar = normalize( gFar + vec3( rough.x, 0.0, rough.y ) * hill * 0.55 * ( 0.4 + 0.6 * max( c.r, steep ) ) );
	// The beds of the sandstone run with the ridge, so bare rock and thin turf lie in streaks along it.
	vec2 along = vec2( dot( p, vec2( 0.77, 0.64 ) ), dot( p, vec2( - 0.64, 0.77 ) ) ); float bed = cloud( along * vec2( 0.021, 0.085 ) + 3.0 ), bed2 = cloud( along * vec2( 0.09, 0.31 ) + 21.0 );
	vec3 heath = mix( vec3( 0.020, 0.019, 0.011 ), vec3( 0.052, 0.045, 0.024 ), smoothstep( 0.3, 0.75, n2 ) ); heath = mix( heath, vec3( 0.030, 0.040, 0.016 ), smoothstep( 0.45, 0.7, n1 ) * 0.75 ); heath *= 0.7 + 0.6 * n3;
	vec3 rock = mix( vec3( 0.036, 0.031, 0.027 ), mix( vec3( 0.088, 0.079, 0.069 ), vec3( 0.050, 0.044, 0.038 ), steep ), smoothstep( 0.35, 0.75, bed2 * 0.7 + n3 * 0.3 ) );
	// Behind the houses: yards of earth and ash, sheds, fences, a little grass.
	vec2 plot = along / vec2( 5.2, 7.4 ); float what = hash12( floor( plot + 0.4 * vec2( hash12( floor( plot.yy ) ), 0.0 ) ) );
	vec3 yard = what < 0.22 ? vec3( 0.066, 0.061, 0.054 ) : what < 0.42 ? vec3( 0.046, 0.040, 0.033 ) : what < 0.62 ? vec3( 0.058, 0.050, 0.038 ) : vec3( 0.036, 0.042, 0.020 );
	float out_ = length( p - vec2( 150.0, 350.0 ) ), town = 1.0 - smoothstep( 640.0, 700.0, - p.y + p.x * 0.83 );
	vec3 field = mix( vec3( 0.034, 0.043, 0.018 ), vec3( 0.060, 0.057, 0.030 ), n2 ), garden = mix( field, yard * ( 0.7 + 0.6 * n3 ), town * smoothstep( 0.72, 0.55, n1 + smoothstep( 700.0, 1700.0, out_ ) * 0.4 ) );
	// Past the last fields lie bog, barrens and small spruce, dark in every photograph of the horizon.
	garden = mix( garden, mix( vec3( 0.030, 0.029, 0.016 ), vec3( 0.016, 0.021, 0.012 ), smoothstep( 0.35, 0.65, n1 ) ) * ( 0.7 + 0.6 * n2 ), smoothstep( 1500.0, 2500.0, out_ + 900.0 * ( n1 - 0.5 ) ) );
	vec3 col = mix( garden, heath, hill );
	float bare = clamp( c.r * 0.8 + 0.45 * steep * hill + 0.9 * smoothstep( 0.56, 0.72, bed ) * hill - 0.5 * smoothstep( 0.35, 0.65, n2 ), 0.0, 1.0 );
	col = mix( col, rock, bare );
	// Loose blocks shine pale on the slopes in the old photographs of the South Side.
	col += vec3( 0.050, 0.046, 0.041 ) * smoothstep( 0.88, 0.95, vnoise( p * 0.62 + 11.0 ) ) * hill * smoothstep( 0.45, 0.65, bed );
	// Spruce has come back over the hills since goats and axes left them; the old photographs show them bare.
	col = mix( col, vec3( 0.022, 0.030, 0.015 ) * ( 0.7 + 0.6 * n3 ), c.b * mix( 0.12, 0.85, uTown ) * ( 1.0 - 0.6 * bare ) );
	col = mix( col, mix( vec3( 0.092, 0.081, 0.067 ), vec3( 0.060, 0.060, 0.062 ), uTown ) * ( 0.70 + 0.3 * n2 + 0.3 * n3 ), paved );
	col *= 0.45 + 1.1 * gSunk;
	gLie = uSnow * smoothstep( 0.60, 0.88, gFar.y + 0.30 * ( n3 - 0.5 ) - 0.45 * ( gSunk - 0.5 ) - 0.10 * bare ) * ( 1.0 - 0.30 * paved ) * ( 1.0 - 0.5 * c.b * uTown );
	col *= 1.0 - 0.35 * uWet * ( 1.0 - gLie );
	diffuseColor.rgb = mix( col, vec3( 0.78, 0.81, 0.86 ), gLie );
	if ( uSheet.w > 0.0 ) { vec4 plan = planSheet( p, edge, n3 ); diffuseColor.rgb = mix( diffuseColor.rgb, plan.rgb, plan.a ); gFar = normalize( mix( gFar, normalize( vFar ), plan.a ) ); }
	if ( vAt.y < - 0.6 ) diffuseColor.rgb = vec3( 0.015, 0.018, 0.016 );
}
`;

type V3 = [number, number, number];
/** Unpack a shape into its blocks. */
function blocks(
  raw: ArrayBuffer,
  { vertices: n, cuts }: Shape,
  [sx, sy, sz]: V3,
  [ox, oy, oz]: V3,
): THREE.BufferGeometry[] {
  const q = new Uint16Array(raw, 0, n * 3),
    at = new Float32Array(n * 3),
    idx = new Uint32Array(raw.slice(n * 6)),
    whole = new THREE.BufferGeometry();
  for (let i = 0; i < n * 3; i += 3) {
    at[i] = ox + sx * q[i];
    at[i + 1] = oz + sz * q[i + 2];
    at[i + 2] = -(oy + sy * q[i + 1]);
  }
  whole.setAttribute("position", new THREE.BufferAttribute(at, 3));
  whole.setIndex(new THREE.BufferAttribute(idx, 1));
  whole.computeVertexNormals();
  const nor = whole.attributes.normal.array,
    seen = new Int32Array(n).fill(-1);
  return cuts.slice(0, -1).map((a, b) => {
    const own = idx.subarray(a * 3, cuts[b + 1] * 3),
      used: number[] = [],
      index = new Uint32Array(own.length);
    own.forEach((v, i) => {
      if (seen[v] < 0) {
        seen[v] = used.length;
        used.push(v);
      }
      index[i] = seen[v];
    });
    const pick = (src: ArrayLike<number>) => {
      const out = new Float32Array(used.length * 3);
      used.forEach((v, i) => {
        for (let c = 0; c < 3; c++) out[i * 3 + c] = src[v * 3 + c];
      });
      return new THREE.BufferAttribute(out, 3);
    };
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", pick(at));
    g.setAttribute("normal", pick(nor));
    g.setIndex(new THREE.BufferAttribute(index, 1));
    used.forEach((v) => {
      seen[v] = -1;
    });
    return g;
  });
}

/** Hills, shores and the ground under the rest of the town: everything outside the 700 m square that the streets stand on. */
export class FarLand {
  readonly mesh: THREE.BatchedMesh;
  private town = { value: 0 };
  private blocks: { from: number; to: number; id: number }[] = [];

  private constructor(
    info: Info,
    private parts: { from: number; to: number; geometry: THREE.BufferGeometry }[],
    under: { value: number },
  ) {
    const m = new THREE.MeshStandardMaterial({ roughness: 0.95 }),
      u = {
        uRelief: { value: texture(`${BASE}far-relief.webp`, false) },
        uCover: { value: texture(`${BASE}far-cover.webp`, false) },
        uPictures: { value: new THREE.Vector3(...info.pictures) },
        uTown: this.town,
        uUnder: under,
      };
    m.onBeforeCompile = (s) => {
      share(s);
      Object.assign(s.uniforms, u, MAP);
      s.vertexShader = s.vertexShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vAt, vFar;")
        .replace("#include <fog_vertex>", "#include <fog_vertex>\nvAt = position; vFar = normal;");
      s.fragmentShader = s.fragmentShader
        .replace("#include <common>", `#include <common>\n${PARS}`)
        .replace("#include <color_fragment>", `#include <color_fragment>\n${COLOUR}`)
        .replace(
          "#include <normal_fragment_maps>",
          "normal = normalize( ( viewMatrix * vec4( gFar, 0.0 ) ).xyz ); roughnessFactor = mix( mix( roughnessFactor, 0.6, uWet ), 0.75, gLie );",
        )
        .replace("#include <fog_fragment>", farFog());
    };
    m.customProgramCacheKey = () => "harbour-land";
    const sum = (f: (g: THREE.BufferGeometry) => number) =>
      this.parts.reduce((s, p) => s + f(p.geometry), 0);
    this.mesh = new THREE.BatchedMesh(
      this.parts.length,
      sum((g) => g.attributes.position.count),
      sum((g) => g.index!.count),
      m,
    );
    for (const p of this.parts)
      this.blocks.push({
        from: p.from,
        to: p.to,
        id: this.mesh.addInstance(this.mesh.addGeometry(p.geometry)),
      });
    this.parts = [];
    this.mesh.sortObjects = false;
    this.mesh.receiveShadow = true;
    this.mesh.layers.enable(MIRRORED);
  }

  static async load(under: { value: number }) {
    const info: Info = await (await fetch(`${BASE}far.json`)).json();
    const parts = await Promise.all(
      info.states.map(async ([from, s], k) =>
        blocks(await bytes(BASE + s.file), s, info.scale, info.offset).map((geometry) => ({
          from,
          to: info.states[k + 1]?.[0] ?? Infinity,
          geometry,
        })),
      ),
    );
    return new FarLand(info, parts.flat(), under);
  }

  private outer: THREE.BatchedMesh | null = null;
  private open = false;
  /** Fetch the land beyond the hills, out to the edge of the city, and lay it round them. */
  async beyond(s: Shape & { scale: V3; offset: V3 }) {
    if (this.outer) return;
    const all = blocks(await bytes("today/land.bin"), s, s.scale, s.offset),
      sum = (f: (g: THREE.BufferGeometry) => number) => all.reduce((n, g) => n + f(g), 0),
      m = new THREE.BatchedMesh(
        all.length,
        sum((g) => g.attributes.position.count),
        sum((g) => g.index!.count),
        this.mesh.material,
      );
    for (const g of all) m.addInstance(m.addGeometry(g));
    m.sortObjects = false;
    m.receiveShadow = true;
    m.visible = this.open;
    this.outer = m;
    this.mesh.parent?.add(m);
  }
  /** Show that land while the visitor may go there. In the years before today's map the hills are the horizon, as they always were. */
  outside(on: boolean) {
    this.open = on;
    if (this.outer) this.outer.visible = on;
  }
  /** Put the heights of the land shown now into a lattice. */
  lay(l: Lattice) {
    const lie = (m: THREE.BatchedMesh, id: number) => {
      const { start, count } = m.getGeometryRangeAt(id)!;
      l.lay(m.geometry.attributes.position.array, m.geometry.index!.array, start, start + count);
    };
    for (const b of this.blocks) if (this.mesh.getVisibleAt(b.id)) lie(this.mesh, b.id);
    if (this.outer) for (let i = 0; i < this.outer.instanceCount; i++) lie(this.outer, i);
  }

  /** Roads were tarred and the hills left to grow over in the middle of the twentieth century. */
  setYear(year: number) {
    this.town.value = THREE.MathUtils.clamp((year - 1935) / 45, 0, 1);
    for (const b of this.blocks) this.mesh.setVisibleAt(b.id, year >= b.from && year < b.to);
  }
}
