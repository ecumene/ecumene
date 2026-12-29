#!/usr/bin/env python3
"""The ground today and in 1914, the modern map, and the exact place of insurance plan sheet 7. Writes data/reference/terrain/ (see README.md there).

  python3 scripts/build_terrain.py [--out DIR]

World frame: metres, x east and y north of 47.5615 N, 52.7122 W. Heights: metres above present mean sea level.
Lidar windows (Natural Resources Canada) and one OpenStreetMap query are read from $TERRAIN_CACHE (default sources/terrain/) and fetched when missing.
Plan positions are pixels of a sheet rendered at 200 dpi (pdftoppm -r 200), x right, y down. They were read by eye from enlarged crops.
Needs numpy, scipy, opencv, shapely, pyproj and rasterio."""
import json, math, os, pathlib, subprocess, sys, urllib.parse, urllib.request
import cv2, numpy as np
from pyproj import Transformer
from scipy import ndimage, sparse
from scipy.sparse.linalg import spsolve
from shapely import contains_xy
from shapely.affinity import translate
from shapely.geometry import LineString, MultiPolygon, Point, Polygon, box, mapping
from shapely.ops import linemerge, polygonize, unary_union

ROOT = pathlib.Path(__file__).resolve().parents[1]; OUT = ROOT / "data/reference/terrain"; CACHE = pathlib.Path(os.environ.get("TERRAIN_CACHE", ROOT / "sources/terrain"))
LAT0, LON0 = 47.5615, -52.7122; MX, MY = 111320 * math.cos(math.radians(LAT0)), 111180; FT = .3048
HALF, STEP = 350, 2                       # local grids: 700 x 700 m, one height every 2 m
WIDE, WSTEP = 6000, 25                    # wide grid: 12 x 12 km, one height every 25 m
OFFSET = -10                              # stored value = (height - OFFSET) / scale, unsigned 16 bit
WATER = -4.0                              # put in every water cell. A placeholder: the bed was not surveyed here
DECK = 1.55                               # top of the 1914 quays and piers; see SPOTS and README
AGENT = "Mozilla/5.0 (compatible; terrain-script)"
LIDAR = "https://canelevation-dem.s3.ca-central-1.amazonaws.com/hrdem-lidar/NRCAN-St_Johns_2020_2-1m-{}.tif"
MRDEM = "https://canelevation-dem.s3.ca-central-1.amazonaws.com/mrdem-30/mrdem-30-dtm.tif"
OVERPASS = "https://overpass.private.coffee/api/interpreter"

# Tide station 00905 St. John's (Canadian Hydrographic Service), metres above chart datum. Chart datum is 0.84 m below CGVD28, and CGVD28 heights are 0.385 m more than
# CGVD2013 heights at the courthouse benchmark 49F75K. The lidar is in CGVD2013, so height above mean sea level = lidar + 0.84 + 0.385 - 0.87.
TIDE = dict(mean_water=.87, mean_high_water=1.24, mean_low_water=.49, high_water_large_tide=1.69, low_water_large_tide=.12, highest_recorded=2.42, lowest_recorded=-.37)
MSL = .84 + .385 - TIDE["mean_water"]

# ---------------------------------------------------------------- plan position
# Building corners that stand today. name | 1914 sheet 7 | the same corner on the 1925 sheet, where the ink agrees | world, from the City's building outlines moved (-1.27, +0.11) m onto the lidar
SOUTH = """288 Water SE | 2542,1971 | 2572.2,1928.7 | 192.53,76.91
288/290 Water | 2490.5,1962.6 | 2529.7,1922.2 | 188.85,72.07
290/292 Water | 2432.6,1958.4 | 2471.6,1920.1 | 184.83,66.77
292/294 Water | 2381,1953 | 2416.8,1914.8 | 181.47,62.34
294/296 Water | 2333,1948 | 2368.7,1910.7 | 178.21,58.05
288 Water NE | 2584,1850.8 | 2617.6,1808.6 | 181.79,88.84
312/314 Water | 1851.7,1914.4 | - | 145.97,12.22
310/312 Water | 1905.8,1911.1 | - | 149.16,18.38
308/310 Water | 1970.5,1917.5 | 1992.2,1885.4 | 153.63,24.73
306/308 Water | 2031,1921.7 | - | 157.43,30.14
302/304 Water | 2110.8,1927 | 2129.4,1896.3 | 161.98,36.61
300A Water SE | 2186,1931.4 | 2208.3,1900.2 | 167.39,44.29
336 Water SW | 1299.3,1956 | 1307.3,1938.3 | 116.58,-45.31
334/336 Water | 1351.7,1952 | 1360.7,1932.4 | 119.44,-39.6
332/334 Water | 1398.7,1946 | 1408.5,1925.5 | 122.3,-33.88
330/332 Water | 1459.3,1943.3 | 1468.2,1922.7 | 125.5,-27.48
328/330 Water | 1526.3,1937.7 | - | 128.93,-20.63
326/328 Water | 1566,1934.3 | - | 130.88,-16.73
324/326 Water | 1600.3,1931.7 | - | 132.63,-13.24
309 Water NW | 1957.2,2082 | 1979.1,2051.9 | 167.65,12.24
303/301 Water | 2135.2,2096.8 | 2160.9,2060.3 | 180.23,30.52
295/293 Water | 2338,2110 | - | 193.98,50.49
319 Water NW | 1679,2091 | 1694.3,2059.2 | 153.09,-14.89
317/319 Water | 1750.4,2085 | 1768.1,2056.9 | 156.38,-8.12
315/317 Water | 1817.5,2078.8 | 1836.5,2049.4 | 159.95,-0.77
315 Water NE | 1897.5,2075.8 | 1918,2044.9 | 163.62,6.78
344 Water, Gear building SW | 942,2004.6 | 943.9,1994.3 | 100.92,-83.95
340/342 Water | 1082.3,1988.8 | - | 106.54,-68.64
340 Water SE | 1141.2,1978.5 | - | 108.95,-62.08
Gear building rear W | 930.4,1900.4 | 924.8,1891.2 | 89.4,-78.51
12/14 Holdsworth | 922.7,1790.8 | 920.7,1781.5 | 77.81,-73.03
5/3 Adelaide | 1125.8,1838 | - | 95.15,-55.89
7/5 Adelaide | 1120.8,1794.6 | - | 89.78,-53.48
348/350 Water | 772,2025.4 | 771.9,2016.2 | 93.31,-102.37
George and Adelaide, block 49 SW | 1246.5,1540 | 1244.6,1523.5 | 72.33,-26.03
367/365 Duckworth | 1933.8,1347.7 | 1939.7,1322.6 | 91.63,56.03
363/361 Duckworth | 2025,1376.9 | 2032.3,1349.9 | 100.12,63.56
361 Duckworth E | 2097.3,1399.6 | 2106.6,1371.1 | 106.36,69.61
367 Duckworth W | 1873.5,1327.7 | - | 86.37,50.4
367 Duckworth, George St SW | 1833,1522.3 | 1839.5,1496.9 | 104.04,34.66
367 Duckworth, carriage works | 1929.2,1538.5 | - | 111.22,42.34
Blacksmith, George St SE | 2085,1568 | 2099.6,1537.4 | 123.18,55.15
351 Duckworth W | 2342,1477.6 | 2362.9,1443.8 | 128.62,86.61
351/349 Duckworth | 2391.7,1501 | - | 134.4,90.43
347/345 Duckworth | 2482.4,1541.4 | - | 144.13,96.86
343/341 Duckworth | 2547.9,1573.4 | - | 151.52,101.75
341/339 Duckworth | 2596.2,1597.6 | - | 156.73,105.19
339 Duckworth E | 2669.7,1629.3 | - | 164.88,110.58
351 Duckworth, George St SW | 2282.4,1639 | - | 143.11,72
339 Duckworth, George St SE | 2620.3,1752.8 | - | 175.17,97.57
Majestic NE | 2470.5,1155.7 | - | 105.55,118.66
Majestic E bend | 2480,1257 | - | 117.52,112.94
Majestic S | 2450,1348.6 | - | 123.01,105.1
271 Gower W | 2484.8,1149.5 | - | 105.48,119.69"""
# Nothing on sheet 7 north of New Gower Street stands today, so the north end is held by houses on sheets 19 and 18. name | 1914 sheet | world
NORTH = {"19": """Carter's Hill 82 N | 1358.5,1912.3 | -95.36,244.01
Carter's Hill 80/78 | 1352.3,1964.2 | -89.86,241.02
Carter's Hill 76/74 | 1347.7,2019.6 | -84.47,237.78
Carter's Hill 72 S | 1345,2068.5 | -78.91,234.62
Carter's Hill 64 N | 1357.9,2156.7 | -71.34,231.14
Carter's Hill 64/62 | 1354.2,2208.8 | -65.92,228.57
Carter's Hill 62 S | 1350.8,2260.8 | -60.04,225.85
Carter's Hill 60 N | 1330.4,2260.8 | -60.23,224.94
Carter's Hill 60/58 | 1326.7,2310.8 | -54.53,222.32
66 Lime N | 97.9,1990.8 | -135.4,104.68
64/62 Lime | 97.9,2107 | -123.64,101.21
62/60 Lime | 96.3,2161.3 | -118.08,98.88
60/58 Lime | 95,2211.7 | -112.48,96.65
58/56 Lime | 92,2267.5 | -107.92,94.73
56/54 Lime | 87.9,2315 | -102.22,92.58
54/52 Lime | 84.6,2364 | -96.71,90.52
52/50 Lime | 81.7,2402 | -91.88,89.05
50 Lime S | 77.9,2446.7 | -87.45,87.32
21 Goodview back N | 262.9,2236.7 | -102.77,111.19
21 Goodview back S | 250.4,2291.7 | -97.89,108.41""", "18": """65 Lime N | 2665.5,2627 | -95.44,73.15
65 Lime S | 2669,2684 | -89.27,70.37
53 Lime S | 2644,2355.5 | -124.28,85.9
77 Lime S | 2639.5,2102.5 | -150.84,96.15
71/69 Lime | 2632,2161 | -144.67,93.64
69/67 Lime | 2640,2207 | -138.96,91.5"""}
# The same corner drawn on two sheets. name | neighbour sheet | sheet 7
TIES = {"19": """Lime E, Wickford S | 63.6,2702.7 | 1390,124.8
Wickford S, step 1 | 172,2742.7 | 1497.6,140
Wickford S, step 2 | 634.5,2841 | 1970,149.5
Carter's Hill W, Wickford S | 1166.4,2936.4 | 2500.5,149.5
Carter's Hill E, Livingstone S | 1229,2963.6 | 2572.9,160
Goodview E, Wickford N | 351.8,2668.2 | 1658.6,36.2
Goodview W, Wickford N | 231,2668.2 | 1541.4,63.8
Lime E, Wickford N | 61.8,2647.3 | 1373.8,71.4
Carter's Hill W, Wickford N | 1175.5,2880 | 2497.6,87.6
16 Wickford SW | 808.2,2795.5 | 2128,81
4-6 Wickford | 1101,2865.5 | 2425,87""", "18": """44 Codner's SW | 1845.2,2995.7 | 507.5,315.6
40/38 Codner's | 1953,3008.7 | 612.5,315
38 Codner's SW | 1945.2,3060.9 | 612.5,365
34 Codner's SE | 2033.9,3069.6 | 701.3,366.3
6 Codner's SE | 2630.4,3008.7 | 1270.6,223.8
4 Codner's SW | 2646.9,2963.5 | 1268,174.4
Lime corner house SE | 2696.5,2966 | 1331.9,174.4
Block 43A NW | 2515.7,3038.3 | 1165,271.3
Block 43A NE | 2704.3,3039 | 1344,247.7
Barter's Hill bend N | 1838.3,2928.7 | 493,257.5
Barter's Hill bend S | 1854.8,2939 | 507.5,267.5
Block 41 top house NW | 1627,2787 | 282.6,156.8
Block 41 top house NE | 1689.6,2788.7 | 337.4,151.6
Block 41 top house SE | 1689.6,2853 | 342.6,209.7
Block 41 top house SW | 1627,2852 | 286.5,216.8
71 Barter's Hill NW | 1600.9,2885 | 265.8,253.5
71 Barter's Hill NE | 1689.6,2888.7 | 346.5,243.2
71 Barter's Hill SE | 1689.6,2929.6 | 352.3,282.6
71 Barter's Hill SW | 1600.9,2926 | 269.7,291"""}
LEFT_OUT = [dict(point="34 Codner's Lane NE, sheet 18 to sheet 7", why="2.7 m from where the other 19 ties put it; the corner is read differently on the two sheets"),
            dict(point="24 of the 54 corners on the 1925 sheet", why="the ink round the corner does not match the 1914 sheet clearly (redrawn, pasted over or faint)"),
            dict(point="the four street centres of a first trial", why="replaced by building corners; their misfit is listed under old_control_points")]
