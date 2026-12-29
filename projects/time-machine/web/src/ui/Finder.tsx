import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";

import { visit } from "../address";
import { TODAY } from "../data/known";
import { loadNames } from "../data/load";
import type { City } from "../data/today";
import { split } from "../data/words";
import type { App } from "../start";
import { get } from "../store";

interface Line {
  name: string;
  /** The name is made up. */ made?: boolean;
  note: string;
  from: number;
  to: number;
  place: string;
  /** Words to match, best first: surname, whole name, trade, employer. An address has only the first. */ words: string[][];
}
/** A row of the list: what it says, the years of the record, or for a place of the map how far it is known, and the way there. */
interface Row {
  name: string;
  made?: boolean;
  note: string;
  when?: string;
  state?: string;
  go: () => void;
}

/** How well a line answers the question: 0 is a surname, higher is worse. Null when a word is nowhere in it. */
function rank(l: Line, asked: string[]): number | null {
  let sum = 0;
  for (const w of asked) {
    const i = l.words.findIndex((list) =>
      list.some((t) => (/^\d+$/.test(w) ? t === w : t.startsWith(w))),
    );
    if (i < 0) return null;
    sum += i + (l.words[i].includes(w) ? 0 : 0.5);
  }
  return sum;
}
/** Whether a line of the record is about a street: "12 to 16 Gower Street" is, for Gower Street, and "12 New Gower Street" is not. */
const isOn = (l: Line, street: string) =>
  [l.name, ...l.note.split(", ")].some(
    (t) => t.replace(/^\d+[A-Za-z½]?(?: (?:to|and) \d+[A-Za-z½]?)? /, "") === street,
  );

