import { useEffect, useMemo, useState } from "react";

import { visit } from "../address";
import { onGround, type Stood } from "../data/before";
import { addressIn, loadPlace } from "../data/load";
import type { Building, Place, World, XY } from "../data/types";
import type { App } from "../start";
import { set, useStore } from "../store";

const PEOPLE = new Set(["directory", "telephone", "census", "survey"]),
  FEW = 6;

/** What stood on the same ground at other times. Each line is a step to that house in its own year. */
export function Ground({
  app,
  world,
  spot,
  year,
}: {
  app: App;
  world: World;
  spot: Building | XY;
  year: number;
}) {
  const { before, after } = useMemo(
      () => onGround(world, spot, year),
      [world, spot, Array.isArray(spot) ? year : 0],
    ),
    [known, setKnown] = useState<Record<string, Place | null>>({}),
    [all, setAll] = useState(false);
  useEffect(() => {
    let live = true;
    setAll(false);
    void Promise.all(
      [...before, ...after].map(async (s) => [s.place, await loadPlace(s.place, s.block)] as const),
    ).then((v) => live && setKnown(Object.fromEntries(v)));
    return () => {
      live = false;
    };
  }, [before, after]);
  if (!before.length && !after.length) return null;
  const who = (s: Stood) =>
      known[s.place]?.entries
        ?.filter(
          (e) => e.who && !e.made && PEOPLE.has(e.kind) && e.tenure !== "boarder" && e.year < s.to,
        )
        .sort((a, b) => (b.to ?? b.year) - (a.to ?? a.year))[0],
    name = (s: Stood) =>
      known[s.place]?.name ?? addressIn(s.b, s.to - 1) ?? "A building with no number";
  // Those with a name to give come first; sheds and back buildings fill up the count.
  const rank = (s: Stood) => (who(s) ? 0 : /\d/.test(name(s)) ? 1 : 2),
    list = [...before].sort((a, b) => rank(a) - rank(b) || b.to - a.to),
    shown = all ? list : list.slice(0, FEW);
  const row = (s: Stood, y: number) => {
    const e = who(s);
    return (
      <li key={s.place}>
        <button
          onClick={() => {
            const b = visit(world, s.place, y);
            if (b) app.town.hover(b, true);
          }}
          title={`Go to ${y}`}
        >
          {y}
        </button>
        <p>
          <b>{name(s)}</b>
          {e ? (
            <>
              . {e.who}
              {e.work ? `, ${e.work}` : ""},{" "}
              {e.to && e.to !== e.year ? `${e.year} to ${e.to}` : e.year}
            </>
          ) : null}
        </p>
      </li>
    );
  };
  return (
    <section className="ground">
      {before.length > 0 && (
        <>
          <h3>{Array.isArray(spot) ? "What stood on this spot" : "Here before"}</h3>
          <p className="quiet">
            {before.length === 1 ? "One building stood" : `${before.length} buildings stood`} on
            this ground earlier. Choose a year to go and see.
          </p>
          <ul>{shown.map((s) => row(s, s.to - 1))}</ul>
          {list.length > shown.length && (
            <button className="more" onClick={() => setAll(true)}>
              Show all {list.length}
            </button>
          )}
        </>
      )}
      {after.length > 0 && !Array.isArray(spot) && (
        <>
          <h3>Here later</h3>
          <ul>{after.slice(0, 3).map((s) => row(s, s.from))}</ul>
        </>
      )}
    </section>
  );
}

/** A card about a piece of open ground: the houses that are gone from it. */
export function Spot({ app, world }: { app: App; world: World }) {
  const spot = useStore((s) => s.spot),
    year = useStore((s) => s.year);
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (e.key === "Escape") set({ spot: null });
    };
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  }, []);
  useEffect(() => set({ spot: null }), [year]);
  if (!spot) return null;
  return (
    <aside className="thing box spot" role="status">
      <button className="close" onClick={() => set({ spot: null })} aria-label="Close">
        ×
      </button>
      <Ground app={app} world={world} spot={spot} year={year} />
    </aside>
  );
}
