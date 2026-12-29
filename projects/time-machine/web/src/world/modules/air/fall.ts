import * as THREE from "three";

import { get } from "../../../store";
import { rng } from "../../buildings/mesher";
import type { Ctx } from "../../layer";
import { COVER_GLSL, eaves, type Cover } from "./cover";
import { LIGHT, LIGHT_GLSL, VEIL } from "./light";
import { WIND, WIND_GLSL } from "./wind";

const SINGLE = 3600,
  SHEETS = 1300,
  SPLASHES = 900,
  DRIPS = 280,
  ALL = SINGLE + SHEETS + SPLASHES + DRIPS;
/** A sheet, further off, shows many drops or flakes on one quad: metres across and tall, and how many columns. */
const SHEET = { wide: 0.7, tall: 1.9, columns: 9 },
  FLAKES = { wide: 1.1, columns: 6 };

const VERT = /* glsl */ `
#include <common>
${LIGHT_GLSL}${WIND_GLSL}${COVER_GLSL}
attribute vec4 aSeed, aDrip;
uniform vec3 uFall; // how much falls (told by how many are drawn), 0 rain to 1 snow, how fast eaves drip
uniform vec3 uAhead;
varying vec2 vAt; varying vec4 vInk; varying vec2 vKind; flat varying float vSeed;
vec2 rnd( vec2 p ) { vec3 q = fract( vec3( p.xyx ) * vec3( 0.1031, 0.1030, 0.0973 ) ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.xx + q.yz ) * q.zy ); }
// A thin quad from a to b that always faces the eye and is never thinner than a pixel; what it lacks in width it gives up in strength.
float strip( vec3 a, vec3 b, float wide, float least, out vec3 p ) {
	float px = uPixel * distance( a, cameraPosition ) * least, w = max( wide, px );
	p = mix( a, b, position.y ) + normalize( cross( b - a, a - cameraPosition ) ) * position.x * w * 0.5;
	return wide / w;
}
void crown( vec3 at, float age, float size, out vec3 p ) { p = at; vec3 side = normalize( cross( vec3( 0, 1, 0 ), cameraPosition - p ) ); p += side * position.x * size + vec3( 0, position.y * size * 1.1 - 0.004, 0 ); vKind = vec2( 1.0, age ); }
void main() {
	vAt = position.xy; vKind = vec2( 0.0 ); vInk = vec4( 0.0 ); vSeed = 0.0;
	float t = uWindRun.z, snow = uFall.y, kind = floor( aSeed.w ), s = fract( aSeed.w ); vec3 p = vec3( 0.0 );
	if ( kind < 1.5 || ( snow > 0.5 && kind < 2.5 ) ) {
		bool sheet = kind > 0.5 && kind < 1.5;
		vec3 box = sheet ? vec3( 40, 26, 40 ) : s < 0.42 ? vec3( 8, 7, 8 ) : vec3( 20, 12, 20 ), mid = cameraPosition + uAhead * box * 0.4;
		float own = fract( s * 53.1 + aSeed.y ), fast = snow > 0.5 ? mix( 0.8, 1.7, own ) : mix( 5.0, 7.6, own ), k = 0.56 * ( 0.9 + 0.2 * fract( own * 7.0 ) );
		vec3 q = fract( aSeed.xyz + ( vec3( uWindRun.x * k, - fast * t, uWindRun.y * k ) - mid ) / box ) - 0.5;
		p = mid + q * box;
		vec3 v = vec3( 0, - fast, 0 ); v.xz = uWind.xy * k;
		q = smoothstep( 0.5, 0.4, abs( q ) ); float far = distance( p, cameraPosition ), px = uPixel * far;
		float show = q.x * q.y * q.z * ( sheet ? smoothstep( 5.0, 8.0, far ) : smoothstep( 0.5, 4.0, far ) ) * ( 0.65 + 0.35 * gustAt( p.xz * 2.2 ) ) * step( cover( p.xz ), p.y );
		if ( show > 0.0 ) {
			vec3 at = p;
			if ( snow > 0.5 ) {
				vec3 a = t * ( 0.9 + own * vec3( 1.3, 0.7, 1.1 ) ) + aSeed.zxy * 6.2832; at += 0.13 * sin( a ) + 0.05 * sin( a.yzx * 2.7 ); v += 0.15 * cos( a );
				if ( sheet ) { strip( at, at + vec3( 0, ${FLAKES.wide}, 0 ), ${FLAKES.wide}, 0.0, p ); vKind = vec2( 5.0, px * ${(FLAKES.columns / FLAKES.wide).toFixed(3)} ); }
				else {
					float wide = mix( 0.005, 0.016, own * own );
					show *= strip( at - v * 0.0045 - normalize( v ) * wide * 0.5, at + v * 0.0045 + normalize( v ) * wide * 0.5, wide, 1.5, p );
					vKind.x = 3.0;
				}
				// Against the sky a flake is seen from below and is darker than it; against a house it is lighter.
				vInk = vec4( uSky * mix( 0.85, 0.6, smoothstep( -0.05, 0.4, ( at.y - cameraPosition.y ) / far ) ), 0.95 * show );
			} else if ( sheet ) { strip( at, at - normalize( v ) * ${SHEET.tall}, ${SHEET.wide}, 0.0, p ); vKind = vec2( 4.0, px * ${(SHEET.columns / SHEET.wide).toFixed(3)} ); vInk = vec4( uHaze * 1.1, 0.95 * show ); }
			else {
				show *= strip( at, at - v * mix( 0.02, 0.036, fract( own * 13.0 ) ), 0.0034, 2.0, p );
				vInk = vec4( uHaze * 1.08, 0.85 * show );
			}
			vSeed = own * 61.0;
		}
	} else if ( kind < 2.5 ) {
		float n = t / 0.26 + aSeed.y * 40.0; vec2 mid = cameraPosition.xz + uAhead.xz * 8.0, at = mid + ( fract( rnd( vec2( floor( n ), aSeed.z * 911.0 ) ) - mid / 19.0 ) - 0.5 ) * 19.0;
		float far = distance( vec3( at.x, cover( at ), at.y ), cameraPosition );
		if ( far < 19.0 ) { crown( vec3( at.x, ground( at ), at.y ), fract( n ), 0.04 + 0.028 * aSeed.x, p ); vSeed = mod( floor( n ), 97.0 ) + 60.0 * s; vInk = vec4( uHaze * 1.05, 0.45 * smoothstep( 19.0, 11.0, far ) ); }
	} else if ( uFall.z > 0.0 && aDrip.w > 0.0 ) {
		// From the eave it falls freely, then splashes where it lands.
		float down = sqrt( aDrip.w / 4.905 ), every = down + 0.22 + mix( 7.0, 0.35, uFall.z ) * ( 0.3 + aSeed.x ), at = fract( t / every + aSeed.y ) * every;
		vec3 from = aDrip.xyz; from.xz += uWind.xy * 0.05 * at;
		if ( at < down ) { float show = strip( from - vec3( 0, 4.905 * at * at, 0 ), from - vec3( 0, 4.905 * at * at - clamp( at * 0.35, 0.012, 0.3 ), 0 ), 0.0036, 1.1, p ); vInk = vec4( uHaze * 1.15, 0.6 ) * show; }
		else if ( at < down + 0.22 ) { from.y -= aDrip.w; crown( from, ( at - down ) / 0.22, 0.075, p ); vSeed = 90.0 * s; vInk = vec4( uHaze * 1.05, 0.6 ); }
	}
	vInk = vec4( vInk.rgb * vInk.a, vInk.a );
	gl_Position = vInk.a > 0.004 ? projectionMatrix * viewMatrix * vec4( p, 1.0 ) : vec4( 2.0, 2.0, 2.0, 1.0 );
}`;
const FRAG = /* glsl */ `
varying vec2 vAt; varying vec4 vInk; varying vec2 vKind; flat varying float vSeed;
float hash( vec2 p ) { vec3 q = fract( vec3( p.xyx ) * 0.1031 ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }
void main() {
	float a = 1.0, age = vKind.y;
	if ( vKind.x < 0.5 ) {
		// At the edge of a thin quad vAt can lie outside it, so keep this above nothing.
		a = max( 0.0, 1.0 - vAt.x * vAt.x ); a *= a * smoothstep( 0.0, 0.2, vAt.y ) * smoothstep( 1.0, 0.35, vAt.y );
	} else if ( vKind.x < 1.5 ) {
		// A few droplets thrown up and outwards, over a low rim of water that is gone at once.
		a = smoothstep( 0.09, 0.02, abs( length( vec2( vAt.x, vAt.y * 2.4 ) ) - 0.2 - 0.5 * age ) ) * smoothstep( 0.45, 0.1, age ) * 0.7;
		for ( int i = 0; i < 5; i ++ ) { float h = hash( vec2( float( i ), floor( vSeed ) ) ), k = fract( h * 17.0 ); a += smoothstep( 0.07, 0.02, distance( vAt, vec2( ( float( i ) - 2.0 + h - 0.5 ) * 0.42 * age, 4.0 * ( 0.35 + 0.6 * k ) * age * ( 1.0 - age ) ) ) ); }
		a = min( a, 1.0 ) * ( 1.0 - age * age );
	} else if ( vKind.x < 3.5 ) { vec2 q = vec2( vAt.x, vAt.y * 2.0 - 1.0 ); a = smoothstep( 1.0, 0.25, dot( q, q ) ); }
	else if ( vKind.x < 4.5 ) {
		// Two drops above each other in every column. vKind.y: width of a pixel in columns.
		float c = ( vAt.x * 0.5 + 0.5 ) * ${SHEET.columns}.0, i = floor( c ), h = hash( vec2( i, floor( vSeed * 7.0 ) ) ), y = fract( vAt.y * 2.0 + h * 7.3 ), least = ${((0.0042 * SHEET.columns) / SHEET.wide).toFixed(4)}, w = max( least, vKind.y * 1.5 );
		a = smoothstep( w, 0.0, abs( c - i - 0.5 - ( h - 0.5 ) * 0.6 ) ) * smoothstep( 0.0, 0.04, y ) * smoothstep( 0.3, 0.12, y ) * least / w * smoothstep( 0.0, 0.1, vAt.y ) * smoothstep( 1.0, 0.9, vAt.y );
	} else {
		vec2 c = vec2( vAt.x * 0.5 + 0.5, vAt.y ) * ${FLAKES.columns}.0, i = floor( c ), h = vec2( hash( i + floor( vSeed * 7.0 ) ), hash( i + 31.0 + floor( vSeed * 5.0 ) ) ); float least = ${((0.0085 * FLAKES.columns) / FLAKES.wide).toFixed(4)} * ( 0.6 + 0.8 * h.x ), r = max( least, vKind.y * 0.9 );
		a = smoothstep( r, r * 0.4, distance( c - i, 0.2 + 0.6 * h ) ) * least * least / ( r * r );
	}
	gl_FragColor = vInk * a;
}`;

