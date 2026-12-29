import bevan from "@fontsource/bevan/files/bevan-latin-400-normal.woff2?url";
import gothic from "@fontsource/league-gothic/files/league-gothic-latin-400-normal.woff2?url";
import * as THREE from "three";

import { share } from "../../../engine/globals";
import { withHouse } from "../../../engine/materials";
import { END } from "../../../years";
import type { V3 } from "../../buildings/mesher";
import { once, Shape } from "./mesh";
import { NOISE, OWN, SHOWN, swap, U, WEATHER } from "./skin";

type Face = "slab" | "block" | "serif" | "draft";
const FACE: Record<Face, string> = {
  slab: '400 $ "Sign Slab"',
  block: '400 $ "Sign Block"',
  serif: '700 $ "Old Standard TT"',
  draft: '700 $ "Josefin Sans Variable"',
};
/** A line of print: words, type, and its share of the height. Wood type was set to fill the measure, so every line is as wide as the sheet; `free` leaves it at its own width. An empty line is a rule. */
type Line = [text: string, face: Face, size: number, free?: "free"];
interface Print {
  w: number;
  h: number;
  paper: string;
  ink: string;
  lines: Line[];
  edge?: string;
  torn?: boolean;
  pad?: number;
}
export interface Bill extends Print {
  name: string;
  from: number;
  to: number;
}

const WHITE = "#e6dfcc",
  BUFF = "#d9c08d",
  ROSE = "#d9a79a",
  BLUE = "#a9bcc4",
  GREEN = "#b3c09a",
  BLACK = "#17140f",
  RED = "#a3221a";
