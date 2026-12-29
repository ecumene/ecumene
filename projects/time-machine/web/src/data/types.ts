/**
 * The world data contract. scripts/build_world.py writes these files to public/data; everything under src/ reads them.
 * Positions are metres east (x) and north (y) of 47.5615 N, 52.7122 W. Heights are metres above high-water mark.
 * In three.js a point is (x, height, -y).
 */
export type XY = [number, number];

export type Walls =
  | "wood"
  | "shed"
  | "brick"
  | "stone"
  | "concrete"
  | "brickveneer"
  | "brickfront"
  | "ironclad"
  | "stucco"
  | "asbestos"
  | "vinyl"
  | "glass";
export type RoofShape =
  | "gable"
  | "gablefront"
  | "hip"
  | "mansard"
  | "gambrel"
  | "flat"
  | "lean"
  | "saltbox";
export type RoofCover = "shingle" | "board" | "slate" | "tar" | "felt" | "metal" | "asphalt";
export type Use =
  | "D"
  | "S"
  | "S+D"
  | "stable"
  | "warehouse"
  | "factory"
  | "public"
  | "shed"
  | "church"
  | "other";

export interface Part {
  kind: "main" | "ext" | "out";
  /** Counter-clockwise footprint. Edge i runs from poly[i] to poly[i + 1]. */
  poly: XY[];
  storeys: number;
  walls: Walls;
  cover: RoofCover;
  use: Use;
  /** Edges on a street line, longest first. */
  front: number[];
  /** Edges that touch another building part, so they carry no windows. */
  party: number[];
  mansard?: boolean;
  /** No plan gives a mark for the roof. */
  unmarked?: boolean;
  /** Later coverings of the same roof: [from year, cover]. */
  covers?: [number, RoofCover][];
  /** False when no plan prints the number of storeys. */
  drawn?: boolean;
  modern?: Modern;
}

/** A building of about 1950 and later, as world/buildings/modern.ts makes it. */
export interface Modern {
  /** From the ground up. */
  tiers: Tier[];
  skin?: Tier["skin"];
  /** Height of the parapet above the roof, metres. */
  parapet?: number;
  /** Height of the machine room on the roof, and the share of the roof it covers. */
  plant?: [number, number];
  /** Outline of the machine room, worked out by scripts/modern_town.py. */
  room?: XY[];
  /** Height of the lowest floor above sea level, where it is known. */
  floor?: number;
  /** A building with a shape of its own, made by the builder of this name; `tiers` then only counts its floors. */
  made?: string;
  /** Which state of a building that was enlarged. */
  stage?: number;
  /** Words on its front, with the years they were up. */
  names?: [number, number, string][];
  /** Covered footbridges that start from it. People and cars pass under them. */
  bridges?: Bridge[];
  /** A pointed roof over the top floor, metres high. */
  cap?: number;
  /** Starts above the street or on another roof, so there is no wall below its lowest floor. */
  over?: boolean;
  /** Its roof is a deck for cars: bare concrete. */
  deck?: boolean;
  /** Which of the building's sets of colours (Look.units) this part has. */
  unit?: number;
  /** A word in signal flags on its front: their foot above the sea and the side of one, metres, the set of colours they have, and the year they went. */
  flags?: { word: string; h: number; size: number; unit: number; to?: number };
}
/** A covered walkway over a street. `path` runs along its middle; `floor` is its height above the sea at the two ends. */
export interface Bridge {
  from: number;
  to: number;
  path: XY[];
  floor: [number, number];
  w: number;
  h: number;
  /** Which of the building's sets of colours (Look.units) it has. */
  unit?: number;
  /** Posts under it, as places along it from 0 to 1. */
  posts?: number[];
  /** Steel masts with stays, at a place along it: height above the sea. */
  mast?: [number, number];
}
export interface Tier {
  floors: number;
  /** Floor to floor, metres. */
  h: number;
  /** ribbon: bands of window; curtain: glass wall; punched: separate windows; fins: upright ribs before glass; glazed: big panes; arcade: glass behind posts; decks: open parking floors. */
  kind: "ribbon" | "curtain" | "punched" | "fins" | "blank" | "glazed" | "arcade" | "decks";
  skin?: "concrete" | "brick" | "panel" | "render" | "metal" | "stone";
  /** Painted in the building's second colour (Look.shopColour). */
  second?: boolean;
  /** Width of a bay, and the bottom and top of its window above the floor, metres; share of the bay a separate window fills. */
  bay?: number;
  sill?: number;
  head?: number;
  open?: number;
  /** Ground-floor bays with no window, as [side, bay] (a bay below zero counts from the far end), and the bay that is a deep entrance, with sloping fins from there on. */
  solid?: [number, number][];
  entry?: [number, number];
  /** Panels of the trim colour over and under the separate windows, so they read as upright stripes; `middle` leaves out the first and the last. */
  strip?: boolean | "middle";
  /** Width of the solid wall at each end of a side, metres. */
  pier?: number;
  /** Sides with no windows, clad in ribbed sheets of the second colour (Look.shopColour). */
  clad?: number[];
  /** How far this tier stands back from the outline; below zero it stands out. `poly` is its outline, worked out by scripts/modern_town.py. */
  back?: number;
  poly?: XY[];
}

