import { Fragment, useEffect, useMemo, useRef, useState } from "react";

import { certainty, plansOf, TODAY, type Certainty } from "../data/known";
import { loadPlace, loadShops, loadSources, sourceUrl } from "../data/load";
import { addressOf, nameIn } from "../data/name";
import type { Shops } from "../data/shops";
import type { Building, Change, Place, World } from "../data/types";
import { holds } from "../data/words";
import type { App } from "../start";
import { set, useStore } from "../store";
import { END, LAST } from "../years";
import { Ground } from "./Ground";
import { when } from "./Photos";
import { Cites, Here, Made, Whole, type Sources } from "./Record";
import { useRoom } from "./room";

const WALLS: Record<string, string> = {
  wood: "Wood",
  shed: "Wood, built as a shed",
  brick: "Brick",
  stone: "Stone",
  concrete: "Concrete",
  brickveneer: "Wood faced with brick",
  brickfront: "Wood with a brick front",
  bricknogged: "Timber frame filled with brick",
  ironclad: "Wood clad in iron",
  stucco: "Stucco",
};
const COVER: Record<string, string> = {
  shingle: "shingled roof",
  board: "board roof",
  slate: "slate roof",
  tar: "tar and gravel roof",
  felt: "felt roof",
  metal: "metal roof",
  asphalt: "asphalt shingle roof",
};
const HALF = (n: number) => `${Math.floor(n) || ""}${n % 1 ? "½" : ""}`;

/** Everything known about one property: what it was called in the year on the slider and where it is, how sure that is, who was there, and then the whole record with a link to each source. */
export function PlacePanel({ app, world }: { app: App; world: World }) {
  const id = useStore((s) => s.selected),
    year = useStore((s) => s.year),
    [place, setPlace] = useState<Place | null | undefined>(),
    [sources, setSources] = useState<Sources>({}),
    [shops, setShops] = useState<Shops>(),
    box = useRef<HTMLElement>(null),
    page = useRef<HTMLDivElement>(null);
  const picked = useMemo(() => world.buildings.find((b) => b.id === id), [world, id]);
  // The slider can replace the building on this spot, so describe whichever stands here now.
  const b = useMemo(
      () =>
        picked &&
        (world.buildings.find(
          (v) => v.place === picked.place && !v.id.includes("+") && year >= v.from && year < v.to,
        ) ??
          world.buildings.find((v) => v.place === picked.place && year >= v.from && year < v.to) ??
          picked),
      [world, picked, year],
    ),
    standing = !!b && year >= b.from && year < b.to;
  useEffect(() => {
    void loadSources().then(setSources);
    void loadShops().then(setShops);
  }, []);
  useEffect(() => {
    if (!picked) return;
    let live = true;
    setPlace(undefined);
    void loadPlace(picked.place, picked.block).then((p) => live && setPlace(p));
    return () => {
      live = false;
    };
  }, [picked?.place, picked?.block]);
  // The part that scrolls gets the focus, so that the page keys work; the arrows turn the house.
  useEffect(() => {
    page.current?.focus({ preventScroll: true });
    page.current?.scrollTo(0, 0);
  }, [picked?.place]);
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !(e.target as HTMLElement).closest("input")) app.town.leave();
    };
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  }, [app]);
  useRoom(app, box, !!b);
  const forms = useMemo(
    () =>
      picked
        ? world.buildings
            .filter((v) => v.place === picked.place && !v.id.includes("+"))
            .sort((u, v) => u.from - v.from)
        : [],
    [world, picked],
  );
  if (!b) return null;
  // The name can come from the history, so wait for that instead of showing one name and then another.
  const ready = place !== undefined && !!shops,
    name = ready ? nameIn(b, year, shops, place) : null,
    address = addressOf(world, b, year, place),
    entries = place?.entries ?? [];
  return (
    <aside
      className="panel"
      ref={box}
      aria-label={`${name?.name ?? "Building"}${name?.made ? ` (redacted name${(name.who?.length ?? 0) > 1 ? "s" : ""})` : ""}, ${address}`}
    >
      <div className="scroll" ref={page} tabIndex={-1}>
        <button
          className="close"
          onClick={() => app.town.leave()}
          aria-label="Close"
          data-tip="Close"
        >
          ×
        </button>
        <header>
          <h2>{name?.name ?? "…"}</h2>
          {name?.made && <Made many={(name.who?.length ?? 0) > 1} />}
          {name?.trade && (
            <p className="trade">{name.trade[0].toUpperCase() + name.trade.slice(1)}</p>
          )}
          <p className="where">{address}</p>
          {year >= TODAY && standing && <Numbers app={app} b={b} address={address} />}
        </header>
        {!standing ? (
          <Gone all={forms.length ? forms : [b]} year={year} />
        ) : (
          name && <Sure c={certainty(b, year, place, name)} year={year} />
        )}
        {!ready ? (
          <p className="quiet">Opening the directories…</p>
        ) : b.standin ? (
          <p className="quiet">
            A guess. The plans of this side of the town from before the fire of 8 July 1892 have not
            been traced, so a plain older house stands on each plot of 1914. Everything on this
            ground burnt in that fire.
          </p>
        ) : place && entries.length ? (
          <Here b={b} place={place} year={year} sources={sources} />
        ) : b.around && !place?.summary ? (
          <p className="quiet">
            This building is just outside the area searched so far. The plan gives its outline,
            height and walls; no one has looked up who lived or worked here.
          </p>
        ) : null}
        {!b.standin && place?.summary && (
          <section>
            <p className="summary">{place.summary}</p>
            {!!place.summarySrc?.length && (
              <details className="words">
                <summary>Sources</summary>
                <p className="cite">
                  <Cites cites={place.summarySrc} sources={sources} />
                </p>
              </details>
            )}
          </section>
        )}
        <Shown world={world} place={b.place} />
        {!b.standin && (
          <About
            b={b}
            all={forms.filter((v) => !v.standin)}
            year={year}
            standing={standing}
            sources={sources}
          />
        )}
        <Ground app={app} world={world} spot={b} year={year} />
        {place && !b.standin && <Whole place={place} year={year} sources={sources} />}
      </div>
    </aside>
  );
}

