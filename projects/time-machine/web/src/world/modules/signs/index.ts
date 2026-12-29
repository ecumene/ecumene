import bevan from "@fontsource/bevan/files/bevan-latin-400-normal.woff2?url";
import gothic from "@fontsource/league-gothic/files/league-gothic-latin-400-normal.woff2?url";
import * as THREE from "three";

import { called, keepers, type Shop, type Shops } from "../../../data/shops";
import type { Sign } from "../../../data/types";
import { share } from "../../../engine/globals";
import { withHouse } from "../../../engine/materials";
import { watch } from "../../../store";
import type { SignSlot } from "../../buildings/front";
import { pick, rng, type V3 } from "../../buildings/mesher";
import type { Ctx, Layer } from "../../layer";
import { Glyphs } from "./glyphs";

interface Line {
  text: string;
  font: string;
  size: number;
  x: number;
  y: number;
  gap: number;
}
interface Style {
  font: string;
  small: string;
  board: string;
  letter: string;
  shade: string;
  gold: boolean;
  gap: number;
}

const SERIF = '700 $ "Old Standard TT"',
  SLAB = '400 $ "Sign Slab"',
  BLOCK = '400 $ "Sign Block"',
  DRAFT = '700 $ "Josefin Sans Variable"';
const FACE = { serif: SERIF, slab: SLAB, block: BLOCK, sans: DRAFT };
/** Signwriters' styles by period: letter, board, letter colour, shade. */
const STYLES: [number, (readonly [Style, number])[]][] = [
  [
    1850,
    [
      [
        {
          font: SLAB,
          small: SERIF,
          board: "#16150f",
          letter: "#d6b25e",
          shade: "#5a1d14",
          gold: true,
          gap: 0.05,
        },
        4,
      ],
      [
        {
          font: SERIF,
          small: SERIF,
          board: "#e9e2cd",
          letter: "#17140f",
          shade: "#a5977a",
          gold: false,
          gap: 0.07,
        },
        3,
      ],
      [
        {
          font: SLAB,
          small: SERIF,
          board: "#23331f",
          letter: "#efe6cc",
          shade: "#0d120b",
          gold: false,
          gap: 0.05,
        },
        2,
      ],
    ],
  ],
  [
    1892,
    [
      [
        {
          font: BLOCK,
          small: BLOCK,
          board: "#14130f",
          letter: "#d9b563",
          shade: "#4d1a13",
          gold: true,
          gap: 0.07,
        },
        4,
      ],
      [
        {
          font: SERIF,
          small: SERIF,
          board: "#1c2a22",
          letter: "#ece3c8",
          shade: "#0a0f0b",
          gold: false,
          gap: 0.06,
        },
        3,
      ],
      [
        {
          font: SLAB,
          small: BLOCK,
          board: "#4a1712",
          letter: "#efe2bd",
          shade: "#1a0705",
          gold: false,
          gap: 0.04,
        },
        2,
      ],
      [
        {
          font: BLOCK,
          small: BLOCK,
          board: "#ece6d4",
          letter: "#1b1a17",
          shade: "#8f8468",
          gold: false,
          gap: 0.07,
        },
        3,
      ],
    ],
  ],
  [
    1925,
    [
      [
        {
          font: BLOCK,
          small: DRAFT,
          board: "#efeadb",
          letter: "#8d1f17",
          shade: "#2a2622",
          gold: false,
          gap: 0.06,
        },
        3,
      ],
      [
        {
          font: BLOCK,
          small: BLOCK,
          board: "#1d3a2c",
          letter: "#f0ead6",
          shade: "#0b1510",
          gold: false,
          gap: 0.07,
        },
        3,
      ],
      [
        {
          font: DRAFT,
          small: DRAFT,
          board: "#15140f",
          letter: "#d9b563",
          shade: "#15140f",
          gold: true,
          gap: 0.05,
        },
        2,
      ],
      [
        {
          font: BLOCK,
          small: BLOCK,
          board: "#1f2f4d",
          letter: "#f1ecdd",
          shade: "#0c1320",
          gold: false,
          gap: 0.06,
        },
        2,
      ],
    ],
  ],
  [
    1950,
    [
      [
        {
          font: DRAFT,
          small: DRAFT,
          board: "#a51d17",
          letter: "#f6f2e6",
          shade: "#a51d17",
          gold: false,
          gap: 0.04,
        },
        3,
      ],
      [
        {
          font: BLOCK,
          small: DRAFT,
          board: "#f2eedf",
          letter: "#17407a",
          shade: "#f2eedf",
          gold: false,
          gap: 0.05,
        },
        3,
      ],
      [
        {
          font: DRAFT,
          small: DRAFT,
          board: "#efc83a",
          letter: "#17140f",
          shade: "#efc83a",
          gold: false,
          gap: 0.04,
        },
        2,
      ],
      [
        {
          font: DRAFT,
          small: DRAFT,
          board: "#1f5a3c",
          letter: "#f3efe2",
          shade: "#1f5a3c",
          gold: false,
          gap: 0.04,
        },
        2,
      ],
    ],
  ],
];

