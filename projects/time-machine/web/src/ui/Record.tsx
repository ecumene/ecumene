import { useMemo, type ReactNode } from "react";

import { lines, listings, NAMED, rooms, runs, TODAY, type Listing, type Run } from "../data/known";
import { sourceUrl } from "../data/load";
import { OPEN } from "../data/spell";
import type { Basis, Building, Cite, Entry, Place, Source } from "../data/types";
import { set } from "../store";

export type Sources = Record<string, Source>;
const TAG: Record<Basis, string> = {
  printed: "Printed",
  photo: "Photograph",
  likely: "Likely",
  guess: "Guess",
};
const Tag = ({ basis }: { basis: Basis }) =>
  basis === "printed" ? null : <span className={`tag ${basis}`}>{TAG[basis]}</span>;

/** Stands beside every made-up name. */
export const Made = ({ many }: { many?: boolean }) => (
  <span
    className="tag made"
    data-tip={`The real ${many ? "names are" : "name is"} left out, like all names of people from ${OPEN} on. ${many ? "These are" : "This one is"} made up`}
  >
    Redacted name{many && "s"}
  </span>
);

/** A link to a source, at a page of it. */
export const Out = ({ s, page, children }: { s?: Source; page?: number; children: ReactNode }) => {
  const url = sourceUrl(s, page);
  return url ? (
    <a
      href={url}
      target="_blank"
      rel="noreferrer"
      data-tip={s ? `${s.title}${page ? `, PDF page ${page}` : ""}` : undefined}
    >
      {children}
    </a>
  ) : (
    <>{children}</>
  );
};

/** Sources with their pages, each source once. */
export function Cites({ cites, sources }: { cites: Cite[]; sources: Sources }) {
  const by = [...new Set(cites.map((c) => c.id))].map((id) => ({
    s: sources[id],
    id,
    pages: [...new Set(cites.filter((c) => c.id === id && c.page).map((c) => c.page!))],
  }));
  return (
    <>
      {by.map(({ s, id, pages }, i) => (
        <span key={id}>
          {i ? "; " : ""}
          {pages.length ? (
            <>
              {s?.title ?? id}, PDF page{pages.length > 1 ? "s" : ""}{" "}
              {pages.map((p, k) => (
                <span key={p}>
                  {k ? ", " : ""}
                  <Out s={s} page={p}>
                    {p}
                  </Out>
                </span>
              ))}
            </>
          ) : (
            <Out s={s}>{s?.title ?? id}</Out>
          )}
        </span>
      ))}
    </>
  );
}

/** Someone with their trade. Staff of the shop here need no employer. */
const line = (l: Listing) => {
  const work = l.role === "staff" ? l.work?.split(", ")[0] : l.work;
  return `${l.who}${work ? `, ${work}` : ""}`;
};
/** Lodgers and staff of a year, as running text; a long list only when asked for, where it is one of many. */
function Others({
  all,
  year,
  role,
  short,
}: {
  all: Listing[];
  year?: number;
  role: "lodger" | "staff";
  short?: boolean;
}) {
  const list = all.filter((l) => l.role === role);
  if (!list.length) return null;
  const head = `${role === "lodger" ? "Boarding here" : "Worked here"}${year ? ` in ${year}` : ""}${list.some((l) => l.basis === "printed") ? "" : ", most likely"}${list.some((l) => l.made) ? " (redacted names)" : ""}`,
    names = `${list.map(line).join("; ")}.`;
  return short && list.length > 5 ? (
    <details className="others">
      <summary>
        <b>{head}</b> {list.length} people
      </summary>
      <p>{names}</p>
    </details>
  ) : (
    <p className="others">
      <b>{head}</b> {names}
    </p>
  );
}

/** The people who had the place, each on a line of their own. */
const People = ({ list }: { list: Listing[] }) => {
  const some = list.some((l) => l.tenure !== "householder");
  return (
    <ul className="people">
      {list.map((l, i) => (
        <li key={i}>
          <b>{l.who}</b>
          {l.made && <Made />}
          {l.work && <span>{l.work}</span>}
          {some && l.tenure === "householder" && <i>householder</i>}
        </li>
      ))}
    </ul>
  );
};

