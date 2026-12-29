import { useDeferredValue, useEffect, useMemo, useState } from "react";

import { visit } from "../address";
import { loadNames } from "../data/load";
import type { App } from "../start";
import { get } from "../store";

const plain = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[’']s\b/g, "s")
    .replace(/[^a-z0-9 ]/g, "");
const split = (s: string) => plain(s).split(" ").filter(Boolean);

interface Line {
  name: string;
  /** The name is made up. */
  made?: boolean;
  note: string;
  from: number;
  to: number;
  place: string;
  /** Words to match, best first: surname, whole name, trade, employer. An address has only the first. */ words: string[][];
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

/** Find a person, trade or address, then go and stand outside. */
export function Finder({ app }: { app: App }) {
  const [text, setText] = useState(""),
    [lines, setLines] = useState<Line[]>([]),
    [open, setOpen] = useState(false),
    [on, setOn] = useState(0),
    q = useDeferredValue(text);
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
    const asked = split(q);
    if (asked.join("").length < 2) return [];
    return lines
      .flatMap((l) => {
        const r = rank(l, asked);
        return r === null ? [] : [{ l, r }];
      })
      .sort((a, b) => a.r - b.r)
      .slice(0, 40)
      .map((h) => h.l);
  }, [q, lines]);
  const pick = ({ from, to, place }: Line) => {
    const b = visit(app.town.world, place, Math.max(from, Math.min(to, get().year)));
    if (!b) return;
    setOpen(false);
    app.town.hover(b, true);
  };
  return (
    <search className="finder">
      <input
        type="search"
        value={text}
        placeholder="Find a family, trade or address"
        aria-label="Find a family, trade or address"
        role="combobox"
        aria-expanded={open && found.length > 0}
        aria-controls="found"
        aria-activedescendant={found[on] && `found-${on}`}
        autoComplete="off"
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 180)}
        onChange={(e) => {
          setText(e.target.value);
          setOn(0);
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") setOn(Math.min(found.length - 1, on + 1));
          else if (e.key === "ArrowUp") setOn(Math.max(0, on - 1));
          else if (e.key === "Enter" && found[on]) {
            pick(found[on]);
            e.currentTarget.blur();
          } else if (e.key === "Escape") e.currentTarget.blur();
          else return;
          e.preventDefault();
        }}
      />
      {open && q.length > 1 && (
        <ul id="found" role="listbox">
          {found.map((l, i) => (
            <li
              key={i}
              id={`found-${i}`}
              role="option"
              aria-selected={i === on}
              ref={i === on ? (el) => el?.scrollIntoView({ block: "nearest" }) : undefined}
              onPointerDown={(e) => {
                e.preventDefault();
                pick(l);
              }}
            >
              <b>{l.name}</b>
              {l.made && <i className="tag made">Redacted name</i>} {l.note}{" "}
              <span>{l.from === l.to ? l.from : `${l.from} to ${l.to}`}</span>
            </li>
          ))}
          {!found.length && (
            <li className="none">
              {lines.length
                ? "Nobody by that name is tied to a house here yet."
                : "Opening the directories…"}
            </li>
          )}
        </ul>
      )}
    </search>
  );
}
