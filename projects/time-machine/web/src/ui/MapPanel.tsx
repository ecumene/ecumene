import { useEffect, useMemo, useRef, useState } from "react";

import { visit } from "../address";
import { TODAY } from "../data/known";
import { loadNames, loadSources } from "../data/load";
import type { Blank, City } from "../data/today";
import { holds } from "../data/words";
import type { App } from "../start";
import { set, useStore } from "../store";
import { SHARES } from "./PlacePanel";
import { Cites, type Sources } from "./Record";
import { useRoom } from "./room";

const MANY = 60;
const metres = (v: number) => (v < 10 ? v.toFixed(1).replace(".0", "") : v.toFixed(0));

/** The card of a place that only today's map shows: first that nobody has looked it up, then the little that the map tells. */
export function MapPanel({ app }: { app: App }) {
  const b = useStore((s) => s.blank),
    year = useStore((s) => s.year),
    box = useRef<HTMLElement>(null),
    page = useRef<HTMLDivElement>(null);
  useEffect(() => {
    page.current?.focus({ preventScroll: true });
    page.current?.scrollTo(0, 0);
  }, [b]);
  useRoom(app, box, !!b);
  const city = app.town.today.city;
  if (!b || !city) return null;
  const go = (to: Blank) => void app.town.show(to),
    l = b.known,
    stood = !!l && year >= l.span[0] && year < l.span[1],
    now = year >= TODAY || stood;
  const by =
      b.kind !== "house"
        ? ""
        : b.address < 0
          ? b.street && `near ${b.street}`
          : b.title === city.said(b.address)
            ? ""
            : city.said(b.address),
    where = [
      by,
      b.town || (b.house >= 0 && city.abroad(b.house) ? "outside St. John’s and Mount Pearl" : ""),
    ]
      .filter(Boolean)
      .join(", ");
  return (
    <aside
      className="panel"
      ref={box}
      aria-label={`${b.title}, ${b.kind === "road" ? "a road on today’s map" : b.kind === "missing" ? "not on today’s map" : l ? "one of the landmarks" : "not looked up yet"}`}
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
          <h2>{b.title}</h2>
          <p className="where">{where && where[0].toUpperCase() + where.slice(1)}</p>
        </header>
        {b.kind === "missing" ? (
          <Missing app={app} city={city} b={b} go={go} year={year} />
        ) : !now ? (
          <Earlier b={b} year={year} />
        ) : (
          b.kind !== "road" && <Unsure city={city} b={b} />
        )}
        {l && <Known b={b} />}
        {b.kind === "road" && <Road app={app} city={city} b={b} go={go} />}
        {b.kind !== "road" && !l && app.town.wild(b.x, b.y) && (
          <p className="quiet">
            So far only the streets round New Gower Street have been looked up, house by house. The
            rest of the city is here as today’s map has it
            {b.house >= 0 ? ", with a plain box for every house" : ""}.{" "}
            <button
              className="link"
              onClick={() => {
                set({ blank: null });
                app.town.home();
              }}
            >
              Go to New Gower Street
            </button>
          </p>
        )}
        {(b.kind === "address" || b.kind === "house") && <Facts city={city} b={b} go={go} />}
        <details className="words">
          <summary>Sources</summary>
          <p className="cite">
            <a href="https://overturemaps.org/" target="_blank" rel="noreferrer">
              Overture Maps
            </a>
            , release of December 2026. In it the numbers are adapted from the{" "}
            <a
              href="https://www150.statcan.gc.ca/n1/en/catalogue/46260002"
              target="_blank"
              rel="noreferrer"
            >
              National Address Register
            </a>{" "}
            of Statistics Canada, and houses and roads are from{" "}
            <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
              OpenStreetMap
            </a>
            , Microsoft and TomTom. Heights are from the{" "}
            <a
              href="https://open.canada.ca/data/en/dataset/957782bf-847c-4644-a757-e383c0057995"
              target="_blank"
              rel="noreferrer"
            >
              laser survey
            </a>{" "}
            of Natural Resources Canada.{" "}
            <a href="credits.html" target="_blank" rel="noreferrer">
              Full credits
            </a>
          </p>
        </details>
      </div>
    </aside>
  );
}