/** Find a person, trade or address, then go and stand outside. An address nobody has looked up yet is found on today's map, and its line says so. */
export function Finder({ app }: { app: App }) {
  const [text, setText] = useState(""),
    [lines, setLines] = useState<Line[]>([]),
    [city, setCity] = useState<City | null | undefined>(),
    [open, setOpen] = useState(false),
    [on, setOn] = useState(0),
    q = useDeferredValue(text),
    field = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (open && !city)
      app.town.today.open().then(setCity, (e) => {
        console.warn("No map of today", e);
        setCity(null);
      });
  }, [open, city, app]);
  useEffect(() => {
    if (!open || lines.length) return;
    void loadNames().then(({ rows, places }) => {
      const at = (place: string, year: number) =>
        (places[place]?.find(([f, t]) => year >= f && year <= t) ?? places[place]?.[0])?.[2];
      const stood = new Map<string, [number, number]>();
      for (const b of app.town.world.buildings) {
        const s = stood.get(b.place);
        stood.set(
          b.place,
          s ? [Math.min(s[0], b.from), Math.max(s[1], b.to - 1)] : [b.from, b.to - 1],
        );
      }
      const homes = Object.entries(places).flatMap(([place, list]) =>
        list.flatMap(([f, t, a]): Line[] => {
          const [up, down] = stood.get(place) ?? [f, t],
            from = Math.max(f, up),
            to = Math.min(t, down);
          return /^\d/.test(a) && from <= to
            ? [{ name: a, note: "", from, to, place, words: [split(a)] }]
            : [];
        }),
      );
      homes.sort(
        (a, b) =>
          a.name.replace(/^\S+ /, "").localeCompare(b.name.replace(/^\S+ /, "")) ||
          parseInt(a.name) - parseInt(b.name),
      );
      setLines([
        ...homes,
        ...rows.map(([who, work, from, to, place, made]): Line => {
          const name = split(who.replace(/,? (jr|sr|jun|sen)\b.*$/, "")),
            [trade, ...employer] = work.split(", ");
          return {
            name: who,
            made: !!made,
            note: [work, at(place, from)].filter(Boolean).join(", "),
            from,
            to,
            place,
            words: [name.slice(-1), name, split(trade), split(employer.join(" "))],
          };
        }),
      ]);
    });
  }, [open, lines.length, app]);
  const found = useMemo(() => {
    const look = (text: string) => {
      const asked = split(text);
      return asked.join("").length < 2
        ? []
        : lines
            .flatMap((l) => {
              const r = rank(l, asked);
              return r === null ? [] : [{ l, r }];
            })
            .sort((a, b) => a.r - b.r)
            .slice(0, 40)
            .map((h) => h.l);
    };
    // Of two numbers, as in 12-14, the records can have both or only the first.
    const two = /^(\s*\d+)\s*[-–]\s*(?=\d)/,
      all = look(q.replace(two, "$1 "));
    return all.length || !two.test(q) ? all : look(q.replace(/^(\s*\d+)\s*[-–]\s*\d+/, "$1"));
  }, [q, lines]);
  // Today's map comes after the record, and a number at a house of the record belongs to that, unless it is there already. Only when somebody typed the whole name of a street that the record does not have does the map come first.
  const [lead, rest] = useMemo(() => {
    const lead: Row[] = [],
      rest: Row[] = [];
    if (!city) return [lead, rest];
    const all = city.find(q),
      first = all.filter((f) => f.exact),
      ahead = !found.some((l) => first.some((f) => isOn(l, city.streets[f.of].name)));
    for (const f of all) {
      const b = city.open(f),
        own = app.town.own(b);
      if (own && found.some((l) => l.place === own.place)) continue;
      const at =
        own && !own.around
          ? { when: `${TODAY}` }
          : {
              state:
                f.kind === "road"
                  ? "Road"
                  : f.kind === "missing"
                    ? "Not on the map"
                    : !own && app.town.today.known(b)
                      ? "Landmark"
                      : "Not looked up yet",
            };
      (f.exact && ahead ? lead : rest).push({
        name: f.title,
        note: f.note,
        ...at,
        go: () => void app.town.show(b),
      });
    }
    return [lead, rest];
  }, [q, city, found, app]);
  const record = found.map(
    (l): Row => ({
      name: l.name,
      made: l.made,
      note: l.note,
      when: l.from === l.to ? `${l.from}` : `${l.from} to ${l.to}`,
      go: () => {
        const b = visit(app.town.world, l.place, Math.max(l.from, Math.min(l.to, get().year)));
        if (b) app.town.hover(b, true);
      },
    }),
  );
  const rows = [...lead, ...record, ...rest],
    heads = new Map([
      ...(lead.length ? [[0, "On today’s map"] as const] : []),
      ...(lead.length && record.length ? [[lead.length, "In the records"] as const] : []),
      ...(rest.length
        ? [
            [
              lead.length + record.length,
              lead.length && !record.length ? "" : "On today’s map",
            ] as const,
          ]
        : []),
    ]);
  const pick = (i: number) => {
      setOpen(false);
      field.current?.blur();
      rows[i].go();
    },
    bare = /^[\s#]*\d+[a-z]?\s*$/i.test(q);
  return (
    <search className="finder">
      <input
        ref={field}
        type="search"
        value={text}
        placeholder="Find a family, trade or address"
        aria-label="Find a family, trade or address"
        role="combobox"
        aria-expanded={open && rows.length > 0}
        aria-controls="found"
        aria-activedescendant={rows[on] && `found-${on}`}
        autoComplete="off"
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 180)}
        onChange={(e) => {
          setText(e.target.value);
          setOn(0);
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") setOn(Math.min(rows.length - 1, on + 1));
          else if (e.key === "ArrowUp") setOn(Math.max(0, on - 1));
          else if (e.key === "Enter" && rows[on]) pick(on);
          else if (e.key === "Escape") e.currentTarget.blur();
          else return;
          e.preventDefault();
        }}
      />
      {open &&
        q.length > 1 && (
          // The field keeps the keyboard while the list is used. A finger can scroll the list, so a name is taken when it is let go.
          <ul id="found" role="listbox" onMouseDown={(e) => e.preventDefault()}>
            {rows.flatMap((l, i) => [
              heads.get(i) && (
                <li key={`head-${i}`} className="head" role="presentation">
                  {heads.get(i)}
                </li>
              ),
              <li
                key={i}
                id={`found-${i}`}
                role="option"
                aria-selected={i === on}
                ref={i === on ? (el) => el?.scrollIntoView({ block: "nearest" }) : undefined}
                onClick={() => pick(i)}
              >
                <b>{l.name}</b>
                {l.made && <i className="tag made">Redacted name</i>} {l.note}{" "}
                {l.state ? <i className="tag">{l.state}</i> : <span>{l.when}</span>}
              </li>,
            ])}
            {!rows.length && bare ? (
              <li className="none">Which street? Type its name after the number.</li>
            ) : !lines.length || city === undefined ? (
              <li className="none">
                {lines.length ? "Opening today’s map…" : "Opening the directories…"}
              </li>
            ) : city === null ? (
              <li className="none">
                {rows.length ? "" : "Nobody by that name is tied to a house here yet. "}Today’s map
                could not be loaded, so only the streets that have been looked up can be found.
              </li>
            ) : (
              !rows.length && (
                <li className="none">
                  Nobody by that name is tied to a house here yet, and today’s map has no such
                  address in St. John’s or Mount Pearl.
                </li>
              )
            )}
          </ul>
        )}
    </search>
  );
}