OLD = [("George and Adelaide", (1187, 1617), (47.5611776, -52.7111938)), ("Water and Adelaide", (1220, 2042), (47.5609895, -52.7105906)), ("Water and Queen", (72, 2163), (47.5598948, -52.7113206)), ("Water and Beck's Cove", (2592, 2050), (47.5621548, -52.7094819))]
# 1914 to 1925 sheet pixels: least squares through 1,972 small windows of ink that match on the two sheets (of 2,476 tried), rms 2.64 px = 0.3 m.
TO25 = np.array([[1.02007992, .0210874286, -59.3159558], [-.018935187, .992443412, 21.7111145]])

# ---------------------------------------------------------------- heights printed on the plans
# feet | where | 1880 | 1893 | 1914 | 1925 (middle of the figure) | ground there since | height used in historic-ground, None = the lidar
SPOTS = [(147, "Lime St, Wickford St and Codner's Lane", None, None, (1371, 166), (1358, 195), "same level", None), (151, "Carter's Hill and Wickford St", None, (2573, 60), (2537, 206), (2547, 182), "same level; the ground south of it was cut down in the 1960s", None),
         (35, "New Gower St, Queen St and Barter's Hill", (119, 1219), (136, 1194), (191, 1321), (148, 1332), "same level", None), (38, "New Gower St and Adelaide St", (1139, 1146), (1197, 1132), None, None, "same level", None),
         (50, "New Gower St, Gower St and Duckworth St", (1959, 1101), (1899, 1102), None, None, "same level", None), (60, "Gower St, Queen's Rd and Carter's Hill", (2606, 1015), (2605, 1010), (2589, 1069), (2575, 1033), "same level", None),
         (70, "Gower St and Bates Hill", None, None, (2730, 1064), (2773, 1025), "same level", None), (44, "Duckworth St and Beck's Cove Hill", (2668, 1449), (2655, 1451), (2720, 1523), (2752, 1484), "same level", None),
         (20, "Water St, Queen St and Stewart's Cove", (81, 2091), (98, 2081), (144, 2123), (131, 2123), "same level", None), (23, "Water St, Adelaide St and Codner's Cove", (1239, 1996), (1216, 1992), (1275, 2062), (1287, 2043), "same level", None),
         (23, "Water St and Beck's Cove", (2660, 1997), (2619, 2016), (2631, 2066), (2658, 2025), "same level", None), (10, "Stewart's Cove, harbour end", (77, 2754), None, (71, 2797), (61, 2799), "quay, now inside Harbour Drive", DECK),
         (10, "Quay between piers 30 and 32", (331, 2838), None, None, None, "quay, now inside Harbour Drive", DECK), (10, "Quay at piers 35 and 36", (816, 2668), None, (747, 2689), (685, 2675), "quay, now inside Harbour Drive", DECK),
         (10, "Codner's Cove, harbour end", (1290, 2564), None, (1268, 2572), (1283, 2573), "quay, now inside Harbour Drive", DECK), (10, "Beck's Cove, harbour end", (2530, 2617), None, (2479, 2636), (2528, 2587), "quay, now inside Harbour Drive", DECK)]
# Where a height is compared with the lidar, when that is not the middle of the 1914 figure: the middle of the crossing for the two printed south of it, and the 1880 place (carried over with data/plan/align.json) for the three not printed in 1914
PLACE = {147: (1352, 110), 151: (2540, 118), 38: (1111.5, 1210.5), 50: (1911.2, 1173.9), "Quay between piers 30 and 32": (313.7, 2886.4)}
# The same figures farther out, on streets whose old houses still stand. sheet | feet | where | world (from a rough fit of that sheet, good to 5-10 m)
OTHER = [("1914 sheet 8", 101, "New Gower St and Dick's Square", 138, 260), ("1914 sheet 8", 120, "Queen's Rd west of Long's Hill", 166, 340), ("1914 sheet 8", 124, "Queen's Rd and Long's Hill", 186, 390), ("1914 sheet 8", 52, "Duckworth St and McBride's Hill", 294, 272),
         ("1914 sheet 8", 80, "Duckworth St and Church Hill", 337, 343), ("1880 sheet 13", 215, "Carter's Hill and Cookstown Rd", -90, 234), ("1880 sheet 13", 220, "LeMarchant Rd west of Boncloddy St", -293, 115), ("1880 sheet 13", 242, "LeMarchant Rd and Cookstown Rd", -225, 239),
         ("1880 sheet 13", 247, "Freshwater Rd and LeMarchant Rd", -219, 297), ("1880 sheet 13", 270, "Freshwater Rd and Pennywell Rd", -346, 248)]