/** Rain with its splashes and the drips from the eaves, or falling snow. All of it is one mesh, worked out from the clock alone. */
export class Fall {
  readonly mesh: THREE.Mesh;
  private drips = new THREE.InstancedBufferAttribute(new Float32Array(ALL * 4), 4);
  private fall = { value: new THREE.Vector3() };
  private ahead = { value: new THREE.Vector3() };
  private at = new THREE.Vector2(1e9, 0);
  constructor(
    private ctx: Ctx,
    cover: Cover,
  ) {
    const g = new THREE.InstancedBufferGeometry(),
      r = rng("fall"),
      seed = new Float32Array(ALL * 4);
    // Kinds: 3 a drip from the eaves, all of them first; then mixed, so that when less falls the last can be left out: 0 a single drop or flake, 1 a sheet of them, 2 a splash (a flake when it snows).
    for (let i = 0; i < ALL; i++) {
      const k = r() * (ALL - DRIPS);
      seed.set(
        [
          r(),
          r(),
          r(),
          (i < DRIPS ? 3 : k < SINGLE ? 0 : k < SINGLE + SHEETS ? 1 : 2) + r() * 0.999,
        ],
        i * 4,
      );
    }
    g.setAttribute(
      "position",
      new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3),
    );
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute("aSeed", new THREE.InstancedBufferAttribute(seed, 4));
    g.setAttribute("aDrip", this.drips.setUsage(THREE.DynamicDrawUsage));
    g.instanceCount = 0;
    const m = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: { ...LIGHT, ...WIND, ...cover.uniforms, uFall: this.fall, uAhead: this.ahead },
      ...VEIL,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.renderOrder = 9;
    this.mesh.visible = false;
  }

  /** Other buildings stand now, so other eaves drip. */
  reset() {
    this.at.x = 1e9;
  }

  tick(dt: number, now: boolean) {
    const { weather, winter } = get(),
      f = this.fall.value,
      k = now ? 1 : 1 - Math.exp(-dt / 0.9),
      snow = winter ? 1 : 0;
    // Rain does not turn into snow in the air: the one stops, then the other starts.
    const want = winter
        ? { rain: 1, overcast: 0.4, fog: 0.25, fair: 0, morning: 0, evening: 0 }[weather]
        : weather === "rain"
          ? 1
          : 0,
      clear = f.y === snow || f.x < 0.02;
    if (clear) f.y = snow;
    f.x += ((clear ? want : 0) - f.x) * k;
    f.z +=
      ((winter
        ? 0
        : { rain: 1, fog: 0.35, overcast: 0, fair: 0, morning: 0, evening: 0 }[weather]) -
        f.z) *
      k;
    if (f.x < 0.003) f.x = 0;
    if (f.z < 0.01) f.z = 0;
    this.mesh.visible = f.x > 0 || f.z > 0;
    if (!this.mesh.visible) return;
    (this.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount =
      DRIPS + Math.round((ALL - DRIPS) * f.x);
    const c = this.ctx.engine.camera;
    c.getWorldDirection(this.ahead.value);
    if (f.z > 0 && Math.hypot(c.position.x - this.at.x, -c.position.z - this.at.y) > 5)
      this.hang(c.position.x, -c.position.z);
  }

  /** Choose where water runs off the eaves near the viewer. */
  private hang(x: number, y: number) {
    this.at.set(x, y);
    const a = this.drips.array as Float32Array,
      r = rng(`${Math.round(x)},${Math.round(y)}`),
      spots: { d: number; v: [number, number, number, number] }[] = [];
    for (const b of this.ctx.built())
      for (const e of eaves(b)) {
        if (Math.min(Math.hypot(e.a[0] - x, e.a[1] - y), Math.hypot(e.b[0] - x, e.b[1] - y)) > 26)
          continue;
        // The same places drip each time, because the water gathers at the same dips in the edge.
        const own = rng(`${e.a[0].toFixed(1)},${e.a[1].toFixed(1)}`);
        for (let s = own() * 0.5; s < e.long; s += 0.14 + own() * 0.5) {
          const t = s / e.long,
            px = e.a[0] + (e.b[0] - e.a[0]) * t,
            py = e.a[1] + (e.b[1] - e.a[1]) * t,
            d = Math.hypot(px - x, py - y);
          if (d < 20 && !this.ctx.taken(px, py, get().year))
            spots.push({ d: d + r() * 3, v: [px, e.low, -py, e.low - this.ctx.floor(px, py)] });
        }
      }
    spots.sort((p, q) => p.d - q.d);
    a.fill(0, 0, DRIPS * 4);
    spots.slice(0, DRIPS).forEach((s, i) => a.set(s.v, i * 4));
    this.drips.clearUpdateRanges();
    this.drips.addUpdateRange(0, DRIPS * 4);
    this.drips.needsUpdate = true;
  }
}
