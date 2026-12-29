import { useEffect, useRef, useState } from "react";

import { loadTimeline } from "../data/load";
import type { Moment, Timeline } from "../data/types";
import { get, set, useStore } from "../store";
import { FIRST, LAST } from "../years";

/** Where the divisions of the scale end and the years written under it. */
const TENS = Array.from({ length: Math.ceil((LAST - FIRST) / 10) }, (_, i) =>
    Math.min(10, LAST - FIRST - i * 10),
  ),
  LABELS = [1850, 1875, 1900, 1925, 1950, 1975, 2000, LAST];
const at = (y: number) => `${((y - FIRST) / (LAST - FIRST)) * 100}%`;
const clamp = (y: number) => Math.max(FIRST, Math.min(LAST, Math.round(y)));

/** The slider, drawn as the scale bar of a plan: ten years to a division, with a mark for every survey and event. */
export function TimeBar() {
  const year = useStore((s) => s.year),
    bar = useRef<HTMLDivElement>(null),
    pull = useRef(0),
    [line, setLine] = useState<Timeline>({ plans: [], moments: [], named: [] }),
    [playing, setPlaying] = useState(false),
    [near, setNear] = useState<Moment | null>(null);
  useEffect(() => void loadTimeline().then(setLine), []);
  useEffect(() => {
    if (!playing) return;
    const t = setInterval(() => {
      const y = get().year;
      if (y >= LAST) setPlaying(false);
      else set({ year: y + 1 });
    }, 420);
    return () => clearInterval(t);
  }, [playing]);
  const plans = line.plans.map((p) => p.year),
    nearest = plans.length
      ? plans.reduce((a, b) => (Math.abs(b - year) < Math.abs(a - year) ? b : a))
      : null;
  // The flag is pulled from where the hand takes hold of it; a press anywhere else goes there.
  const pointer = (e: React.PointerEvent) => {
    const r = bar.current!.getBoundingClientRect();
    if (e.type === "pointerdown")
      pull.current = (e.target as Element).matches(".grip b")
        ? e.clientX - r.left - ((year - FIRST) / (LAST - FIRST)) * r.width
        : 0;
    setPlaying(false);
    set({ year: clamp(FIRST + ((e.clientX - pull.current - r.left) / r.width) * (LAST - FIRST)) });
  };
  const key = (e: React.KeyboardEvent) => {
    const step = (
      {
        ArrowLeft: -1,
        ArrowDown: -1,
        ArrowRight: 1,
        ArrowUp: 1,
        PageDown: -10,
        PageUp: 10,
      } as Record<string, number>
    )[e.key];
    if (step) set({ year: clamp(year + step) });
    else if (e.key === "Home") set({ year: FIRST });
    else if (e.key === "End") set({ year: LAST });
    else return;
    e.preventDefault();
    setPlaying(false);
  };
  const jump = (dir: 1 | -1) => {
    const next = plans.filter((p) => (dir > 0 ? p > year : p < year));
    if (next.length) {
      setPlaying(false);
      set({ year: dir > 0 ? next[0] : next[next.length - 1] });
    }
  };
  const now = near ?? line.moments.find((m) => m.year === year) ?? null;
  return (
    <section className="time" aria-label="Year">
      {/* At the end of the bar where the flag with the year is not. */}
      <div className="note" data-end={year < (FIRST + LAST) / 2 || undefined}>
        {now ? (
          <>
            <b>{now.date ?? now.year}</b> {now.title}
          </>
        ) : nearest === null ? null : nearest === year ? (
          line.plans.find((p) => p.year === year)!.label
        ) : (
          `Nearest ${nearest < 2000 ? "insurance plan" : "map"}: ${nearest}, ${Math.abs(nearest - year)} ${Math.abs(nearest - year) === 1 ? "year" : "years"} ${nearest > year ? "later" : "earlier"}`
        )}
      </div>
      <button
        className="step"
        onClick={() => jump(-1)}
        disabled={!plans.some((p) => p < year)}
        aria-label="Previous plan year"
      >
        ‹
      </button>
      {/* Dragging is for the years, not for choosing text. That also stops the browser from giving the bar the keyboard, so it is given here. */}
      <div
        ref={bar}
        className="bar"
        role="slider"
        tabIndex={0}
        aria-label="Year"
        aria-valuemin={FIRST}
        aria-valuemax={LAST}
        aria-valuenow={year}
        onMouseDown={(e) => e.preventDefault()}
        onKeyDown={key}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          e.currentTarget.focus();
          pointer(e);
        }}
        onPointerMove={(e) => {
          if (e.buttons) pointer(e);
        }}
      >
        <div className="scale">
          {TENS.map((n, i) => (
            <i key={i} style={{ flexGrow: n }} />
          ))}
        </div>
        {LABELS.map((y) => (
          <span key={y} className={`decade${y === LAST ? " last" : ""}`} style={{ left: at(y) }}>
            {y}
          </span>
        ))}
        {line.named.map((y) => (
          <span key={y} className="named" style={{ left: at(y) }} />
        ))}
        {line.plans.map((p) => (
          <span key={p.year} className="plan" style={{ left: at(p.year) }} data-tip={p.label} />
        ))}
        {line.moments.map((m, i) => (
          <span
            key={i}
            className="moment"
            style={{ left: at(m.year) }}
            onPointerEnter={() => setNear(m)}
            onPointerLeave={() => setNear(null)}
          />
        ))}
        <span className="grip" style={{ left: at(year) }}>
          <b>{year}</b>
        </span>
      </div>
      <button
        className="step"
        onClick={() => jump(1)}
        disabled={!plans.some((p) => p > year)}
        aria-label="Next plan year"
      >
        ›
      </button>
      <button
        className="play"
        onClick={() => {
          if (year >= LAST) set({ year: FIRST });
          setPlaying(!playing);
        }}
        aria-pressed={playing}
      >
        {playing ? "Stop" : "Play"}
      </button>
    </section>
  );
}