/** The numbers that today's map has at this house, when the records have others or none: whoever looked for one of them sees that this is it. */
function Numbers({ app, b, address }: { app: App; b: Building; address: string }) {
  const [city, setCity] = useState(app.town.today.city);
  useEffect(() => {
    if (!city) void app.town.today.open().then(setCity, () => {});
  }, [app, city]);
  const said = useMemo(() => {
    const roads = new Map<string, string[]>();
    for (const n of city ? app.town.numbers(b) : [])
      if (!holds(address, n)) {
        const i = n.indexOf(" "),
          road = n.slice(i + 1);
        roads.set(road, [...(roads.get(road) ?? []), n.slice(0, i)]);
      }
    return [...roads]
      .map(
        ([road, all]) =>
          `${all.length > 3 ? `${all[0]} to ${all.at(-1)}` : all.length > 1 ? `${all.slice(0, -1).join(", ")} and ${all.at(-1)}` : all[0]} ${road}`,
      )
      .join("; ");
  }, [app, b, address, city]);
  return said ? <p className="also">On today’s map: {said}</p> : null;
}

export const SHARES =
  "A quarter of the score is for the building and three quarters are for the names";
/** How sure we are who is in the building: the score, how the plans know the building, and what the names rest on. */
function Sure({ c: { score, word, house, who }, year }: { c: Certainty; year: number }) {
  return (
    <section className="sure">
      {/* A button, so that a finger and the keyboard get the explanation too. */}
      <button className="score" data-tip={SHARES} aria-description={SHARES}>
        <b>{score}</b>
        <small>of 100</small>
      </button>
      <div>
        <h3>{word}</h3>
        <p>How sure we are who {year >= LAST - 1 ? "is here today" : `was here in ${year}`}</p>
        <div
          className="meter"
          role="meter"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={score}
          aria-label="Certainty"
        >
          <i style={{ width: `${score}%` }} />
        </div>
      </div>
      <p className="ev">
        <i className="chip" data-k={house.colour} />
        {house.text}
      </p>
      <p className="ev">
        <i className="chip" data-k={who.colour} />
        {who.text}
      </p>
    </section>
  );
}