# ---------------------------------------------------------------- lines on the 1914 sheet
def line(s): return np.array([[float(v) for v in p.split(",")] for p in s.split()])
EDGE = line("""57,2817 86,2817 82,2888 169,2896 127,3243 189,3243 233,2898 358,2902 353,3247 414,3251 424,2900 477,2901 479,3251 527,3254 535,2762 679,2724 777,3246 835,3240 745,2743
810,2727 825,2804 924,2780 915,2733 986,2717 1025,2978 1066,2972 1039,2762 1165,2735 1199,3070 1249,3064 1209,2640 1321,2631 1322,2940 1360,2940 1364,2653 1420,2649 1420,2638 1523,2635 1522,3070
1630,3067 1633,2746 1764,2707 1866,3164 1926,3151 1846,2770 1974,2742 2076,3232 2125,3222 2007,2631 2123,2606 2190,2935 2233,2927 2236,2904 2210,2764 2246,2757 2246,2695 2319,2693 2286,3133
2347,3137 2401,2659 2504,2717 2459,2864 2530,2885 2483,3199 2545,3207 2605,2885 2646,2893""")          # harbour edge with the piers
RUNS_OFF = {4: 14, 5: 14, 8: 9, 9: 9, 12: 10, 13: 10, 16: 10, 17: 10}   # piers 30, 32, 33 and 35 leave the sheet; metres added so they end where the 1922 map ends them
# Piers beyond the two ends of the sheet, on W. P. Ryan's city map of 1922 (sources/maps/ryan-1922-city-map, 9000 x 4996 px). RYAN takes its pixels to world metres: 17 block corners on sheet 7, rms 2.0 m.
RYAN = np.array([[.389293238, .420992492, -3131.30863], [.440023688, -.413351686, -845.270823]])
WEST = line("""4446,3536 4505,3601 4515,3593 4474,3548 4475,3532 4495,3516 4555,3605 4565,3599 4509,3507 4527,3495 4598,3616 4612,3608 4552,3503 4562,3497 4558,3485 4567,3476 4606,3559 4625,3550 4569,3444 4588,3438 4604,3495 4616,3492 4606,3441
4630,3435 4642,3486 4657,3483 4654,3452""")
EAST = line("""5133,3362 5163,3363 5166,3418 5176,3418 5176,3358 5187,3358 5194,3422 5205,3422 5196,3351 5198,3346 5209,3345 5210,3335 5225,3335 5228,3372 5243,3372 5249,3422 5260,3422 5250,3335 5283,3333 5287,3393 5296,3393 5293,3333 5316,3335 5318,3407
5329,3406 5328,3322 5352,3318 5352,3405 5362,3405 5363,3349 5398,3347""") + [13.5, 0]   # that map has Beck's Cove pier and Ayre's Cove 8 m too far south-west, so its piers there are moved 13.5 px
# F. R. Page's plan of 10 June 1856 (sources/maps/page-1856-plan-of-town, 9000 x 6706 px) to world metres: 11 corners of the blocks between New Gower and Water Streets that the 1914 sheet still has, rms 1.8 m
PAGE = np.array([[.376871715, .00965682689, -357.734651], [.00965682689, -.376871715, 1383.32473]]); SOUNDINGS = [(1740, 3696, 5), (1975, 3869, 5), (1657, 4037, 4), (1732, 4079, 5), (1884, 4162, 5), (1646, 4397, 5)]   # its nearest soundings, in fathoms
# The 1948 air photo mosaic (sources/maps/aerial-composite-1948, 4080 x 2640 px) to world metres: 110 patches where the photo matches the pattern of today's streets and the 1914 lanes, rms 2.4 m.
AIR = np.array([[.50978923, 1.0213362, -2922.8919], [.96094209, -.51039277, -943.39908]])
BANK = line("""416,313 420,340 432,358 450,380 473,390 500,398 530,407 550,417 577,420 607,422 637,423 670,423 703,422 737,420 773,418 803,412 827,408 853,400 880,390 907,380 937,372 970,355 1000,337 1033,325
1060,315 1090,302 1123,293 1150,288 1162,278""")          # top of the hachured bank south of Codner's Lane
DROP = [(416, .5), (450, 1.5), (500, 2.5), (600, 4), (1000, 4), (1100, 3), (1162, 1.5)]                  # its height in metres by sheet x: a guess from the hachures, which carry no figure
NORTH_LINE = line("206,1225 508,1222 542,1204 828,1198 927,1186 1050,1173 1192,1163 1390,1152 1650,1132 1730,1124 2130,1100 2244,1098 2400,1080")   # north side of New Gower Street and Queen's Road
ENDS = {"Barter's Hill": (None, None), "Lime Street": (37.6, None), "Adelaide Street": (29.5, None), "Cuddihy's Lane": (28.9, None)}   # height at each end of the line, None = the lidar there; the grade between is taken as even.
#        Lime Street starts from Wickford Street, Cuddihy's Lane passes the end of Codner's Lane, Adelaide Street starts at the foot of the bank, whose height is a guess
# name | half width in m | centre line. Streets of the cleared blocks
STREETS = """Barter's Hill | 7 | 97,1228 93,1184 93,1054 127,754 131,720 173,286 213,156
Lime Street | 6 | 1370,190 1480,360 1554,470 1620,586 1654,660 1676,724 1710,810 1724,900 1718,1040 1692,1130
Adelaide Street | 7.5 | 1088,345 1088,500 1098,800 1116,1000 1122,1172
Cuddihy's Lane | 3 | 384,240 390,300 418,400 430,500 442,600 410,720 422,860 450,960 460,1000 500,1100 518,1185
Notre Dame Street | 4 | 878,1192 866,1120 820,988 800,900 782,830 770,760 750,680 770,610
James Street | 4 | 2364,384 2280,700 2196,1040 2180,1096
Finn's Street | 3 | 446,652 490,642 600,624 710,608 780,600
Simms Street | 3 | 414,792 444,786 580,768 712,750 770,744
Lion Square | 3.5 | 462,1010 540,1008 680,1002 816,1000
Dammerill's Lane | 3 | 1104,730 1180,722 1400,708 1610,692 1660,688
Moore Street | 3.5 | 2060,318 2220,344 2360,380 2510,402 2546,406"""
STREETS = {a.strip(): (float(b), line(c)) for a, b, c in (r.split("|") for r in STREETS.splitlines())}
CODNERS = line("392,310 430,330 500,350 600,370 700,388 850,350 1000,300 1166,258 1256,240 1380,212")    # Codner's Lane, along the top of the bank
CODNERS_Z = [(0, 27.6), (13.4, 28.2), (25, 28.4), (37, 28.2), (46, 28.4), (55, 28.9), (64, 30.5), (73, 32), (83, 33), (93, 34), (104, 35.6), (118, 37.6)]   # metres along, height: the lidar, less the 1960s cutting at both ends
CARTERS = line("2546,40 2544,150 2552,346 2544,450 2548,560 2528,900 2516,1000 2500,1086"); CARTERS_Z = [(12.8, 37.9), (24.1, 35.2), (35.5, 32.4)]   # top of Carter's Hill, now steps; below that the street is still there
# Outline of the ground remade since 1946: blocks 41-45 (City Hall, the arena, the houses on Livingstone Street) and the arena's side of Barter's Hill. World metres, except NORTH_LINE
REMADE = [(98, 119.5), (90.4, 130), (71, 142), (52, 154), (26.6, 169.4), (34.2, 181.2), (47, 176), (58, 188), (64, 203), (62, 218), (52, 232), (38, 228.5), (11.1, 186.5), (-44, 99.5), (-64, 65.7), (-66.5, 55), (-68.5, 45), (-69.5, 35), (-69.3, 25), (-71.2, 15), (-73, 6.5), (-75.7, -2.6),
          (-77.8, -10.2), (-85, -18), (-94.5, -24), (-101.5, -28.5), (-107, -31), (-116, -36), (-126, -43), (-137, -52), (-146, -66), (-153, -82), (-160, -100), (-164, -125), (-163, -160), (-160, -200), (-163, -225), (-152, -255), (-130, -262), (-104, -268),
          (-95.9, -260), (-89.3, -242.1), (-96.8, -228.7), (-84.4, -217.3), (-72.2, -202.7), (-57.6, -177.2), (-53.4, -169.6), (-32.3, -129.8), (-40.7, -124.1), (-34.6, -114.2)]   # this line: the shop fronts of 1946 west of Barter's Hill (sheet 6, good to 2 m), then round the foot of Barter's Hill
