import { useEffect, useState } from "react";

import { loadSources, sourceUrl } from "../data/load";
import type { Source } from "../data/types";
import { set, useStore } from "../store";

const HOW = {
  printed: "From a printed source",
  photo: "From a photograph",
  likely: "Worked out from sources",
  guess: "Typical of the time",
} as const;
/** A short card about something clicked in the street that is not a building. */
export function Thing() {
  const t = useStore((s) => s.thing),
    year = useStore((s) => s.year),
    [sources, setSources] = useState<Record<string, Source>>({});
  useEffect(() => {
    if (t) void loadSources().then(setSources);
  }, [t]);
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (e.key === "Escape") set({ thing: null });
    };
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  }, []);
  useEffect(() => set({ thing: null }), [year]);
  if (!t) return null;
  return (
    <aside className="thing box" role="status">
      <button className="close" onClick={() => set({ thing: null })} aria-label="Close">
        ×
      </button>
      <h2>{t.title}</h2>
      <p>{t.text}</p>
      <p className="cite">
        {t.how ?? HOW[t.basis]}
        {t.cites?.map((c, i) => {
          const s = sources[c.id],
            url = c.url ?? sourceUrl(s, typeof c.page === "number" ? c.page : undefined),
            name = c.title ?? s?.title ?? c.id;
          return (
            <span key={i}>
              {i ? "; " : ": "}
              {url ? (
                <a href={url} target="_blank" rel="noreferrer">
                  {name}
                  {c.page ? `, ${typeof c.page === "number" ? "page " : ""}${c.page}` : ""}
                </a>
              ) : (
                name
              )}
            </span>
          );
        })}
      </p>
    </aside>
  );
}