/** How a building looks. Anything missing is chosen by the generator from the year, the walls and the street. */
export interface Look {
  roof?: RoofShape;
  pitch?: number;
  storeyHeights?: number[];
  bays?: number;
  door?: "left" | "centre" | "right" | "pair" | "none";
  windows?:
    | "6/6"
    | "8/8"
    | "4/4"
    | "2/2"
    | "1/1"
    | "9/9"
    | "12/12"
    | "6/9"
    | "2/1"
    | "fixed"
    | "picture";
  /** Width and height of the front windows, metres. */
  win?: [number, number];
  /** Middles of the front windows of each upper storey, as fractions of the front. */
  upper?: number[][];
  /** Ground floor of a dwelling, and shopfronts by first year, in the letters of world/buildings/front.ts. */
  front?: string;
  fronts?: [number, "old" | "plate" | "modern", string][];
  /** Looks of the house numbers along one front, left to right, and where they meet as fractions of it. */
  units?: Look[];
  split?: number[];
  /** Looks of the main parts of a building drawn as one but built in two heights, in the order of its parts. */
  parts?: Look[];
  dormers?: number;
  /** The doors and windows given here are those of the main front only; other street walls get plain windows. */
  plainSides?: boolean;
  /** Chimneys seen in a photograph: place along the front from its left end (0 to 1), length along the ridge and height above it, in metres. */
  stacks?: [number, number, number][];
  dormer?: "gable" | "hip" | "shed" | "bay" | "arched" | "wide";
  chimneys?: number;
  cornice?: "plain" | "bracketed" | "dentil" | "none";
  bayWindow?: "none" | "single" | "double";
  shopfront?: boolean;
  siding?: "clapboard" | "shingle" | "board" | "vinyl" | "asbestos" | "render" | "brick";
  /** sRGB hex colours. A wall colour on brick or stone means its front is painted. */
  wall?: string;
  trim?: string;
  doorColour?: string;
  roofColour?: string;
  sash?: string;
  shopColour?: string;
  /** Tint of modern glass. */
  glass?: string;
  /** Height of the floor above the street, metres. */
  step?: number;
}

/** A name read off a photograph. It goes on the board of one house number (`unit`), or on the wall where `on` says: edge, place along it (0 to 1), height above the floor, width and height in metres. 'painted' has no board. */
export interface Sign {
  /** What the shop dealt in, where the words on the sign do not say. It decides what lies in the window. */
  trade?: string;
  /** Letter shape read off the photograph; otherwise one of the period. */
  face?: "sans" | "slab" | "block" | "serif";
  /** Letters one under the other. */
  stack?: boolean;
  from: number;
  to: number;
  text: string;
  sub?: string;
  kind?: "fascia" | "painted";
  colour?: string;
  letters?: string;
  unit?: number;
  on?: [number, number, number, number, number];
  basis: Basis;
  src?: Cite;
}

/** printed: a source says so. likely: worked out from sources. guess: typical of the period, nothing specific to this house. */
export type Basis = "printed" | "photo" | "likely" | "guess";

