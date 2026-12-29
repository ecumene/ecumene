import { useEffect, useMemo, useRef, useState } from "react";

import { TODAY } from "../data/known";
import { loadShops } from "../data/load";
import { addressOf, nameIn } from "../data/name";
import type { Shops } from "../data/shops";
import type { World } from "../data/types";
import { start, type App as Running } from "../start";
import { get, set, useStore } from "../store";
import { Dial } from "./Dial";
import { Finder } from "./Finder";
import { Spot } from "./Ground";
import { Help, unread } from "./Help";
import { MapPanel } from "./MapPanel";
import { Minimap } from "./Minimap";
import { Photos } from "./Photos";
import { PlacePanel } from "./PlacePanel";
import { Thing } from "./Thing";
import { TimeBar } from "./TimeBar";
import { Tips } from "./Tip";
import { Key, Tools } from "./Tools";

export function App() {
  const canvas = useRef<HTMLCanvasElement>(null),
    [app, setApp] = useState<Running | null>(null),
    [failed, setFailed] = useState("");
  const loading = useStore((s) => s.loading),
    photo = useStore((s) => s.photo),
    selected = useStore((s) => s.selected ?? s.blank),
    thing = useStore((s) => s.thing),
    [help, setHelp] = useState<"first" | "asked" | null>(() => (unread() ? "first" : null));
  useEffect(() => {
    const a = start(canvas.current!);
    a.ready.then(
      () => setApp(a),
      (e) => {
        console.error(e);
        setFailed(String(e?.message ?? e));
      },
    );
    return a.stop;
  }, []);
  // Whoever asked how to move and then goes to a house or a photograph has read it.
  useEffect(() => {
    if (selected || photo) setHelp((h) => (h === "asked" ? null : h));
  }, [selected, photo]);
  const world: World | null = app?.town.world ?? null;
  return (
    <div
      className="app"
      data-photo={photo ? (photo === "list" ? "list" : "one") : undefined}
      data-panel={selected ? "" : undefined}
    >
      <canvas ref={canvas} id="scene" aria-label="Street view of the neighbourhood" />
      {!app && <Loading done={loading} failed={failed} />}
      {app && world && (
        <>
          <Sign app={app} />
          <Finder app={app} />
          <Tools
            app={app}
            help={() => setHelp(help === "asked" || (help && !selected && !photo) ? null : "asked")}
          />
          {!photo && <PlacePanel app={app} world={world} />}
          {!photo && <MapPanel app={app} />}
          {!photo && !selected && <Thing />}
          {!photo && !selected && !thing && <Spot app={app} world={world} />}
          <div className="corner">
            <Key />
            <Minimap app={app} />
          </div>
          <TimeBar />
          <Dial />
          <Photos app={app} world={world} />
          {help && <Help first={help === "first"} close={() => setHelp(null)} />}
          <HoverLabel app={app} world={world} />
          <Edge />
          <Notice />
          <Turn />
          <Tips />
        </>
      )}
    </div>
  );
}

/** Street and year, like the lettering on the plan. */
function Sign({ app }: { app: Running }) {
  const street = useStore((s) => s.street),
    year = useStore((s) => s.year),
    mode = useStore((s) => s.mode),
    out = useStore((s) => app.town.wild(s.here.x, s.here.y));
  return (
    <header className="sign">
      <h1>St. John’s Time Machine</h1>
      <p aria-live="polite">
        {mode === "air"
          ? `Above ${(out && street) || "New Gower Street"}`
          : street || "New Gower Street"}
        , <b>{year}</b>
      </p>
    </header>
  );
}

/** Why the visitor cannot walk on, or from the year of today's map on, what they walk into. */
function Edge() {
  const on = useStore((s) => s.edge && s.mode === "walk"),
    today = useStore((s) => s.year >= TODAY);
  return (
    <p className="edge" role="status" data-on={on || undefined}>
      {!on
        ? ""
        : today
          ? "The searched area ends here. Beyond it there is only today’s map, and nobody has looked up the houses yet."
          : "The searched area ends here. The houses beyond are on the next sheet of the plan."}
    </p>
  );
}

/** Something the visitor has to be told that no card says, such as that a link leads to a place the map does not have. */
function Notice() {
  const said = useStore((s) => s.notice);
  useEffect(() => {
    if (!said) return;
    const t = setTimeout(() => set({ notice: "" }), 14000);
    return () => clearTimeout(t);
  }, [said]);
  return (
    <p className="edge" role="status" data-on={!!said || undefined}>
      {said}
    </p>
  );
}