/** Shop signs lettered with the name and trade the directories give for the year. The wording on the board is a guess; the name and trade are not. */
class Signs implements Layer {
  readonly group = new THREE.Group();
  private glyphs = new Glyphs();
  private letters: THREE.Mesh;
  private boards: THREE.Mesh;
  private shown = "";
  constructor(
    private ctx: Ctx,
    private shops: Shops,
  ) {
    const ink = new THREE.MeshStandardMaterial({
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      roughness: 0.55,
    });
    ink.onBeforeCompile = (s) => {
      share(s);
      s.uniforms.uGlyphs = { value: this.glyphs.texture };
      s.vertexShader = s.vertexShader
        .replace(
          "#include <common>",
          "#include <common>\nattribute vec4 aInk; attribute vec3 aShade; varying vec4 vInk; varying vec3 vShade; varying vec2 vAt;",
        )
        .replace(
          "#include <begin_vertex>",
          "#include <begin_vertex>\nvInk = aInk; vShade = aShade; vAt = uv;",
        );
      s.fragmentShader = s.fragmentShader
        .replace(
          "#include <common>",
          "#include <common>\nuniform sampler2D uGlyphs; varying vec4 vInk; varying vec3 vShade; varying vec2 vAt;",
        )
        .replace(
          "#include <color_fragment>",
          /* glsl */ `
	float d = texture2D( uGlyphs, vAt ).r, e = clamp( fwidth( d ), 0.004, 0.35 ), face = smoothstep( 0.5 - e, 0.5 + e, d );
	vec2 off = vec2( 0.0024, - 0.0024 );
	float under = max( smoothstep( 0.5 - e, 0.5 + e, texture2D( uGlyphs, vAt - off ).r ), smoothstep( 0.5 - e, 0.5 + e, texture2D( uGlyphs, vAt - off * 0.5 ).r ) );
	diffuseColor = vec4( mix( vShade, vInk.rgb, face ), max( face, under ) );
	if ( diffuseColor.a < 0.01 ) discard;`,
        )
        .replace(
          "#include <metalnessmap_fragment>",
          "#include <metalnessmap_fragment>\nmetalnessFactor = vInk.a * face * 0.75; roughnessFactor = mix( roughnessFactor, 0.34, vInk.a * face );",
        );
      own(s);
    };
    // A sign goes with its house when that is seen through.
    const own = (s: THREE.WebGLProgramParametersWithUniforms) => {
        withHouse(s, "int( aSid + 0.5 )");
        s.vertexShader = s.vertexShader.replace(
          "#include <common>",
          "#include <common>\nattribute float aSid;",
        );
      },
      wood = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 });
    wood.onBeforeCompile = (s) => {
      share(s);
      own(s);
    };
    this.letters = new THREE.Mesh(new THREE.BufferGeometry(), ink);
    this.letters.receiveShadow = true;
    this.letters.renderOrder = 2;
    this.boards = new THREE.Mesh(new THREE.BufferGeometry(), wood);
    this.boards.receiveShadow = true;
    for (const m of [this.boards, this.letters]) {
      m.frustumCulled = false;
      m.matrixAutoUpdate = false;
      this.group.add(m);
    }
    // The evidence view colours the walls; painted signs would hide it.
    watch(
      (s) => s.evidence,
      (on) => {
        this.group.visible = !on;
      },
    );
  }

  setYear(year: number) {
    const jobs: { slot: SignSlot; shop: Shop; seed: string; said?: Sign; sid: number }[] = [];
    for (const v of this.ctx.built()) {
      const boards = v.signs.filter((q) => !q.blank),
        said = (v.b.signs ?? []).filter((q) => year >= q.from && year < q.to);
      if (!boards.length && !said.length) continue;
      const list = keepers(this.shops, v.b.place, year, boards.length),
        end = `${Math.floor(year / 25)}`;
      boards.forEach((slot, i) => {
        const q = said.find((o) => !o.on && (o.unit ?? 0) === (slot.unit ?? 0)),
          shop: Shop | undefined = q
            ? [q.from, q.to, q.text, q.sub ?? ""]
            : (list[i] ?? (boards.length > 1 && i > 0 ? undefined : list[0]));
        if (shop) jobs.push({ slot, shop, seed: `${called(shop)}${end}`, said: q, sid: v.sid });
      });
      for (const q of said)
        if (q.on) {
          const [e, t, y, w, h] = q.on,
            P = v.b.parts[0].poly,
            a = P[e],
            c = P[(e + 1) % P.length],
            L = Math.hypot(c[0] - a[0], c[1] - a[1]),
            d = [(c[0] - a[0]) / L, (c[1] - a[1]) / L];
          jobs.push({
            slot: {
              building: v.b.id,
              edge: e,
              at: [
                a[0] + d[0] * t * L + d[1] * 0.04,
                v.floor + y,
                -(a[1] + d[1] * t * L - d[0] * 0.04),
              ],
              right: [d[0], 0, -d[1]],
              out: [d[1], 0, d[0]],
              w,
              h,
            },
            shop: [q.from, q.to, q.text, q.sub ?? ""],
            seed: `${q.text}${y}${end}`,
            said: q,
            sid: v.sid,
          });
        }
    }
    const key = jobs.map((j) => `${j.seed}${j.slot.at[0].toFixed(1)}`).join();
    if (key === this.shown) return;
    this.shown = key;
    const L = {
        p: [] as number[],
        n: [] as number[],
        u: [] as number[],
        c: [] as number[],
        s: [] as number[],
        o: [] as number[],
        i: [] as number[],
      },
      B = {
        p: [] as number[],
        n: [] as number[],
        c: [] as number[],
        o: [] as number[],
        i: [] as number[],
      },
      styles = STYLES.filter(([y]) => y <= year).at(-1)?.[1] ?? STYLES[0][1];
    for (const { slot, shop, seed, said, sid } of jobs) {
      const r = rng(seed),
        base =
          slot.h > 1 && !said
            ? { ...pick(r, styles), board: "#a5231c", letter: "#f6f2e6", shade: "#a5231c" }
            : pick(r, styles),
        st =
          said?.letters || said?.colour
            ? {
                ...base,
                ...(said.face ? { font: FACE[said.face], small: FACE[said.face] } : {}),
                gold: false,
                board: said.colour ?? base.board,
                letter: said.letters ?? base.letter,
                shade: said.colour ?? said.letters ?? base.shade,
              }
            : base,
        { w, h, at, right, out } = slot,
        up: V3 = [0, 1, 0],
        P = (x: number, y: number, z: number): V3 =>
          [0, 1, 2].map((k) => at[k] + right[k] * x + up[k] * y + out[k] * z) as V3;
      const board = new THREE.Color(st.board),
        ink = new THREE.Color(st.letter),
        shade = new THREE.Color(st.shade),
        quad = (
          o: { p: number[]; n: number[]; o: number[]; i: number[] },
          a: V3,
          b: V3,
          c: V3,
          d: V3,
        ) => {
          const k = o.p.length / 3;
          o.p.push(...a, ...b, ...c, ...d);
          o.o.push(sid, sid, sid, sid);
          for (let j = 0; j < 4; j++) o.n.push(...out);
          o.i.push(k, k + 1, k + 2, k, k + 2, k + 3);
        };
      if (said?.kind !== "painted") {
        quad(
          B,
          P(-w / 2, -h / 2, 0.012),
          P(w / 2, -h / 2, 0.012),
          P(w / 2, h / 2, 0.012),
          P(-w / 2, h / 2, 0.012),
        );
        for (let j = 0; j < 4; j++) B.c.push(...board.toArray());
      }
      for (const l of said?.stack
        ? this.stack(shop[2], st, w, h)
        : this.layout(shop, st, w * 0.94, h)) {
        let x = l.x;
        for (const ch of l.text) {
          const g = this.glyphs.get(l.font, ch);
          if (ch !== " ") {
            quad(
              L,
              P(x + g.x * l.size, l.y + g.y * l.size, 0.016),
              P(x + (g.x + g.w) * l.size, l.y + g.y * l.size, 0.016),
              P(x + (g.x + g.w) * l.size, l.y + (g.y + g.h) * l.size, 0.016),
              P(x + g.x * l.size, l.y + (g.y + g.h) * l.size, 0.016),
            );
            L.u.push(g.u0, g.v0, g.u1, g.v0, g.u1, g.v1, g.u0, g.v1);
            for (let j = 0; j < 4; j++) {
              L.c.push(...ink.toArray(), st.gold ? 1 : 0);
              L.s.push(...shade.toArray());
            }
          }
          x += (g.go + l.gap) * l.size;
        }
      }
    }
    const set = (
      m: THREE.Mesh,
      o: { p: number[]; n: number[]; i: number[] },
      more: [string, number[], number][],
    ) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(o.p, 3));
      g.setAttribute("normal", new THREE.Float32BufferAttribute(o.n, 3));
      for (const [k, v, n] of more) g.setAttribute(k, new THREE.Float32BufferAttribute(v, n));
      g.setIndex(o.i);
      m.geometry.dispose();
      m.geometry = g;
    };
    set(this.letters, L, [
      ["uv", L.u, 2],
      ["aInk", L.c, 4],
      ["aShade", L.s, 3],
      ["aSid", L.o, 1],
    ]);
    set(this.boards, B, [
      ["color", B.c, 3],
      ["aSid", B.o, 1],
    ]);
  }

  /** Letters one under the other, as painted between the windows of the Arcade. */
  private stack(name: string, st: Style, w: number, h: number): Line[] {
    const all = [...name.toUpperCase()],
      step = h / all.length,
      size = Math.min(
        (step * 0.84) / 0.7,
        w / Math.max(...all.map((c) => this.glyphs.width(st.font, c, 0))),
      );
    return all.map((text, i) => ({
      text,
      font: st.font,
      size,
      x: (-size * this.glyphs.width(st.font, text, 0)) / 2,
      y: h / 2 - step * (i + 1) + (step - size * 0.7) / 2,
      gap: 0,
    }));
  }

  /** Name large with the trade beside it, or under it when that lets the name be larger. Where the name is left out the trade is alone. */
  private layout(shop: Shop, st: Style, w: number, h: number): Line[] {
    const name = called(shop),
      trade = shop[2] && shop[3];
    const N = name
        .toUpperCase()
        .replace(/\bJR\b/, "Jr.")
        .replace(/\bSR\b/, "Sr."),
      T = trade.toUpperCase().replace(/ AND /g, " & "),
      G = this.glyphs,
      nw = G.width(st.font, N, st.gap),
      tw = T ? G.width(st.small, T, st.gap + 0.03) : 0,
      CAP = 0.7;
    const one = Math.min((h * 0.66) / CAP, w / (nw + (T ? 0.9 + tw * 0.55 : 0))),
      two = T ? Math.min((h * 0.46) / CAP, w / Math.max(nw, tw * 0.5)) : 0;
    if (!T || one >= two * 0.92) {
      const total = one * (nw + (T ? 0.9 + tw * 0.55 : 0)),
        x = -total / 2,
        y = -one * CAP * 0.5;
      return [
        { text: N, font: st.font, size: one, x, y, gap: st.gap },
        ...(T
          ? [
              {
                text: T,
                font: st.small,
                size: one * 0.55,
                x: x + one * (nw + 0.9),
                y: y + one * CAP * 0.2,
                gap: st.gap + 0.03,
              },
            ]
          : []),
      ];
    }
    const small = Math.min(two * 0.5, w / tw),
      all = two * CAP + small * CAP + h * 0.1,
      top = all / 2;
    return [
      { text: N, font: st.font, size: two, x: (-two * nw) / 2, y: top - two * CAP, gap: st.gap },
      {
        text: T,
        font: st.small,
        size: small,
        x: (-small * tw) / 2,
        y: -all / 2,
        gap: st.gap + 0.03,
      },
    ];
  }
}

export default async function make(ctx: Ctx): Promise<Layer> {
  const [shops] = await Promise.all([
    fetch("data/signs.json").then((r) => (r.ok ? r.json() : {})),
    ...[
      ["Sign Slab", bevan],
      ["Sign Block", gothic],
    ].map(async ([n, u]) => document.fonts.add(await new FontFace(n, `url(${u})`).load())),
    document.fonts.load(SERIF.replace("$", "40px")),
    document.fonts.load(DRAFT.replace("$", "40px")),
  ]);
  return new Signs(ctx, shops as Record<string, Shop[]>);
}
