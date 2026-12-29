#!/usr/bin/env python3
"""Writes data/plan/photos.json (the photographs laid over the street, with their cameras and the names read off them), data/plan/series.json (one place through the years)
and their entries in data/reference/sources.json. Edit the lists here, run this, then scripts/build_world.py and scripts/build_histories.py publish.

Cameras were worked out by matching house corners in each photograph to the corners of the model's houses (data/reference/photos-memorial.json, camera_plan), then checked by eye with
web/tools/photos.mjs. `f` is the focal length in picture widths, `h` the height of the picture in widths, `level` the height of the horizon in the picture from the top (0 to 1).
Only photographs that may be shown are here: taken before 1949 (out of copyright in Canada), or under a Creative Commons licence that allows it on a site that sells nothing."""
import json, math, pathlib
ROOT = pathlib.Path(__file__).resolve().parents[1]
GEO = "Geography Collection, Archives and Special Collections, Memorial University Libraries"
WALSH = "Patrick Walsh and Dale Gilbert Jarvis, Memorial University Digital Archives Initiative"
OLD, BYNC, BYSA = "Taken before 1949, so out of copyright in Canada", "CC BY-NC 2.0 CA", "CC BY-SA 3.0"
BYSA4, BY4 = "CC BY-SA 4.0", "CC BY 4.0"
MUN = "https://collections.mun.ca/digital/collection/"


def photo(id, title, year, at, bearing, f, h, level=.5, eye=1.5, credit=GEO, rights=OLD, url=None, when=None, note=None, **more):
    url = url or f"{MUN}arch_geog/id/{id.split('-')[1]}"
    p = {"id": id, "title": title, "year": year, **({"when": when} if when else {}), "src": f"photo-{id}", "image": f"photos/{id}.jpg", "credit": credit, "rights": rights, "at": at, "eye": eye, "bearing": bearing, "pitch": more.pop("pitch", 0), "fov": round(2 * math.degrees(math.atan(h / 2 / f)), 1), "centre": [more.pop("mid", .5), level], "lens": f, **({"note": note} if note else {}), **more}
    return p, {"id": p["src"], "title": title, "year": year, "holder": credit, "url": url, "rights": rights}