/** Bills of each period. No bill from these streets survives that we know of: the wording is ours, and names nobody. */
export const BILLS: Bill[] = [
  {
    name: "auction",
    from: 1850,
    to: 1912,
    w: 0.51,
    h: 0.76,
    paper: WHITE,
    ink: BLACK,
    torn: true,
    lines: [
      ["AUCTION", "slab", 1.6],
      ["TO-MORROW, THURSDAY,", "serif", 0.6],
      ["at 11 o’clock, on the Wharf,", "serif", 0.55],
      ["100", "slab", 1.5, "free"],
      ["Barrels FLOUR", "slab", 1],
      ["50 Barrels PORK", "serif", 0.8],
      ["20 Puncheons", "serif", 0.6],
      ["MOLASSES", "block", 1.4],
      ["ALSO, 10 CHESTS TEA", "block", 0.7],
    ],
  },
  {
    name: "passage",
    from: 1850,
    to: 1890,
    w: 0.46,
    h: 0.6,
    paper: BLUE,
    ink: BLACK,
    torn: true,
    lines: [
      ["FOR", "serif", 0.6, "free"],
      ["LIVERPOOL", "slab", 1.4],
      ["", "serif", 0.2],
      ["The fine fast-sailing", "serif", 0.55],
      ["BRIG", "block", 1.6, "free"],
      ["now loading, will sail", "serif", 0.55],
      ["ON THE 20th INST.", "slab", 0.8],
      ["For freight or passage apply on board.", "serif", 0.4],
    ],
  },
  {
    name: "caution",
    from: 1850,
    to: 1935,
    w: 0.38,
    h: 0.5,
    paper: WHITE,
    ink: BLACK,
    torn: true,
    lines: [
      ["PUBLIC NOTICE", "slab", 1],
      ["", "serif", 0.15],
      ["All persons are hereby CAUTIONED", "serif", 0.5],
      ["against placing", "serif", 0.45, "free"],
      ["ASHES OR FILTH", "block", 1.1],
      ["in the Streets of this Town.", "serif", 0.5],
      ["BY ORDER", "serif", 0.55, "free"],
    ],
  },
  {
    name: "bazaar",
    from: 1850,
    to: 1916,
    w: 0.51,
    h: 0.76,
    paper: ROSE,
    ink: BLACK,
    torn: true,
    lines: [
      ["GRAND", "block", 1.1, "free"],
      ["BAZAAR", "slab", 1.8],
      ["AND", "serif", 0.4, "free"],
      ["TEA MEETING", "block", 1.4],
      ["", "serif", 0.2],
      ["ON WEDNESDAY NEXT", "slab", 0.7],
      ["Doors open at half-past Seven", "serif", 0.5],
      ["ADMISSION", "block", 0.8],
      ["BAND IN ATTENDANCE", "serif", 0.55],
    ],
  },
  {
    name: "icefields",
    from: 1850,
    to: 1935,
    w: 0.46,
    h: 0.66,
    paper: BUFF,
    ink: BLACK,
    torn: true,
    lines: [
      ["SEAL FISHERY", "slab", 1.1],
      ["", "serif", 0.2],
      ["WANTED,", "serif", 0.9],
      ["150", "slab", 1.7, "free"],
      ["GOOD MEN", "block", 1.5],
      ["for the ICE", "serif", 0.8],
      ["Tickets for Berths now ready.", "serif", 0.5],
    ],
  },
  {
    name: "lecture",
    from: 1850,
    to: 1925,
    w: 0.38,
    h: 0.56,
    paper: GREEN,
    ink: BLACK,
    torn: true,
    lines: [
      ["THIS EVENING", "serif", 0.7],
      ["A LECTURE", "slab", 1.2],
      ["will be given in the Hall, on", "serif", 0.45],
      ["THE ARCTIC REGIONS", "block", 1.2],
      ["with DISSOLVING VIEWS", "serif", 0.55],
      ["", "serif", 0.2],
      ["Commencing at 8 o’clock.", "serif", 0.5],
    ],
  },
  {
    name: "concert",
    from: 1885,
    to: 1932,
    w: 0.51,
    h: 0.76,
    paper: WHITE,
    ink: RED,
    torn: true,
    lines: [
      ["GRAND", "slab", 0.9],
      ["CONCERT", "block", 2.1],
      ["AND", "serif", 0.4, "free"],
      ["DANCE", "block", 1.8],
      ["", "serif", 0.2],
      ["SONGS, RECITATIONS & FARCE", "serif", 0.5],
      ["TICKETS 20 & 30 CENTS", "block", 0.9],
    ],
  },
  {
    name: "hockey",
    from: 1896,
    to: 1940,
    w: 0.46,
    h: 0.66,
    paper: BLUE,
    ink: BLACK,
    torn: true,
    lines: [
      ["HOCKEY", "block", 2],
      ["TO-NIGHT", "slab", 1],
      ["AT THE RINK", "block", 1.1],
      ["", "serif", 0.2],
      ["ICE IN GOOD CONDITION", "serif", 0.55],
      ["BAND FROM 9.30", "block", 0.8],
    ],
  },
  {
    name: "excursion",
    from: 1884,
    to: 1930,
    w: 0.41,
    h: 0.64,
    paper: BUFF,
    ink: RED,
    torn: true,
    lines: [
      ["EXCURSION", "slab", 1.2],
      ["BY TRAIN", "block", 1.4],
      ["On the Public Holiday", "serif", 0.6],
      ["", "serif", 0.2],
      ["LEAVING", "serif", 0.5, "free"],
      ["8.30 a.m.", "slab", 1.3],
      ["RETURN FARE 50 CENTS", "block", 0.9],
    ],
  },
  {
    name: "pictures",
    from: 1907,
    to: 1929,
    w: 0.61,
    h: 0.91,
    paper: WHITE,
    ink: "#1d3557",
    edge: RED,
    torn: true,
    lines: [
      ["MOVING", "block", 1.5],
      ["PICTURES", "block", 1.7],
      ["", "serif", 0.2],
      ["NEW PROGRAMME", "slab", 0.8],
      ["EVERY MONDAY & THURSDAY", "serif", 0.55],
      ["ILLUSTRATED SONGS", "block", 0.9],
      ["5 & 10 CENTS", "slab", 1.3],
    ],
  },
  {
    name: "tea",
    from: 1890,
    to: 1950,
    w: 0.61,
    h: 0.46,
    paper: "#7c1d16",
    ink: "#ecd9a4",
    edge: "#ecd9a4",
    lines: [
      ["GOOD", "serif", 0.7, "free"],
      ["TEA", "slab", 2.4, "free"],
      ["ALWAYS FRESH", "block", 0.9],
    ],
  },
  {
    name: "plug",
    from: 1885,
    to: 1950,
    w: 0.61,
    h: 0.46,
    paper: "#1f3a2a",
    ink: "#e6c05c",
    edge: "#e6c05c",
    lines: [
      ["SMOKE & CHEW", "block", 0.9],
      ["PLUG", "slab", 2],
      ["TOBACCO", "block", 1.2],
    ],
  },
  {
    name: "soap",
    from: 1885,
    to: 1950,
    w: 0.61,
    h: 0.4,
    paper: "#e2b437",
    ink: "#8c1a14",
    edge: "#8c1a14",
    lines: [
      ["LAUNDRY", "block", 0.9],
      ["SOAP", "slab", 2.2, "free"],
      ["MAKES LIGHT WORK", "serif", 0.55],
    ],
  },
  {
    name: "enlist",
    from: 1914,
    to: 1919,
    w: 0.51,
    h: 0.76,
    paper: WHITE,
    ink: RED,
    torn: true,
    lines: [
      ["YOUR KING", "slab", 1.1],
      ["& COUNTRY", "slab", 1],
      ["NEED YOU", "block", 2],
      ["", "serif", 0.2],
      ["MEN OF NEWFOUNDLAND", "serif", 0.6],
      ["ENLIST", "block", 2],
      ["TO-DAY", "slab", 0.9],
    ],
  },
  {
    name: "dance",
    from: 1924,
    to: 1962,
    w: 0.41,
    h: 0.61,
    paper: "#e8d25a",
    ink: "#1b2850",
    torn: true,
    lines: [
      ["DANCE", "block", 2.2],
      ["SATURDAY", "draft", 0.8],
      ["", "serif", 0.15],
      ["9 TO 12", "block", 1.2],
      ["GOOD ORCHESTRA", "draft", 0.6],
      ["50¢", "slab", 1.4, "free"],
    ],
  },
  {
    name: "boxing",
    from: 1920,
    to: 1960,
    w: 0.41,
    h: 0.61,
    paper: WHITE,
    ink: RED,
    torn: true,
    lines: [
      ["BOXING", "slab", 1.3],
      ["THURSDAY NIGHT", "block", 1.1],
      ["", "serif", 0.15],
      ["5 BIG BOUTS", "block", 1.6],
      ["RINGSIDE $1.00", "draft", 0.7],
      ["GENERAL 50¢", "draft", 0.6],
    ],
  },
  {
    name: "talkie",
    from: 1929,
    to: 1960,
    w: 0.61,
    h: 0.91,
    paper: "#d8c79b",
    ink: "#7a1712",
    edge: "#1b2850",
    torn: true,
    lines: [
      ["ALL", "block", 1.2, "free"],
      ["TALKING", "block", 1.7],
      ["", "serif", 0.2],
      ["ALL SINGING", "draft", 0.8],
      ["MATINEE 2.30", "block", 1.1],
      ["TWICE NIGHTLY", "draft", 0.7],
      ["NEWS & CARTOON", "block", 0.8],
    ],
  },
  {
    name: "savings",
    from: 1940,
    to: 1946,
    w: 0.51,
    h: 0.76,
    paper: "#c9d2d2",
    ink: "#1b2850",
    torn: true,
    lines: [
      ["HELP WIN", "block", 1.5],
      ["THE WAR", "block", 1.8],
      ["", "serif", 0.2],
      ["BUY", "draft", 0.7, "free"],
      ["WAR SAVINGS", "slab", 1],
      ["CERTIFICATES", "draft", 0.7],
    ],
  },
  {
    name: "confederation",
    from: 1948,
    to: 1949,
    w: 0.51,
    h: 0.76,
    paper: WHITE,
    ink: "#a11d17",
    torn: true,
    lines: [
      ["VOTE", "block", 2.4],
      ["CONFEDERATION", "block", 1.5],
      ["", "serif", 0.2],
      ["FOR A BETTER FUTURE", "draft", 0.7],
    ],
  },
  {
    name: "responsible",
    from: 1948,
    to: 1949,
    w: 0.51,
    h: 0.76,
    paper: WHITE,
    ink: "#1f5a3c",
    torn: true,
    lines: [
      ["VOTE", "block", 1.6],
      ["RESPONSIBLE", "block", 1.6],
      ["GOVERNMENT", "block", 1.6],
      ["", "serif", 0.2],
      ["KEEP OUR COUNTRY", "draft", 0.7],
    ],
  },
  {
    name: "bingo",
    from: 1955,
    to: END,
    w: 0.36,
    h: 0.55,
    paper: "#e9e35c",
    ink: "#b3261d",
    torn: true,
    lines: [
      ["BINGO", "block", 2.2],
      ["FRIDAY 8 P.M.", "draft", 0.7],
      ["", "serif", 0.15],
      ["JACKPOT", "block", 1.2],
      ["PARISH HALL", "draft", 0.7],
    ],
  },
  {
    name: "band",
    from: 1968,
    to: END,
    w: 0.28,
    h: 0.43,
    paper: "#efeee6",
    ink: "#111111",
    torn: true,
    lines: [
      ["LIVE MUSIC", "block", 1.3],
      ["FRI & SAT", "draft", 0.8],
      ["", "serif", 0.15],
      ["DOWNSTAIRS", "slab", 0.8],
      ["9.30 – LATE", "block", 1],
      ["NO COVER", "draft", 0.6],
    ],
  },
  {
    name: "sale",
    from: 1975,
    to: END,
    w: 0.22,
    h: 0.28,
    paper: "#b9e0b4",
    ink: "#111111",
    lines: [
      ["YARD SALE", "block", 1.6],
      ["SATURDAY 9 – 12", "draft", 0.7],
      ["RAIN OR SHINE", "draft", 0.6],
    ],
  },
  {
    name: "room",
    from: 1970,
    to: END,
    w: 0.22,
    h: 0.28,
    paper: "#f2f1ea",
    ink: "#111111",
    lines: [
      ["ROOM FOR RENT", "block", 1.4],
      ["HEAT & LIGHT INCLUDED", "draft", 0.55],
      ["CLOSE TO DOWNTOWN", "draft", 0.55],
    ],
  },
];

