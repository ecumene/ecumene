import * as THREE from "three";

import { G } from "../../../engine/globals";
import { get } from "../../../store";
import { rng } from "../../buildings/mesher";
import type { Ctx, Mover } from "../../layer";
import { COVER_GLSL, type Cover } from "./cover";
import { LIGHT, LIGHT_GLSL, VEIL } from "./light";
import { WIND, WIND_GLSL, wind, windAt } from "./wind";

const MOST = 320;
/** What a puff is made of: colour, how long it lasts in seconds, its width at first, what it grows by each second, how fast it rises, and how much of the wind it takes up: all of it if the wind raised it. */
const STUFF = {
  breath: {
    colour: [0.93, 0.95, 0.97],
    life: 1.7,
    wide: 0.09,
    grow: 0.42,
    thick: 1,
    up: 0.16,
    carried: 0.8,
  },
  dust: {
    colour: [0.84, 0.77, 0.67],
    life: 2.6,
    wide: 0.25,
    grow: 0.42,
    thick: 0.2,
    up: 0.08,
    carried: 0.75,
  },
  swirl: {
    colour: [0.84, 0.77, 0.67],
    life: 2.4,
    wide: 0.4,
    grow: 0.5,
    thick: 0.12,
    up: 0.03,
    carried: 1,
  },
  drift: {
    colour: [0.97, 0.98, 1],
    life: 2.6,
    wide: 0.5,
    grow: 0.7,
    thick: 0.7,
    up: -0.12,
    carried: 1,
  },
} as const;
type Stuff = keyof typeof STUFF;

const VERT = /* glsl */ `
#include <common>
${LIGHT_GLSL}${WIND_GLSL}${COVER_GLSL}
attribute vec4 aBorn, aGo, aSort; attribute vec4 aTint;
varying vec2 vAt; varying vec4 vInk, vMore;
// Whether the sun gets to a point past the roofs round the viewer. Beyond those a street is taken to be sunny when the sun is high.
float sunny( vec3 p ) {
	float lit = smoothstep( 0.1, 0.5, uSunDir.y );
	for ( int i = 0; i < 14; i ++ ) { vec3 q = p + uSunDir * ( 0.8 + 2.2 * float( i ) ); vec2 off = abs( q.xz - cameraPosition.xz ); if ( max( off.x, off.y ) > 31.0 ) break; if ( i == 0 ) lit = 1.0; lit = min( lit, smoothstep( - 0.5, 0.5, q.y - cover( q.xz ) ) ); }
	return lit;
}
void main() {
	float age = uWindRun.z - aBorn.w, part = age / aGo.w; vAt = position.xy; vInk = vMore = vec4( 0.0 );
	gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 );
	if ( aBorn.w <= 0.0 || part < 0.0 || part > 1.0 ) return;
	// It leaves with the push it was given, slows in a moment, then goes with the air.
	float slow = 0.32, wide = aSort.x + aSort.y * age; vec2 w = windAt( aBorn.xz, 1.5 ) * aTint.w;
	vec3 p = aBorn.xyz + aGo.xyz * slow * ( 1.0 - exp( - age / slow ) ) + vec3( w.x, 0.0, w.y ) * ( age - 0.5 * ( 1.0 - exp( - age / 0.5 ) ) ); p.y += aSort.w * age;
	vec3 eye = p - cameraPosition; float far = length( eye ); vec3 side = normalize( cross( eye, vec3( 0, 1, 0 ) ) ), up = cross( side, eye / far );
	// What the wind raises is drawn out along it, low over the street.
	vec2 span = vec2( 1.0 ); if ( aTint.w == 1.0 ) { float along = dot( side.xz, normalize( w + 1e-4 ) ); span = vec2( sqrt( 1.0 + 9.0 * along * along ), 0.6 ); }
	vec2 half_ = span * wide * 0.5; float low = ground( p.xz ); p.y = max( p.y, low + 0.6 * half_.y ); vec3 at = p + side * position.x * half_.x + up * position.y * half_.y;
	float show = aSort.z * smoothstep( 0.0, 0.25, age ) * pow( 1.0 - part, 1.5 ) * smoothstep( 1.5, 5.0, far );
	// Droplets and crystals, which are the white ones, throw light nearly straight on; grains of dust less so.
	vInk = vec4( scatter( eye / far, aTint.z > aTint.x ? 0.85 : 0.6, 0.7, sunny( p ) ) * aTint.rgb, show ); vMore = vec4( ( at.y - low ) / ( 0.1 + 0.4 * half_.y ), aBorn.w * 3.7, span );
	gl_Position = projectionMatrix * viewMatrix * vec4( at, 1.0 );
}`;
const FRAG = /* glsl */ `
varying vec2 vAt; varying vec4 vInk, vMore;
float hash( vec2 p ) { vec3 q = fract( vec3( p.xyx ) * 0.1031 ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }
float noise( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( hash( i ), hash( i + vec2( 1, 0 ) ), f.x ), mix( hash( i + vec2( 0, 1 ) ), hash( i + 1.0 ), f.x ), f.y ); }
void main() {
	float d = dot( vAt, vAt ); if ( d > 1.0 ) discard;
	vec2 p = vAt * vMore.zw * vec2( 0.7, 1.0 ); float n = noise( p * 2.1 + vMore.y ) * 0.48 + noise( p * 4.7 - vMore.y ) * 0.32 + noise( p * 10.3 + vMore.y ) * 0.2;
	float a = 1.0 - exp( - vInk.a * smoothstep( 0.0, 0.8, ( 1.0 - d ) * ( 2.1 * n - 0.1 ) - 0.1 ) * smoothstep( 0.0, 1.0, vMore.x ) );
	gl_FragColor = vec4( vInk.rgb * a, a );
}`;

