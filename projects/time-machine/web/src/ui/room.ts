import { useLayoutEffect, type RefObject } from "react";

import { OPEN } from "../engine/engine";
import type { App } from "../start";

/** Tell the camera which part of the window a panel leaves free, so that the chosen house stands in the middle of that. */
export function useRoom(app: App, box: RefObject<HTMLElement | null>, on: boolean) {
  useLayoutEffect(() => {
    const el = box.current;
    if (!on || !el) return;
    // Sizes as laid out: the panel may still be sliding in. On an upright phone it lies along the bottom; elsewhere it is at the right, with the switches above the picture and the years below it.
    const fit = () => {
      const page = document.querySelector<HTMLElement>(".app")!,
        x = page.offsetLeft,
        y = page.offsetTop,
        low = document.querySelector<HTMLElement>(".time")?.offsetTop,
        side = el.offsetLeft > innerWidth * 0.2;
      app.engine.cover = side
        ? {
            top: y + 62,
            right: innerWidth - x - el.offsetLeft,
            bottom: low ? innerHeight - y - low : 0,
            left: x,
          }
        : { top: y + 60, right: 0, bottom: innerHeight - y - el.offsetTop, left: 0 };
    };
    const seen = new ResizeObserver(fit);
    seen.observe(el);
    window.addEventListener("resize", fit);
    fit();
    return () => {
      seen.disconnect();
      window.removeEventListener("resize", fit);
      app.engine.cover = OPEN;
    };
  }, [app, box, on]);
}