/** Plates, boards and stencils that are not bills. */
const PRINTS: Record<string, Print> = {
  carstop: {
    w: 0.33,
    h: 0.4,
    paper: "#e8e4d6",
    ink: "#8c1a14",
    edge: "#8c1a14",
    lines: [
      ["CAR", "block", 1.6],
      ["STOP", "block", 1.4],
    ],
  },
  busstop: {
    w: 0.3,
    h: 0.42,
    paper: "#ece9dd",
    ink: "#17407a",
    edge: "#17407a",
    lines: [
      ["BUS", "draft", 1.6],
      ["STOP", "draft", 1.2],
    ],
  },
  noparking: {
    w: 0.3,
    h: 0.42,
    paper: "#ecebe4",
    ink: "#b01f18",
    edge: "#b01f18",
    lines: [
      ["NO", "draft", 1.5, "free"],
      ["PARKING", "draft", 1],
      ["THIS SIDE", "draft", 0.7],
    ],
  },
  hour: {
    w: 0.3,
    h: 0.42,
    paper: "#ecebe4",
    ink: "#1f6b43",
    edge: "#1f6b43",
    lines: [
      ["1 HOUR", "draft", 1.2],
      ["PARKING", "draft", 1],
      ["8 A.M. – 6 P.M.", "draft", 0.6],
    ],
  },
  alarm: {
    w: 0.2,
    h: 0.13,
    paper: "#7a1712",
    ink: "#ece6d4",
    lines: [
      ["FIRE", "block", 1],
      ["ALARM", "block", 1],
    ],
  },
  flour: {
    w: 0.4,
    h: 0.4,
    paper: "none",
    ink: "#2a1d14",
    lines: [
      ["BEST FAMILY", "block", 0.7],
      ["FLOUR", "slab", 1.2],
      ["196 LBS.", "block", 0.8],
    ],
    pad: 0.17,
  },
  pork: {
    w: 0.4,
    h: 0.4,
    paper: "none",
    ink: "#5e1510",
    lines: [
      ["MESS", "slab", 0.9],
      ["PORK", "slab", 1.1],
      ["200 LBS.", "block", 0.7],
    ],
    pad: 0.17,
  },
  biscuit: {
    w: 0.5,
    h: 0.2,
    paper: "none",
    ink: "#2a1d14",
    lines: [
      ["HARD BREAD", "block", 1.2],
      ["No. 1", "serif", 0.6, "free"],
    ],
  },
  milk: {
    w: 0.5,
    h: 0.2,
    paper: "none",
    ink: "#1d3557",
    lines: [
      ["TINNED MILK", "block", 1.1],
      ["48 TINS", "serif", 0.6, "free"],
    ],
  },
  soapbox: {
    w: 0.5,
    h: 0.2,
    paper: "none",
    ink: "#7a1712",
    lines: [
      ["SOAP", "slab", 1.4],
      ["100 BARS", "block", 0.7],
    ],
  },
  tobacco: {
    w: 0.62,
    h: 0.42,
    paper: "#17140f",
    ink: "#dcb65a",
    edge: "#dcb65a",
    lines: [
      ["BEST", "serif", 0.6, "free"],
      ["TOBACCO", "slab", 1.4],
      ["& CIGARS", "block", 0.9],
    ],
  },
  prices: {
    w: 0.5,
    h: 0.72,
    paper: "#20211f",
    ink: "#d9d6c9",
    edge: "#6b5636",
    lines: [
      ["TO-DAY", "serif", 0.8],
      ["Cabbage", "serif", 0.7, "free"],
      ["Potatoes", "serif", 0.7, "free"],
      ["Turnips", "serif", 0.7, "free"],
      ["Fresh Fish", "serif", 0.8],
    ],
  },
  meals: {
    w: 0.5,
    h: 0.72,
    paper: "#20211f",
    ink: "#d9d6c9",
    edge: "#6b5636",
    lines: [
      ["HOT", "serif", 1],
      ["DINNERS", "serif", 0.9],
      ["", "serif", 0.15],
      ["MEALS AT ALL HOURS", "serif", 0.5],
      ["Pea Soup", "serif", 0.6, "free"],
      ["Tea & Buns", "serif", 0.6, "free"],
    ],
  },
  news: {
    w: 0.5,
    h: 0.72,
    paper: WHITE,
    ink: BLACK,
    edge: "#4c3a24",
    lines: [
      ["EVENING PAPER", "serif", 0.6],
      ["LATEST", "block", 1.3],
      ["NEWS", "slab", 1.4],
      ["BY CABLE", "block", 0.9],
    ],
  },
  war: {
    w: 0.5,
    h: 0.72,
    paper: WHITE,
    ink: RED,
    edge: "#4c3a24",
    lines: [
      ["EVENING PAPER", "serif", 0.6],
      ["WAR", "slab", 2],
      ["LATEST CABLES", "block", 1],
    ],
  },
  ices: {
    w: 0.5,
    h: 0.72,
    paper: "#e8efe9",
    ink: "#1f6b5a",
    edge: "#1f6b5a",
    lines: [
      ["ICE", "block", 1.7],
      ["CREAM", "block", 1.5],
      ["CONES", "draft", 0.8],
    ],
  },
  drinks: {
    w: 0.7,
    h: 0.5,
    paper: "#b5231b",
    ink: "#f2eddc",
    edge: "#f2eddc",
    lines: [
      ["ICE COLD", "draft", 0.8],
      ["DRINKS", "block", 1.8],
    ],
  },
  open: {
    w: 0.5,
    h: 0.72,
    paper: "#efc83a",
    ink: BLACK,
    edge: BLACK,
    lines: [
      ["OPEN", "block", 1.8],
      ["7 DAYS", "draft", 0.9],
      ["COLD BEER", "block", 1],
      ["LOTTO", "draft", 0.9],
    ],
  },
};

