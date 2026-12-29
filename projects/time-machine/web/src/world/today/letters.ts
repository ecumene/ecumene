import * as THREE from "three";

import type { Blank, City } from "../../data/today";
import { share } from "../../engine/globals";
import { farFog } from "../modules/harbour/glsl";

const FONT = '600 64px "Josefin Sans Variable"',
  LINE = 80,
  WIDTH = 1024;
/** Height of capitals and figures, as a part of the size of the letters. */
const TALL = 0.75;
/** How far from the place looked at there are numbers and names, metres. */
const REACH = 230;
const NOT = 65535;

const VERT_PARS = /* glsl */ `
attribute vec3 aRight; attribute float aInk; uniform vec4 uAround; varying vec2 vLetter; varying float vInk, vThere;
`;
/** Every line is there two or four times, turned, and only the one that is upright for the eye is drawn. It is taken a little nearer to the eye, so that uneven ground does not hide it. */
const VERT = /* glsl */ `
vLetter = uv; vInk = aInk; vThere = 1.0 - smoothstep( uAround.z * 0.8, uAround.z, distance( vec2( position.x, - position.z ), uAround.xy ) );
{ vec2 r = normalize( vec2( viewMatrix[ 0 ][ 0 ], - viewMatrix[ 2 ][ 0 ] ) ); if ( dot( r, aRight.xy ) < aRight.z || vThere <= 0.0 ) gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 ); else { vec4 q = projectionMatrix * vec4( mvPosition.xyz * ( 1.0 - 0.35 / max( 1.0, length( mvPosition.xyz ) ) ), 1.0 ); gl_Position.z = q.z / q.w * gl_Position.w; } }
`;
const PARS = /* glsl */ `
uniform sampler2D uLetters; uniform vec2 uSize; varying vec2 vLetter; varying float vInk, vThere;
`;
/** Letters of only a few pixels across or up are left out: they can not be read. */
const COLOUR = /* glsl */ `
{ vec2 size = uSize / max( fwidth( vLetter ), 1e-6 ); float px = min( size.x, size.y ); diffuseColor = vec4( vInk > 1.5 ? vec3( 0.56, 0.045, 0.02 ) : mix( vec3( 0.80, 0.77, 0.68 ), vec3( 0.016, 0.012, 0.007 ), vInk ), texture2D( uLetters, vLetter ).r * vThere * smoothstep( 5.0, 9.0, px ) ); if ( diffuseColor.a < 0.02 ) discard; }
`;

/** The numbers on the houses and the names on the roads round the place that is looked at, as they are lettered on a plan. */
export class Letters {
  readonly mesh: THREE.Mesh;
  private u = {
    uLetters: { value: null as THREE.Texture | null },
    uAround: { value: new THREE.Vector4(0, 0, REACH, 0) },
    /** Size of the letters in the picture, as a part of its width and height. */ uSize: {
      value: new THREE.Vector2(64 / WIDTH, 1),
    },
  };
  private glyph = new Map<
    string,
    { u0: number; u1: number; v0: number; v1: number; wide: number }
  >();
  private at: [number, number] = [NaN, NaN];

