import type { Shops } from "./shops";
import type { Building, Names, Place, Source, Timeline } from "./types";

/** Blocks that have a file of histories, listed by vite.config.ts. */
declare const HISTORIES: string[];

const cache = new Map<string, Promise<unknown>>();
const get = <T>(file: string, or: T): Promise<T> => {
  const url = `data/${file}`;
  if (!cache.has(url))
    cache.set(
      url,
      fetch(url).then(
        (r) => (r.ok && r.headers.get("content-type")?.includes("json") ? r.json() : or),
        () => or,
      ),
    );
  return cache.get(url) as Promise<T>;
};

/** The street address a building went by in a year. */
export const addressIn = (b: Building, year: number) =>
  typeof b.address === "string"
    ? b.address
    : (b.address?.filter(([y]) => y <= year).at(-1) ?? b.address?.[0])?.[1];

/** History of one place. Each block's histories are in one file, fetched when first needed. */
export const loadPlace = async (id: string, block: string) =>
  HISTORIES.includes(block)
    ? ((await get<Record<string, Place>>(`history/${block}.json`, {}))[id] ?? null)
    : null;
export const loadSources = () => get<Record<string, Source>>("sources.json", {});
export const loadTimeline = () =>
  get<Timeline>("timeline.json", { plans: [], moments: [], named: [] });
/** Shopkeepers of each place, from the directories, as lettered on the signs. */
export const loadShops = () => get<Shops>("signs.json", {});
export const loadNames = () => get<Names>("names.json", { rows: [], places: {} });

/** Address of a source, opened at the cited page when it is a PDF. */
export const sourceUrl = (s: Source | undefined, page?: number) =>
  !s
    ? undefined
    : page && s.pageUrl !== false && /\.pdf($|\?)/.test(s.url)
      ? `${s.url}#page=${page}`
      : s.url;