/** Pixels along one side of the sheet, and to the metre of a street name board. */
const SIZE = 2048,
  BOARD = 280;
interface Rect {
  u0: number;
  v0: number;
  u1: number;
  v1: number;
  w: number;
  h: number;
}
const at = new Map<string, Rect>(),
  sheet = new OffscreenCanvas(SIZE, SIZE),
  pen = sheet.getContext("2d")!,
  texture = new THREE.CanvasTexture(sheet);
texture.colorSpace = THREE.SRGBColorSpace;
texture.anisotropy = 8;
let px = 2,
  py = 2,
  row = 0;

/** Find room on the sheet for something w by h metres, and draw it there. */
function place(
  name: string,
  w: number,
  h: number,
  scale: number,
  draw: (W: number, H: number) => void,
) {
  const W = Math.round(w * scale),
    H = Math.round(h * scale);
  if (px + W + 4 > SIZE) {
    px = 2;
    py += row + 4;
    row = 0;
  }
  if (py + H > SIZE) throw new Error(`No room for ${name}`);
  pen.save();
  pen.translate(px, py);
  pen.beginPath();
  pen.rect(0, 0, W, H);
  pen.clip();
  draw(W, H);
  pen.restore();
  at.set(name, {
    u0: px / SIZE,
    v0: 1 - (py + H) / SIZE,
    u1: (px + W) / SIZE,
    v1: 1 - py / SIZE,
    w,
    h,
  });
  px += W + 4;
  row = Math.max(row, H);
}

