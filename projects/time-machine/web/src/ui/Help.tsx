import { useEffect, useRef } from "react";

const SEEN = "tm-help-seen";
/** True until the visitor has read how to move, and closed it. */
export const unread = () => {
  try {
    return !localStorage.getItem(SEEN);
  } catch {
    return true;
  }
};

/** How to move. It opens by itself once, and from then on by its button. */
export function Help({ first, close }: { first: boolean; close: () => void }) {
  const box = useRef<HTMLDivElement>(null),
    touch = matchMedia("(pointer: coarse)").matches,
    done = () => {
      try {
        localStorage.setItem(SEEN, "1");
      } catch {
        /* private window */
      }
      close();
    };
  // It hears the keys first, so that Esc closes this and not the house behind it. It takes none while it is hidden, or while someone types a name.
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (
        !/^(Key[WASD]|Arrow|Escape)/.test(e.code) ||
        !box.current?.offsetParent ||
        (e.target as HTMLElement).closest?.("input")
      )
        return;
      done();
      if (e.code === "Escape") e.stopPropagation();
    };
    window.addEventListener("keydown", f, true);
    return () => window.removeEventListener("keydown", f, true);
  });
  return (
    <div className="help box" ref={box} role="note" data-first={first || undefined}>
      {touch ? (
        <>
          <p>
            <b>Drag</b> to look. <b>Hold the lower left</b> of the screen to walk.
          </p>
          <p>
            <b>Tap a house</b> to hover round it and see who was there. Drag turns it, and two
            fingers bring it nearer.
          </p>
          <p>
            <b>Tap open ground</b> to see what stood there.
          </p>
        </>
      ) : (
        <>
          <p>
            <b>Drag</b> to look around. <b>W A S D</b> or the arrow keys to walk, <b>Shift</b> to
            hurry.
          </p>
          <p>
            <b>Click a house</b> to hover round it and see who was there. Drag turns it, the wheel
            brings it nearer, and <b>Esc</b> takes you back.
          </p>
          <p>
            <b>Click the ground</b> to walk there and see what is gone from it.
          </p>
        </>
      )}
      <button onClick={done}>Start walking</button>{" "}
      <a href="credits.html" target="_blank" rel="noreferrer">
        Sources and credits
      </a>
    </div>
  );
}