/** What makes a list only likely, each reason once. */
const reasons = (all: Listing[]) =>
  [
    ...new Set(
      all
        .filter((l) => l.basis !== "printed" && l.why)
        .flatMap((l) => l.why!.replace(/\. (?=[A-Z0-9])/g, ".\n").split("\n")),
    ),
  ].join(" ");

/** What was printed, word for word, each with a link to its page, and what makes it only likely. */
function Words({ lists, sources }: { lists: Run["lists"]; sources: Sources }) {
  const all = lists.flatMap((q) => q.all.flatMap(lines)).filter((l) => l.quote),
    why = reasons(lists.flatMap((q) => q.all));
  if (!all.length && !why) return null;
  return (
    <details className="words">
      <summary>How we know</summary>
      {why && <p>{why}</p>}
      <ul>
        {all.map((l, i) => (
          <li key={i}>
            <q>{l.quote}</q>{" "}
            <Out s={sources[l.src]} page={l.page}>
              {sources[l.src]?.title ?? l.src}
              {l.page ? `, PDF page ${l.page}` : ""}
            </Out>
          </li>
        ))}
      </ul>
    </details>
  );
}

/** Where it says so: the source when it is one year, else the years, each with a link to its page. */
function Where({ lists, sources }: { lists: Run["lists"]; sources: Sources }) {
  const all = lists.flatMap((q) => q.all),
    sure = all.some((l) => l.basis === "printed"),
    tag = !sure && (
      <>
        {" "}
        <Tag basis={all[0].basis} />
      </>
    );
  if (lists.length === 1)
    return (
      <p className="cite">
        <Cites
          cites={all.flatMap(lines).map((l) => ({ id: l.src, page: l.page }))}
          sources={sources}
        />
        {tag}
      </p>
    );
  return (
    <p className="cite">
      Listed in{" "}
      {lists.map(({ year, all }, i) => {
        const l = all.find((v) => v.role === "home") ?? all[0];
        return (
          <span key={year}>
            {i ? ", " : ""}
            <Out s={sources[l.src]} page={l.page}>
              {year}
            </Out>
          </span>
        );
      })}
      {tag}
    </p>
  );
}

/** Who was here in the year on the slider, or in the nearest year with a list. */
export function Here({
  b,
  place,
  year: slider,
  sources,
}: {
  b: Building;
  place: Place;
  year: number;
  sources: Sources;
}) {
  const all = useMemo(() => listings(place).filter((l) => !rooms(b, l.who)), [b, place]),
    year = Math.min(slider, TODAY);
  if (!all.length)
    return <p className="quiet">No named person has been tied to this building yet.</p>;
  const near = all.reduce(
      (a, l) => (Math.abs(l.year - year) < Math.abs(a - year) ? l.year : a),
      all[0].year,
    ),
    now = all.filter((l) => l.year === near),
    lists = [{ year: near, all: now }],
    why = reasons(now);
  return (
    <section className="here">
      <h3>{near === year ? `Here in ${year}` : `Nearest list, ${near}`}</h3>
      {near !== year && <p className="quiet">Nobody is listed for {year} itself.</p>}
      <People list={now.filter((l) => l.role === "home")} />
      <Others all={now} role="lodger" />
      <Others all={now} role="staff" />
      {now.some((l) => l.made) && (
        <p className="why">
          This list names real people. From {OPEN} on their names are redacted, because they or
          their children may still be alive. The names shown here are made up.
        </p>
      )}
      {why && <p className="why">{why}</p>}
      <Where lists={lists} sources={sources} />
    </section>
  );
}

/** What the plans mark, in few words, with the plans one after the other that say the same taken together. */
function marks(all: Entry[]) {
  const out: { text: string; on: Entry[] }[] = [];
  for (const e of all) {
    const text = e.text
        .replace(/^The \d{4} plan (marks it|shows) /, (_, v) => (v === "shows" ? "" : "Marked "))
        .replace(/^a/, "A")
        .replace(/\.$/, ""),
      last = out.at(-1);
    if (last?.text === text) last.on.push(e);
    else out.push({ text, on: [e] });
  }
  return out;
}