sign = lambda place, a, z, text, sub="", **k: {"place": place, "from": a, "to": z, "text": text, **({"sub": sub} if sub else {}), **k}
wall = lambda place, a, z, text, on, letters="#e8e2d2": sign(place, a, z, text, kind="painted", on=on, letters=letters)
P = [
    photo("mun-2717", "New Gower Street at the foot of Cuddihy’s Lane", 1885, [8.74, -77.31], 250.2, .727, .757, .636, 1.31, when="Before 1892"),
    photo("mun-2714", "Houses and children on the south side of New Gower Street", 1885, [-9.0, -95.76], 152.3, .79, .752, .724, 1.42, when="Before 1892"),
    photo("mun-3884", "S. H. Parsons, photographer, 310 Water Street", 1890, [159.8, 15.5], 302.8, 1.1, 1.279, .85, open=True, when="About 1890", note="The library gives no date. The directories of 1885 and 1890 list Parsons here.",
          signs=[sign("51-water-310", 1885, 1896, "Pictures Copied & Enlarged", colour="#d9d2be", letters="#2b2622", trade="photographer"), wall("51-water-310", 1885, 1896, "P   A   R   S   O   N   S", [0, .5, 7.5, 7.4, .66]), wall("51-water-310", 1885, 1896, "Photographer", [0, .5, 6.95, 2.7, .3]), wall("51-water-310", 1885, 1896, "310", [0, .375, 5.3, .8, .5]), wall("51-water-310", 1885, 1896, "310", [0, .625, 5.3, .8, .5])]),
    photo("mun-3867", "Water Street in deep snow, looking east from Queen Street", 1904, [39.8, -214.1], 36.5, 1.849, .781, .57, 1.7, winter=True),
    photo("mun-3873", "Shovelling out Water Street before J. J. O’Reilly’s, No. 290", 1904, [209.1, 70.6], 260.5, 1.487, .84, .6, winter=True, note="The directory of 1904 has O’Reilly, grocer, at this number.",
          signs=[sign("52-water-290", 1890, 1916, "J. J. O’Reilly", colour="#2a2320", letters="#d8cba6"), wall("52-water-290", 1890, 1916, "Provisions", [0, .13, 6.3, 1.7, .36], "#cfc6b2"), wall("52-water-290", 1890, 1916, "Groceries", [0, .54, 6.3, 1.7, .36], "#cfc6b2"), sign("52-water-292-300", 1900, 1912, "T. J. Aylward", "Tailor", unit=3), sign("52-water-292-300", 1900, 1912, "G. Langmead", unit=2), sign("52-water-292-300", 1900, 1912, "Mrs. Sideman", unit=1), sign("52-water-288", 1900, 1916, "A. D. Rankin")]),
    photo("mun-2906", "Hotel Metropole, George Street", 1913, [99.5, 35.1], 156.2, 1.101, .748, .71, signs=[wall("50-williamslane-a12", 1905, 1925, "The Hotel", [2, .5, 9.05, 2.6, .5], "#2e2a25"), wall("50-williamslane-a12", 1905, 1925, "Metropole", [2, .5, 8.4, 3.4, .55], "#2e2a25")]),
    photo("mun-2870", "The General Post Office, Water Street", 1922, [103.0, -113.9], 256.7, .734, 1.211, .77, when="Between 1914 and 1925", note="The tall wing at the left had one storey on the plan of 1914 and three on that of 1925."),
    photo("mun-2793", "The Broadway House of Fashion, 331 and 333 Water Street", 1926, [119.7, -49.8], 81.8, 1.057, .698, .67, open=True, when="1920s", winter=True, note="The directory of 1928 lists it at this address.",
          signs=[sign("54-water-329-331", 1922, 1930, "The Broadway House of Fashion", colour="#2b2522", letters="#d9d0bb", trade="ladies wear", face="sans"), sign("54-water-329-331", 1922, 1930, "The Broadway House of Fashion", on=[2, .5, 7.0, 6.9, .62], colour="#221d1b", letters="#f1ecdf"), sign("54-water-333", 1922, 1930, "The Broadway House of Fashion", colour="#2b2522", letters="#f1ecdf", trade="ladies wear", face="sans")]),
    photo("mun-2791", "The Broadway House of Fashion, seen from the west", 1926, [127.6, -26.3], 148.3, 1.185, .767, .67, open=True, when="1920s", winter=True),
    photo("mun-2762", "Two men and their cart on Bates Hill", 1930, [145.8, 138.7], 311.0, 1.0, .725, .58, when="About 1930"),
    photo("mun-2789", "M. Connors, druggist, 360 Water Street", 1935, [73.4, -171.1], 305.4, 1.3, .756, .69, open=True, when="About 1935", signs=[sign("46-water-358-360", 1894, 1945, "M. Connors", "Wholesale and Retail Druggist", unit=0, colour="#3b322b", letters="#e3d9c0")]),
    photo("mun-10279", "Finn’s Lane, seen from Cuddihy’s Lane", 1945, [-49.2, -54.1], 241.6, 1.29, .8047, .5, pitch=9.2, when="1940s", credit=WALSH, rights=BYNC, url=MUN + "ich_avalon/id/10279", note="City Hall stands on this ground now."),
    photo("mun-10280", "Barter’s Hill, Nos. 14 to 18", 1945, [-64.7, -105.2], 0.0, 1.344, .8047, .5, pitch=12, when="1940s", credit=WALSH, rights=BYNC, url=MUN + "ich_avalon/id/10280", note="The library gives no date. The row is on the plan of 1946 and was pulled down in the 1960s."),
    photo("mun-10263", "Two children on Adelaide Street", 1946, [87.5, -33.4], 112.8, 1.0, .639, .5, 1.35, pitch=-8.4, when="1940s", credit=WALSH, rights=BYNC, url=MUN + "ich_avalon/id/10263", note="The place is a likely one: the doors, the slope and the harbour fit the east side of the street."),
    photo("mun-2897", "The Arcade, 303 and 305 Water Street", 1945, [165.6, 30.8], 120.8, 1.0, 1.242, .7, open=True, when="About 1940", note="The library says about 1904, but the dresses in the window and the telephone books put it in the late 1930s or the 1940s.",
          signs=[sign(k, 1936, 1957, "The Arcade", colour="#1f1b19", letters="#efe9da", trade="ladies wear", face="sans") for k in ("54-water-303", "54-water-305")] + [{**wall("54-water-303", 1936, 1957, "303", [2, t, 7.9, 1.0, .5]), "face": "sans"} for t in (.13, .83)] + [{**wall("54-water-305", 1936, 1957, "305", [2, .29, 7.9, 1.0, .5]), "face": "sans"}] + [{**wall(k, 1936, 1957, "Arcade", [2, t, 6.75, .72, 3.4]), "stack": True, "face": "sans"} for k, t in (("54-water-303", .32), ("54-water-303", .69), ("54-water-305", .06), ("54-water-305", .52))]),
    photo("mun-6468", "The new Post Office, Water Street at Queen Street", 1962, [62.4, -202.0], 339.8, 1.39, .653, .5, pitch=4.5, when="29 June 1962", colour=True, credit="Allen and Pearl Squires, Portugal Cove-St. Philip’s Archives, Memorial University Digital Archives Initiative", rights=BYNC, url=MUN + "ich_avalon/id/6468",
          signs=[{**wall("46-water-354", 1959, 2028, "POST  OFFICE", [7, .938, 2.95, 4.6, .46], "#d6d9d6"), "face": "sans"}, sign("6-37-25", 1936, 1985, "Trask Foundry", colour="#bdb9a8", letters="#2f2d29", trade="hardware", face="sans")]),
    photo("commons-main-street-2005", "Water Street at Beck’s Cove", 2005, [264.8, 111.3], 243.8, 1.62, .75, .5, pitch=5.9, when="14 August 2005", colour=True, credit="Aconcagua, Wikimedia Commons", rights=BYSA, url="https://commons.wikimedia.org/wiki/File:StJohns_Newfoundland_MainStreet.jpg"),
    photo("commons-351-2011", "The Post Office from the harbour side", 2011, [135.5, -217.5], 325.4, 1.0, .747, .4, when="4 September 2011", colour=True, credit="Newfoundlander&Labradorian, Wikimedia Commons", rights=BYSA, url="https://commons.wikimedia.org/wiki/File:351_construction_site.jpg", note="Woolworth’s had just been pulled down for the offices at 351 Water Street. The model shows paving where the photograph shows the building site."),
    photo("commons-water-even-2013", "288 to 300 Water Street", 2013, [178.0, 27.4], 352.0, .95, .664, .5, pitch=4.5, when="18 July 2013", colour=True, credit="Magicpiano, Wikimedia Commons", rights=BYSA, url="https://commons.wikimedia.org/wiki/File:StJohns_WaterStreetDistrict_even_numbers.jpg"),
    photo("commons-mile-one-2004", "Mile One Stadium, New Gower Street", 2004, [-52.6, -168.1], 293.5, 1.15, .75, .5, 1.5, pitch=21.3, colour=True, credit="Jcmurphy, Wikimedia Commons", rights=BYSA, url="https://commons.wikimedia.org/wiki/File:Mile_one_stadium.jpg"),
    photo("kartaview-new-gower-2017", "New Gower Street and Mile One Centre", 2017, [-20.6, -113.0], 203.3, .646, .5625, .5, 1.2, pitch=15.6, when="25 April 2017", colour=True, credit="stjohnsnl, KartaView", rights=BYSA4, url="https://kartaview.org/details/162411/1060/track-info"),
    photo("commons-aerial-2026", "The arena, downtown and the harbour from the air", 2026, [-452.8, -411.8], 75.0, .7273, .6667, .5, 180, pitch=-21.8, roll=.5, z=188.2, when="20 June 2026", colour=True, credit="Quintin Soloviev, Wikimedia Commons", rights=BY4,
          places=["now-1841665", "now-1841670", "city-hall", "now-118768547", "now-327341734", "now-118768548", "now-118342556", "now-1415830191"], url="https://commons.wikimedia.org/wiki/File:St._John%27s,_Newfoundland_and_Labrador_aerial_view_of_downtown.jpg", note="Away from the streets you can walk, only the well-known buildings are modelled one by one. The other houses are plain stand-ins."),
]
SERIES = [
    {"id": "post-office", "title": "The Post Office corner", "text": "Water Street at Queen Street, 1904 to 2011.", "stops": ["mun-3867", "mun-2870", "mun-2789", "mun-6468", "commons-351-2011"]},
    {"id": "water-288", "title": "One row of shops", "text": "288 to 300 Water Street in 1904 and in 2013. The same brick walls, painted.", "stops": ["mun-3873", "commons-main-street-2005", "commons-water-even-2013"]},
    {"id": "city-hall", "title": "Before City Hall", "text": "The streets that were cleared in the 1960s.", "stops": ["mun-2717", "mun-2714", "mun-10279", "mun-10280"]},
    {"id": "arena", "title": "From houses to hockey", "text": "The slope between New Gower Street and Livingstone Street, 1940s to 2017.", "stops": ["mun-10279", "mun-10280", "commons-mile-one-2004", "kartaview-new-gower-2017"]},
]
if __name__ == "__main__":
    ids = [p["id"] for p, _ in P]; assert all(s in ids for q in SERIES for s in q["stops"]); [(_ for _ in ()).throw(SystemExit(f"no picture for {i}")) for i in ids if not (ROOT / f"web/public/photos/{i}.jpg").exists()]
    dump = lambda name, v: (ROOT / name).write_text(json.dumps(v, ensure_ascii=False, indent=1) + "\n")
    dump("data/plan/photos.json", [p for p, _ in P]); dump("data/plan/series.json", SERIES)
    f = ROOT / "data/reference/sources.json"; new = {s["id"]: s for _, s in P}; dump("data/reference/sources.json", [new.pop(s["id"], s) for s in json.loads(f.read_text())] + [s for s in new.values()])
    print(len(P), "photographs,", sum(len(p.get("signs", [])) for p, _ in P), "signs")