/** In a year before today's map, or before a landmark was built: what the card can not tell of that year, and the way to one it can. */
function Earlier({ b, year }: { b: Blank; year: number }) {
  const l = b.known,
    to = l && year < l.span[0] ? l.span[0] : TODAY;
  return (
    <section className="sure gone">
      <p>
        {l ? (
          <>
            <b>Not standing in {year}.</b> {to === TODAY ? "" : `It has stood here since ${to}.`}
          </>
        ) : b.kind === "road" ? (
          <>
            <b>This is the road of {TODAY}.</b> In {year} it can have had other numbers, or not have
            been there yet.
          </>
        ) : (
          <>
            <b>Only today’s map shows this place.</b> What was here in {year} has not been looked up
            yet.
          </>
        )}
      </p>
      <button onClick={() => set({ year: to })}>Go to {to}</button>
    </section>
  );
}

/** In the place where a house of the record says how sure we are: of this one only the building is known, or only the number. */
function Unsure({ city, b }: { city: City; b: Blank }) {
  const house = b.house >= 0,
    likely = house && b.address >= 0 && city.likely(b.address),
    score = !house ? 0 : likely ? 20 : 25;
  return (
    <section className="sure">
      <button className="score" data-tip={SHARES} aria-description={SHARES}>
        <b>{score}</b>
        <small>of 100</small>
      </button>
      <div>
        <h3>{b.known ? "Only the building is known" : "Not looked up yet"}</h3>
        <p>How much is known about this {house ? "building" : "address"}</p>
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
        <i className="chip" data-k={house && !likely ? 0 : 1} />
        {b.known
          ? "It is one of the landmarks here"
          : !house
            ? "The number is on today’s map, but no house at it"
            : likely
              ? "Most likely this house. On today’s map the number lies between two"
              : b.address >= 0
                ? "The house and its number are on today’s map"
                : "The building is on today’s map, without a number"}
      </p>
      <p className="ev">
        <i className="chip" data-k={2} />
        {b.known ? "Nobody has looked up who used it yet" : "Nobody has looked up its history yet"}
      </p>
    </section>
  );
}

