import type { XY } from "../../../data/types";
import { END } from "../../../years";

/** Years of the insurance plans, and the year from which each is taken to hold. Between two plans nobody says when a hydrant was moved, so the change falls about half way, except that the harbour front was rebuilt in the 1960s. */
const PLANS = [1880, 1889, 1893, 1914, 1925, 1946, 1968] as const,
  FROM = [1862, 1885, 1893, 1904, 1920, 1935, 1957, END];
export type PlanYear = (typeof PLANS)[number];
export interface Hydrant {
  at: XY;
  from: number;
  to: number;
  ways: 1 | 2 | 3;
  plans: [PlanYear, PlanYear];
}

const H = (first: PlanYear, last: PlanYear, x: number, y: number, ways: 1 | 2 | 3): Hydrant => ({
  at: [x, y],
  from: FROM[PLANS.indexOf(first)],
  to: FROM[PLANS.indexOf(last) + 1],
  ways,
  plans: [first, last],
});
/** Hydrants read from the plans: first and last plan that shows each, and where, as the mean of all its plans. The mark is a circle some metres wide, so the true place is the nearest kerb. The plans print how many hoses each took. */
export const HYDRANTS: Hydrant[] = [
  H(1914, 1968, -141, -46.5, 3),
  H(1880, 1946, -94.7, -80.7, 3),
  H(1946, 1946, -78, 72.6, 2),
  H(1946, 1946, -72.5, -4.1, 2),
  H(1914, 1946, -66.7, 63, 2),
  H(1914, 1914, -35.3, 22.2, 3),
  H(1925, 1946, -11.1, 10.8, 3),
  H(1925, 1968, -31.4, 133.8, 2),
  H(1925, 1946, -26.7, -28.9, 2),
  H(1880, 1893, -12, -119.2, 1),
  H(1914, 1968, -15.6, -128.3, 2),
  H(1925, 1968, 21, -151.1, 2),
  H(1946, 1946, 20.9, 157, 2),
  H(1880, 1889, 26.8, -42.5, 1),
  H(1893, 1968, 27.9, -49.8, 2),
  H(1880, 1914, 33.9, 170.1, 1),
  H(1925, 1968, 55.5, 162, 1),
  H(1880, 1914, 67.9, 35.6, 1),
  H(1925, 1968, 57, 37.3, 2),
  H(1925, 1968, 71.1, -182.4, 2),
  H(1914, 1925, 74.6, 108, 2),
  H(1880, 1893, 83.2, 90.8, 1),
  H(1914, 1968, 92.2, -11, 3),
  H(1925, 1968, 152.5, 69.2, 2),
  H(1914, 1968, 97.5, 80.7, 3),
  H(1880, 1968, 104.4, -122, 3),
  H(1893, 1968, 142.8, -24, 3),
  H(1880, 1889, 158.6, 4.1, 1),
  H(1880, 1889, 184, 40.5, 1),
  H(1893, 1968, 202, 65.1, 3),
  H(1893, 1946, 243, 34.3, 3),
  H(1893, 1968, 169, -86, 3),
  H(1880, 1914, 161.9, 114.3, 1),
  H(1946, 1968, 162.4, 126.1, 2),
  H(1880, 1889, 139.8, -181.3, 1),
  H(1880, 1889, 141.2, -150.3, 1),
  H(1914, 1925, 144, -157, 1),
  ...(
    [
      [153.4, -152.6],
      [199.5, -122.9],
      [229.4, -41.6],
      [253.7, 26.4],
    ] as XY[]
  ).map(([x, y]) => ({ ...H(1968, 1968, x, y, 3), from: 1966 })),
];

export interface AlarmBox {
  at: XY;
  from: number;
  to: number;
  no: string;
  where: string;
}
/** Street boxes of the Gamewell fire alarm. The numbers are printed on the plans and in the lists of the directories. */
export const ALARMS: AlarmBox[] = [
  {
    no: "26",
    where: "Duckworth Street at the corner of New Gower Street",
    at: [104.5, 84.2],
    from: 1893,
    to: 1935,
  },
  {
    no: "1331",
    where: "Duckworth Street at the corner of New Gower Street",
    at: [104.5, 84.2],
    from: 1935,
    to: 1990,
  },
  {
    no: "31",
    where: "Water Street, foot of Adelaide Street",
    at: [112.6, -65.3],
    from: 1893,
    to: 1935,
  },
  { no: "1332", where: "George Street at Adelaide Street", at: [83, -44.7], from: 1935, to: 1990 },
  {
    no: "32",
    where: "New Gower Street at the corner of Queen Street",
    at: [-23.4, -114.6],
    from: 1893,
    to: 1920,
  },
  {
    no: "32",
    where: "New Gower Street at the corner of Queen Street",
    at: [-20.5, -118.3],
    from: 1920,
    to: 1935,
  },
  {
    no: "1342",
    where: "New Gower Street at the corner of Queen Street",
    at: [-20.6, -118.4],
    from: 1935,
    to: 1990,
  },
  { no: "227", where: "Lime Street and Wickford Court", at: [-64.4, 70.4], from: 1896, to: 1957 },
  { no: "314", where: "Barter’s Hill, centre", at: [-129, -39.8], from: 1908, to: 1935 },
  { no: "2114", where: "Barter’s Hill", at: [-130.2, -39.4], from: 1935, to: 1990 },
  { no: "1325", where: "Water Street, east of Beck’s Cove", at: [212, 83.3], from: 1935, to: 1990 },
];
