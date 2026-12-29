import { useEffect, useLayoutEffect, useRef, useState } from "react";

interface Shown {
  text: string;
  at: DOMRect;
}
const find = (t: EventTarget | null) =>
  t instanceof Element ? t.closest<HTMLElement>("[data-tip]") : null;

/** Whether it can still be seen: a press can open something over it. */
const seen = (el: HTMLElement) => {
  const r = el.getBoundingClientRect(),
    top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return !!top && (el.contains(top) || top.contains(el));
};

/** One tooltip for the whole page. It shows the data-tip of whatever the mouse or the keyboard is on, and for a moment after a tap, since a finger can not hover. */
export function Tips() {
  const [tip, setTip] = useState<Shown | null>(null),
    box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let on: HTMLElement | null = null,
      open = false,
      timer = 0,
      x = 0,
      y = 0;
    const put = (v: Shown | null) => {
      open = !!v;
      setTip(v);
    };
    const show = (el: HTMLElement | null, wait = 0, stay = 0) => {
      clearTimeout(timer);
      on = el;
      if (!el) return put(null);
      timer = window.setTimeout(() => {
        if (!el.isConnected || !el.dataset.tip || !seen(el)) return put(null);
        put({ text: el.dataset.tip, at: (el.closest(".dial") ?? el).getBoundingClientRect() });
        if (stay) timer = window.setTimeout(() => show(null), stay);
      }, wait);
    };
    // The first one waits a moment; from one button to the next there is no wait. When the record scrolls under a mouse that lies still, the tooltip of the keyboard stays.
    const over = (e: PointerEvent) => {
        const el = find(e.target),
          still = e.clientX === x && e.clientY === y;
        if (e.pointerType !== "touch" && el !== on && !(still && on?.matches(":focus-visible")))
          show(el, open ? 0 : 140);
      },
      move = (e: PointerEvent) => {
        x = e.clientX;
        y = e.clientY;
      };
    // What a button says can change when it is pressed, so read it again. On the dial another state has come to the top.
    const click = (e: MouseEvent) => {
      const el = find(e.target);
      if (!el) return show(null);
      requestAnimationFrame(() =>
        show(
          el.closest("[role=radiogroup]")?.querySelector<HTMLElement>("[aria-checked=true]") ?? el,
          0,
          (e as PointerEvent).pointerType === "touch"
            ? Math.max(1600, 70 * (el.dataset.tip?.length ?? 0))
            : 0,
        ),
      );
    };
    const focus = (e: FocusEvent) => {
        const el = find(e.target);
        if (el?.matches(":focus-visible")) show(el);
      },
      away = () => show(null),
      key = (e: KeyboardEvent) => {
        if (e.key === "Escape") show(null);
      };
    // When the record is scrolled it goes along with the thing that has the keyboard, and away from any other.
    const scroll = () => {
      if (on) show(on.matches(":focus-visible") ? on : null);
    };
    const all = [
      ["pointerover", over],
      ["pointermove", move],
      ["click", click],
      ["focusin", focus],
      ["focusout", away],
      ["keydown", key],
      ["scroll", scroll],
    ] as [string, EventListener][];
    for (const [k, f] of all) document.addEventListener(k, f, k === "scroll");
    document.documentElement.addEventListener("pointerleave", away);
    return () => {
      clearTimeout(timer);
      for (const [k, f] of all) document.removeEventListener(k, f, k === "scroll");
      document.documentElement.removeEventListener("pointerleave", away);
    };
  }, []);
  // Under a thing in the upper half of the window, over one in the lower half, and never past an edge. The dial has them all in one place.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || !tip) return;
    const { at } = tip,
      page = el.parentElement!.getBoundingClientRect(),
      low = at.top + at.height / 2 > innerHeight / 2,
      w = el.offsetWidth;
    el.style.left = `${Math.max(page.left + 8, Math.min(page.right - w - 8, at.left + at.width / 2 - w / 2))}px`;
    el.style.top = `${low ? at.top - el.offsetHeight - 9 : at.bottom + 9}px`;
  }, [tip]);
  return (
    tip && (
      <div ref={box} className="tip" role="tooltip">
        {tip.text}
      </div>
    )
  );
}
