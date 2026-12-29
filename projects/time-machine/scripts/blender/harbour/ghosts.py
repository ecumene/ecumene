"""Takes away far houses that only a tree keeps standing today.

  python ghosts.py OUTLINES.json      after roofs.py. Changes web/public/models/harbour/town.bin in place; running it twice changes nothing more.

roofs.py lets a house of the 1922 map stand until today where the lidar of 2020 is high enough there, and a treetop is. OUTLINES.json holds the City of St. John's building outlines (map.stjohns.ca) as [[id, [ring, ...]], ...]
in the site's metres. A house with less than a fifth of its ground inside any outline of today, and more than 1.5 m from the nearest, went between 1948 and 1975 like the others whose year is not known, and gets its height from its neighbours."""
import json, math, pathlib, struct, sys
import numpy as np
from scipy.spatial import cKDTree
from shapely import STRtree
from shapely.geometry import Polygon
ROOT = pathlib.Path(__file__).resolve().parents[3]; TOWN = ROOT / "web/public/models/harbour/town.bin"; SIZE, LATER, END = 14, 1923, 2028


def outlines(path):
    near = [f["geometry"]["coordinates"] for f in json.loads((ROOT / "data/reference/terrain/osm-buildings.geojson").read_text())["features"] if f["geometry"]["type"] == "Polygon"]
    rings = [c[0] for c in near] + [r for _, rs in json.loads(pathlib.Path(path).read_text()) for r in rs if len(r) > 3]; return [p for p in (Polygon(r).buffer(0) for r in rings) if not p.is_empty]


def main():
    now = outlines(sys.argv[1]); tree = STRtree(now); raw = bytearray(TOWN.read_bytes()); rng = np.random.default_rng(8); real, gone = [], []
    for o in range(0, len(raw), SIZE):
        x, y, a = struct.unpack_from("<hhH", raw, o); x, y, a, b, turn = x / 4, y / 4, (a & 4095) / 10, raw[o + 6] / 5, raw[o + 7] / 256 * math.pi
        if raw[o + 12] + 1850 >= LATER or raw[o + 13] + 1850 < END: continue
        c, s = math.cos(turn), math.sin(turn); q = Polygon([(x + c * u * a - s * v * b, y + s * u * a + c * v * b) for u, v in ((1, 1), (-1, 1), (-1, -1), (1, -1))])
        lost = sum(now[j].intersection(q).area for j in tree.query(q)) < .2 * q.area and min(q.distance(now[j]) for j in tree.query_nearest(q)) > 1.5; (gone if lost else real).append((o, x, y))
    high = np.array([raw[o + 11] for o, *_ in real]); _, near = cKDTree([r[1:] for r in real]).query([g[1:] for g in gone], 9)
    for (o, *_), k in zip(gone, near): raw[o + 11] = min(raw[o + 11], int(np.median(high[k]) * rng.uniform(.86, 1.12))); raw[o + 13] = int(rng.integers(1948, 1976)) - 1850
    TOWN.write_bytes(raw); print(len(real), "old houses still stand;", len(gone), "taken away")


if __name__ == "__main__": main()
