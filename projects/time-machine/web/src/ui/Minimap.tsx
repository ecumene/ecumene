import { useEffect, useRef, useState } from "react";

import { loadTimeline } from "../data/load";
import type { PlanSheet } from "../data/types";
import type { App } from "../start";
import { useStore } from "../store";
import { CityMap } from "./CityMap";

/** The plan where the visitor is, or today's map where there is none. */
export function Minimap({ app }: { app: App }) {
  const out = useStore((s) => app.town.wild(s.here.x, s.here.y)),
    city = app.town.today.city;
  return out && city ? <CityMap app={app} city={city} /> : <Plan app={app} />;
}

/** The plan itself, with an arrow where you stand and the chosen house filled in. Click to go there. Going round a house, the house stays in the middle and the arrow goes round it. */
function Plan({ app }: { app: App }) {
  const year = useStore((s) => s.year),
    here = useStore((s) => s.here),
    selected = useStore((s) => s.selected),
    [plans, setPlans] = useState<PlanSheet[]>([]),
    [big, setBig] = useState(false),
    box = useRef<HTMLButtonElement>(null);
  useEffect(() => void loadTimeline().then((t) => setPlans(t.plans)), []);
  if (!plans.length) return null;
  const p = plans.reduce((a, b) => (Math.abs(b.year - year) < Math.abs(a.year - year) ? b : a)),
    [a, b, c, d, e, f] = p.m,
    zoom = SEEN * Math.hypot(a, b);
  const u = a * here.x + b * here.y + c,
    v = d * here.x + e * here.y + f,
    r = (here.bearing * Math.PI) / 180,
    du = a * Math.sin(r) + b * Math.cos(r),
    dv = (d * Math.sin(r) + e * Math.cos(r)) * p.aspect,
    angle = (Math.atan2(du, -dv) * 180) / Math.PI;
  const spot = (x: number, y: number) => {
    const s = a * x + b * y + c,
      t = d * x + e * y + f;
    return big
      ? [s * 100, t * 100]
      : [50 + ((s - u) / zoom) * 100, 50 + (((t - v) * p.aspect) / zoom) * 100];
  };
  const lots = selected ? app.town.lots(year) : [],
    [ax, ay] = here.eye
      ? spot(...here.eye).map((q) => Math.max(5, Math.min(95, q)))
      : spot(here.x, here.y);
  const click = (ev: React.MouseEvent) => {
    // The keyboard can not point at a place, so it opens the whole plan.
    if (!ev.detail) return setBig(!big);
    const q = box.current!.getBoundingClientRect(),
      s = (ev.clientX - q.left) / q.width,
      t = (ev.clientY - q.top) / q.height,
      [su, sv] = big ? [s, t] : [u + (s - 0.5) * zoom, v + ((t - 0.5) * zoom) / p.aspect],
      k = a * e - b * d;
    app.town.goTo((e * (su - c) - b * (sv - f)) / k, (a * (sv - f) - d * (su - c)) / k);
  };
  return (
    <figure
      className="map"
      data-big={big || undefined}
      style={{ "--aspect": p.aspect } as React.CSSProperties}
    >
      <button
        ref={box}
        className="sheet"
        onClick={click}
        aria-label={`${p.label}. Click to go to a place on it.`}
      >
        <img
          src={p.image}
          alt=""
          draggable={false}
          style={
            big
              ? undefined
              : {
                  width: `${100 / zoom}%`,
                  left: `${50 - (u / zoom) * 100}%`,
                  top: `${50 - ((v * p.aspect) / zoom) * 100}%`,
                }
          }
        />
        {lots.length > 0 && (
          <svg className="lot" viewBox="0 0 100 100" preserveAspectRatio="none">
            {lots.map((poly, i) => (
              <path
                key={i}
                d={`M${poly
                  .map(([x, y]) =>
                    spot(x, y)
                      .map((q) => q.toFixed(2))
                      .join(" "),
                  )
                  .join("L")}Z`}
              />
            ))}
          </svg>
        )}
        <svg
          className="you"
          viewBox="-10 -10 20 20"
          style={{ left: `${ax}%`, top: `${ay}%`, rotate: `${angle}deg` }}
        >
          <path d="M0-8 6 7 0 3.6-6 7z" />
        </svg>
      </button>
      <figcaption>
        <span>{p.drawn ? `Our map, ${p.year}` : `Plan of ${p.year}`}</span>
        <button onClick={() => setBig(!big)}>{big ? "Smaller" : "Whole plan"}</button>
      </figcaption>
    </figure>
  );
}
/** How many metres the small map shows from side to side. */
const SEEN = 107;