const SAID = new Set<Entry["kind"]>(["news", "book", "photo", "vital"]);
/** The whole record of a place: who had it, from first to last, with what newspapers and books tell; then what each plan marks. */
export function Whole({
  place,
  year: slider,
  sources,
}: {
  place: Place;
  year: number;
  sources: Sources;
}) {
  const year = Math.min(slider, TODAY);
  const { rows, plans, names } = useMemo(() => {
    const all = listings(place),
      group = runs(all),
      told = (place.entries ?? []).filter((e) => SAID.has(e.kind) || (NAMED.has(e.kind) && !e.who));
    const rows = [
      ...group.map((r) => ({ from: r.from, to: r.to, r, e: undefined })),
      ...told.map((e) => ({ from: e.year, to: e.year, r: undefined, e })),
    ].sort((a, b) => a.from - b.from || +!!a.e - +!!b.e);
    return {
      rows,
      plans: marks((place.entries ?? []).filter((e) => e.kind === "plan")),
      names: all.length,
    };
  }, [place]);
  if (!rows.length && !plans.length) return null;
  // The run of the slider's year, or the place between two of them.
  const on = rows.findIndex((q) => q.r && q.from <= year && q.to >= year),
    after = on < 0 ? rows.findLastIndex((q) => q.from <= year) : -2,
    gap = (
      <li className="gap" key="gap">
        <b>{year}</b> No list for this year
      </li>
    );
  return (
    <section className="whole">
      <h3>The whole record</h3>
      {rows.length > 0 && (
        <p className="quiet">
          {names > 1 ? `${names} listings, ` : ""}
          {rows[0].from === rows.at(-1)!.to
            ? rows[0].from
            : `${rows[0].from} to ${Math.max(...rows.map((q) => q.to))}`}
          . Choose a year to go there.
          {rows.some((q) => q.r?.lists.some((v) => v.all.some((l) => l.made))) &&
            ` Names of people from ${OPEN} on are redacted; the ones shown are made up.`}
        </p>
      )}
      <ol className="record">
        {after === -1 && rows.length > 0 && gap}
        {rows.map(({ from, to, r, e }, i) => [
          <li key={i} data-now={i === on || undefined}>
            <button className="yr" onClick={() => set({ year: from })} data-tip={`Go to ${from}`}>
              {from}
              {to > from && <small>to {to}</small>}
            </button>
            <div>
              {r ? (
                <>
                  <People list={r.people} />
                  {r.lists.map((q) => (
                    <Others
                      key={q.year}
                      all={q.all}
                      year={r.lists.length > 1 ? q.year : undefined}
                      role="lodger"
                      short
                    />
                  ))}
                  {r.lists.map((q) => (
                    <Others
                      key={q.year}
                      all={q.all}
                      year={r.lists.length > 1 ? q.year : undefined}
                      role="staff"
                      short
                    />
                  ))}
                  <Where lists={r.lists} sources={sources} />
                  <Words lists={r.lists} sources={sources} />
                </>
              ) : (
                <>
                  <p className="told">
                    {e!.text} <Tag basis={e!.basis} />
                  </p>
                  {e!.quote && (
                    <p className="told">
                      <q>{e!.quote}</q>
                    </p>
                  )}
                  {e!.why && <p className="why">{e!.why}</p>}
                  <p className="cite">
                    <Cites cites={[{ id: e!.src, page: e!.page }]} sources={sources} />
                  </p>
                </>
              )}
            </div>
          </li>,
          i === after && gap,
        ])}
      </ol>
      {plans.length > 0 && (
        <>
          <h4>On the plans</h4>
          <ul className="plans">
            {plans.map(({ text, on }, i) => (
              <li key={i}>
                <span>
                  {on.map((e, k) => (
                    <span key={k}>
                      {k ? ", " : ""}
                      <Out s={sources[e.src]} page={e.page}>
                        {e.year}
                      </Out>
                    </span>
                  ))}
                </span>
                <p>{text}</p>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