/** When it next raises dust and breathes; whether it is the hindmost disc of its horse or cart; and for the fore half of a horse, the hind half. */
interface Seen {
  next: number;
  snort: number;
  last?: boolean;
  hind?: Mover | null;
}

/**
 * Breath of horses and people in the cold, dust from hooves and wheels on a dry earth street, dust the wind raises itself, and snow blown along
 * the ground. "Clouds of germ-laden dust whirl and sport along the streets", said the Evening Telegram of 5 June 1920.
 */
export class Puffs {
  readonly mesh: THREE.Mesh;
  private born = this.list();
  private go = this.list();
  private sort = this.list();
  private tint = this.list();
  private next = 0;
  private dirty = false;
  private latest = 0;
  private seen = new Map<Mover, Seen>();
  private r = rng("puffs");
  private gust = 0;
  constructor(
    private ctx: Ctx,
    cover: Cover,
  ) {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute(
      "position",
      new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3),
    );
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute("aBorn", this.born);
    g.setAttribute("aGo", this.go);
    g.setAttribute("aSort", this.sort);
    g.setAttribute("aTint", this.tint);
    g.instanceCount = MOST;
    this.mesh = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        vertexShader: VERT,
        fragmentShader: FRAG,
        uniforms: { ...LIGHT, ...WIND, ...cover.uniforms },
        ...VEIL,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.renderOrder = 6;
    this.mesh.visible = false;
  }
  private list() {
    return new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4).setUsage(
      THREE.DynamicDrawUsage,
    ) as THREE.InstancedBufferAttribute;
  }

  /** Let go a puff at x, y and a height, moving at vx, vy, vh; `ago` seconds since. */
  private puff(
    of: Stuff,
    x: number,
    y: number,
    h: number,
    vx: number,
    vy: number,
    vh: number,
    size = 1,
    thick = 1,
    ago = 0,
  ) {
    const s = STUFF[of],
      i = this.next,
      k = 0.8 + 0.4 * this.r(),
      life = s.life * k;
    this.next = (i + 1) % MOST;
    this.born.setXYZW(i, x, h, -y, wind.t - ago);
    this.go.setXYZW(i, vx, vh, -vy, life);
    this.sort.setXYZW(i, s.wide * size, s.grow * size * k, s.thick * thick, s.up);
    this.tint.setXYZW(i, s.colour[0], s.colour[1], s.colour[2], s.carried);
    this.latest = Math.max(this.latest, wind.t - ago + life);
    this.dirty = true;
  }

  /** How dusty the street is here: earth and stone when dry, not once it is paved. */
  private dusty(x: number, y: number) {
    const { year, winter, weather } = get();
    if (winter || weather === "rain" || weather === "fog") return 0;
    const [z] = this.ctx.street(x, y);
    if (!z) return 0;
    const s = this.ctx.world.streets[z - 1].surface.filter(([from]) => from <= year).pop()?.[1];
    return (
      (s === "mud" || s === "gravel" ? 1 : s === "macadam" ? 0.75 : 0) *
      (weather === "fair" ? 1 : 0.5)
    );
  }

  tick() {
    const { camera, still } = this.ctx.engine,
      x = camera.position.x,
      y = -camera.position.z,
      { winter, weather } = get(),
      t = wind.t,
      cold = winter ? 1 : weather === "morning" ? 0.35 : 0;
    for (const m of this.ctx.movers.all) {
      if (m.kind === "viewer") continue;
      const far = Math.hypot(m.x - x, m.y - y),
        near = far < (m.kind === "person" ? 16 : 45);
      let s = this.seen.get(m);
      if (!near) {
        if (s) this.seen.delete(m);
        continue;
      }
      // Whatever comes into view has been breathing and raising dust already.
      if (!s) {
        this.seen.set(m, (s = { next: 0, snort: 0 }));
        if (still) for (let ago = 4.4; ago > 0; ago -= 0.2) this.trail(m, s, t - ago, ago, cold);
      }
      this.trail(m, s, t, 0, cold);
    }
    this.stir(x, y, t, still);
    this.mesh.visible = this.latest > t;
    if (this.dirty) {
      this.dirty = false;
      this.born.needsUpdate =
        this.go.needsUpdate =
        this.sort.needsUpdate =
        this.tint.needsUpdate =
          true;
    }
  }

  /** Another disc of the same horse or cart that passes a test. A horse reports itself as two, hind and fore, and a cart as several. */
  private part(m: Mover, reach: number, test: (q: Mover) => boolean) {
    for (const q of this.ctx.movers.all)
      if (
        q !== m &&
        q.kind === m.kind &&
        Math.hypot(q.x - m.x, q.y - m.y) < reach &&
        Math.hypot(q.vx - m.vx, q.vy - m.vy) < 0.6 &&
        test(q)
      )
        return q;
    return null;
  }

  private trail(m: Mover, s: Seen, t: number, ago: number, cold: number) {
    const { r } = this,
      v = Math.hypot(m.vx, m.vy),
      x = m.x - m.vx * ago,
      y = m.y - m.vy * ago;
    if (cold && m.kind !== "vehicle" && t >= s.snort) {
      if (m.kind === "animal" && s.hind === undefined) s.hind = this.part(m, 1.4, (q) => q.r > m.r);
      const horse = !!s.hind;
      s.snort = t + (horse ? 2.1 : 3.4) * (0.8 + 0.4 * r());
      if (horse || m.kind === "person") {
        const [ax, ay] = s.hind ? [m.x - s.hind.x, m.y - s.hind.y] : [m.vx, m.vy],
          l = Math.hypot(ax, ay),
          dx = l > 0.1 ? ax / l : 0,
          dy = l > 0.1 ? ay / l : 0,
          a = horse ? 0.66 : 0.15,
          h = this.ctx.floor(x, y) + (horse ? 1.34 : 1.46);
        // Two jets from a horse's nostrils, down and forward; a person's is one faint cloud.
        for (let k = 0; k < (horse ? 6 : 2); k++) {
          const q = k % 2 ? 0.05 : -0.05;
          this.puff(
            "breath",
            x + dx * a + dy * q,
            y + dy * a - dx * q,
            h,
            m.vx + dx * 1.7,
            m.vy + dy * 1.7,
            horse ? -0.6 : -0.1,
            horse ? 1.25 : 0.48,
            cold * (horse ? 1 : 0.28),
            ago - k * 0.12,
          );
        }
      }
    }
    if (m.kind !== "person" && v > 0.8 && t >= s.next) {
      s.last ??= !this.part(m, 2.8, (q) => (q.x - m.x) * m.vx + (q.y - m.y) * m.vy < 0);
      s.next = t + 0.42 / Math.min(3, v) + 0.1 * r();
      const d = s.last ? this.dusty(x, y) : 0,
        dx = m.vx / v,
        dy = m.vy / v;
      if (d) {
        const q = (r() - 0.5) * 1.5;
        this.puff(
          "dust",
          x - dx * m.r + dy * q,
          y - dy * m.r - dx * q,
          this.ctx.floor(x, y) + 0.1,
          m.vx * 0.5,
          m.vy * 0.5,
          0.35,
          0.8 + 0.25 * v,
          d * Math.min(1.3, 0.35 + v * 0.22),
          ago,
        );
      }
    }
  }

  /** Dust, or in winter loose snow, that a gust lifts off the street and runs along with. */
  private stir(x: number, y: number, t: number, still: boolean) {
    if (t < this.gust) return;
    const { r } = this,
      times = still && !this.gust ? 12 : 1,
      a = r() * 2 * Math.PI;
    this.gust = t + 0.25 + 0.5 * r();
    for (let k = 0; k < times; k++) {
      const d = 6 + 22 * Math.sqrt(r()),
        b = a + k * 2.4,
        px = x + Math.cos(b) * d,
        py = y + Math.sin(b) * d,
        [wx, wy] = windAt(px, py, 2),
        w = Math.hypot(wx, wy);
      if (w < 1.7 || this.ctx.taken(px, py, get().year)) continue;
      const snow = G.uSnow.value > 0.6 && this.ctx.street(px, py)[0] > 0,
        dust = snow ? 0 : this.dusty(px, py) * 0.6;
      if (!snow && !dust) continue;
      for (let j = 0; j < 4; j++)
        this.puff(
          snow ? "drift" : "swirl",
          px + (r() - 0.5) * 1.6,
          py + (r() - 0.5) * 1.6,
          this.ctx.floor(px, py) + 0.12,
          wx * 0.8,
          wy * 0.8,
          0.2,
          1 + r(),
          (snow ? 1 : dust) * Math.min(1, (w - 1.4) * 0.8),
          k * 0.25 - j * 0.09,
        );
    }
  }
}