function set(p: Print, W: number, H: number, seed: number) {
  const r = (n: number) => {
      const v = Math.sin(seed * 91.7 + n * 12.9898) * 43758.5;
      return v - Math.floor(v);
    },
    bare = p.paper === "none",
    pad = Math.round(W * (p.pad ?? (p.edge ? 0.09 : 0.06)));
  if (!bare) {
    pen.fillStyle = p.paper;
    pen.fillRect(0, 0, W, H);
  }
  if (p.edge) {
    pen.strokeStyle = p.edge;
    pen.lineWidth = Math.max(2, W * 0.018);
    pen.strokeRect(W * 0.03, W * 0.03, W * 0.94, H - W * 0.06);
  }
  const sum = p.lines.reduce((s, l) => s + l[2], 0),
    top = p.pad ? H * 0.16 : pad,
    room = H - 2 * top,
    gap = room * 0.035,
    unit = (room - gap * (p.lines.length - 1)) / sum;
  let y = top;
  pen.fillStyle = p.ink;
  pen.textBaseline = "alphabetic";
  pen.textAlign = "center";
  for (const [text, face, size, free] of p.lines) {
    const h = unit * size;
    if (!text) pen.fillRect(W * 0.3, y + h / 2 - 1, W * 0.4, Math.max(1.5, h * 0.16));
    else {
      // Capitals stand 0.7 of the type size or so; fill the line's height with them, then stretch or squeeze to the measure.
      pen.font = FACE[face].replace("$", "100px");
      const m = pen.measureText(text),
        cap = pen.measureText("H").actualBoundingBoxAscent,
        k = h / cap,
        wide = m.width * k,
        fit = free
          ? Math.min(1, (W - 2 * pad) / wide)
          : Math.min(face === "serif" ? 1.25 : 1.8, (W - 2 * pad) / wide);
      pen.save();
      pen.translate(W / 2, y + h);
      pen.scale(k * fit, k);
      pen.fillText(text, 0, 0);
      pen.restore();
    }
    y += h + gap;
  }
  // Ink that did not take, and paper that has come away.
  pen.globalCompositeOperation = bare ? "destination-out" : "source-atop";
  pen.fillStyle = bare ? "#000" : p.paper;
  for (let i = 0; i < W * H * 0.012; i++) {
    pen.globalAlpha = 0.25 + 0.5 * r(i + 900);
    pen.fillRect(r(i) * W, r(i + 0.37) * H, 1 + 1.4 * r(i + 0.71), 1);
  }
  pen.globalAlpha = 1;
  if (p.torn) {
    pen.globalCompositeOperation = "destination-out";
    for (let c = 0; c < 4; c++) {
      const luck = r(c + 40),
        big = luck < 0.3 ? 0.24 : luck < 0.6 ? 0.06 : 0;
      if (!big) continue;
      const x = c % 2 ? W : 0,
        q = c % 2 ? -1 : 1,
        Y = c < 2 ? 0 : H,
        d = c < 2 ? 1 : -1;
      pen.beginPath();
      pen.moveTo(x - q * 4, Y - d * 4);
      const n = 7,
        a = W * big * (0.6 + r(c + 50)),
        b = W * big * (0.6 + r(c + 60));
      for (let i = 0; i <= n; i++) {
        const t = i / n,
          j = 1 + 0.3 * (r(c * 9 + i) - 0.5);
        pen.lineTo(
          x + q * a * t * j - (i ? 0 : q * 4),
          Y + d * b * (1 - t) * j - (i === n ? d * 4 : 0),
        );
      }
      pen.closePath();
      pen.fill();
    }
  }
}

