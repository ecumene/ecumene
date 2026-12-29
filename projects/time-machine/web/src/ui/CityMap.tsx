import { useEffect, useRef, useState } from "react";

import type { City } from "../data/today";
import type { XY } from "../data/types";
import type { App } from "../start";
import { useStore } from "../store";

/** How many metres the small map shows from side to side, and the large one; how much is drawn round it on each side, as a part of that, so that it can slide along. */
const SEEN = 170,
  WIDE = 1300,
  SPARE = 0.5;
const PAPER = "#f6efd8",
  GROUND = "#ece3c0",
  INK = "#1e1a13",
  PALE = "#57503f",
  DONE = "#edc84d";

/** Draw a square of today's map with its middle at a point: roads with their names, and houses. Those the site has looked up are yellow. */
function draw(
  el: HTMLCanvasElement,
  city: City,
  [x, y]: XY,
  span: number,
  px: number,
  large: boolean,
) {
  const size = Math.round(px * Math.min(2, devicePixelRatio)),
    c = el.getContext("2d")!,
    k = size / span,
    half = span / 2,
    u = (a: number) => (a - x + half) * k,
    v = (b: number) => (y + half - b) * k,
    unit = size / px;
  el.width = el.height = size;
  c.fillStyle = GROUND;
  c.fillRect(0, 0, size, size);
  c.lineJoin = c.lineCap = "round";
  const near: number[] = [];
  for (let r = 0; r < city.name.length; r++) {
    let l = Infinity,
      h = -Infinity,
      d = Infinity,
      t = -Infinity;
    for (let i = city.start[r]; i < city.start[r + 1]; i++) {
      l = Math.min(l, city.rx[i]);
      h = Math.max(h, city.rx[i]);
      d = Math.min(d, city.ry[i]);
      t = Math.max(t, city.ry[i]);
    }
    if (h > x - half - 12 && l < x + half + 12 && t > y - half - 12 && d < y + half + 12)
      near.push(r);
  }
  // First all kerbs and then all roads, so that no line crosses where two roads meet.
  for (const [more, colour] of [
    [(large ? 1.6 : 2.4) * unit, PALE],
    [0, PAPER],
  ] as const) {
    c.strokeStyle = colour;
    for (const r of near) {
      c.lineWidth = Math.max(unit * 1.5, 2 * city.half[r] * k) + more;
      c.beginPath();
      for (let i = city.start[r]; i < city.start[r + 1]; i++)
        c.lineTo(u(city.rx[i]), v(city.ry[i]));
      c.stroke();
    }
  }
  c.lineWidth = (large ? 0.7 : 1.1) * unit;
  c.strokeStyle = INK;
  for (const { from, to, box } of city.cells)
    if (box[3] > x - half && box[0] < x + half && box[4] > y - half && box[1] < y + half)
      for (let i = from; i < to; i++) {
        if (Math.abs(city.x[i] - x) > half + 40 || Math.abs(city.y[i] - y) > half + 40) continue;
        c.beginPath();
        for (const [a, b] of city.corners(i)) c.lineTo(u(a), v(b));
        c.closePath();
        c.fillStyle = city.hidden[i] ? DONE : city.shed(i) ? "#aaa596" : PAPER;
        c.fill();
        c.stroke();
      }
  if (!large) return;
  c.fillStyle = INK;
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.font = `600 ${11.5 * unit}px "Josefin Sans Variable"`;
  c.strokeStyle = PAPER;
  c.lineWidth = 3 * unit;
  const said: [string, number, number][] = [];
  for (const r of near.sort((a, b) => city.half[b] - city.half[a])) {
    if (city.name[r] === 65535) continue;
    const name = city.info.names[city.name[r]],
      w = c.measureText(name).width;
    let best = -1,
      long = w * 0.8;
    for (let i = city.start[r]; i + 1 < city.start[r + 1]; i++) {
      const L = Math.hypot(city.rx[i + 1] - city.rx[i], city.ry[i + 1] - city.ry[i]) * k,
        a = u((city.rx[i] + city.rx[i + 1]) / 2),
        b = v((city.ry[i] + city.ry[i + 1]) / 2);
      if (L > long && a > w / 2 && a < size - w / 2 && b > 8 && b < size - 8) {
        long = L;
        best = i;
      }
    }
    if (best < 0) continue;
    const a = u((city.rx[best] + city.rx[best + 1]) / 2),
      b = v((city.ry[best] + city.ry[best + 1]) / 2);
    if (said.some(([n, p, q]) => Math.hypot(p - a, q - b) < (n === name ? 260 : 26) * unit))
      continue;
    said.push([name, a, b]);
    let turn = Math.atan2(-(city.ry[best + 1] - city.ry[best]), city.rx[best + 1] - city.rx[best]);
    if (Math.abs(turn) > Math.PI / 2) turn += Math.PI;
    c.save();
    c.translate(a, b);
    c.rotate(turn);
    c.strokeText(name, 0, 1);
    c.fillText(name, 0, 1);
    c.restore();
  }
}

