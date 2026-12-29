#!/usr/bin/env python3
"""Copy the ground made by build_terrain.py to the website.

  ground.json, ground-YEAR.bin   the 700 x 700 m round the streets, 2 m grid, once for every time it was reshaped
  hills.json/.bin                the hills round the harbour today, 25 m grid

  python3 scripts/pack_terrain.py      needs numpy, shapely"""
import json, pathlib
import numpy as np
from shapely import contains_xy, distance, points
from shapely.geometry import Polygon, shape
from shapely.ops import unary_union
ROOT = pathlib.Path(__file__).resolve().parents[1]; SRC, OUT = ROOT / "data/reference/terrain", ROOT / "web/public/data"; KEEP = ("x0", "y0", "step", "nx", "ny", "scale", "offset", "units", "water_value", "about", "tide", "licence")


def load(name):
    d = json.loads((SRC / f"{name}.json").read_text()); a = np.fromfile(SRC / d["file"], "<u2")
    if a.size != d["nx"] * d["ny"]: raise SystemExit(f"{name}: the .bin file does not match its header")
    return d, a.reshape(d["ny"], d["nx"])


if __name__ == "__main__":
    (old, a), (_, now) = load("historic-ground"), load("modern-ground"); X, Y = np.meshgrid(old["x0"] + np.arange(old["nx"]) * old["step"], old["y0"] + np.arange(old["ny"]) * old["step"])
    # What changed when: the piers were filled for Harbour Drive in the 1960s, the ground north of New Gower Street was cut for City Hall (opened 1970), the slope at the foot of Barter's Hill for the two office towers (about 1988), and Barter's Hill was dug out for the arena (begun 1999).
    # Until the arena the old hill ran on to the yard beside City Hall and ended there in a bank, here 7 m wide.
    # The second car deck of 1970 stood at 19 m where today's ground is higher: the hill is kept under it until the garage was made larger (about 1999).
    town = json.loads((SRC / "osm-buildings.geojson").read_text())["features"]; arena = unary_union([shape(f["geometry"]) for f in town if f["properties"].get("name") in ("Mary Brown's Centre", "Overhead Walkway")]).buffer(14)
    shore = X > 90 - 0.25 * (Y + 60) * (Y < -60); yard = Polygon([(-17, -62), (-10, -56), (-25, -54), (-42, -44), (-41, -37), (-50, -35), (-60, -32), (-72, -47), (-68, -55), (-57, -60), (-49, -64), (-44, -62), (-33, -61)]); hollow = unary_union([arena, yard]); dug = contains_xy(hollow, X, Y); far = distance(points(X, Y), hollow); cut = contains_xy(Polygon([(-163, -258), (-72, -258), (-62, -168), (-92, -172), (-121, -160), (-140, -126), (-163, -130)]), X, Y) & ~dug; eras, g = [[1850, "ground-1850.bin"]], a.copy(); deck = contains_xy(Polygon([(-1, 11.8), (31, 88), (12.5, 96.5), (-24, 23.2)]).buffer(1), X, Y); a.astype("<u2").tofile(OUT / eras[0][1])
    for year, mask in ((1964, shore), (1969, ~shore & ~dug & ~cut), (1987, cut), (1999, (far < 7) & ~shore | deck)):
        bank = np.clip(far / 7, 0, 1) if year == 1969 else 1; g = np.where(mask, np.round(now * bank + g * (1 - bank)), g); g = np.where(deck, np.minimum(g, round((18.5 + 10) / .002)), g) if year == 1969 else g; name = f"ground-{year}.bin"; g.astype("<u2").tofile(OUT / name); eras.append([year, name])
    # The public steps beside the arena are built in web/src/world/ground/stairs.ts: the ground runs evenly below them, so that it does not come through.
    foot, head = np.array([-127.3, -160.3]), np.array([-157.8, -150.0]); way = (head - foot) / np.hypot(*(head - foot)); d = (X - foot[0]) * way[0] + (Y - foot[1]) * way[1]; under = (np.abs((Y - foot[1]) * way[0] - (X - foot[0]) * way[1]) < 4.6) & (d > 0.5) & (d < 33.5)
    g = np.where(under, np.round((np.interp(d, [0, 29.2, 32.2, 33.5], [12.55, 24.4, 26.2, 26.4]) + 10) / .002), g); g.astype("<u2").tofile(OUT / name)
    info = {k: old[k] for k in KEEP if k in old} | {"file": eras[0][1], "eras": eras, "quay": old["harbour"]["edge"], "deck": old["harbour"]["deck"]}; (OUT / "ground.json").write_text(json.dumps(info)); print("ground", old["nx"], "x", old["ny"], [e[0] for e in eras])
    d, h = load("wide-ground"); (OUT / "hills.json").write_text(json.dumps({k: d[k] for k in KEEP if k in d} | {"file": "hills.bin"})); h.astype("<u2").tofile(OUT / "hills.bin"); print("hills", d["nx"], "x", d["ny"])