# A check on the estimate: ground read from a photo of the 1960s that looks up the yard behind 102 New Gower Street, just west of Barter's Hill. The camera was worked out from five house corners on the July 1946 plan, sheet 6.
# metres behind the shop front | world | metres above the sidewalk at No. 102, with the range nine tries in ten fall in
SIDEWALK = (-49.1, -165.1); PHOTO = [(14.6, (-61.3, -153), 2.8, (2.3, 3.3)), (19.2, (-64.5, -149.2), 4.0, (3.2, 4.7)), (22.1, (-66.1, -146.4), 4.4, (3.5, 5.3)), (62.9, (-99.8, -123), 10.6, (8.5, 12.4))]

PHYNE = "John Phyne, On a Hillside North of the Harbour: Changes to the Centre of St. John's, 1942-1987, Newfoundland and Labrador Studies 29(1), 2014, https://journals.lib.unb.ca/index.php/NFLDS/article/download/22414/26068?inline=1"
SINCE = [dict(when="July 1946", what="houses still on these blocks", source="insurance plan, sheet 7, July 1946"),   # what happened to the ground inside that outline
         dict(when="1966", what="houses gone", quote="The last property in the designated area was removed before the end of 1966.", source=PHYNE),
         dict(when="September 1968", what="three new terraces on Livingstone Street with concrete walls and a slope below them; the rest is empty ground", source="insurance plan, sheet 7, September 1968"),
         dict(when="1970", what="City Hall opens", quote="A new City Hall, at a cost of $3.5 million, was opened in 1970.", source=PHYNE),
         dict(when="early 1970s", what="the slope beside City Hall is still there", quote="Children would bobsled down the steep slopes adjacent to City Hall during winter months in the early 1970s.", source=PHYNE),
         dict(when="1970s", what="New Gower Street is widened", quote="The widening of New Gower Street did not take place until the 1970s", source=PHYNE),
         dict(when="early 1980s", what="the slope is cut away", quote="By the early 1980s, nothing remained. The hillside was blasted away for commercialization.", source=PHYNE),
         dict(when="May 2001", what="the arena opens, so its hollow in modern-ground came at the very end of the slider's years or after", quote="The arena opened in May, 2001", source="Wikipedia, Mary Brown's Centre, https://en.wikipedia.org/wiki/Mary_Brown%27s_Centre")]


# ---------------------------------------------------------------- fitting
def fit(P, Q, w=None, affine=False):
    """Weighted least-squares map from sheet pixels to world metres, as a 2 x 3 matrix. Without affine: one scale and one turn."""
    A, b = [], []
    for (x, y), (X, Y), k in zip(P, Q, np.ones(len(P)) if w is None else w):
        A += [[k * x, k * y, k, 0, 0, 0], [0, 0, 0, k * x, k * y, k]] if affine else [[k * x, k * y, k, 0], [-k * y, k * x, 0, k]]; b += [k * X, k * Y]
    s = np.linalg.lstsq(np.array(A, float), np.array(b, float), rcond=None)[0]
    return s.reshape(2, 3) if affine else np.array([[s[0], s[1], s[2]], [s[1], -s[0], s[3]]])
def go(M, p): p = np.atleast_2d(np.asarray(p, float)); return p @ M[:, :2].T + M[:, 2]
def inverse(M): return np.linalg.inv(np.vstack([M, [0, 0, 1]]))[:2]
def rows(s): return [[v.strip() for v in r.split("|")] for r in s.splitlines()]
def pair(s): return tuple(float(v) for v in s.split(","))
def rms(e): return round(float(np.sqrt((np.asarray(e) ** 2).sum(1).mean())), 2)
def shape(M): return dict(scale_m_per_px=[round(float(np.hypot(*M[:, k])), 5) for k in (0, 1)], turn_deg=[round(math.degrees(math.atan2(M[1, 0], M[0, 0])), 2), round(math.degrees(math.atan2(M[0, 1], -M[1, 1])), 2)])
def listing(M): return [[float(f"{v:.8g}") for v in r] for r in M]


def place_plans():
    S = rows(SOUTH); name = [r[0] for r in S]; P = [pair(r[1]) for r in S]; Q = [pair(r[3]) for r in S]; group = ["south"] * len(S); ties = {}
    for sheet, text in NORTH.items():
        T = rows(TIES[sheet]); a = np.array([pair(r[1]) for r in T]); b = np.array([pair(r[2]) for r in T]); K = []; k = []
        for (x, y), (X, Y) in zip(a, b): K += [[x, -y, 1, 0], [y, x, 0, 1]]; k += [X, Y]
        s = np.linalg.lstsq(np.array(K), np.array(k), rcond=None)[0]; J = np.array([[s[0], -s[1], s[2]], [s[1], s[0], s[3]]]); ties[sheet] = (J, go(J, a) - b, T)
        for n, px, xy in rows(text): name.append(f"{n} (sheet {sheet})"); P.append(tuple(go(J, pair(px))[0])); Q.append(pair(xy)); group.append("north")
    P, Q, group = np.array(P), np.array(Q), np.array(group); w = np.where(group == "south", 1, .5); s = group == "south"
    M, A = fit(P, Q, w), fit(P, Q, w, True); eM, eA = Q - go(M, P), Q - go(A, P); only = fit(P[s], Q[s])
    M25 = M @ np.vstack([inverse(TO25), [0, 0, 1]]); D = [(r[0], pair(r[2]), pair(r[3])) for r in S if r[2] != "-"]; p25, q25 = np.array([d[1] for d in D]), np.array([d[2] for d in D]); d25, a25 = fit(p25, q25), fit(p25, q25, affine=True)
    ll = lambda p: ((p[1] - LON0) * MX, (p[0] - LAT0) * MY); old = fit([o[1] for o in OLD], [ll(o[2]) for o in OLD])
    points = lambda names, px, q, e, g=None: [dict(name=n, px=[round(float(v), 1) for v in a], world=[round(float(v), 2) for v in b], miss_m=[round(float(v), 2) for v in c], **({"weight": .5 if g[i] == "north" else 1} if g is not None else {})) for i, (n, a, b, c) in enumerate(zip(names, px, q, e))]
    out = {"about": "world = matrix x [px, py, 1]: pixels of plan sheet 7 rendered at 200 dpi (x right, y down) to metres east and north of 47.5615 N, 52.7122 W. miss_m = where the corner is today minus where the matrix puts it.",
        "1914": dict(matrix=listing(M), inverse=listing(inverse(M)), kind="similarity", **shape(M), pdf="sources/plans/1914/1914.pdf", page=8, size_px=[2791, 3286], rms_m=dict(south_54_corners=rms(eM[s]), north_26_corners=rms(eM[~s]), all=rms(eM)),
            affine=dict(matrix=listing(A), **shape(A), rms_m=dict(south_54_corners=rms(eA[s]), north_26_corners=rms(eA[~s]), all=rms(eA)), note="The houses of blocks 42 and 43B move only 0.3 to 1.2 m between the two, so the simpler one is used."),
            south_only=dict(matrix=listing(only), **shape(only), rms_m=dict(south_54_corners=rms(Q[s] - go(only, P[s])), north_26_corners=rms(Q[~s] - go(only, P[~s]))), note="A check: fitted without the north, it still puts the north houses this near."),
            control=points(name, P, Q, eM, group), sheet_ties={k: dict(rms_m=rms(v[1] * .11595), to_sheet7_px=listing(v[0]), points=[dict(name=t[0], sheet=pair(t[1]), sheet7=pair(t[2])) for t in v[2]]) for k, v in ties.items()}),
        "1925": dict(matrix=listing(M25), inverse=listing(inverse(M25)), kind="the 1914 matrix after the pixel map from 1925 to 1914", **shape(M25), pdf="sources/plans/1925/1925.pdf", page=10, size_px=[2796, 3275], rms_m=dict(to_1914_sheet=.3, south_30_corners=rms(q25 - go(M25, p25))),
            why="The 1925 sheet was traced from the 1914 drawing. Tying it to the 1914 sheet keeps a house in the same place in both years.",
            direct_similarity=dict(matrix=listing(d25), **shape(d25), rms_m=rms(q25 - go(d25, p25))), direct_affine=dict(matrix=listing(a25), **shape(a25), rms_m=rms(q25 - go(a25, p25)), note="Good on Water and Duckworth Streets only; there is no control north of New Gower Street."), control=points([d[0] for d in D], p25, q25, q25 - go(M25, p25))),
        "px_1914_to_1925": listing(TO25), "left_out": LEFT_OUT,
        "other_maps": {"ryan-1922": dict(matrix=listing(RYAN), inverse=listing(inverse(RYAN)), image="sources/maps/ryan-1922-city-map/ryan-1922-city-map.jpg", size_px=[9000, 4996], rms_m=2.0, control="17 block corners on sheet 7", note="Good round sheet 7 only. Beck's Cove pier and Ayre's Cove stand 8 m too far south-west on it."),
            "page-1856": dict(matrix=listing(PAGE), inverse=listing(inverse(PAGE)), image="sources/maps/page-1856-plan-of-town/page-1856-plan-of-town.jpg", size_px=[9000, 6706], rms_m=1.8, control="11 block corners between New Gower and Water Streets, Queen Street to Williams Lane", note="Good round those blocks only; 5 to 7 m out at Beck's Cove and Queen Street, about 10 m north of New Gower Street."),
            "air-1948": dict(matrix=listing(AIR), inverse=listing(inverse(AIR)), image="sources/maps/aerial-composite-1948/aerial-composite-1948.jpg", size_px=[4080, 2640], rms_m=2.4, control="110 patches where the photo matches the pattern of today's streets and the 1914 lanes",
                note="Good from Cuddihy's Lane and Queen Street eastward: the 1914 houses of blocks 42, 43B and 47 to 50 fall on their roofs. West of that the mosaic is badly joined: Barter's Hill shows twice and blocks 41 and 46 are 20 to 25 m too wide.")},
        "old_control_points": [dict(name=n, px=p, world=[round(v, 1) for v in ll(q)], miss_m=[round(float(v), 1) for v in np.array(ll(q)) - go(M, p)[0]]) for n, p, q in OLD],
        "old_matrix": dict(matrix=listing(old), **shape(old), rms_m=dict(south_54_corners=rms(Q[s] - go(old, P[s])), north_26_corners=rms(Q[~s] - go(old, P[~s]))), note="It put the houses of blocks 42 and 43B 2.7 to 4.4 m from where the new one puts them, mostly too far east."),
        "control_from": "Corners of buildings that stand today: City of St. John's building outlines (map.stjohns.ca), moved 1.3 m west to sit on the 2020 lidar roofs. OpenStreetMap agrees to 1-3 m. Good to about 0.5 m."}
    return M, M25, out


