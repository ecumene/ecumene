import { useEffect, useRef } from "react";

import { KINDS, type Weather } from "../engine/weather";
import { set, useStore } from "../store";
import { Icon } from "./Icon";

/** Round the dial from the top: the sun's day over the upper half, grey weather below. One click from the sun is evening. */
const ROUND: Weather[] = ["fair", "evening", "overcast", "rain", "fog", "morning"],
  STEP = 360 / ROUND.length;

/** The weather, on a disc that turns until the one chosen is at the top, with winter in the middle. Clicking the top goes on to the next. */
export function Dial() {
  const weather = useStore((s) => s.weather),
    winter = useStore((s) => s.winter),
    plate = useRef<HTMLDivElement>(null),
    at = ROUND.indexOf(weather),
    turn = useRef(at);
  // Count turns instead of starting over at the sun, so that the disc never spins all the way back; and go the short way round.
  const gap = (((at - turn.current) % 6) + 6) % 6;
  turn.current += gap > 3 ? gap - 6 : gap;
  const by = (n: number) => set({ weather: ROUND[(at + n + 6) % 6] }),
    next = KINDS[ROUND[(at + 1) % 6]].label;
  useEffect(() => {
    const p = plate.current;
    if (p?.contains(document.activeElement))
      p.querySelector<HTMLElement>("[aria-checked=true]")?.focus({ preventScroll: true });
  }, [weather]);
  // Someone who comes here with the Tab key goes on with the arrows. After a click of the mouse they are for walking again.
  const key = (e: React.KeyboardEvent) => {
    const n = (
      { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 } as Record<string, number>
    )[e.key];
    if (n) {
      by(n);
      e.preventDefault();
    }
  };
  return (
    <div className="dial" role="group" aria-label="Weather and season">
      <div
        className="plate"
        ref={plate}
        role="radiogroup"
        aria-label="Weather"
        onKeyDown={key}
        style={{ rotate: `${-turn.current * STEP}deg` }}
      >
        {ROUND.map((k, i) => (
          <button
            key={k}
            role="radio"
            aria-checked={i === at}
            tabIndex={i === at ? 0 : -1}
            aria-label={KINDS[k].label}
            data-tip={i === at ? `${KINDS[k].label}. Next: ${next.toLowerCase()}` : KINDS[k].label}
            style={{ rotate: `${i * STEP}deg` }}
            onClick={(e) => {
              if (e.detail) e.currentTarget.blur();
              if (i === at) by(1);
              else set({ weather: k });
            }}
          >
            <span style={{ rotate: `${(turn.current - i) * STEP}deg` }}>
              <Icon name={k} />
            </span>
          </button>
        ))}
        <svg className="spokes" viewBox="-50 -50 100 100" aria-hidden="true">
          <path d="M-25-43.300 25 43.300M25-43.300-25 43.300M-50 0H50" />
        </svg>
      </div>
      <i className="mark" />
      <button
        className="hub"
        aria-pressed={winter}
        aria-label="Winter"
        data-tip={winter ? "Back to summer" : "Winter"}
        onClick={() => set({ winter: !winter })}
      >
        <Icon name="snow" />
      </button>
    </div>
  );
}
