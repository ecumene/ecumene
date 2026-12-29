import type { ReactNode } from "react";

/** One arm of the snowflake with its barbs; the flake is six of them. */
const ARM = "M12 12V2.400M9.100 4 12 6.700 14.900 4";
const CLOUD =
  "M7.200 16.500h9.900a3.900 3.900 0 0 0 .5-7.770A5.800 5.800 0 0 0 6.500 8.900a3.850 3.850 0 0 0 .7 7.600z";

/** Drawn with the pen of the plans: even ink lines, and the plans' own washes where something is filled in. */
const DRAWN = {
  fair: (
    <>
      <circle cx="12" cy="12" r="4.300" className="gold" />
      <path d="M12 1.800v3M12 19.200v3M1.800 12h3M19.200 12h3M4.800 4.800l2.100 2.100M17.100 17.100l2.100 2.100M4.800 19.200l2.100-2.100M17.100 6.900l2.100-2.100" />
    </>
  ),
  evening: (
    <>
      <path
        d="M20 14.600A8.300 8.300 0 1 1 9.400 4a6.700 6.700 0 0 0 10.600 10.600z"
        className="gold"
      />
      <path d="M17.800 3.200v4.600M15.500 5.500h4.600" />
    </>
  ),
  overcast: <path d={CLOUD} transform="translate(0 .6)" className="grey" />,
  rain: (
    <>
      <path d={CLOUD} transform="translate(0 -2.900)" className="grey" />
      <path d="M8.300 16.600 7 20.800M12.600 16.600l-1.300 4.200M16.900 16.600l-1.300 4.200" />
    </>
  ),
  fog: (
    <path d="M3.500 6.500h10M16.500 6.500h4M3.500 10.300h3.500M10 10.300h10.500M3.500 14.100h12M18.500 14.100h2M5.500 17.900h4.500M13 17.900h7.500" />
  ),
  morning: (
    <>
      <path d="M6.700 17.500a5.300 5.300 0 0 1 10.600 0z" className="gold" />
      <path d="M1.800 17.500h20.400M12 5.800v3.300M4.100 9.300l2.400 2.200M19.900 9.300l-2.400 2.200M6.500 20.800h11" />
    </>
  ),
  snow: (
    <>
      {[0, 60, 120, 180, 240, 300].map((a) => (
        <path key={a} d={ARM} transform={`rotate(${a} 12 12)`} />
      ))}
    </>
  ),
  walk: (
    <>
      <circle cx="13.300" cy="4.200" r="2.100" className="ink" />
      <path d="M12.800 8 10.900 13.700l3.400 3 .6 5M10.900 13.700l-1.100 3.700-3.300 4M12.800 8l2.900 3.300 3.100.6M12.800 8 9.300 9.700l-1.200 3.200" />
    </>
  ),
  orbit: (
    <>
      <path d="M7.600 14.600V9.300L12 5.500l4.400 3.800v5.300z" className="gold" />
      <path d="M5 11.700C3 12.700 1.900 14 1.900 15.300c0 2.700 4.500 4.600 10.100 4.600s10.100-1.900 10.100-4.600c0-1.300-1.100-2.600-3.100-3.600M22.300 11.300l-3.500.1.500 3.400" />
    </>
  ),
  air: (
    <>
      <path d="M2.300 8.100C5 4.900 9 5.200 12 9.600c3-4.400 7-4.700 9.700-1.500" />
      <path d="M4.500 14.300h6v5.500h-6zM13.500 14.300h6v5.500h-6z" className="gold" />
    </>
  ),
  photos: (
    <>
      <path d="M3 7.500h4.200l1.500-2.700h6.600l1.500 2.700H21v11.700H3z" />
      <circle cx="12" cy="13" r="3.700" className="blue" />
    </>
  ),
  known: (
    <>
      <path d="M3.500 4h5v4h-5z" className="a" />
      <path d="M3.500 10h5v4h-5z" className="b" />
      <path d="M3.500 16h5v4h-5z" className="c" />
      <path d="M12 6h8.500M12 12h8.500M12 18h8.500" />
    </>
  ),
  sound: (
    <>
      <path d="M3 9.200h4L12 5v14l-5-4.200H3z" className="grey" />
      <path d="M15 9.200a4 4 0 0 1 0 5.600M17.700 6.500a7.800 7.800 0 0 1 0 11" />
    </>
  ),
  quiet: (
    <>
      <path d="M3 9.200h4L12 5v14l-5-4.200H3z" className="grey" />
      <path d="m15.500 9.400 5.200 5.200M20.700 9.400l-5.200 5.200" />
    </>
  ),
  help: (
    <>
      <path d="M8.300 8.600a3.800 3.800 0 1 1 5.900 3.200c-1.500 1-2.200 1.700-2.200 3.400" />
      <circle cx="12" cy="18.700" r=".9" className="ink" />
    </>
  ),
} satisfies Record<string, ReactNode>;
export type IconName = keyof typeof DRAWN;

export const Icon = ({ name }: { name: IconName }) => (
  <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
    {DRAWN[name]}
  </svg>
);
