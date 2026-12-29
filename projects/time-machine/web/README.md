# St. John's Time Machine

A walkable model of New Gower Street, Barter's Hill, Carter's Hill and Water Street, 1850 to 2027. Nearly every house comes from an insurance plan or town map, and clicking one shows who is known to have been there, with a source for each line. From 2026 on the rest of St. John's and Mount Pearl is there too, as today's map has it: its roads, and a white box for every house nobody has looked up yet.

![The same corner of New Gower Street in 1864, 1890, 1912, 1938, 1955 and 1975](docs/one-corner-1864-1975.jpg)

[Two old photographs above the same views in the model](docs/photographs-and-model-1889.jpg). The photographs, taken before 1892 and out of copyright, are nos. 2717 and 2714 of the Geography Collection, Archives and Special Collections, Memorial University Libraries.

## Run it

Needs Node 22.12 or later.

```
cd web
npm install
npm run dev        # http://localhost:5190
npm run build      # makes dist/, ready to publish on any web server, in any folder
```

Drag to look, W A S D or the arrow keys to walk, Shift to hurry. Click a house to hover round it: drag turns it, the wheel or two fingers bring it nearer, and Esc takes you back. Beside it you read what it was called that year, its address, how sure we are who was there, and the whole record. Click a person or vehicle for what it is.

The slider changes the year. The dial in the corner turns the weather, from sun to evening and on, and the snowflake in its middle makes it winter. The buttons at the top have their names in the tooltips; `H` hovers round the house ahead and `M` goes up in the air. "Photographs" puts you where a photographer stood and lets you wipe between the picture and the model. "What is known" colours each house by how it is known. The address keeps the year and the open house, so a copied link such as `?year=1908&house=43B-newgower-18` shows the same thing.

The search finds names, trades and houses the site knows, and under them every other address, road and named building in St. John's and Mount Pearl. Each line says whether a place has been looked up. The map's line comes first only when somebody types the whole name of a street the records do not have. An address nobody has looked up opens in 2026: the house on its road, with a card that says it has not been looked up yet and the little the map tells. A number the map does not have is marked in red on the road, where it would be. Such a link reads `?year=2026&address=54+Hopedale+Crescent`. The map is about 1.2 MB and is fetched when somebody searches or goes to 2026. The land beyond the hills, another 0.5 MB, comes when somebody goes there.

## Where the facts come from