  constructor(
    private city: City,
    private height: (x: number, y: number) => number,
  ) {
    const m = new THREE.MeshStandardMaterial({
      roughness: 1,
      transparent: true,
      depthWrite: false,
    });
    m.onBeforeCompile = (s) => {
      share(s);
      Object.assign(s.uniforms, this.u);
      s.vertexShader = s.vertexShader
        .replace("#include <common>", `#include <common>\n${VERT_PARS}`)
        .replace("#include <fog_vertex>", `#include <fog_vertex>\n${VERT}`);
      s.fragmentShader = s.fragmentShader
        .replace("#include <common>", `#include <common>\n${PARS}`)
        .replace("#include <color_fragment>", COLOUR)
        .replace("#include <fog_fragment>", farFog());
    };
    m.customProgramCacheKey = () => "today-letters";
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), m);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = 3;
    this.mesh.receiveShadow = true;
  }

  /** Draw every letter that the names and numbers need, once. */
  async cut() {
    await document.fonts.load(FONT, "Aa1½’");
    const all = [
        ...new Set(
          [
            "0123456789½–,’.-?()",
            ...this.city.info.names,
            ...this.city.info.streets.map((s) => s[0]),
            "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
          ].join(""),
        ),
      ].filter((c) => c !== " "),
      size = new OffscreenCanvas(8, 8).getContext("2d")!;
    size.font = FONT;
    const row = [[0, 0] as [number, number]],
      spot = all.map((c) => {
        const w = Math.ceil(size.measureText(c).width) + 6,
          last = row[row.length - 1];
        if (last[0] + w > WIDTH) row.push([0, last[1] + LINE]);
        const q = row[row.length - 1],
          at = [q[0], q[1], w] as const;
        q[0] += w;
        return at;
      }),
      high = row.length * LINE;
    const c = new OffscreenCanvas(WIDTH, high).getContext("2d", { willReadFrequently: true })!;
    c.font = FONT;
    c.textBaseline = "alphabetic";
    c.fillStyle = "#fff";
    all.forEach((ch, i) => {
      const [x, y, w] = spot[i];
      c.fillText(ch, x + 3, y + 60);
      this.glyph.set(ch, {
        u0: x / WIDTH,
        u1: (x + w) / WIDTH,
        v0: 1 - (y + LINE) / high,
        v1: 1 - y / high,
        wide: (w - 6) / 64,
      });
    });
    const px = c.getImageData(0, 0, WIDTH, high).data,
      out = new Uint8Array(WIDTH * high);
    for (let y = 0; y < high; y++)
      for (let x = 0; x < WIDTH; x++) out[(high - 1 - y) * WIDTH + x] = px[(y * WIDTH + x) * 4 + 3];
    const t = new THREE.DataTexture(out, WIDTH, high, THREE.RedFormat);
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 8;
    t.needsUpdate = true;
    this.u.uLetters.value = t;
    this.u.uSize.value.y = 64 / high;
    this.at = [NaN, NaN];
  }

  /** Do the lettering afresh when it is next wanted, or at once where it is, for nobody in particular. */
  forget() {
    this.at = [NaN, NaN];
  }
  again() {
    const [x, y] = this.at;
    if (x === x) this.look(x, y, 0, null, true);
  }

  private wide(text: string) {
    let w = 0;
    for (const c of text) w += c === " " ? 0.28 : (this.glyph.get(c)?.wide ?? 0.5);
    return w;
  }

  /** Letter the houses and roads round a point. `paper` is how far the sheet of plan reaches: names off it are pale, to stand out on tar. A number that is not on the map is put in red where it should be. */
  look(x: number, y: number, paper: number, place: Blank | null = null, force = false) {
    this.u.uAround.value.set(x, y, REACH, 0);
    if (!this.u.uLetters.value || (!force && Math.hypot(x - this.at[0], y - this.at[1]) < 60))
      return;
    this.at = [x, y];
    const { city } = this,
      pos: number[] = [],
      uv: number[] = [],
      right: number[] = [],
      ink: number[] = [],
      idx: number[] = [],
      more = REACH + 60;
    /** One letter: its middle on the base line, how it is turned, its size, and the height of what it lies on. */
    const put = (
      ch: string,
      px: number,
      py: number,
      rx: number,
      ry: number,
      s: number,
      limit: number,
      dark: number,
      over: (x: number, y: number) => number,
    ) => {
      const g = this.glyph.get(ch);
      if (!g) return;
      const n = pos.length / 3,
        half = (g.wide / 2 + 3 / 64) * s,
        up = -ry,
        side = rx,
        low = (-20 / 64) * s,
        top = (60 / 64) * s;
      for (const [a, b, u, v] of [
        [-half, low, g.u0, g.v0],
        [half, low, g.u1, g.v0],
        [half, top, g.u1, g.v1],
        [-half, top, g.u0, g.v1],
      ]) {
        const qx = px + rx * a + up * b,
          qy = py + ry * a + side * b;
        pos.push(qx, over(qx, qy), -qy);
        uv.push(u, v);
        right.push(rx, ry, limit);
        ink.push(dark);
      }
      idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
    };
    // Numbers, in the middle of each roof, once for each side it can be read from.
    const roofs = new Map<number, number[]>(),
      ground: number[] = [];
    for (let a = 0; a < city.number.length; a++) {
      const u = city.ax[a],
        v = city.ay[a];
      if (Math.abs(u - x) > REACH || Math.abs(v - y) > REACH || city.twin(a)) continue;
      const i = city.loose(a) ? -1 : city.boxAt(u, v);
      if (i < 0) ground.push(a);
      else if (!city.hidden[i]) (roofs.get(i) ?? roofs.set(i, []).get(i)!).push(a);
    }
    /** A number on a wall, read from outside. `nx`, `ny` is the way the wall faces. */
    const plate = (
      text: string,
      px: number,
      py: number,
      h: number,
      nx: number,
      ny: number,
      s: number,
    ) => {
      let t = -(this.wide(text) * s) / 2;
      for (const ch of text) {
        const g = this.glyph.get(ch),
          c = (g?.wide ?? 0.28) * s;
        if (g) {
          const n = pos.length / 3,
            half = (g.wide / 2 + 3 / 64) * s,
            m = t + c / 2;
          for (const [a, b, u, v] of [
            [-half, -20 / 64, g.u0, g.v0],
            [half, -20 / 64, g.u1, g.v0],
            [half, 60 / 64, g.u1, g.v1],
            [-half, 60 / 64, g.u0, g.v1],
          ]) {
            pos.push(px - ny * (m + a), h + b * s, -(py + nx * (m + a)));
            uv.push(u, v);
            right.push(1, 0, -2);
            ink.push(1);
          }
          idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
        }
        t += c;
      }
    };
    const number = (
      text: string,
      px: number,
      py: number,
      half: [number, number],
      turn: [number, number],
      most: number,
      over: (x: number, y: number) => number,
      dark = 1,
    ) => {
      const w = this.wide(text);
      for (let k = 0; k < 4; k++) {
        const [rx, ry] =
            k === 0
              ? turn
              : k === 1
                ? [-turn[1], turn[0]]
                : k === 2
                  ? [-turn[0], -turn[1]]
                  : [turn[1], -turn[0]],
          long = half[k % 2] * 2,
          deep = half[(k + 1) % 2] * 2,
          s = Math.min(most, (long * 0.82) / w, (deep * 0.62) / TALL);
        if (s < 0.6) continue;
        let t = -(w * s) / 2;
        for (const ch of text) {
          const c = (this.glyph.get(ch)?.wide ?? 0.28) * s;
          put(
            ch,
            px + rx * (t + c / 2) + (ry * (TALL * s)) / 2,
            py + ry * (t + c / 2) - (rx * (TALL * s)) / 2,
            rx,
            ry,
            s,
            0.7072,
            dark,
            over,
          );
          t += c;
        }
      }
    };
    // A number stands in brackets where it is only likely that the house has it.
    for (const [i, all] of roofs) {
      const same = new Set(all.map((a) => city.of[a])).size === 1,
        doors = [...new Set(all.map((a) => (city.likely(a) ? `(${city.door(a)})` : city.door(a))))],
        text =
          same && doors.length > 3
            ? `${city.door(all[0])}–${city.door(all[all.length - 1])}`
            : doors.slice(0, same ? 3 : 2).join(","),
        top = city.z[i] + city.h[i] + 0.05;
      number(
        text,
        city.x[i],
        city.y[i],
        [city.a[i], city.b[i]],
        [city.cos[i], city.sin[i]],
        4.2,
        () => top,
      );
      // And by the door, for somebody who stands on the road.
      const [nx, ny, out] = city.front(i),
        long = Math.abs(nx * city.cos[i] + ny * city.sin[i]) > 0.7 ? city.b[i] : city.a[i],
        s = Math.min(1.5, (long * 1.6) / this.wide(text), city.h[i] * 0.4),
        px = city.x[i] + nx * (out + 0.04),
        py = city.y[i] + ny * (out + 0.04);
      if (s > 0.4)
        plate(
          text,
          px,
          py,
          Math.min(top - s, Math.max(city.z[i], this.height(px, py)) + 1.7),
          nx,
          ny,
          s,
        );
    }
    for (const a of ground)
      number(
        city.door(a),
        city.ax[a],
        city.ay[a],
        [6, 6],
        [1, 0],
        2.6,
        (u, v) => this.height(u, v) + 0.1,
      );
    const gone = place?.kind === "missing" ? place : null;
    if (gone)
      number(
        `${gone.title.split(" ")[0]}?`,
        gone.x,
        gone.y,
        [9, 9],
        [1, 0],
        5,
        (u, v) => this.height(u, v) + 0.12,
        2,
      );
    // Names, along the middle of the road: in the middle of each stretch, and again every hundred and some metres. A name keeps clear of the next one like it.
    const said: { name: number; x: number; y: number }[] = [],
      order = Array.from(city.name.keys())
        .filter((r) => city.name[r] !== NOT)
        .sort((a, b) => city.half[b] - city.half[a]);
    for (const r of order) {
      const from = city.start[r],
        to = city.start[r + 1],
        s = Math.min(3.6, city.half[r] * 1.0),
        text = city.info.names[city.name[r]],
        w = (this.wide(text) + 0.06 * text.length) * s,
        run: number[] = [0];
      let close = false;
      for (let i = from; i < to; i++) {
        if (i > from)
          run.push(
            run[run.length - 1] +
              Math.hypot(city.rx[i] - city.rx[i - 1], city.ry[i] - city.ry[i - 1]),
          );
        close ||= Math.abs(city.rx[i] - x) < more * 2 && Math.abs(city.ry[i] - y) < more * 2;
      }
      const L = run[run.length - 1];
      if (!close || L < w + 3) continue;
      const on = (t: number) => {
          let i = 1;
          while (i < run.length - 1 && run[i] < t) i++;
          const k = (t - run[i - 1]) / Math.max(1e-3, run[i] - run[i - 1]),
            a = from + i;
          return [
            city.rx[a - 1] + (city.rx[a] - city.rx[a - 1]) * k,
            city.ry[a - 1] + (city.ry[a] - city.ry[a - 1]) * k,
          ];
        },
        count = Math.max(1, Math.floor(L / 130));
      for (let k = 0; k < count; k++) {
        const mid = (L * (k + 0.5)) / count,
          [mx, my] = on(mid),
          course = (t: number) => {
            const [a, b] = on(t - 1),
              [c, d] = on(t + 1);
            return Math.atan2(d - b, c - a);
          },
          bend = (t: number) =>
            Math.abs(
              Math.atan2(Math.sin(course(t) - course(mid)), Math.cos(course(t) - course(mid))),
            );
        // Round a sharp corner nobody could read it.
        if (Math.max(bend(mid - w / 2), bend(mid + w / 2)) > 0.7) continue;
        if (
          Math.hypot(mx - x, my - y) > REACH ||
          said.some((v) => v.name === city.name[r] && Math.hypot(v.x - mx, v.y - my) < 75) ||
          (gone && Math.hypot(gone.x - mx, gone.y - my) < w / 2 + 8)
        )
          continue;
        said.push({ name: city.name[r], x: mx, y: my });
        const dark = Math.hypot(mx - x, my - y) < paper ? 1 : 0;
        for (const way of [1, -1]) {
          let t = -w / 2;
          for (const ch of text) {
            const c = ((ch === " " ? 0.28 : (this.glyph.get(ch)?.wide ?? 0.5)) + 0.06) * s,
              q = mid + way * (t + c / 2),
              [px, py] = on(q),
              [ax, ay] = on(q - 1.2),
              [bx, by] = on(q + 1.2),
              l = Math.hypot(bx - ax, by - ay) || 1,
              rx = (way * (bx - ax)) / l,
              ry = (way * (by - ay)) / l;
            if (ch !== " ")
              put(
                ch,
                px + (ry * (TALL * s)) / 2,
                py - (rx * (TALL * s)) / 2,
                rx,
                ry,
                s,
                0,
                dark,
                (u, v) => this.height(u, v) + 0.06,
              );
            t += c;
          }
        }
      }
    }
    this.mesh.geometry.dispose();
    const g = (this.mesh.geometry = new THREE.BufferGeometry()),
      n = pos.length / 3,
      up = new Int8Array(n * 4);
    for (let i = 1; i < n * 4; i += 4) up[i] = 127;
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("normal", new THREE.BufferAttribute(up, 4, true));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute("aRight", new THREE.Float32BufferAttribute(right, 3));
    g.setAttribute("aInk", new THREE.Float32BufferAttribute(ink, 1));
    g.setIndex(idx);
    this.mesh.visible = n > 0;
  }
}