# ---------------------------------------------------------------- elevation
TO = Transformer.from_crs("EPSG:4326", "EPSG:3979", always_xy=True)
def raster(name, url, half, shrink=1):
    """A square window of a cloud raster around the origin, in its own grid. The whole files are tens of gigabytes; only the window is read."""
    f = CACHE / f"{name}.npz"
    if not f.exists():
        os.environ.update(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR", CPL_VSIL_CURL_ALLOWED_EXTENSIONS=".tif", GDAL_HTTP_USERAGENT=AGENT)
        import rasterio; from rasterio.windows import from_bounds; from rasterio.enums import Resampling
        c = np.array([TO.transform(LON0 + x / MX, LAT0 + y / MY) for x in np.linspace(-half, half, 9) for y in np.linspace(-half, half, 9)]); (l, b), (r, t) = c.min(0) - 2, c.max(0) + 2
        with rasterio.open(url) as d:
            w = from_bounds(l, b, r, t, d.transform).round_offsets().round_lengths(); size = (int(w.height // shrink), int(w.width // shrink)); a = d.read(1, window=w, out_shape=size, resampling=Resampling.average if shrink > 1 else Resampling.nearest, masked=True)
            CACHE.mkdir(parents=True, exist_ok=True); np.savez_compressed(f, z=np.ma.filled(a.astype("float32"), np.nan), tr=np.array(d.window_transform(w) * rasterio.Affine.scale(w.width / size[1], w.height / size[0]))[:6])
    d = np.load(f); return d["z"], d["tr"]
def sample(z, tr, X, Y, order=1):
    e, n = TO.transform(LON0 + np.asarray(X, float) / MX, LAT0 + np.asarray(Y, float) / MY); return ndimage.map_coordinates(z, [(n - tr[5]) / tr[4] - .5, (e - tr[2]) / tr[0] - .5], order=order, mode="nearest")
def soft(z, s):
    """Gaussian blur that skips gaps."""
    k = np.isfinite(z); return ndimage.gaussian_filter(np.where(k, z, 0), s) / np.maximum(ndimage.gaussian_filter(k.astype(float), s), 1e-6)


def relax(z, free, reach=2.0):
    """Fill the free cells with the smoothest sheet through the fixed ones: stiff over distances under `reach` metres, stretched like a skin beyond."""
    n, m = z.shape; i = np.arange(n * m).reshape(n, m); r, c, v = [], [], []; a = i[1:-1, 1:-1].ravel()
    for q, k in ((i[:-2, 1:-1], 1), (i[2:, 1:-1], 1), (i[1:-1, :-2], 1), (i[1:-1, 2:], 1), (i[1:-1, 1:-1], -4)): r.append(a); c.append(q.ravel()); v.append(np.full(len(a), k / STEP ** 2))
    L = sparse.csr_matrix((np.concatenate(v), (np.concatenate(r), np.concatenate(c))), shape=(n * m, n * m)); A = (reach ** 2 * (L @ L) - L).tocsr(); f = np.flatnonzero(free.ravel()); g = np.flatnonzero(~free.ravel())
    out = z.ravel().copy(); out[f] = spsolve(A[f][:, f].tocsc(), -(A[f][:, g] @ out[g])); return out.reshape(n, m)
def along(p, step=1.0):
    """Points every `step` metres on a line, with their distance from its start."""
    L = LineString(p); d = np.r_[np.arange(0, L.length, step), L.length]; return np.array([L.interpolate(t).coords[0] for t in d]), d


class Grid:
    """The local 2 m grid. z[j, i] is the height at x = -350 + 2 i, y = -350 + 2 j."""
    x = np.arange(-HALF, HALF + 1, STEP); X, Y = np.meshgrid(x, x)
    @classmethod
    def near(cls, p, d):
        """Cells within d metres of the points p, and for each the nearest point."""
        from scipy.spatial import cKDTree
        r, k = cKDTree(p).query(np.c_[cls.X.ravel(), cls.Y.ravel()], distance_upper_bound=d); hit = np.isfinite(r).reshape(cls.X.shape); return hit, np.where(np.isfinite(r), k, 0).reshape(cls.X.shape)
    @classmethod
    def inside(cls, poly): return contains_xy(poly, cls.X, cls.Y)
    @classmethod
    def at(cls, z, p): p = np.atleast_2d(p); return ndimage.map_coordinates(z, [(p[:, 1] + HALF) / STEP, (p[:, 0] + HALF) / STEP], order=1, mode="nearest")


def harbour(M):
    """1914 harbour edge in world metres, west to east, and the water beyond it."""
    e = go(M, EDGE)
    for k, extra in RUNS_OFF.items():   # carry the pier sides on in their own direction
        root = e[k - 1] if k in (4, 8, 12, 16) else e[k + 1]; d = e[k] - root; e[k] = e[k] + d / np.hypot(*d) * extra
    edge = np.vstack([go(RYAN, WEST), e, go(RYAN, EAST)]); return edge, Polygon([*edge, (800, 215), (800, -800), (70, -800)]).buffer(0)


def even(now, poly, px, ends=(None, None)):
    """The part of a street inside poly, at an even grade between its two ends. An end of None takes its height from the lidar."""
    p, d = along(px); k = np.flatnonzero(contains_xy(poly, *p.T)); p, d = p[k], d[k] - d[k[0]]; a, b = (Grid.at(now, q)[0] if h is None else h for h, q in zip(ends, p[[0, -1]])); return p, a + (b - a) * d / d[-1]


def blind_test(now, M, poly, moves=((-90, 86), (-110, 105), (-130, 20), (170, 60))):
    """How good is the estimate? Move the outline onto ground near by that did not change, rub that out, fill it the same way (even streets, smooth lots) and compare with the lidar."""
    G = Grid; out = []
    for m in moves:
        q = translate(poly, *m); hill = G.inside(q); free = hill.copy(); z = now.copy()
        for n in ENDS: p, h = even(now, q, go(M, STREETS[n][1]) + m); hit, k = G.near(p, 1.2); hit &= hill; z[hit] = h[k][hit]; free[hit] = False
        e = (relax(z, free) - now)[hill]; out.append(dict(moved_m=list(m), rms_m=round(float(np.sqrt((e ** 2).mean())), 1), nine_in_ten_within_m=round(float(np.percentile(abs(e), 90)), 1), worst_m=round(float(abs(e).max()), 1)))
    return out


def past_ground(now, M):
    """The ground of 1914: the lidar where nothing changed, smooth street grades where the hill was remade, quays and piers at the harbour."""
    G = Grid; z = now.copy(); poly = Polygon([*go(M, NORTH_LINE), *REMADE]).buffer(0); free = G.inside(poly); hill = free.copy()
    def hold(p, h, d=1.2):
        hit, k = G.near(p, d); hit &= hill; z[hit] = np.asarray(h)[k][hit]; free[hit] = False
    for n, ends in ENDS.items(): hold(*even(now, poly, go(M, STREETS[n][1]), ends))
    p, d = along(go(M, CODNERS)); lane, lane_z = p, np.interp(d, *zip(*CODNERS_Z)); hold(p, lane_z, 2.2)
    p, d = along(go(M, CARTERS)); k = (d >= CARTERS_Z[0][0]) & (d <= CARTERS_Z[-1][0]); hold(p[k], np.interp(d[k], *zip(*CARTERS_Z)), 4)
    top, _ = along(go(M, BANK)); near = np.hypot(*(top[:, None] - lane[None]).transpose(2, 0, 1)).argmin(1); top_z = lane_z[near] - .3; t = np.gradient(top, axis=0); t /= np.hypot(*t.T)[:, None]; side = np.c_[t[:, 1], -t[:, 0]]   # right of west-to-east = south
    drop = np.interp(go(inverse(M), top)[:, 0], *zip(*DROP)); hold(top, top_z, 1.1); hold(top + 4 * side, top_z - drop, 1.1); bank = G.inside(Polygon([*top, *(top + 4 * side)[::-1]]).buffer(0)); z = relax(z, free)
    for group in (("Barter's Hill", "Lime Street", "Adelaide Street", "Cuddihy's Lane", "Notre Dame Street", "James Street"), ("Finn's Street", "Simms Street", "Lion Square", "Dammerill's Lane", "Moore Street")):   # level each street across, the steep ones first
        done = ~free
        for n in group:
            half, px = STREETS[n]; p, _ = along(go(M, px)); h = ndimage.gaussian_filter1d(G.at(z, p), 5, mode="nearest"); hit, k = G.near(p, half - .5); hit &= hill & ~done & ~bank & (k > 0) & (k < len(p) - 1); z[hit] = h[k][hit]; free[hit] = False
        z = relax(z, free)
    edge, water = harbour(M); wet = G.inside(water); land = box(-HALF - 60, -HALF - 60, HALF + 60, HALF + 60).difference(water); main = land.buffer(-7).buffer(7).intersection(land); pier = ~wet & ~G.inside(main)
    d = ndimage.distance_transform_edt(~(wet | pier)) * STEP; k = np.clip((d - STEP) / 10, 0, 1); quay = ~wet & ~pier & (k < 1); z[quay] = (DECK * (1 - k) + z * k)[quay]; z[pier] = DECK; z[wet] = WATER
    return z, dict(hill=poly, edge=edge, water=water, masks=dict(hill=hill, quay=quay, pier=pier, water=wet))


def wide_ground():
    """Lidar averaged to 25 m, with the 30 m national model where the lidar stops. The national model has the open sea at 0 to 0.1 m, the lidar has harbour water at -0.8 m, both before the shift to mean sea level."""
    z, tr = raster("wide-dtm-16m", LIDAR.format("dtm"), 6100, 16); m, mr = raster("wide-mrdem30", MRDEM, 6100); x = np.arange(-WIDE, WIDE + 1, WSTEP); X, Y = np.meshgrid(x, x)
    gap = sample((~np.isfinite(z)).astype("float32"), tr, X, Y) > .01; a = sample(soft(z, .6), tr, X, Y); b = sample(m, mr, X, Y); k = np.clip(ndimage.distance_transform_edt(~gap) / 4, 0, 1); h = np.where(gap, b, a * k + b * (1 - k)) + MSL
    label, n = ndimage.label(h < np.where(gap, .6, .35)); size = ndimage.sum(np.ones_like(h), label, range(1, n + 1)); sea = np.isin(label, 1 + np.flatnonzero(size > 5)); h[sea] = WATER; return h, sea, gap


def write_grid(name, z, lo, step, scale, **about):
    v = np.clip(np.round((z - OFFSET) / scale), 0, 65535).astype("<u2"); (OUT / f"{name}.bin").write_bytes(v.tobytes()); head = dict(x0=lo, y0=lo, step=step, nx=z.shape[1], ny=z.shape[0], scale=scale, offset=OFFSET, file=f"{name}.bin")
    (OUT / f"{name}.json").write_text(json.dumps(head | dict(format="unsigned 16 bit, little endian, rows south to north, height = offset + scale x value", units="metres above present mean sea level", water_value=WATER) | about, ensure_ascii=False, separators=(",", ":")) + "\n")


# ---------------------------------------------------------------- modern map
def osm():
    f = CACHE / "osm/overpass.json"
    if not f.exists():
        b = "(47.5582,-52.7171,47.5648,-52.7073)"; q = "[out:json][timeout:60];(" + "".join(f"{t}{b};" for t in ('way["building"]', 'relation["building"]', 'way["highway"]', 'way["natural"="coastline"]')) + ");out body geom;"
        f.parent.mkdir(parents=True, exist_ok=True); f.write_bytes(urllib.request.urlopen(urllib.request.Request(OVERPASS, urllib.parse.urlencode({"data": q}).encode(), {"User-Agent": AGENT}), timeout=90).read())
    return json.loads(f.read_text())


def modern_map(dtm, dsm):
    d = osm(); m = lambda g: [((p["lon"] - LON0) * MX, (p["lat"] - LAT0) * MY) for p in g]; frame = box(-HALF, -HALF, HALF, HALF); B, R = [], []
    keep = ("name", "building", "building:levels", "height", "start_date", "addr:housenumber", "addr:street", "roof:shape", "building:material", "historic", "heritage", "amenity", "shop", "tourism", "office"); road = ("name", "highway", "lanes", "width", "surface", "sidewalk", "footway", "service", "oneway", "bridge", "tunnel", "layer", "steps", "natural")
    def add(e, g):
        t = e["tags"]
        if not g.is_valid: g = g.buffer(0)
        if g.is_empty or not g.intersects(frame): return
        x0, y0, x1, y1 = g.bounds; X, Y = np.meshgrid(np.arange(x0 + .5, x1, 1), np.arange(y0 + .5, y1, 1)); inner = g.buffer(-1); k = contains_xy(inner if inner.area > 4 else g, X, Y); h = {}
        if k.sum() > 3:
            low = sample(*dtm, X[k], Y[k]) + MSL; high = sample(*dsm, X[k], Y[k]) + MSL; base = float(np.median(low)); h = dict(ground_m=round(base, 1), roof_middle_m=round(float(np.median(high)) - base, 1), roof_top_m=round(float(np.percentile(high, 98)) - base, 1))
        B.append(dict(type="Feature", id=f"{e['type']}/{e['id']}", properties={k.split(":")[-1] if k.startswith("addr") else k: t[k] for k in keep if k in t} | h, geometry=rounded(g)))
    for e in d["elements"]:
        t = e.get("tags", {})
        if "building" in t and e["type"] == "way" and len(e.get("geometry", [])) > 3: add(e, Polygon(m(e["geometry"])))
        elif "building" in t and e["type"] == "relation":
            ring = lambda role: list(polygonize(unary_union([LineString(m(w["geometry"])) for w in e["members"] if w["type"] == "way" and w.get("role") == role and w.get("geometry")]))); o = ring("outer")
            if o: add(e, unary_union(o).difference(unary_union(ring("inner"))))
        elif e["type"] == "way" and ("highway" in t or t.get("natural") == "coastline"):
            g = LineString(m(e["geometry"])).intersection(box(-HALF - 50, -HALF - 50, HALF + 50, HALF + 50))
            if not g.is_empty: R.append(dict(type="Feature", id=f"way/{e['id']}", properties={"kind": "coastline" if "natural" in t else "road"} | {k: t[k] for k in road if k in t}, geometry=rounded(g)))
    for n, F, what in (("osm-buildings", B, "ground_m = lidar ground under the building, above mean sea level; roof_middle_m and roof_top_m = roof above that ground, from the 2020 lidar surface model, not from OpenStreetMap"), ("osm-roads", R, "kind = road or coastline; the coastline is today's")):
        F.sort(key=lambda f: f["id"]); (OUT / f"{n}.geojson").write_text('{"type":"FeatureCollection","frame":"metres east and north of 47.5615 N, 52.7122 W, not degrees","licence":"© OpenStreetMap contributors, ODbL 1.0; data of ' + d["osm3s"]["timestamp_osm_base"] + f'","note":"{what}","features":[\n' + ",\n".join(json.dumps(f, ensure_ascii=False, separators=(",", ":")) for f in F) + "\n]}\n")
    return B, R
def rounded(g):
    r = lambda c: [round(c[0], 2), round(c[1], 2)] if isinstance(c[0], float) else [r(v) for v in c]; q = mapping(g); return dict(type=q["type"], coordinates=r(q["coordinates"]))


# ---------------------------------------------------------------- heights table and check picture
def spot_heights(M, M25, now, past, dtm):
    def lidar(x, y, r=6):
        g = np.array([(x + a, y + b) for a in np.arange(-r, r + 1, 2) for b in np.arange(-r, r + 1, 2) if a * a + b * b <= r * r]); v = sample(*dtm, g[:, 0], g[:, 1]) + MSL; return round(float(sample(*dtm, [x], [y])[0]) + MSL, 2), [round(float(v.min()), 2), round(float(v.max()), 2)]
    S, dry = [], []
    for ft, where, a, b, c, d, state, used in SPOTS:
        px = PLACE.get(where) or PLACE.get(ft) or c; x, y = go(M, px)[0]; h, span = lidar(x, y); S.append(dict(feet=ft, printed=f"({ft}')", where=where, px={k: v for k, v in (("1880", a), ("1893", b), ("1914", c), ("1925", d)) if v}, world=[round(float(x), 1), round(float(y), 1)], plan_m=round(ft * FT, 2), lidar_today_m=h, lidar_within_6m=span,
            lidar_minus_plan_m=round(h - ft * FT, 2), since_then=state, used_m=round(used if used is not None else float(Grid.at(past, [(x, y)])[0]), 1)))
        if state.startswith("same") and ft < 100: dry.append(h - ft * FT)
    T = [dict(sheet=s, feet=ft, where=w, world=[x, y], plan_m=round(ft * FT, 2), lidar_today_m=lidar(x, y, 8)[0], lidar_minus_plan_m=round(lidar(x, y, 8)[0] - ft * FT, 2)) for s, ft, w, x, y in OTHER]; mid = float(np.median(dry)); up = [mid - v["lidar_minus_plan_m"] for v in T + S if v["feet"] > 200 or v["feet"] > 140 and "printed" in v]; off = sorted(abs(v - mid) for v in dry)
    return dict(about="Every height in brackets on sheet 7, read by eye. Pixels are at 200 dpi: 1880 = PDF page 8, 1893 = page 7, 1914 = page 8, 1925 = page 10. world is from the 1914 matrix. lidar_today_m and used_m are metres above present mean sea level.",
        key=[dict(year=1914, sheet=1, quote="FIGURES IN BRACKETS THUS (50') DENOTE RELATIVE HEIGHTS OF GROUND"), dict(year=1925, sheet="1A", quote="BRACKETS (130') - RELATIVE GRADE ELEVATION")],
        harbour_note=[dict(year=1880, quote="H.W.= 6' L.W.= 0'", px=[1447, 3007]), dict(year=1914, quote="(H.W.= 6') (L.W.= 0')", px=[1370, 2985]), dict(year=1925, quote="(L.W. 0' H.W 6')", px=[1212, 3200])],
        datum=dict(zero="low water of spring tides", why="The plans only say H.W. 6', L.W. 0'. Charts of 1856 and 1862 give 6 feet as the rise of spring tides, so 0 is low water of spring tides: an inference.",
            tide_notes=[dict(quote="High Water full and change, 7 hours, 50 minutes. Spring Tides 6 feet. Neaps 3 1/2 feet.", source="F. R. Page, Chart of the Harbour and Narrows, and Plan of the Town of St. John's, Newfoundland, 10 June 1856"), dict(quote="H.W.F & C. VIIh 30m Springs rise 6 feet Neaps 4 feet.", source="Admiralty chart 298, St. John's Harbour, surveyed by Captain Orlebar 1862, published 1864")],
            below_mean_sea_level_m=round(-mid, 2), how=f"middle difference between the lidar and the plan at the {len(dry)} street corners below 100 ft that kept their level", spread_m=[round(min(dry), 2), round(max(dry), 2)],
            city_datum=dict(quote="Elevations Refer to Datum Mark ATD 1912 Cut on East Face of Granite Pillar of the Court House and which is 23'8\" above L.W. Ordinary S. Tides.", source="W. P. Ryan, City Engineer, Map of Saint John's Newfoundland, 1932, https://collections.mun.ca/digital/collection/maps/id/171")),
        verdict=f"Most of the figures were printed in 1880 and copied into later editions; (151') first shows in 1893, (147') and (70') in 1914. Once the zero is allowed for, {len(dry) - 1} of the {len(dry)} street corners below 100 ft are within {off[-2]:.1f} m of the lidar and (60') at Carter's Hill is {off[-1]:.1f} m too low. In the upper town the figures are {min(up):.0f} to {max(up):.0f} m too high, on streets whose old houses still stand, so (147') and (151') are not used: Wickford Street was about 38 m above mean sea level, not 44.",
        tide_m_above_mean_sea_level={k: round(v - TIDE["mean_water"], 2) for k, v in TIDE.items()}, sheet7=S, other_sheets=T,
        later_edition=dict(year="1967-1969", note="Sheet 19 replaces (151') at Carter's Hill and Wickford Street by (120') = 36.6 m and still prints (147') at Lime Street; it adds (120') at Livingstone Street and Allan's Square and (190') at Cabot and Lime Streets, both within 1 m of the lidar."))


def sheet_image(M):
    f = CACHE / "1914-sheet7.png"
    if not f.exists():
        f.parent.mkdir(parents=True, exist_ok=True); subprocess.run(["pdftoppm", "-r", "200", "-f", "8", "-l", "8", "-singlefile", "-png", ROOT / "sources/plans/1914/1914.pdf", f.with_suffix("")], check=True)
    return cv2.imread(str(f), 0)


def picture(M, now, past, made, B, R, spots):
    """hillshade.png: 1914 on the left with the plan's own ink, today on the right with OpenStreetMap."""
    k, x0, y0, x1, y1 = 2.2, -210, -275, 345, 255; w, h = round((x1 - x0) * k), round((y1 - y0) * k); X, Y = np.meshgrid(x0 + (np.arange(w) + .5) / k, y1 - (np.arange(h) + .5) / k); at = lambda p: np.round((np.atleast_2d(p) - [x0, y1]) * [k, -k] * 8).astype(np.int32)
    def shade(z):
        gy, gx = np.gradient(ndimage.gaussian_filter(z, .6), STEP); az, alt = math.radians(315), math.radians(42); s = np.arctan(1.6 * np.hypot(gx, gy)); a = np.arctan2(-gx, -gy); f = np.clip(math.sin(alt) * np.cos(s) + math.cos(alt) * np.sin(s) * np.cos(az - a), 0, 1)
        g = lambda v: cv2.remap(v.astype(np.float32), ((X + HALF) / STEP).astype(np.float32), ((Y + HALF) / STEP).astype(np.float32), cv2.INTER_LINEAR); f, e = g(f), g(z); t = np.clip(e / 60, 0, 1)[..., None]; im = (np.array([170, 205, 190]) * (1 - t) + np.array([175, 215, 240]) * t) * (.35 + .85 * f[..., None]); im[e < -.6] = (205, 175, 140); im = np.clip(im, 0, 255).astype(np.uint8)
        for v in range(0, 80, 2): c, _ = cv2.findContours((e > v).astype(np.uint8), cv2.RETR_LIST, cv2.CHAIN_APPROX_NONE); cv2.polylines(im, [q for q in c if len(q) > 60], True, (70, 95, 60) if v % 10 == 0 else (130, 160, 125), 2 if v % 10 == 0 else 1, cv2.LINE_AA)
        return im
    def text(im, s, p, size=.5, col=(20, 20, 20), turn=0, thick=1):
        (tw, th), _ = cv2.getTextSize(s, 0, size, thick); tw = max(tw, 2 * th); r = np.zeros((2 * tw, 2 * tw), np.uint8); cv2.putText(r, s, (tw // 2, tw + th // 2), 0, size, 255, thick, cv2.LINE_AA); q = cv2.dilate(r, np.ones((5, 5), np.uint8)); R_ = cv2.getRotationMatrix2D((tw, tw), turn, 1); q, r = (cv2.warpAffine(v, R_, v.shape[::-1]) for v in (q, r)); u, v = at(p)[0] // 8 - tw
        for m, c in ((q, (255, 255, 255)), (r, col)):
            a, b = max(0, -v), max(0, -u); e, f = min(q.shape[0], im.shape[0] - v), min(q.shape[1], im.shape[1] - u)
            if e > a and f > b: o = im[v + a:v + e, u + b:u + f]; n = m[a:e, b:f, None] / 255; o[:] = np.round(o * (1 - n) + np.array(c) * n)
    old, new = shade(past), shade(now); S = inverse(M) @ np.array([[1 / k, 0, x0], [0, -1 / k, y1], [0, 0, 1]]); ink = cv2.warpAffine(cv2.medianBlur(s := sheet_image(M), 31).astype(np.float32) - s, S, (w, h), flags=cv2.INTER_AREA | cv2.WARP_INVERSE_MAP); a = np.clip(ink / 70, 0, 1)[..., None] * .75; old = np.round(old * (1 - a) + np.array([60, 30, 30]) * a).astype(np.uint8)
    cv2.polylines(old, [at(list(made["hill"].exterior.coords))], True, (40, 40, 220), 2, cv2.LINE_AA, 3); cv2.polylines(old, [at(made["edge"])], False, (150, 60, 0), 2, cv2.LINE_AA, 3)
    for f in B:
        for p in ([f["geometry"]["coordinates"]] if f["geometry"]["type"] == "Polygon" else f["geometry"]["coordinates"]): cv2.polylines(new, [at(r) for r in p], True, (60, 60, 160), 1, cv2.LINE_AA, 3)
    names = [("New Gower St", (8, -62), 61), ("Water St", (124, -72), 60), ("Duckworth St", (118, 88), 33), ("George St", (76, -20), 62), ("Barter's Hill", (-84, -80), -36), ("Lime St", (10, 73), 0), ("Wickford St", (-30, 131), 59), ("Carter's Hill", (62, 160), -33), ("Queen St", (30, -152), -30), ("Adelaide St", (-14, 13), -29), ("Codner's Lane", (-81, 0), 62), ("Beck's Cove", (228, 62), -28), ("Codner's Cove", (152, -76), -30), ("Stewart's Cove", (98, -205), -30), ("Queen's Rd", (104, 160), 59)]
    for n, p, t in names: text(old, n, p, .52, (120, 30, 0), t);
    for n, p, t in names[:4] + names[7:9]: text(new, n, p, .52, (120, 30, 0), t)
    text(new, "Livingstone St", (-30, 131), .52, (120, 30, 0), 59); text(new, "City Hall", (-18, -5), .5, (60, 60, 160)); text(new, "Arena", (-90, -120), .5, (60, 60, 160)); text(new, "Harbour Drive", (232, -20), .5, (120, 30, 0), 58)
    for s in spots["sheet7"]: cv2.circle(old, tuple(int(v) for v in at(s["world"])[0] // 8), 4, (0, 0, 200), -1, cv2.LINE_AA); text(old, f"{s['feet']}' ({s['used_m']:.1f} m)", (s["world"][0], s["world"][1] - 7), .42, (0, 0, 170))
    for im in (old, new):
        cv2.line(im, (40, h - 30), (40 + round(100 * k), h - 30), (0, 0, 0), 3); text(im, "100 m", (x0 + 40 / k + 50, y0 + 22), .5); cv2.arrowedLine(im, (w - 40, h - 40), (w - 40, h - 110), (0, 0, 0), 2, cv2.LINE_AA, tipLength=.25); text(im, "N", (x1 - 28, y0 + 20), .6)
    head = np.full((44, 2 * w + 12, 3), 255, np.uint8); cv2.putText(head, "1914. Inside the red line the ground is estimated. Red figures: feet printed on the plan (height used). Contours 2 m", (10, 29), 0, .62, (0, 0, 0), 1, cv2.LINE_AA); cv2.putText(head, "Today: 2020 lidar and OpenStreetMap buildings. Contours 2 m", (w + 22, 29), 0, .62, (0, 0, 0), 1, cv2.LINE_AA)
    cv2.imwrite(str(OUT / "hillshade.png"), np.vstack([head, np.hstack([old, np.full((h, 12, 3), 255, np.uint8), new])]))


def main():
    global OUT
    if "--out" in sys.argv: OUT = pathlib.Path(sys.argv[sys.argv.index("--out") + 1])
    OUT.mkdir(parents=True, exist_ok=True); M, M25, plans = place_plans(); (OUT / "plan-transform.json").write_text(dump(plans)); print("1914:", plans["1914"]["rms_m"], "affine", plans["1914"]["affine"]["rms_m"], "| 1925:", plans["1925"]["rms_m"])
    dtm, dsm = raster("local-dtm", LIDAR.format("dtm"), 420), raster("local-dsm", LIDAR.format("dsm"), 420); G = Grid; now = sample(soft(dtm[0], .8), dtm[1], G.X, G.Y) + MSL; now[now < -.15] = WATER; past, made = past_ground(now, M); ring = lambda g: [[round(float(x), 1), round(float(y), 1)] for x, y in (g.exterior.coords if hasattr(g, "exterior") else g)]
    t = {k: round(v - TIDE["mean_water"], 2) for k, v in TIDE.items()}; lic = "Contains information licensed under the Open Government Licence - Canada (Natural Resources Canada, HRDEM lidar, St. John's 2020)"
    write_grid("modern-ground", now, -HALF, STEP, .002, about="Bare ground in 2020", tide=t, licence=lic, accuracy_m=.3)
    write_grid("historic-ground", past, -HALF, STEP, .002, about="The ground about 1914. Lidar, except where 'estimated' and 'harbour' say otherwise", tide=t, sea_level_1914="about 0.2 m lower than today, so mean high water stood near +0.2 on this scale", licence=lic, accuracy_m=dict(lidar=.3, quays_and_piers=.3, estimated_hill="see estimated.tested"),
        estimated=dict(ring=ring(made["hill"]), note="Here the 1914 ground is gone; see since_then. Barter's Hill, Lime Street, Adelaide Street and Cuddihy's Lane run at an even grade between their two ends; Codner's Lane, Carter's Hill and Wickford Street follow the lidar; the bank south of Codner's Lane is where the plan draws it and its height (up to 4 m) is a guess; lots are smooth between streets.",
            since_then=SINCE, tested=dict(how="The same outline moved onto ground near by that did not change, rubbed out, filled the same way and compared with the lidar. The bank and any terraces cut for houses come on top of this.", runs=(test := blind_test(now, M, made["hill"])),
                photo=dict(source="Photo of Mary Cromwell's shop on New Gower Street in the 1960s, City of St. John's Archives 11-03-270, https://collections.mun.ca/digital/collection/lebanesenl/id/12", what="Heights above the sidewalk at 102 New Gower Street, read from the photo and from this grid", points=(seen := [dict(behind_front_m=b, world=list(p), photo_m=h, photo_range_m=list(r), grid_m=round(float((G.at(past, p) - G.at(past, SIDEWALK))[0]), 1)) for b, p, h, r in PHOTO])))),
        harbour=dict(edge=ring(made["edge"]), deck=DECK, sheet7_from=len(WEST), sheet7_to=len(WEST) + len(EDGE), note="Quay line and piers of the 1914 sheet, west to east. Points before sheet7_from and from sheet7_to on are the neighbouring quays and piers on W. P. Ryan's 1922 city map (3 to 5 m). The outer ends of piers 30, 32, 33 and 35 lie off the sheet and also come from that map.",
            soundings_1856=dict(points=[[*(round(float(v)) for v in go(PAGE, p[:2])[0]), p[2]] for p in SOUNDINGS], note="x, y, fathoms (1.83 m) printed on F. R. Page's plan, tide level not stated. The bed itself is not modelled: water_value only marks water.")))
    wide, sea, gap = wide_ground(); write_grid("wide-ground", wide, -WIDE, WSTEP, .005, about="Hills round the harbour today: lidar averaged to 25 m. All land is lidar; the 30 m MRDEM model only shows where the sea is beyond the lidar", licence=lic, accuracy_m="0.9 rms against the 2 m grid; cliffs and walls are rounded off by up to 8", land_from_mrdem_percent=round(100 * float((gap & ~sea).mean()), 1))
    B, R = modern_map(dtm, dsm); spots = spot_heights(M, M25, now, past, dtm); (OUT / "spot-heights.json").write_text(dump(spots)); picture(M, now, past, made, B, R, spots)
    print(len(B), "buildings,", sum(f["properties"]["kind"] == "road" for f in R), "roads; plan zero", spots["datum"]["below_mean_sea_level_m"], "m below mean sea level"); print(spots["verdict"])
    for n, z in (("1914", past), ("today", now)): print(n, "Water St at Adelaide {:.1f}, New Gower St {:.1f}, Lime St and Wickford St {:.1f}, Carter's Hill and Wickford St {:.1f}".format(*G.at(z, [(121, -58), (32, -18), (-58, 68), (8.2, 187)])))
    print("hill estimate tested on unchanged ground:", *(f"{t['rms_m']} m rms, worst {t['worst_m']};" for t in test)); print("photo of the 1960s against the grid:", *(f"{p['behind_front_m']} m behind the front {p['photo_m']} / {p['grid_m']} m;" for p in seen)); print("wide model", wide.shape, "highest", wide.max().round(1)); return M, now, past, made
def dump(d):
    """JSON with one short line per point."""
    s = json.dumps(d, ensure_ascii=False, indent=1); import re
    return re.sub(r"\[\s+([^\[\]{}]*?)\s+\]", lambda m: "[" + re.sub(r"\s*\n\s*", " ", m[1]) + "]" if len(m[1]) < 160 else m[0], s) + "\n"


if __name__ == "__main__": main()