| What                                         | Source                                                                                                                                                                                                                                                                                                                                                                | File                                                                    |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| Outline, height, wall and roof of each house | Insurance plans of 1880, 1889, 1893, 1914, 1925, 1946 and 1968, and the town plans of 1846 and 1856                                                                                                                                                                                                                                                                   | `data/plan/<year>/<block>.txt`                                          |
| Houses standing today                        | OpenStreetMap, with heights from the federal lidar survey                                                                                                                                                                                                                                                                                                             | `data/reference/terrain/osm-buildings.geojson`, `data/plan/modern.json` |
| The rest of today's city, from 2026 on       | [Overture Maps](https://overturemaps.org/): numbers from Statistics Canada's National Address Register, houses and roads from OpenStreetMap, Microsoft and TomTom. Heights from the federal lidar survey, spellings from the [street directory](https://www.elections.gov.nl.ca/files/Print-Version-Street-Dir-Apr-8-2025.pdf) of Elections Newfoundland and Labrador | `scripts/build_today.py`, `public/today/`                               |
| The rest of the town in other years          | W. P. Ryan's city map of 1922, and landmarks one by one                                                                                                                                                                                                                                                                                                               | `scripts/blender/harbour/town.py`, `data/plan/around/landmarks.json`    |
| Looks seen in a photograph                   | Named photographs                                                                                                                                                                                                                                                                                                                                                     | `data/plan/looks.json`, `data/reference/house-types.json`               |
| Dates of clearance                           | Directories of 1960 to 1968                                                                                                                                                                                                                                                                                                                                           | `data/plan/dates.json`                                                  |
| Who lived where                              | City directories, telephone books and newspapers                                                                                                                                                                                                                                                                                                                      | `data/histories/`, and the index the scripts build                      |
| Streets, paving, lamps, wires                | Notes with sources                                                                                                                                                                                                                                                                                                                                                    | `data/plan/paving.json`, `data/reference/streets.json`                  |
| Dress                                        | Photographs and texts, 70 kinds of people                                                                                                                                                                                                                                                                                                                             | `data/reference/dress.json`                                             |

## The score

The panel says how sure we are who was in the house in the year on the slider, from 0 to 100. A quarter of the score is for the building and three quarters are for the names. Of all that is known about the names, the best finding counts. The rules are in `src/data/known.ts`.

| The building                                | Counts for                                                                                                                                                                                                                                    |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| On a plan within two years                  | 99%                                                                                                                                                                                                                                           |
| Between two plans that both show it         | 90%                                                                                                                                                                                                                                           |
| Outside the years any plan shows it         | 90% when a source prints the year it went up or came down. Otherwise 85%, and 3% less for every year to the nearest plan, but never under 25%. For a later building that is on no plan at all, the nearest year a source gives counts instead |
| A plain house where no plan has been traced | 10%, and nothing for names                                                                                                                                                                                                                    |

| The names                                                             | Count for                                                                                                                                     |
| --------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| A list of that very year has them                                     | 97%                                                                                                                                           |
| Lists before and after have the same name, at most 32 years apart     | 92%, and 3 points less for every year to the nearer list, but never under 45%. A directory in between that only has other names takes 15% off |
| The name is known for those years from a history or an old photograph | 85%                                                                                                                                           |
| The same, but some years off                                          | 75%, and 15% less for every year                                                                                                              |
| The map of today has the name                                         | 85%, and 5% less for every year before 2026                                                                                                   |
| Only the nearest list has a name                                      | 75%, and 15% less for every year                                                                                                              |
| A sign in a photograph has the name                                   | 70%                                                                                                                                           |
| Only the name of the building is known, such as an office block       | 40%                                                                                                                                           |
| Only the trade is told, because the name is redacted                  | 40%, and half of what a nearest list counts when it is some years off                                                                         |

A name that only most likely belongs to the address counts for about a fifth less. From 85 the panel says "Well documented", from 60 "Fairly sure", from 35 "Patchy", and below that "Little known". Where the heading is a made-up name it says "Redacted name", and the names count for nothing. Years after 2026 count as 2026, because no list is newer. The slips pasted over the plan of 1893 are from some time between 1902 and about 1911, so they never count as a plan within two years.

A house that is only on today's map has 25: the whole quarter for the building, and nothing for names. Where the house is only likely, it has 20. A number without a house has none.

## What is a guess

- Paint, trim and windows, unless a photograph shows them. The house panel says which.
- The year a house went up or came down, when all we know is that one plan has it and the next does not. The middle year is used.
- 1850 to 1879 north of New Gower Street. No plan of those years draws the houses one by one, so those of 1880 stand in from the start.
- Houses east of the main plan sheet before the fire of 1892. The plans of that side from before the fire have not been traced, so a plain older house stands on each plot of 1914.
- The plain houses far off. They come from the city map of 1922 and, for later ones, the height survey of 2020. The years they went up and came down are partly spread at random.
- The white boxes of 2026. Each is the outline on the map made into one rectangle or a few, and a terrace is parted half way between its numbers. The roof is as high as the lidar of 2020 saw it. It saw 94 in 100; the height of the others is a guess, and their cards say so. A road is as wide as roads of its kind mostly are.
- Whose number it is, where the register puts a number beside the houses, as it does for four in ten. The number goes to the nearest house within 30 m, but rather to one without a number, and not across the road when the odd and even numbers around tell the side. Tried on numbers whose house is known, this finds the right house for 90 in 100. Where the next house is hardly farther off, it is right for 80 in 100. Such a number stands in brackets on the roof, and its card says "Most likely this house". There are 10,851 of them among 60,274; another 1,206 have no house.
- The people in the street. They are nobody in particular. Figures stand in for years that have none of their own, and their cards say so.
- House numbers before 1889.

Written histories cover 137 houses on New Gower Street, Barter's Hill, Carter's Hill, Adelaide, Lime and James Streets and Dammerill's Lane. Some well-known buildings, such as the Murray Premises and the General Post Office, and many newer ones have a short paragraph too. Most other houses on the main plan sheet show who the directories list there, with pages. Past its edge almost nobody has been looked up, and the panel says so.

## Change something

Run these from the project folder, the one above `web/`. The public copy leaves out the scans (`sources/`), the search index (`data/index/`) and the scripts that make it, because the rights to many scans are not cleared. Most of these commands need them. Without them `make_photos.py`, `make_light.py`, `pack_terrain.py`, `blender/harbour/landmarks.py` and `build_today.py`, which fetches what it needs, still run, and so does the site itself.

```
python scripts/build_index.py && python scripts/index_street_directories.py   # the search index, from the scanned text; not in the public copy
python scripts/build_histories.py candidates       # who the directories put in each house; run after the index
python scripts/build_world.py                      # houses, streets and ground, from data/plan
python scripts/build_histories.py publish          # histories, names and sources; run after build_world
python scripts/make_plan_maps.py 1946 1968 2026    # the small maps for years whose scans may not be shown
python scripts/make_light.py                       # half-size pictures for phones; run after changing a texture, sky or figure
python scripts/build_today.py                      # today's map of the whole city; run after blender/harbour/land.py, because the boxes stand on that ground
```

The scripts need Python 3.13 with numpy, opencv, scipy, shapely, pyproj, rasterio and pillow. `build_today.py` also needs duckdb. For a newer map change `RELEASE` in it and delete `sources/overture/`. The figures also need numba, reading the plans needs `pdftoppm` (from poppler), and ships, vehicles, plants and a body used for the first time need Blender. Pictures for checking: `node tools/shot.mjs VIEWS.json --out DIR`. New people: read the top of `scripts/blender/people.py`.

## Publish

The built site goes to https://mitchellhynes.com/time-machine/. The steps are in `.github/scripts/time-machine-deployment.md` of the `ecumene/ecumene` repository. `index.html` holds the name, picture (`public/share.jpg`) and text shown when the link is shared. `npm run build` compresses the models and leaves out photographs that are on hold (`tools/publishable.mjs`). A phone downloads about 16 MB before the visitor can walk, a computer about 45 MB.

## Rights

- The scans of 1946 and 1967–68 are not shown here, because their rights are not cleared. The small maps for those years are our own drawings.
- The photographs on show, their cameras, credits and rights are listed in `scripts/make_photos.py`, which writes `data/plan/photos.json`, `data/plan/series.json` (one place through the years) and their sources. Only pictures taken before 1949 (out of copyright in Canada) or under a Creative Commons licence are in it. The survey photographs of 1984 and the City Archives pictures have no such licence: facts were taken from them, the pictures are not shown. `node tools/photos.mjs OUT [ids]` saves each photograph beside the model to check a camera. A photograph marked `hold` stays out of `npm run build`.
- `public/credits.html` credits everything the site is made from. Keep it up to date.
- Today's map of the city: adapted from Statistics Canada, National Address Register, 2024. This does not constitute an endorsement by Statistics Canada of this product. Its [Open Licence](https://www.statcan.gc.ca/en/terms-conditions/open-licence) lets anybody publish and change the addresses, but not link them with other data to find out who a person, business or organization is. Houses and roads are under the ODbL, and so are the files made from them, `public/today/boxes.bin` and `public/today/roads.bin`.
- Lidar: Open Government Licence – Canada. Map data: © OpenStreetMap contributors, ODbL.
- Bodies of the people and horses: Microsoft Rocketbox, MIT. Every part is listed in `public/models/LICENSES.json`.
- The insurance plans of 1880 to 1925 in `public/plans/` are small scans from the City of St. John's Archives, which offers them for research and education.
- From 1957 on (`OPEN` in `scripts/publish_histories.py`) the real names of people are left out, because they or their children may still be alive. The site shows a made-up name instead, which is in none of the directories, marks it "Redacted name", and says that it is made up. Firms keep their names, and a shop called after a person shows only its trade. The real lines are in `data/histories/candidates/` and `data/histories/withheld/`, which git ignores: never commit or share them.
- For private people from 1940 to 1956 the entries give name, trade and address. `said` in `scripts/publish_histories.py` takes telephone numbers, wives' names and neighbours out of the printed lines they quote.