/** The small map where there is no plan: today's roads and houses, with an arrow where you stand. Click to go there. */
export function CityMap({ app, city }: { app: App; city: City }) {
  const here = useStore((s) => s.here),
    blank = useStore((s) => s.blank),
    [big, setBig] = useState(false),
    sheet = useRef<HTMLCanvasElement>(null),
    box = useRef<HTMLButtonElement>(null),
    span = big ? WIDE : SEEN,
    step = span * SPARE * 0.7;
  // The large map stays where it was opened, and only the arrow moves on it.
  const [mid, setMid] = useState<XY>([here.x, here.y]),
    [held, setHeld] = useState<XY | null>(null),
    at: XY = held ?? [here.x, here.y];
  useEffect(() => {
    if (Math.abs(at[0] - mid[0]) > step || Math.abs(at[1] - mid[1]) > step) setMid(at);
  }, [at[0], at[1], step]);
  // The width is nothing while the map is hidden, as on a tablet held upright with a card open, so it is drawn again whenever that changes.
  const [wide, setWide] = useState(0);
  useEffect(() => {
    const o = new ResizeObserver(([e]) => setWide(Math.round(e.contentRect.width)));
    o.observe(sheet.current!);
    return () => o.disconnect();
  }, []);
  useEffect(() => {
    const el = sheet.current;
    if (el && wide) draw(el, city, mid, span * (1 + 2 * SPARE), wide, big);
  }, [city, mid, span, big, wide]);
  const spot = ([x, y]: XY) => [50 + ((x - at[0]) / span) * 100, 50 - ((y - at[1]) / span) * 100],
    [left, top] = spot(mid),
    eye = spot(here.eye ?? [here.x, here.y]).map((q) => Math.max(5, Math.min(95, q))),
    house =
      blank && blank.house >= 0
        ? Array.from({ length: city.span(blank.house)[1] - blank.house }, (_, i) =>
            city.corners(blank.house + i),
          )
        : [],
    turn = () => {
      setHeld(big ? null : [here.x, here.y]);
      setMid([here.x, here.y]);
      setBig(!big);
    };
  const click = (ev: React.MouseEvent) => {
    if (!ev.detail) return turn();
    const q = box.current!.getBoundingClientRect();
    app.town.goTo(
      at[0] + ((ev.clientX - q.left) / q.width - 0.5) * span,
      at[1] - ((ev.clientY - q.top) / q.height - 0.5) * span,
    );
  };
  return (
    <figure
      className="map"
      data-big={big || undefined}
      style={{ "--aspect": 1 } as React.CSSProperties}
    >
      <button
        ref={box}
        className="sheet"
        onClick={click}
        aria-label="Today’s map. Click to go to a place on it."
      >
        <canvas
          ref={sheet}
          style={{ width: `${(1 + 2 * SPARE) * 100}%`, left: `${left}%`, top: `${top}%` }}
        />
        {house.length > 0 && (
          <svg className="lot" viewBox="0 0 100 100" preserveAspectRatio="none">
            {house.map((poly, i) => (
              <path
                key={i}
                d={`M${poly
                  .map((p) =>
                    spot(p)
                      .map((q) => q.toFixed(2))
                      .join(" "),
                  )
                  .join("L")}Z`}
              />
            ))}
          </svg>
        )}
        {blank && blank.house < 0 && (
          <i
            className="pin"
            style={{
              left: `${spot([blank.x, blank.y])[0]}%`,
              top: `${spot([blank.x, blank.y])[1]}%`,
            }}
          />
        )}
        <svg
          className="you"
          viewBox="-10 -10 20 20"
          style={{ left: `${eye[0]}%`, top: `${eye[1]}%`, rotate: `${here.bearing}deg` }}
        >
          <path d="M0-8 6 7 0 3.6-6 7z" />
        </svg>
      </button>
      <figcaption>
        <span>Today’s map</span>
        <button onClick={turn}>{big ? "Smaller" : "Larger"}</button>
      </figcaption>
    </figure>
  );
}