/** A number that somebody asked for and the map does not have. The records can have it all the same, for years gone by. */
function Missing({
  app,
  city,
  b,
  go,
  year,
}: {
  app: App;
  city: City;
  b: Blank;
  go: (to: Blank) => void;
  year: number;
}) {
  const near = b.beside ?? [],
    number = b.title.split(" ")[0],
    n = parseInt(number),
    side = near.length && (city.number[near[0]] - n) % 2 === 0 ? (n % 2 ? " odd" : " even") : "",
    [old, setOld] = useState<[string, number, number, string][]>([]);
  useEffect(() => {
    let live = true;
    setOld([]);
    void loadNames().then(({ places }) => {
      if (live)
        setOld(
          Object.entries(places)
            .flatMap(([place, l]) =>
              l
                .filter(([, , a]) => holds(a, b.title))
                .map(([f, t, a]): [string, number, number, string] => [place, f, t, a]),
            )
            .sort((u, v) => u[1] - v[1]),
        );
    });
    return () => {
      live = false;
    };
  }, [b]);
  return (
    <>
      <section className="sure gone">
        <p>
          <b>There is no {number} on today’s map.</b>{" "}
          {year < TODAY
            ? ""
            : near.length > 1
              ? `The red mark on the road is where it would be, between ${city.door(near[0])} and ${city.door(near[1])}. `
              : near.length
                ? `The nearest${side} number on this road is ${city.door(near[0])}. `
                : ""}
          {old.length
            ? "The records have it for other years."
            : `There may have been a ${number} in another year, or the house goes by another number.`}
        </p>
        {year < TODAY && <button onClick={() => set({ year: TODAY })}>Go to {TODAY}</button>}
      </section>
      {old.length > 0 && (
        <section>
          <h3>In the records</h3>
          <ul className="numbers">
            {old.map(([place, f, t, a]) => (
              <li key={`${place}${f}`}>
                <button
                  data-own
                  onClick={() => {
                    const v = visit(app.town.world, place, Math.max(f, Math.min(t, year)));
                    if (v) app.town.hover(v, true);
                  }}
                >
                  {a}, {f === t ? f : `${f} to ${t}`}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section>
        <h3>Nearest on the map</h3>
        <ul className="numbers">
          {near.map((a) => (
            <li key={a}>
              <button onClick={() => go(city.address(a))}>{city.said(a)}</button>
            </li>
          ))}
          <li>
            <button onClick={() => go(city.road(b.of))}>All of {b.street}</button>
          </li>
        </ul>
      </section>
    </>
  );
}

/** What the site knows about a landmark, though not about the people in it. */
function Known({ b }: { b: Blank }) {
  const [sources, setSources] = useState<Sources>({}),
    l = b.known!;
  useEffect(() => {
    void loadSources().then(setSources);
  }, []);
  return (
    <section>
      <h3>{l.title}</h3>
      <p className="summary">{l.text}</p>
      {!!l.cites?.length && (
        <details className="words">
          <summary>Sources</summary>
          <p className="cite">
            <Cites cites={l.cites} sources={sources} />
          </p>
        </details>
      )}
    </section>
  );
}

/** The numbers of a road, each a step to its house. Those the site has looked up are yellow; at the edge of the searched streets it has drawn some houses and not looked them up. */
function Road({ app, city, b, go }: { app: App; city: City; b: Blank; go: (to: Blank) => void }) {
  const [all, setAll] = useState(false),
    { from, to } = city.streets[b.of],
    list = useMemo(
      () =>
        Array.from({ length: to - from }, (_, i) => from + i)
          .filter((a, i, l) => !city.twin(a) && (!i || city.door(a) !== city.door(l[i - 1])))
          .map((a) => {
            const own = app.town.own(city.address(a));
            return { a, own: !!own && !own.around };
          }),
      [app, city, from, to],
    ),
    done = list.filter((v) => v.own).length;
  useEffect(() => setAll(false), [b]);
  return (
    <>
      <section className="sure gone">
        <p>
          {!list.length ? (
            <>
              <b>Only the road is on today’s map.</b> No house has a number on it.
            </>
          ) : done === list.length ? (
            <b>Every number on this road has been looked up.</b>
          ) : (
            <>
              <b>
                {done
                  ? `${done} of its ${list.length} numbers ${done === 1 ? "has" : "have"} been looked up.`
                  : "Nobody has looked up this road yet."}
              </b>{" "}
              {done
                ? "The others are only on today’s map."
                : `Today’s map has ${list.length === 1 ? "one number" : `${list.length} numbers`} on it.`}
            </>
          )}
        </p>
      </section>
      {list.length > 0 && (
        <section>
          <h3>Numbers on it</h3>
          <ul className="numbers">
            {(all ? list : list.slice(0, MANY)).map(({ a, own }) => (
              <li key={a}>
                <button
                  data-own={own || undefined}
                  onClick={() => go(city.address(a))}
                  aria-label={`${city.said(a)}${own ? ", looked up" : ", not looked up yet"}`}
                >
                  {city.door(a)}
                </button>
              </li>
            ))}
          </ul>
          {list.length > MANY && !all && (
            <button className="link" onClick={() => setAll(true)}>
              Show all {list.length}
            </button>
          )}
        </section>
      )}
    </>
  );
}

/** Size and height of the house, its other numbers, and its road. */
function Facts({ city, b, go }: { city: City; b: Blank; go: (to: Blank) => void }) {
  const house = b.house >= 0,
    [f, t] = house ? city.span(b.house) : [0, 0],
    parts = Array.from({ length: t - f }, (_, k) => f + k),
    high = Math.max(...parts.map((i) => city.h[i])),
    area = parts.reduce((s, i) => s + 4 * city.a[i] * city.b[i], 0),
    also = useMemo(() => city.numbers(b.house).filter((a) => a !== b.address), [city, b]);
  return (
    <section>
      <h3>What the map tells</h3>
      <dl className="about">
        {house && (
          <div>
            <dt>Size</dt>
            <dd>
              {parts.length === 1
                ? `${metres(2 * city.a[f])} by ${metres(2 * city.b[f])} m`
                : `About ${Math.round(area / 5) * 5} m² of ground, in ${parts.length} parts`}
              .{" "}
              {city.seen(b.house)
                ? `${metres(high)} m high, as the laser survey of 2020 measured it.`
                : "Its height is a guess."}
            </dd>
          </div>
        )}
        {also.length > 0 && (
          <div>
            <dt>{b.kind === "house" ? "Numbers" : "Also here"}</dt>
            <dd>
              <ul className="numbers">
                {(b.kind === "house" && b.address >= 0 ? [b.address, ...also] : also)
                  .slice(0, MANY)
                  .map((a) => (
                    <li key={a}>
                      <button onClick={() => go(city.address(a))}>
                        {city.of[a] === b.of ? city.door(a) : city.said(a)}
                      </button>
                    </li>
                  ))}
              </ul>
            </dd>
          </div>
        )}
        {b.of >= 0 && (
          <div>
            <dt>Road</dt>
            <dd>
              <button className="link" onClick={() => go(city.road(b.of))}>
                {b.street}
              </button>
            </dd>
          </div>
        )}
        <div>
          <dt>Not known</dt>
          <dd>
            Who lived or worked here
            {b.known ? "" : ", when it was built, and what stood here before"}
          </dd>
        </div>
      </dl>
    </section>
  );
}