export interface Building {
  id: string;
  place: string;
  block: string;
  /** Stands from the start of `from` to the start of `to`. */
  from: number;
  to: number;
  fromBasis: Basis;
  toBasis: Basis;
  fromSrc?: Cite[];
  toSrc?: Cite[];
  /** Plan years that show this structure. 1907 stands for the slips pasted on the 1893 plan between 1902 and about 1911. */
  shown: number[];
  /** Last plan without it (null when the first plan of its block already shows it) and first plan with it. */
  born: [number | null, number];
  /** Last plan with it and first plan without it (null when it still stands). */
  died: [number, number | null];
  /** Year the building itself went up, when this record begins later, with an alteration. */
  since?: number;
  /** What the plans show changed about the same building when this record begins. */
  change?: Change[];
  /** The building goes on after this record, altered. */
  next?: boolean;
  parts: Part[];
  look?: Look;
  /** Later looks: [year, change]. */
  looks?: [number, Look][];
  lookBasis?: Basis;
  /** Photographs the look was read from. */
  lookSrc?: Cite[];
  signs?: Sign[];
  /** Street address, or addresses from the year each came into use. Most streets were renumbered between 1924 and 1928. */
  address?: string | [number, string][];
  /** On a neighbouring sheet, outlined by machine and without house histories. `sheets` gives the sheet and PDF page for each plan year. */
  around?: boolean;
  /** A plain older house on a plot of 1914, given back as a guess for the years before the fire of 1892. */
  standin?: boolean;
  sheets?: Record<string, [number, number]>;
}
export type Change = "raised" | "lowered" | "walls" | "roof" | "shop" | "noshop";

export interface Street {
  id: string;
  name: string;
  /** Names used in other years: [from, to, name]. */
  names?: [number, number, string][];
  from: number;
  to: number;
  centre: XY[];
  /** Half the distance between the building lines, and the way it runs, radians from east. */
  half: number;
  angle: number;
  /** Outline between the building lines. */
  poly: XY[];
  /** Surface by year: [from year, surface]. */
  surface: [number, Surface][];
  /** [from year, kind, width in metres] */
  footway: [number, Footway, number][];
  kind: "street" | "lane" | "cove" | "steps";
  src?: Cite[];
}
/** Raised footways along one street while one plan year's street lines hold. `street` is the street's place in World.streets, from 1. */
export interface Walk {
  street: number;
  from: number;
  to: number;
  polys: XY[][];
  kerbs: XY[][];
}
export type Surface =
  | "mud"
  | "macadam"
  | "gravel"
  | "cobble"
  | "sett"
  | "concrete"
  | "asphalt"
  | "plank";
/** 'earth' is a trodden path level with the road and edged with cobbles; planks, flags, concrete and asphalt are raised behind a kerb. */
export type Footway = "none" | "earth" | "plank" | "flag" | "concrete" | "asphalt" | "gravel";

export interface Line {
  kind: "fence" | "bank" | "wall" | "kerb" | "rail" | "wire" | "gate";
  from: number;
  to: number;
  pts: XY[];
  note?: string;
}
export interface Area {
  kind: "yard" | "wharf" | "water" | "garden" | "lot" | "pile" | "stairs";
  from: number;
  to: number;
  poly: XY[];
  note?: string;
}
export interface Spot {
  kind: "hydrant" | "alarm" | "lamp" | "pole" | "tree" | "trough";
  from: number;
  to: number;
  at: XY;
  note?: string;
  basis: Basis;
}

/** `url` and `title` for a page that is not in the list of sources. */
export interface Cite {
  id: string;
  page?: number;
  url?: string;
  title?: string;
}

export interface PhotoSpot {
  id: string;
  title: string;
  year: number;
  yearTo?: number;
  /** How to say the date when no year is recorded, such as "Before 1892". */
  when?: string;
  src: string;
  image: string;
  credit: string;
  rights: string;
  /** Camera: position, height above ground, compass bearing, pitch and vertical field of view in degrees, worked out by matching house corners to the plan. */
  at: XY;
  eye: number;
  /** Height above the sea, for a photograph taken from the air. */
  z?: number;
  bearing: number;
  pitch: number;
  fov: number;
  roll?: number;
  /** Focal length in picture widths. */
  lens: number;
  /** Point of the picture straight ahead of the lens, as fractions of its width and height from the top left. The middle unless given; view cameras could slide the lens. */
  centre?: [number, number];
  note?: string;
  /** A colour photograph: the model beside it stays in colour. */
  colour?: boolean;
  /** Taken with snow on the ground. */
  winter?: boolean;
  /** Shown by itself, because the model has no matching view. */
  alone?: boolean;
  /** No lamp or pole stands before the subject in the photograph. */
  open?: boolean;
  /** Places that fill a good part of the picture. */
  places?: string[];
}