/** Nothing stands here in this year: say when something did, with the way there. `all` are the forms of the building and of those before it, oldest first. */
function Gone({ all, year }: { all: Building[]; year: number }) {
  const i = all.findLastIndex((v) => v.to <= year),
    was = all[i],
    next = all[i + 1],
    go = !was || (next && next.from - year <= year - was.to + 1) ? next.from : was.to - 1;
  // From one form to the next it was the same building, unless there was a time with nothing between them.
  const since = (k: number): number =>
      k > 0 && all[k - 1].to >= all[k].from ? since(k - 1) : all[k].from,
    until = (k: number): number =>
      all[k + 1] && all[k].to >= all[k + 1].from ? until(k + 1) : all[k].to - 1;
  return (
    <section className="sure gone">
      <p>
        {was && next ? (
          <>
            <b>Nothing stood here in {year}.</b>{" "}
            {was.standin
              ? "What was here burnt in the fire of 1892."
              : `The building before stood until ${was.to - 1}.`}{" "}
            The next one is from {next.fromBasis === "printed" ? "" : "about "}
            {next.from}.
          </>
        ) : (
          <>
            <b>Not standing in {year}.</b> It stood from {was ? since(i) : next.from} to{" "}
            {was ? was.to - 1 : until(i + 1)}.
          </>
        )}
      </p>
      <button onClick={() => set({ year: go })}>Go to {go}</button>
    </section>
  );
}

/** Photographs this house can be seen in, each a step to the spot where it was taken. */
function Shown({ world, place }: { world: World; place: string }) {
  const list = world.photos.filter((p) => p.places?.includes(place));
  return list.length ? (
    <section>
      <h3>{list.length === 1 ? "A photograph" : "Photographs"}</h3>
      <div className="shown">
        {list.map((p) => (
          <button key={p.id} onClick={() => set({ photo: p.id })} data-tip={p.title}>
            <img src={p.image} alt="" loading="lazy" data-colour={p.colour || undefined} />
            <b>{when(p)}</b>
            <span>Compare with the model</span>
          </button>
        ))}
      </div>
    </section>
  ) : null;
}

const main = (b: Building) => b.parts.find((p) => p.kind === "main") ?? b.parts[0];
const tall = (b: Building) => {
  const n = main(b).storeys;
  return `${HALF(n)} ${n === 1 ? "storey" : "storeys"}`;
};
/** Plans by year, as they are spoken of in a sentence. */
const PLAN: Record<number, string> = {
  1846: "map of the fire of 1846",
  1856: "town plan of 1856",
  1907: "1893 plan as corrected up to about 1911",
  1984: "photographs of 1984",
  2000: "survey of today’s buildings",
  2026: "map of today",
  [END - 1]: "map of today",
};
const plan = (y: number) => PLAN[y] ?? `plan of ${y}`;
const WHAT: Record<Change, (b: Building, was: Building) => string> = {
  raised: (b, was) => `raised from ${HALF(main(was).storeys)} to ${tall(b)}`,
  lowered: (b, was) => `cut down from ${HALF(main(was).storeys)} to ${tall(b)}`,
  walls: (b, was) =>
    `walls changed from ${(WALLS[main(was).walls] ?? main(was).walls).toLowerCase()} to ${(WALLS[main(b).walls] ?? main(b).walls).toLowerCase()}`,
  roof: (b, was) =>
    `new roof, ${COVER[main(b).cover]} where there had been a ${COVER[main(was).cover]}`,
  shop: () => "shop on the ground floor",
  noshop: () => "shop on the ground floor gone",
};