/** Draw everything once the type has come. `names` are the street names to have boards for. */
export async function printAll(names: string[], numbers: string[]) {
  await Promise.all([
    ...[
      ["Sign Slab", bevan],
      ["Sign Block", gothic],
    ].map(async ([n, u]) => document.fonts.add(await new FontFace(n, `url(${u})`).load())),
    document.fonts.load(FACE.serif.replace("$", "40px")),
    document.fonts.load(FACE.draft.replace("$", "40px")),
  ]);
  const all: [string, Print][] = [
    ...BILLS.map((b): [string, Print] => [b.name, b]),
    ...Object.entries(PRINTS),
  ].sort((a, b) => b[1].h - a[1].h);
  all.forEach(([name, p], i) => place(name, p.w, p.h, 430, (W, H) => set(p, W, H, i + 1)));
  // The name board seen on Queen Street in 1962 is white with black capitals.
  for (const n of names) {
    pen.font = FACE.block.replace("$", "100px");
    const text = n.toUpperCase(),
      wide = (pen.measureText(text).width / 100) * 0.155 + text.length * 0.012 + 0.12;
    place(`name ${n}`, wide, 0.19, BOARD, (W, H) => {
      pen.fillStyle = "#dedacc";
      pen.fillRect(0, 0, W, H);
      pen.strokeStyle = BLACK;
      pen.lineWidth = 2;
      pen.strokeRect(5, 5, W - 10, H - 10);
      pen.fillStyle = BLACK;
      pen.font = FACE.block.replace("$", `${0.155 * BOARD}px`);
      pen.letterSpacing = `${0.012 * BOARD}px`;
      pen.textAlign = "center";
      pen.textBaseline = "middle";
      pen.fillText(text, W / 2 + 2, H * 0.54);
    });
  }
  for (const n of numbers)
    place(`no ${n}`, 0.16, 0.075, 420, (W, H) => {
      pen.fillStyle = "#7a1712";
      pen.fillRect(0, 0, W, H);
      pen.fillStyle = "#ece6d4";
      pen.font = FACE.block.replace("$", `${H * 0.95}px`);
      pen.textAlign = "center";
      pen.textBaseline = "middle";
      pen.fillText(n, W / 2, H * 0.55);
    });
  place("dial", 0.54, 0.54, 420, (W) => {
    const R = W / 2;
    pen.translate(R, R);
    pen.fillStyle = "#e9e4d2";
    pen.beginPath();
    pen.arc(0, 0, R, 0, 7);
    pen.fill();
    pen.fillStyle = pen.strokeStyle = BLACK;
    pen.textAlign = "center";
    pen.textBaseline = "middle";
    pen.font = FACE.serif.replace("$", `${R * 0.2}px`);
    ["XII", "I", "II", "III", "IIII", "V", "VI", "VII", "VIII", "IX", "X", "XI"].forEach((t, i) => {
      pen.save();
      pen.rotate((i / 12) * Math.PI * 2);
      pen.fillText(t, 0, -R * 0.74);
      pen.restore();
    });
    for (const [a, l, w] of [
      [0.255, 0.5, 0.05],
      [0.71, 0.72, 0.032],
    ]) {
      pen.save();
      pen.rotate(a * Math.PI * 2);
      pen.fillRect(-w * R * 0.5, -l * R, w * R, l * R * 1.12);
      pen.restore();
    }
  });
  // Road signs of the later twentieth century: an octagon to stop at, and a ring with a bar through a P.
  place("stop", 0.6, 0.6, 330, (W) => {
    const oct = (k: number) => {
      pen.beginPath();
      for (let i = 0; i < 8; i++) {
        const t = ((i + 0.5) / 8) * Math.PI * 2;
        pen.lineTo(W / 2 + (Math.cos(t) * W * k) / 1.848, W / 2 + (Math.sin(t) * W * k) / 1.848);
      }
      pen.closePath();
      pen.fill();
    };
    pen.fillStyle = "#e9e7df";
    oct(1);
    pen.fillStyle = "#a81b18";
    oct(0.93);
    pen.fillStyle = "#e9e7df";
    pen.font = FACE.draft.replace("$", `${W * 0.31}px`);
    pen.textAlign = "center";
    pen.textBaseline = "middle";
    pen.fillText("STOP", W / 2, W * 0.54);
  });
  place("nopark", 0.3, 0.3, 420, (W) => {
    pen.fillStyle = "#eceae2";
    pen.fillRect(0, 0, W, W);
    pen.fillStyle = BLACK;
    pen.font = FACE.draft.replace("$", `${W * 0.62}px`);
    pen.textAlign = "center";
    pen.textBaseline = "middle";
    pen.fillText("P", W / 2, W * 0.56);
    pen.strokeStyle = "#b01f18";
    pen.lineWidth = W * 0.085;
    pen.beginPath();
    pen.arc(W / 2, W / 2, W * 0.4, 0, 7);
    pen.stroke();
    pen.beginPath();
    pen.moveTo(W * 0.22, W * 0.22);
    pen.lineTo(W * 0.78, W * 0.78);
    pen.stroke();
  });
  texture.needsUpdate = true;
  // The sheet itself is waste once the graphics card has it.
  texture.onUpdate = () => {
    sheet.width = sheet.height = 1;
  };
}
export const sizeOf = (name: string): [number, number] => {
  const r = at.get(name)!;
  return [r.w, r.h];
};

