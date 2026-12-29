import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import { loadSources, sourceUrl } from "../data/load";
import type { PhotoSpot, Source, World } from "../data/types";
import type { App } from "../start";
import { set, useStore } from "../store";
import { useRoom } from "./room";

export const when = (p: PhotoSpot) => p.when ?? `${p.year}${p.yearTo ? `–${p.yearTo}` : ""}`;
/** The year alone, for the row of buttons under a photograph. */
const short = (p: PhotoSpot) => {
  const [, before] = p.when?.match(/^Before (\d{4})/) ?? [];
  return before
    ? `by ${before}`
    : /^(About|Between)/.test(p.when ?? "")
      ? `c. ${p.year}`
      : (p.when?.match(/\d{4}s?/)?.[0] ?? `${p.year}`);
};

const LICENCE: Record<string, string> = {
  "CC BY-NC 2.0 CA": "https://creativecommons.org/licenses/by-nc/2.0/ca/",
  "CC BY-SA 3.0": "https://creativecommons.org/licenses/by-sa/3.0/",
  "CC BY-SA 4.0": "https://creativecommons.org/licenses/by-sa/4.0/",
  "CC BY 4.0": "https://creativecommons.org/licenses/by/4.0/",
};
/** Metres in front of the lens that are kept free of passers-by. */
const CLEAR = 12;

/** Old photographs, laid over the street from the spot where the camera stood. */
export function Photos({ app, world }: { app: App; world: World }) {
  const id = useStore((s) => s.photo),
    shot = useMemo(() => world.photos.find((p) => p.id === id), [world, id]);
  if (!id) return null;
  return shot ? (
    <Compare key={shot.id} app={app} p={shot} world={world} />
  ) : (
    <List app={app} world={world} />
  );
}

