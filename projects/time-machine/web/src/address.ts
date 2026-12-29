import type { Building, World } from "./data/types";
import { get, set, subscribe } from "./store";
import { FIRST, LAST } from "./years";

const years = (b: { from: number; to: number }, y: number) =>
  y < b.from ? b.from - y : y >= b.to ? y - b.to + 1 : 0;

/** Go to the nearest year to this one when something stood at a place. Returns what stood there. */
export function visit(world: World, place: string, year: number): Building | null {
  const b = world.buildings
    .filter((v) => v.place === place)
    .sort((u, v) => years(u, year) - years(v, year))[0];
  if (!b) return null;
  set({ year: Math.max(b.from, Math.min(b.to - 1, year)), photo: null });
  return b;
}

/** Year and house named in the address, as in ?year=1908&house=43B-newgower-18. */
export function asked() {
  const q = new URLSearchParams(location.search),
    year = Math.round(Number(q.get("year") ?? NaN));
  return {
    year: Number.isFinite(year) ? Math.max(FIRST, Math.min(LAST, year)) : null,
    house: q.get("house"),
  };
}

/** Keep the year and the open house in the address, so that a copied link shows the same thing. */
export function keepAddress(world: World) {
  let timer = 0,
    last = `${get().year} `;
  return subscribe(() => {
    const { year, selected } = get(),
      house = (selected && world.buildings.find((b) => b.id === selected)?.place) || "",
      now = `${year} ${house}`;
    if (now === last) return;
    last = now;
    // The slider passes many years in a second, and browsers refuse too many changes.
    clearTimeout(timer);
    timer = window.setTimeout(() => {
      const u = new URL(location.href);
      u.searchParams.set("year", String(year));
      if (house) u.searchParams.set("house", house);
      else u.searchParams.delete("house");
      history.replaceState(history.state, "", u);
    }, 400);
  });
}
