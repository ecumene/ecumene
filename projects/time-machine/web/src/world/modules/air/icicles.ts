import * as THREE from "three";

import { G, share } from "../../../engine/globals";
import { withHouse } from "../../../engine/materials";
import { get } from "../../../store";
import type { Built } from "../../buildings/house";
import { rng, type V2 } from "../../buildings/mesher";
import type { Ctx } from "../../layer";
import { eaves } from "./cover";
import { LIGHT, VEIL } from "./light";

const MOST = 560,
  REACH = 38,
  SIDES = 3;

/** An edge that drips: its two ends, its height, which way it faces, how much ice gathers there (0 to 1) and how long the longest gets. */
interface Ledge {
  a: V2;
  b: V2;
  h: number;
  n: V2;
  ice: number;
  best: number;
}

/**
 * Icicles near the viewer. They hang close together in long runs from the eaves, and in shorter ones from the cornices of shops, as in a photograph
 * of men clearing snow in Water Street in the 1910s; most where the roof is warm under the snow or faces the sun.
 */
export class Icicles {
  readonly mesh: THREE.Mesh;
  private where = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4);
  private house = new THREE.InstancedBufferAttribute(new Float32Array(MOST), 1);
  private at = new THREE.Vector2(1e9, 0);
  /** x, height, z and length of every icicle of a house, worked out when the viewer first comes near it. */
  private known = new Map<Built, number[]>();
  private stale = true;
  private wait = 0;
  constructor(private ctx: Ctx) {
    const g = new THREE.InstancedBufferGeometry(),
      pos: number[] = [],
      nor: number[] = [],
      idx: number[] = [],
      RINGS = [
        [0, 1],
        [0.35, 0.7],
        [1, 0.06],
      ];
    RINGS.forEach(([y, r], i) => {
      for (let j = 0; j < SIDES; j++) {
        const a = ((j + i * 0.3) / SIDES) * 2 * Math.PI;
        pos.push(Math.cos(a) * r, -y, Math.sin(a) * r);
        nor.push(Math.cos(a), -0.08, Math.sin(a));
        if (i) {
          const k = i * SIDES + j,
            l = i * SIDES + ((j + 1) % SIDES);
          idx.push(k - SIDES, l - SIDES, k, l - SIDES, l, k);
        }
      }
    });
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
    g.setIndex(idx);
    g.setAttribute("aWhere", this.where.setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("aSid", this.house.setUsage(THREE.DynamicDrawUsage));
    g.instanceCount = 0;
    const m = new THREE.MeshStandardMaterial({
      color: new THREE.Color(0.74, 0.8, 0.84),
      roughness: 0.12,
      ...VEIL,
      side: THREE.DoubleSide,
    });
    m.onBeforeCompile = (s) => {
      share(s);
      withHouse(s, "int( aSid + 0.5 )");
      s.uniforms.uHaze = LIGHT.uHaze;
      s.vertexShader = s.vertexShader
        .replace(
          "#include <common>",
          "#include <common>\nattribute vec4 aWhere; attribute float aSid;",
        )
        .replace(
          "#include <begin_vertex>",
          /* glsl */ `
	float long_ = aWhere.w, thick = 0.007 + long_ * 0.034, lump = 1.0 + 0.16 * sin( position.y * long_ * 60.0 + aWhere.x * 40.0 );
	vec3 transformed = aWhere.xyz + vec3( position.x * thick * lump, position.y * long_, position.z * thick * lump );`,
        );
      // Clear ice: it shows what is behind it through the middle, and gathers light from all round at its edges, so it never looks dark.
      s.fragmentShader = s.fragmentShader
        .replace("#include <common>", "#include <common>\nuniform vec3 uHaze;")
        .replace(
          "#include <opaque_fragment>",
          "float rim = pow( 1.0 - abs( dot( normal, normalize( vViewPosition ) ) ), 1.3 ); diffuseColor.a = mix( 0.42, 0.92, rim ); outgoingLight += uHaze * mix( 0.12, 0.4, rim );\n#include <opaque_fragment>",
        );
    };
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.receiveShadow = true;
    this.mesh.visible = false;
    this.mesh.renderOrder = 3;
  }

  /** Other houses stand now. Until the year rests, only those already known keep their ice. */
  reset() {
    this.stale = true;
    this.wait = 0.2;
    this.at.x = 1e9;
  }

  tick(dt: number, now: boolean) {
    this.mesh.visible = G.uSnow.value > 0.6;
    if (!this.mesh.visible) return;
    if (this.stale && (now || (this.wait -= dt) <= 0)) {
      this.stale = false;
      this.known.clear();
      this.at.x = 1e9;
    }
    const c = this.ctx.engine.camera.position;
    if (Math.hypot(c.x - this.at.x, -c.z - this.at.y) > 8) this.hang(c.x, -c.z, now);
  }

  private hang(x: number, y: number, now: boolean) {
    const found: [number, number, number, number, number, number][] = [],
      t0 = performance.now();
    let more = false;
    for (const b of this.ctx.built()) {
      const [px, py] = b.b.parts[0].poly[0];
      if (Math.hypot(px - x, py - y) > REACH + 20) continue;
      let ice = this.known.get(b);
      if (!ice) {
        if (this.stale) continue;
        if (!now && performance.now() - t0 > 1) {
          more = true;
          continue;
        }
        this.known.set(b, (ice = this.fringe(b)));
      }
      for (let i = 0; i < ice.length; i += 4) {
        const d = Math.hypot(ice[i] - x, ice[i + 2] + y);
        if (d < REACH)
          found.push([ice[i], ice[i + 1], ice[i + 2], ice[i + 3], d / (0.2 + ice[i + 3]), b.sid]);
      }
    }
    if (!more) this.at.set(x, y);
    // What looks largest from here, if there are too many.
    found.sort((p, q) => p[4] - q[4]);
    const n = Math.min(MOST, found.length);
    for (let i = 0; i < n; i++) {
      this.where.setXYZW(i, found[i][0], found[i][1], found[i][2], found[i][3]);
      this.house.setX(i, found[i][5]);
    }
    this.where.needsUpdate = this.house.needsUpdate = true;
    (this.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = n;
  }

  private ledges(b: Built, year: number): Ledge[] {
    const out = eaves(b).map(
      ({ a, b: c, low, n, part }): Ledge => ({
        a,
        b: c,
        h: low + 0.012,
        n,
        ice: (0.42 - 0.34 * n[1]) * (part === "ext" ? 1.3 : 1),
        best: 0.55,
      }),
    );
    // The lip of the cornice over a shop of the plate-glass years, which stands out above its name board.
    for (const s of b.all.signs) {
      if (s.blank || year < s.from || year >= s.to || s.from >= 1929) continue;
      const lip = 0.19,
        x = (k: number): V2 => [
          s.at[0] + s.right[0] * k + s.out[0] * lip,
          -(s.at[2] + s.right[2] * k + s.out[2] * lip),
        ];
      out.push({
        a: x(-s.w / 2),
        b: x(s.w / 2),
        h: s.at[1] + s.h / 2 + 0.17,
        n: [s.out[0], -s.out[2]],
        ice: 0.55,
        best: 0.28,
      });
    }
    return out;
  }

  private fringe(b: Built): number[] {
    const out: number[] = [],
      { year } = get();
    for (const [k, { a, b: c, h, n, ice, best }] of this.ledges(b, year).entries()) {
      const r = rng(`${b.b.id}ice${k}`),
        L = Math.hypot(c[0] - a[0], c[1] - a[1]),
        much = ice * (0.25 + 1.5 * r() * r());
      let s = r() * r() * 2;
      // A bare stretch, then a run, and so on along the edge; at some houses from end to end, at others next to none.
      while (s < L - 0.3) {
        const end = Math.min(L - 0.05, s + 0.3 + 9 * much * r()),
          from = s,
          long = best * (0.35 + 0.65 * r());
        for (; s < end; s += 0.045 + 0.1 * r() ** 1.5) {
          const t = s / L,
            x = a[0] + (c[0] - a[0]) * t,
            y = a[1] + (c[1] - a[1]) * t,
            near = Math.min(1, (Math.min(s - from, end - s) + 0.08) / 0.5),
            l = long * near * (0.22 + 0.78 * r() ** 1.8);
          if (l > 0.04 && !this.ctx.taken(x + n[0] * 0.1, y + n[1] * 0.1, year))
            out.push(x, h, -y, l);
        }
        s += 0.2 + (1.1 * r()) / (0.12 + much);
      }
    }
    return out;
  }

  /** Metres along a ray to an icicle, if it passes close to one. */
  hit(o: THREE.Vector3, d: THREE.Vector3, far: number) {
    if (!this.mesh.visible) return null;
    const n = (this.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount,
      p = new THREE.Vector3();
    let best = far;
    for (let i = 0; i < n; i++) {
      p.set(
        this.where.getX(i),
        this.where.getY(i) - this.where.getW(i) / 2,
        this.where.getZ(i),
      ).sub(o);
      const t = p.dot(d);
      if (t > 0 && t < best && p.addScaledVector(d, -t).length() < 0.05 + t * 0.004) best = t;
    }
    return best < far ? best : null;
  }
}