/** Something printed, standing upright with its middle at the origin and facing z. `round` bends it about a pole of that radius, whose middle lies behind it. */
export const print = (name: string, o: { round?: number; k?: number; age?: number } = {}): Shape =>
  once(`print ${name}${JSON.stringify(o)}`, () => {
    const r = at.get(name);
    if (!r) throw new Error(`Nothing printed called ${name}`);
    return new Shape((s) => {
      s.ink("wood", [1, 1, 1], { age: o.age ?? 0.4 });
      const k = o.k ?? 1,
        w = r.w * k,
        h = r.h * k,
        n = o.round ? 6 : 1,
        id: number[] = [];
      for (let i = 0; i <= n; i++) {
        const t = i / n,
          x = (t - 0.5) * w,
          a = o.round ? x / o.round : 0,
          p: V3 = o.round ? [Math.sin(a) * o.round, 0, (Math.cos(a) - 1) * o.round] : [x, 0, 0],
          N: V3 = [Math.sin(a), 0, Math.cos(a)];
        for (const q of [0, 1])
          id.push(
            s.vert([p[0], (q - 0.5) * h, p[2]], N, r.u0 + (r.u1 - r.u0) * t, q ? r.v1 : r.v0),
          );
      }
      for (let i = 0; i < n; i++)
        s.i.push(id[i * 2], id[i * 2 + 2], id[i * 2 + 3], id[i * 2], id[i * 2 + 3], id[i * 2 + 1]);
    });
  });

