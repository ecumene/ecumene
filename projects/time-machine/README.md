# St. John's Time Machine

Walk New Gower Street, Barter's Hill, Carter's Hill and Water Street in St. John's, Newfoundland, in any year from 1850 to 2027. Click a house to explore the evidence for who lived or worked there. In 2026 and 2027, you can also search the wider map of St. John's and Mount Pearl. A white building marks a place whose history has yet to be researched.

**See it at https://mitchellhynes.com/time-machine/**

![The same corner of New Gower Street in 1864, 1890, 1912, 1938, 1955 and 1975](web/docs/one-corner-1864-1975.jpg)

## Run it

Needs Node 22.12 or later.

```
cd projects/time-machine/web
npm install
npm run dev        # http://localhost:5190
npm run build      # makes dist/, ready to publish on any web server, in any folder
```

It is an npm project of its own, like `projects/office`, and not part of the repository's yarn workspaces. How it gets onto the website is in [time-machine-deployment.md](../../.github/scripts/time-machine-deployment.md).

## What is here

| Folder            | What it holds                                                                                                                                                   |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `web/`            | The site, in React and three.js, with its models, pictures and sounds. [Its guide](web/README.md) says where the facts come from and what is a guess.           |
| `data/plan/`      | The houses, traced from insurance plans and town maps year by year, and today's buildings, the landmarks in the distance and the photographs with their cameras |
| `data/histories/` | The written histories of the houses, with their sources                                                                                                         |
| `data/reference/` | Heights of the ground, streets, dress and the list of sources                                                                                                   |
| `scripts/`        | The Python scripts that turn all this into what the site loads                                                                                                  |

## What is not here

The full scans of the plans, directories and newspapers, the text read from them apart from short quoted lines, and the search index. They are large, and the rights to many of them are not cleared. The site runs and builds without them, but most of the scripts need them. Some research notes that these files mention were left out too: `data/reference/maps.json`, `houses.json` and `photos-memorial.json`, and `data/findings/`.

The real names of people from 1957 on are left out as well, because they or their children may still be alive. The names in their place are made up, and the site marks each of them "Redacted name". Businesses keep their own names.

## Rights

The code is under the [licence of this repository](../../LICENSE). Everything else keeps its own terms:

- **The wider map** in `web/public/today/` uses [Overture Maps](https://overturemaps.org/). Addresses are adapted from Statistics Canada, National Address Register, 2024. This does not constitute an endorsement by Statistics Canada of this product. The [credits](web/public/credits.html) list the data providers and terms for the addresses, buildings and roads.
- **Buildings and roads of today** are © OpenStreetMap contributors, under the [Open Database Licence](https://opendatacommons.org/licenses/odbl/). That covers `data/reference/terrain/osm-*.geojson`, `data/plan/modern.json` and what is made from them.
- **Outlines of some large buildings** in `data/plan/around/landmarks.json`, and the corners used to place the old plans, are from the [City of St. John's map](https://map.stjohns.ca/), which states no licence. The newest coastline and a few outlines in that file are from OpenStreetMap.
- **Small pictures of the plans of 1880 to 1925** in `web/public/plans/`, and the lines of the 1914 plan in `data/reference/terrain/hillshade.png`, are made from scans of the City of St. John's Archives, which offers them for research and education. The maps of 1946, 1968 and 2026 are our own drawings.
- **Heights** contain information licensed under the [Open Government Licence – Canada](https://open.canada.ca/en/open-government-licence-canada).
- **Photographs** in `web/public/photos/` each have a credit and a licence in `data/plan/photos.json`. Some may not be used commercially.
- **Bodies of the people and horses** are from Microsoft Rocketbox, under the MIT licence. Every part is listed in `web/public/models/LICENSES.json`.
- **Surfaces, skies and sounds** were given to everyone (CC0) or are in the public domain. `web/public/credits.html` and `web/public/sounds/LICENSES.json` name them.
- **The tracings, histories and pictures of the model** are the project's own work and have no licence yet, so please ask first.
