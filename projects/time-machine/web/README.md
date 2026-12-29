# St. John's Time Machine

A walkable model of New Gower Street, Barter's Hill, Carter's Hill and Water Street, 1850 to 2027. Nearly every house comes from an insurance plan or town map, and clicking one shows who is known to have been there, with a source for each line.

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

## Where the facts come from

| What                                         | Source                                                                                              | File                                                                    |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| Outline, height, wall and roof of each house | Insurance plans of 1880, 1889, 1893, 1914, 1925, 1946 and 1968, and the town plans of 1846 and 1856 | `data/plan/<year>/<block>.txt`                                          |
| Houses standing today                        | OpenStreetMap, with heights from the federal lidar survey                                           | `data/reference/terrain/osm-buildings.geojson`, `data/plan/modern.json` |
| The rest of the town                         | W. P. Ryan's city map of 1922, and landmarks one by one                                             | `scripts/blender/harbour/town.py`, `data/plan/around/landmarks.json`    |
| Looks seen in a photograph                   | Named photographs                                                                                   | `data/plan/looks.json`, `data/reference/house-types.json`               |
| Dates of clearance                           | Directories of 1960 to 1968                                                                         | `data/plan/dates.json`                                                  |
| Who lived where                              | City directories, telephone books and newspapers                                                    | `data/histories/`, and the index the scripts build                      |
| Streets, paving, lamps, wires                | Notes with sources                                                                                  | `data/plan/paving.json`, `data/reference/streets.json`                  |
| Dress                                        | Photographs and texts, 70 kinds of people                                                           | `data/reference/dress.json`                                             |

## The score

The panel says how sure we are who was in the house in the year on the slider, from 0 to 100. A quarter of the score is for the building: is it on a plan within two years, between two plans that both show it, or outside the years any plan shows it? Three quarters are for the names: they count most when a list of that very year has them, less when the same name is there before and after it, and less with every year between it and the nearest list. Names that only most likely belong to the address count for a fifth less. The rules are in `src/data/known.ts`.

## What is a guess

- Paint, trim and windows, unless a photograph shows them. The house panel says which.
- The year a house went up or came down, when all we know is that one plan has it and the next does not. The middle year is used.
- 1850 to 1879 north of New Gower Street. No plan of those years draws the houses one by one, so those of 1880 stand in from the start.
- Houses east of the main plan sheet before the fire of 1892. The plans of that side from before the fire have not been traced, so a plain older house stands on each plot of 1914.
- The plain houses far off. They come from the city map of 1922 and, for later ones, the height survey of 2020. The years they went up and came down are partly spread at random.
- The people in the street. They are nobody in particular. Figures stand in for years that have none of their own, and their cards say so.
- House numbers before 1889.

Written histories cover 137 houses on New Gower Street, Barter's Hill, Carter's Hill, Adelaide, Lime and James Streets and Dammerill's Lane. Some well-known buildings, such as the Murray Premises and the General Post Office, and many newer ones have a short paragraph too. Most other houses on the main plan sheet show who the directories list there, with pages. Past its edge almost nobody has been looked up, and the panel says so.

## Change something

Run these from the project folder, the one above `web/`. The public copy leaves out the scans (`sources/`), the search index (`data/index/`) and the scripts that make it, because the rights to many scans are not cleared. Most of these commands need them. Without them `make_photos.py`, `make_light.py`, `pack_terrain.py` and `blender/harbour/landmarks.py` still run, and so does the site itself.

```
python scripts/build_index.py && python scripts/index_street_directories.py   # the search index, from the scanned text; not in the public copy
python scripts/build_histories.py candidates       # who the directories put in each house; run after the index
python scripts/build_world.py                      # houses, streets and ground, from data/plan
python scripts/build_histories.py publish          # histories, names and sources; run after build_world
python scripts/make_plan_maps.py 1946 1968 2026    # the small maps for years whose scans may not be shown
python scripts/make_light.py                       # half-size pictures for phones; run after changing a texture, sky or figure
```

The scripts need Python 3.13 with numpy, opencv, scipy, shapely, pyproj, rasterio and pillow. The figures also need numba, reading the plans needs `pdftoppm` (from poppler), and ships, vehicles, plants and a body used for the first time need Blender. Pictures for checking: `node tools/shot.mjs VIEWS.json --out DIR`. New people: read the top of `scripts/blender/people.py`.

## Publish

The built site goes to https://mitchellhynes.com/time-machine/. The steps are in `.github/scripts/time-machine-deployment.md` of the `ecumene/ecumene` repository. `index.html` holds the name, picture (`public/share.jpg`) and text shown when the link is shared. `npm run build` compresses the models and leaves out photographs that are on hold (`tools/publishable.mjs`). A phone downloads about 16 MB before the visitor can walk, a computer about 45 MB.

## Rights

- The scans of 1946 and 1967–68 are not shown here, because their rights are not cleared. The small maps for those years are our own drawings.
- The photographs on show, their cameras, credits and rights are listed in `scripts/make_photos.py`, which writes `data/plan/photos.json`, `data/plan/series.json` (one place through the years) and their sources. Only pictures taken before 1949 (out of copyright in Canada) or under a Creative Commons licence are in it. The survey photographs of 1984 and the City Archives pictures have no such licence: facts were taken from them, the pictures are not shown. `node tools/photos.mjs OUT [ids]` saves each photograph beside the model to check a camera. A photograph marked `hold` stays out of `npm run build`.
- `public/credits.html` credits everything the site is made from. Keep it up to date.
- Lidar: Open Government Licence – Canada. Map data: © OpenStreetMap contributors, ODbL.
- Bodies of the people and horses: Microsoft Rocketbox, MIT. Every part is listed in `public/models/LICENSES.json`.
- The insurance plans of 1880 to 1925 in `public/plans/` are small scans from the City of St. John's Archives, which offers them for research and education.
- From 1957 on (`OPEN` in `scripts/publish_histories.py`) the real names of people are left out, because they or their children may still be alive. The site shows a made-up name instead, which is in none of the directories, marks it "Redacted name", and says that it is made up. Firms keep their names, and a shop called after a person shows only its trade. The real lines are in `data/histories/candidates/` and `data/histories/withheld/`, which git ignores: never commit or share them.
- For private people from 1940 to 1956 the entries give name, trade and address. `said` in `scripts/publish_histories.py` takes telephone numbers, wives' names and neighbours out of the printed lines they quote.