/** Paper, tin and stencilled wood: the sheet above, bleached and streaked by the weather. */
export function paperMaterial(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({
    map: texture,
    roughness: 0.75,
    alphaTest: 0.5,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  m.onBeforeCompile = (s) => {
    share(s);
    Object.assign(s.uniforms, U);
    s.vertexShader = swap(
      s.vertexShader,
      [
        "#include <common>",
        "#include <common>\nattribute vec4 aTint, aMore, aFoot; varying vec3 vTint, vMore, vWorld; varying vec2 vFoot;",
      ],
      [
        "#include <begin_vertex>",
        "#include <begin_vertex>\nvTint = aTint.rgb * aTint.rgb; vMore = aMore.yzw; vFoot = aFoot.xy; vWorld = position;",
      ],
    );
    withHouse(s, OWN);
    s.fragmentShader = swap(
      s.fragmentShader,
      [
        "#include <common>",
        `#include <common>\nuniform float uSnow, uWet, uShow; varying vec3 vTint, vMore, vWorld; varying vec2 vFoot;\n${NOISE}`,
      ],
      [
        "#include <color_fragment>",
        /* glsl */ `
	float big = noise3( vWorld * 0.9 ), run = noise3( vWorld * vec3( 34.0, 1.7, 34.0 ) ), spot = noise3( vWorld * 13.0 ), thirst = 0.7, sure = vFoot.y;
	vec3 faded = mix( diffuseColor.rgb, vec3( 0.42, 0.36, 0.26 ), vMore.z * ( 0.14 + 0.30 * spot ) ); diffuseColor.rgb = faded * vTint * ( 1.0 - vMore.z * 0.55 * smoothstep( 0.45, 0.95, run ) ) * mix( 1.0, vMore.x, 0.6 );`,
      ],
      ["#include <normal_fragment_maps>", `${WEATHER}${SHOWN}`],
    );
  };
  m.customProgramCacheKey = () => "furniture-paper";
  return m;
}