function List({ app, world }: { app: App; world: World }) {
  const list = [...world.photos].sort((a, b) => a.year - b.year),
    box = useRef<HTMLElement>(null);
  useRoom(app, box, true);
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (e.key === "Escape") set({ photo: null });
    };
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  }, []);
  return (
    <section className="photos box" ref={box} aria-label="Photographs">
      <button className="close" onClick={() => set({ photo: null })} aria-label="Close">
        ×
      </button>
      <h2>Photographs</h2>
      {list.length ? (
        <p>Choose one to stand where the photographer stood.</p>
      ) : (
        <p>No photographs have been placed yet.</p>
      )}
      {world.series.length > 0 && <h3>The same place over time</h3>}
      {world.series.map((s) => {
        const stops = s.stops.map((id) => list.find((p) => p.id === id)).filter((p) => !!p);
        return (
          <section key={s.id} className="series">
            <h4>{s.title}</h4>
            <p>{s.text}</p>
            <div>
              {stops.map((p) => (
                <button
                  key={p.id}
                  onClick={() => set({ photo: p.id })}
                  aria-label={`${when(p)}: ${p.title}`}
                >
                  <img src={p.image} alt="" loading="lazy" data-colour={p.colour || undefined} />
                  <b>{short(p)}</b>
                </button>
              ))}
            </div>
          </section>
        );
      })}
      <h3>All of them, oldest first</h3>
      <ul>
        {list.map((p) => (
          <li key={p.id}>
            <button onClick={() => set({ photo: p.id })}>
              <img src={p.image} alt="" loading="lazy" data-colour={p.colour || undefined} />
              <b>{when(p)}</b>
              <span>{p.title}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Compare({ app, p, world }: { app: App; p: PhotoSpot; world: World }) {
  const wipe = useStore((s) => s.wipe),
    plate = useStore((s) => s.plate),
    [size, setSize] = useState<{ w: number; h: number } | null>(null),
    [win, setWin] = useState({ w: innerWidth, h: innerHeight }),
    [src, setSrc] = useState<Source>(),
    [there, setThere] = useState(false),
    card = useRef<HTMLDivElement>(null),
    [foot, setFoot] = useState(120);
  useEffect(() => {
    const f = () => setWin({ w: innerWidth, h: innerHeight });
    window.addEventListener("resize", f);
    return () => window.removeEventListener("resize", f);
  }, []);
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (e.key === "Escape") set({ photo: null });
    };
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  }, []);
  useEffect(() => void loadSources().then((s) => setSrc(s[p.src])), [p.src]);
  useLayoutEffect(() => {
    const c = card.current,
      h = c && win.h - c.offsetTop - 10;
    if (h && Math.abs(h - foot) > 1) setFoot(h);
  });
  const room = win.h - foot - 52,
    fit = size && Math.min((win.w - 24) / size.w, room / size.h),
    w = fit ? size.w * fit : 0,
    h = fit ? size.h * fit : 0,
    top = 14 + (room - h) / 2;
  // The photograph covers part of the window, so widen the view until its share of the picture matches the old lens, and slide the lens to where the old one pointed.
  useEffect(() => {
    if (!h) return;
    const T = Math.tan((p.fov * Math.PI) / 360) / (h / win.h),
      [cx, cy] = p.centre ?? [0.5, 0.5],
      mode = p.z ? "air" : "walk";
    app.engine.lens = [(cx - 0.5) * w, top + cy * h - win.h / 2];
    set({
      year: p.year,
      plate: !p.colour,
      winter: !!p.winter,
      weather: "fair",
      selected: null,
      blank: null,
      mode,
      wipe: p.alone ? 1 : 0.5,
    });
    setThere(false);
    void app.town.viewer
      .go(
        {
          x: p.at[0],
          y: p.at[1],
          z: p.z,
          eye: p.eye,
          bearing: p.bearing,
          pitch: p.pitch,
          fov: (Math.atan(T) * 360) / Math.PI,
          roll: p.roll,
        },
        mode,
        1.8,
      )
      .then(() => setThere(true));
    app.town.viewer.frozen = true;
    app.engine.clear = CLEAR;
    return () => {
      app.town.viewer.frozen = false;
      app.engine.clear = 0;
      app.engine.lens = [0, 0];
      set({ plate: false });
    };
  }, [p, w, h, win.h]);
  const list = world.photos,
    i = list.indexOf(p),
    url = sourceUrl(src),
    same = world.series.find((s) => s.stops.includes(p.id));
  return (
    <section className="compare" aria-label={p.title}>
      <div
        className="frame"
        style={{ width: w, height: h, top, left: (win.w - w) / 2, opacity: there ? 1 : 0 }}
      >
        <img
          src={p.image}
          alt={p.title}
          style={{ clipPath: `inset(0 ${100 - wipe * 100}% 0 0)` }}
          onLoad={(e) =>
            setSize({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })
          }
        />
        {!p.alone && (
          <>
            <input
              type="range"
              min={0}
              max={1}
              step={0.002}
              value={wipe}
              aria-label="Slide between the photograph and the model"
              onChange={(e) => set({ wipe: +e.target.value })}
            />
            <i className="wipe" style={{ left: `${wipe * 100}%` }} />
          </>
        )}
      </div>
      <div className="card box" ref={card}>
        <div>
          <p>
            <b>{when(p)}</b> {p.title}
          </p>
          {p.note && <p className="small">{p.note}</p>}
          {same && (
            <p className="stops">
              {same.title} through the years:{" "}
              {same.stops.map((id) => {
                const q = list.find((v) => v.id === id);
                return (
                  q && (
                    <button
                      key={id}
                      aria-current={q === p || undefined}
                      onClick={() => set({ photo: id })}
                    >
                      {short(q)}
                    </button>
                  )
                );
              })}
            </p>
          )}
          <p className="small">
            {url ? (
              <a href={url} target="_blank" rel="noreferrer">
                {p.credit}
              </a>
            ) : (
              p.credit
            )}
            .{" "}
            {LICENCE[p.rights] ? (
              <a href={LICENCE[p.rights]} target="_blank" rel="noreferrer">
                {p.rights}
              </a>
            ) : (
              p.rights
            )}
          </p>
        </div>
        <div className="row">
          <button onClick={() => set({ photo: list[(i + list.length - 1) % list.length].id })}>
            Previous
          </button>
          <button onClick={() => set({ photo: list[(i + 1) % list.length].id })}>Next</button>
          {!p.colour && (
            <button aria-pressed={!plate} onClick={() => set({ plate: !plate })}>
              In colour
            </button>
          )}
          <button className="main" onClick={() => set({ photo: null })}>
            {p.z ? "Look around" : "Step into the street"}
          </button>
        </div>
      </div>
    </section>
  );
}
