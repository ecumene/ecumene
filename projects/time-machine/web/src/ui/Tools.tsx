import { useEffect } from "react";

import { EVIDENCE, TODAY } from "../data/known";
import type { App } from "../start";
import { get, set, useStore, type Mode } from "../store";
import { Icon, type IconName } from "./Icon";

const VIEWS: [Mode, string][] = [
  ["walk", "On the street"],
  ["orbit", "Around a house"],
  ["air", "From above"],
];

/** Switches along the top right: a picture each, with its name in the tooltip. */
export function Tools({ app, help }: { app: App; help: () => void }) {
  const mode = useStore((s) => s.mode),
    evidence = useStore((s) => s.evidence),
    sound = useStore((s) => s.sound),
    photo = useStore((s) => s.photo);
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        (e.target as HTMLElement).closest("input") ||
        document.querySelector(".compare")
      )
        return;
      const k = e.key.toLowerCase();
      if (k === "m") app.town.view(get().mode === "air" ? "walk" : "air");
      else if (k === "h") app.town.view(get().mode === "orbit" ? "walk" : "orbit");
    };
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  }, [app]);
  const one = (icon: IconName, tip: string, press: () => void, on?: boolean) => (
    <button key={icon} aria-label={tip} data-tip={tip} aria-pressed={on} onClick={press}>
      <Icon name={icon} />
    </button>
  );
  return (
    <nav className="tools" aria-label="View">
      <div className="pair" role="group" aria-label="Viewpoint">
        {VIEWS.map(([m, tip]) => one(m, tip, () => app.town.view(m), mode === m))}
      </div>
      <div className="pair">
        {app.town.world.photos.length > 0 &&
          one("photos", "Photographs", () => set({ photo: photo ? null : "list" }), !!photo)}
        {one("known", "What is known", () => set({ evidence: !evidence }), evidence)}
        {one(
          sound ? "sound" : "quiet",
          sound ? "Sound is on" : "Sound",
          () => set({ sound: !sound }),
          sound,
        )}
        {one("help", "How to move", help)}
      </div>
    </nav>
  );
}

/** What the colours of "What is known" mean. */
export function Key() {
  const map = useStore((s) => s.year >= TODAY);
  if (!useStore((s) => s.evidence)) return null;
  return (
    <div className="key" role="note">
      <h2>What is known</h2>
      {EVIDENCE.map((t, i) => (
        <p key={t}>
          <i className="chip" data-k={i} />
          {t}
        </p>
      ))}
      {map && (
        <p>
          <i className="chip" />
          Only on today’s map, not looked up yet
        </p>
      )}
    </div>
  );
}