const TURNED = "tm-turn-seen";
/** How to go round a house, said the first time someone does, until they have done it. */
function Turn() {
  const on = useStore((s) => s.mode === "orbit" && !s.photo),
    spot = useStore((s) => !!s.blank && s.blank.house < 0),
    [left, setLeft] = useState(() => {
      try {
        return !localStorage.getItem(TURNED);
      } catch {
        return true;
      }
    }),
    touch = matchMedia("(pointer: coarse)").matches;
  useEffect(() => {
    if (!on || !left) return;
    const from = get().here.bearing,
      done = () => {
        setLeft(false);
        try {
          localStorage.setItem(TURNED, "1");
        } catch {
          /* private window */
        }
      };
    let down = false;
    const press = (e: PointerEvent) => {
        down = (e.target as Element).id === "scene";
      },
      move = () => {
        if (down && Math.abs(get().here.bearing - from) > 12) done();
      },
      up = () => {
        down = false;
      },
      t = setTimeout(done, 14000);
    window.addEventListener("pointerdown", press);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    return () => {
      clearTimeout(t);
      window.removeEventListener("pointerdown", press);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
  }, [on, left]);
  return (
    <p className="edge turn" role="status" data-on={(on && left) || undefined}>
      {on && left
        ? touch
          ? "Drag to turn it. Pinch to come nearer."
          : `Drag to go round ${spot ? "it" : "the house"}. The wheel brings it nearer, and Esc takes you back.`
        : ""}
    </p>
  );
}

function Loading({ done, failed }: { done: number; failed: string }) {
  // A download can stall for good on a bad connection.
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setSlow(true), 40000);
    return () => clearTimeout(t);
  }, []);
  if (failed)
    return (
      <div className="loading">
        <div className="box">
          <h1>The street could not be drawn</h1>
          <p>{failed}</p>
          <p>
            This page needs a browser with WebGL 2. Try the current Chrome, Edge, Safari or Firefox
            on a computer.
          </p>
        </div>
      </div>
    );
  return (
    <div className="loading" role="status">
      <div className="box">
        <h1>St. John’s Time Machine</h1>
        <p>Raising the houses from the insurance plans…</p>
        <div className="rule">
          <i style={{ width: `${Math.round(done * 100)}%` }} />
        </div>
        {slow && (
          <p>
            Still loading. If the bar has stopped, a download has probably got stuck.{" "}
            <button onClick={() => location.reload()}>Try again</button>
          </p>
        )}
      </div>
    </div>
  );
}

function HoverLabel({ app, world }: { app: Running; world: World }) {
  const id = useStore((s) => s.hover),
    year = useStore((s) => s.year),
    selected = useStore((s) => s.selected),
    b = id && id !== selected ? world.buildings.find((v) => v.id === id) : null,
    ref = useRef<HTMLDivElement>(null),
    [shops, setShops] = useState<Shops>({});
  useEffect(() => void loadShops().then(setShops), []);
  useEffect(() => {
    const f = (e: PointerEvent) => {
      if (ref.current)
        ref.current.style.translate = `${Math.min(e.clientX + 16, innerWidth - 300)}px ${e.clientY + 18}px`;
      if ((e.target as Element).id !== "scene") set({ hover: null, over: null });
    };
    window.addEventListener("pointermove", f);
    return () => window.removeEventListener("pointermove", f);
  }, []);
  const name = b && nameIn(b, year, shops),
    where = b && addressOf(world, b, year),
    over = useStore((s) => (s.over !== null && s.over !== s.blank?.house ? s.over : null)),
    box = useMemo(() => {
      if (over === null) return null;
      const l = app.town.today.great(over);
      return l
        ? { title: l.title, note: "One of the landmarks" }
        : { title: app.town.today.city!.house(over).title, note: "Not looked up yet" };
    }, [app, over]);
  return (
    <div ref={ref} className="hover" hidden={!b && !box}>
      {box ? (
        <>
          <b>{box.title}</b>
          <span>{box.note}</span>
        </>
      ) : (
        <>
          {name && name.how !== "plain" && <b>{name.name}</b>}
          <span>{where}</span>
        </>
      )}
    </div>
  );
}
