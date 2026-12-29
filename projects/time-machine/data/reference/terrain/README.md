# Ground, modern map and plan position

Made by `scripts/build_terrain.py`. Positions are metres east (x) and north (y) of 47.5615 N, 52.7122 W. Heights are metres above mean sea level today.

| File | What it holds | Made from | Good to |
|---|---|---|---|
| `historic-ground` | Ground about 1914 with quays and piers, 700 x 700 m, every 2 m | 2020 lidar; the 1914 plan where the ground has changed | 0.3 m on unchanged ground and quays; about 1 m on the remade hill, 4 m at worst |
| `modern-ground` | Ground in 2020, same grid | 2020 lidar | 0.3 m |
| `wide-ground` | Hills and the Narrows in 2020, 12 x 12 km, every 25 m | 2020 lidar | 0.9 m; cliffs up to 8 m |
| `osm-buildings.geojson`, `osm-roads.geojson` | Buildings, roads and shore today | OpenStreetMap, 26 December 2026; ground and roof heights from the lidar | 1 to 3 m |
| `plan-transform.json` | From sheet pixels (200 dpi) to metres | Corners of buildings that still stand | see Position |
| `spot-heights.json` | Every height printed on sheet 7, beside the lidar | Plans of 1880, 1893, 1914 and 1925 | see Heights on the plan |
| `hillshade.png` | Check picture: 1914 beside today | | |

Each grid is a `.json` header and a `.bin` of 16-bit numbers; the header says how to read it. A height of -4 marks water. It is not a depth.

## Which ground for which year

| Years | Hill north of New Gower Street | Harbour |
|---|---|---|
| to 1966 | `historic-ground` | 1914 quay line. In 1856 the quays stood roughly 5 to 30 m farther in |
| 1966 to about 1980 | `historic-ground` without houses; `modern-ground` at City Hall (1970) and Livingstone Street (by 1968) | filled by September 1968: `modern-ground` |
| from the early 1980s | `modern-ground`, but not the arena's hollow: it opened in May 2001 and the ground there before is not known | `modern-ground` |

- **Hill:** 5 hectares were remade. Block 42 was at about 19 m and is now at 16, block 43B 21 and now 16, the arena site 20 and now 12. Dated steps with quotes are in `historic-ground.json` under `since_then`.
- **New Gower Street** kept its level. It was widened to the north in the 1970s: from Cuddihy's Lane eastward the middle of today's north carriageway is 4 to 8 m behind the old shop fronts.
- **Harbour Drive** is on fill. Today's edge is 26 to 72 m beyond the 1914 quay.
- **Sea:** high water is now 0.37 m above mean sea level. About 1914 it was near +0.2 m, because the sea was lower (the gauge's rise since 1957, carried back).

## Heights on the plan

- Their zero is 1.19 m below mean sea level today. The plans say only "H.W.= 6' L.W.= 0'". Charts of 1856 and 1862 give 6 feet as the rise of spring tides, so zero is most likely low water of spring tides.
- Eight of the nine street corners below 100 feet are within 1.6 m of the lidar. (60') at Carter's Hill is 3.8 m too low.
- In the upper town the figures are 3 to 9 m too high, on streets whose old houses still stand. So (147') and (151') are not used.
- The climb from Water Street (5 m) to Wickford Street (38 m) is therefore 33 m, not the 38 m the figures give.

## Position

- **1914:** one scale and one turn from 80 building corners. They miss by 1.2 m (rms) from Water Street to Duckworth Street, and by 2.2 m north of the sheet, where the only old houses left are. The four street crossings used before missed by 3.2 and 7.2 m.
- **1925:** tied to the 1914 sheet, which it was traced from. It misses by 1.4 m on 30 corners.
- **Other years:** take them to 1914 first with `data/plan/align.json`.
- **Also in the file:** maps of 1856 and 1922 and an air photo of 1948, each with its misfit. The photo is no good west of Cuddihy's Lane.

## What is estimated or guessed

- **The remade hill** (`estimated` in `historic-ground.json`). No survey of it was found. Streets run at an even grade between ends that still exist, and lots are smooth between streets. The same method on unchanged ground near by missed by 0.9 to 1.2 m (rms). A photo of the 1960s, taken from New Gower Street just west of Barter's Hill, agrees 63 m up the slope but shows the yards right behind the shops 0.5 to 1 m higher than the grid.
- **The bank south of Codner's Lane** is where the plan draws it. Its height, up to 4 m, is a guess.
- **Quays and piers** are at 1.55 m, give or take 0.3. The plan puts them 4 feet above high water, and the old quay line is at 1.5 m today.
- **Quays beyond the sheet** come from W. P. Ryan's map of 1922, good to 3 to 5 m.

To replace the estimate with real heights, ask the City of St. John's Archives (archives@stjohns.ca, by appointment) for these. We have seen only their titles, in the [map guide](https://www.stjohns.ca/media/u3codmyu/guide-to-the-holdings-maps-2025-1.pdf): H 261 "Contour Plan of Site Proposed New City Hall" (1959), H 445 "Plan and profile of Duckworth and New Gower Streets" (1912), H 551 "Profile of Dammerill's Lane", L 017 "City of St. John's Topographic Map" (1967).

## Sources and licences

- **Lidar:** Natural Resources Canada, [HRDEM](https://open.canada.ca/data/en/dataset/957782bf-847c-4644-a757-e383c0057995), St. John's 2020. Credit it with "Contains information licensed under the Open Government Licence - Canada".
- **OpenStreetMap:** © OpenStreetMap contributors, ODbL 1.0.
- **Building corners for the fit:** City of St. John's, map.stjohns.ca. No licence stated; only the corners used are listed here.
- **Sea level:** Canadian Hydrographic Service station 00905, Natural Resources Canada benchmark 49F75K, PSMSL station 393.
- **Plans and old maps:** see `web/public/credits.html`. The scans themselves are not in the public copy.

## Rebuild

`python3 scripts/build_terrain.py` needs numpy, scipy, opencv-python, shapely, pyproj, rasterio and `pdftoppm`. It fetches 26 MB (lidar windows and one OpenStreetMap query) into `sources/terrain/`, or into `$TERRAIN_CACHE`. The last picture, `hillshade.png`, also needs the scan of the 1914 plan (`sources/plans/1914/1914.pdf`), which is not in the public copy; everything else is written before that.