/** What the plans say about the building itself: how it was made, how long it stood and what was altered. */
function About({
  b,
  all,
  year,
  standing,
  sources,
}: {
  b: Building;
  all: Building[];
  year: number;
  standing: boolean;
  sources: Sources;
}) {
  const p = main(b),
    on = plansOf(b),
    old = on.filter((y) => y !== TODAY),
    near = old.reduce((a, y) => (Math.abs(y - year) < Math.abs(a - year) ? y : a), old[0] ?? 2000),
    src = sources[`plan-${near}`],
    [sheet, page] = b.sheets?.[near] ?? [0, src?.page];
  // A part built on, standing here before the house itself, is not in the list: then it is only about that.
  let i = all.indexOf(b);
  while (all[i]?.change && i) i--;
  const line = [all[i] ?? b];
  while (i >= 0 && line.at(-1)!.next && all[i + line.length]?.change)
    line.push(all[i + line.length]);
  const first = line[0],
    last = line.at(-1)!,
    cite = (c?: Building["fromSrc"]) =>
      c?.map((s, k) => (
        <Fragment key={k}>
          {k ? "; " : ""}
          <a href={sourceUrl(sources[s.id], s.page)} target="_blank" rel="noreferrer">
            {sources[s.id]?.title ?? s.id}
          </a>
        </Fragment>
      ));
  const up = first.fromSrc ? (
    <>
      Built {first.fromBasis === "printed" ? "in" : "about"} {first.from} ({cite(first.fromSrc)}).
    </>
  ) : !plansOf(first).length ? (
    `Built about ${first.from}; the year is a guess.`
  ) : first.born[0] ? (
    `Built between the ${plan(first.born[0])} and the ${plan(first.born[1])}.`
  ) : (
    `Already on the ${plan(first.born[1])}, the first to show its houses one by one.`
  );
  const down = last.toSrc ? (
    <>
      Gone {last.toBasis === "printed" ? "in" : "about"} {last.to} ({cite(last.toSrc)}).
    </>
  ) : last.died[1] ? (
    `Gone between the ${plan(last.died[0])} and the ${plan(last.died[1])}.`
  ) : last.to < END ? (
    `Gone about ${last.to}; the year is a guess.`
  ) : (
    "Still standing."
  );
  return (
    <section>
      <h3>The building</h3>
      <dl className="about">
        <div>
          <dt>Made of</dt>
          <dd>
            {WALLS[p.walls] ?? p.walls}, {p.drawn === false ? "height not recorded" : tall(b)},{" "}
            {p.mansard ? "mansard roof" : COVER[p.cover]}.{" "}
            {!on.length ? null : src ? (
              <a href={sourceUrl(src, page)} target="_blank" rel="noreferrer">
                {sheet ? src.title.replace(/sheet 7/i, `Sheet ${sheet}`) : src.title}
              </a>
            ) : (
              `From the ${plan(near)}`
            )}
          </dd>
        </div>
        <div>
          <dt>Stood</dt>
          <dd>
            {standing ? "" : `Not standing in ${year}. `}
            {up} {down}
          </dd>
        </div>
        {line.length > 1 && (
          <div>
            <dt>Altered</dt>
            <dd>
              <ul className="altered">
                {line.slice(1).map((v, k) => {
                  const what = v.change!.map((c) => WHAT[c](v, line[k])).join("; ");
                  return (
                    <li key={v.id}>
                      <button onClick={() => set({ year: v.from })} data-tip={`Go to ${v.from}`}>
                        {v.fromSrc ? v.from : `about ${v.from}`}
                      </button>{" "}
                      {what}
                      {v.fromSrc ? (
                        <> ({cite(v.fromSrc)})</>
                      ) : (
                        <small>
                          , between the {plan(v.born[0]!)} and the {plan(v.born[1])}
                        </small>
                      )}
                    </li>
                  );
                })}
              </ul>
            </dd>
          </div>
        )}
        {b.lookSrc && (
          <div>
            <dt>Looked</dt>
            <dd>
              {b.lookBasis === "photo" ? "Drawn after " : "Shape worked out from "}
              {cite(b.lookSrc)}
            </dd>
          </div>
        )}
        <div>
          <dt>Guessed</dt>
          <dd>
            {b.lookBasis === "photo"
              ? "Details not visible in the photograph"
              : "Paint, windows, doors and trim, from other houses of the period"}
          </dd>
        </div>
      </dl>
    </section>
  );
}