export interface World {
  bounds: [number, number, number, number];
  /** Outline of the area with house histories, where the visitor can walk. */
  edge?: XY[];
  buildings: Building[];
  streets: Street[];
  walks: Walk[];
  /** Pictures of the plan for the ground shader, see scripts/ground_plan.py: [from year, file]. */
  ground?: { box: [number, number, number, number]; maps: [number, string][] };
  lines: Line[];
  areas: Area[];
  spots: Spot[];
  photos: PhotoSpot[];
  /** One place photographed again and again: ids of photographs, oldest first. */
  series: { id: string; title: string; text: string; stops: string[] }[];
}

/** Height grid: height = offset + scale * value, value at (x0 + i * step, y0 + j * step), rows run south to north. */
export interface Grid {
  x0: number;
  y0: number;
  step: number;
  nx: number;
  ny: number;
  scale: number;
  offset: number;
  file?: string;
  /** Files from the year each holds. */ eras?: [number, string][];
  quay?: XY[];
  deck?: number;
}

export type EntryKind =
  | "directory"
  | "telephone"
  | "plan"
  | "photo"
  | "news"
  | "book"
  | "census"
  | "court"
  | "vital"
  | /** Shops photographed street by street in 1984. */ "survey";

export interface Entry {
  year: number;
  to?: number;
  kind: EntryKind;
  who?: string;
  /** The name is made up: from 1957 on the real names of people are left out (scripts/publish_histories.py). The page says so wherever it shows one. */
  made?: boolean;
  work?: string;
  /** A sentence for the reader. */
  text: string;
  /** Words exactly as printed, checked against the scan when `checked` is true. */
  quote?: string;
  checked?: boolean;
  src: string;
  page?: number;
  basis: Basis;
  /** How the record was tied to this house, when it is not printed. */
  why?: string;
  /** Householder, boarder and so on, as the directory says. */
  tenure?: string;
  /** Address as printed. */
  address?: string;
  /** Every record of this person at this address: year, source, page, words as printed (machine-read, not all checked), trade that year. Without page and words where the name is made up. */
  seen?: [number, string, number | null, string | null, string?][];
}

export interface Place {
  id: string;
  /** What people knew it as: "Ayre’s bakery". */
  name?: string;
  /** What it was called, by years: [from, to, name]. Where this is given, `name` only heads the whole history; an empty list means that the place never had a name we know. */
  names?: [number, number, string][];
  title: string;
  /** Addresses by year: [from, to, address]. */
  addresses: [number, number, string][];
  summary?: string;
  summarySrc?: Cite[];
  entries: Entry[];
}

export interface Source {
  id: string;
  title: string;
  year?: number;
  holder: string;
  url: string;
  rights: string;
  pageUrl?: boolean;
  /** Page to open when no other is given: the sheet of a plan. */ page?: number;
}

/** An event on the timeline: a fire, a new tramway, a clearance. */
export interface Moment {
  year: number;
  date?: string;
  title: string;
  text: string;
  src: string;
  page?: number;
  at?: XY;
  place?: string;
}

/** A plan sheet used as the small map. `m` turns metres (x, y) into fractions of the image: u = a x + b y + c, v = d x + e y + f. */
export interface PlanSheet {
  year: number;
  label: string;
  /** Our own drawing, because the scan may not be shown. */ drawn?: boolean;
  image: string;
  m: [number, number, number, number, number, number];
  aspect: number;
  src: string;
  page: number;
}

export interface Timeline {
  plans: PlanSheet[];
  moments: Moment[];
  /** Years with a directory, telephone book or newspaper that names people here. */ named: number[];
}

/** One line of the name finder: name, occupation, first and last year, place id, and 1 when the name is made up. */
export type NameRow = [string, string, number, number, string, 1?];
export interface Names {
  rows: NameRow[];
  /** Every numbered address a place has had: [from, to, address]. */ places: Record<
    string,
    [number, number, string][]
  >;
}
