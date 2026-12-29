"""The harbour's edge as it was before Harbour Drive: quays and finger piers of the north side, the west end and the South Side, in metres east and north of the origin.

North side: read by eye from the insurance plan of 1914 (sheets 4 to 12), unrolled along the shore; s runs along it from (190, 0), 56 degrees left of east, t runs out into the harbour.
Between Stewart's Cove and pier 47 the quay line of web/public/data/ground.json is used, which was traced from the same plan.
West end and South Side: W. P. Ryan's city map of 1922, placed with the matrix in scripts/build_terrain.py; good to about 10 m."""
import json, math, pathlib
import numpy as np
ROOT = pathlib.Path(__file__).resolve().parents[3]
END = 2028  # the year after the slider's last, as in scripts/structures.py
BACK = 4.3  # metres behind the quay that the coarse ground beyond the square is cut away, to be covered by the deck
C, S = math.cos(math.radians(56)), math.sin(math.radians(56))
st = lambda s, t: (190 + s * C + t * S, s * S - t * C)


def crop(s0, t0, k, text):
    """Points read on a crop whose corner is (s0, t0) and whose scale is k pixels to the metre."""
    return [st(s0 + float(a) / k, t0 + float(b) / k) for a, b in (p.split(",") for p in text.split())]


# West of the ground square: Horwood's wharf to Stewart's Cove, piers 11 to 23
WEST = crop(-560, 60, 6, """0,888 75,893 143,1027 415,1064 376,990 397,982 455,1092 487,1077 469,1035 487,984 454,880 519,855 551,943 586,933 645,1063 690,1053 590,840 575,765 500,680 497,590 530,568 585,565 625,630 670,715
 793,858 863,802 975,935 1030,895 898,772 980,701 1110,850 1175,850 1030,665 1037,652 1093,713 1146,673 1300,835 1360,825 1267,727 1255,739 1218,700 1228,688 1176,622 1228,582 1272,634 1300,613 1245,545 1285,511 1465,770 1506,742 1268,393 1280,375 1313,340""")
# Piers 23 to 29, from George Knowling's to Browning's; then piers 49 to 54, Bowring's to Ayre's. The plan stops at the ends of 49 and 50, which reach as far as on the plan of 1880
MIDWEST = crop(-400, 50, 6.5, """331,464 378,432 398,457 388,462 575,725 610,703 484,492 488,443 586,385 773,762 805,745 642,365 716,330 775,437 933,810 970,793 792,368 797,342 875,250 992,560 1035,545 898,135 1000,118 1037,375 1076,369 1052,137
 1143,133 1154,347 1197,344 1190,163 1231,163 1231,175 1298,178""")
MIDEAST = crop(50, 0, 6.5, """186,420 304,437 312,712 356,715 356,425 411,428 411,718 456,720 457,392 494,396 497,355 578,363 571,500 618,503 619,713 666,713 665,368 806,385 778,622 823,629 849,397""")
# East of it: McBride's Cove to the Furness Withy wharf, piers 55 to 107
EAST = crop(150, 30, 6, """258,195 233,468 276,470 302,152 392,152 366,468 406,472 427,265 543,276 530,427 570,430 580,280 655,283 650,427 698,428 700,291 740,290 740,262 762,263 767,443 812,440 808,195 945,183 960,452 1020,446 996,177 1064,171
 1095,435 1125,432 1127,277 1142,276 1138,400 1170,400 1159,250 1268,250 1240,448 1278,455 1306,294 1343,299 1367,155 1385,149 1473,153 1478,187 1498,203 1465,443 1500,450 1538,212""")
EAST += crop(400, 30, 6, """80,218 43,457 82,464 122,218 228,232 231,245 185,481 230,489 275,275 320,283 275,489 320,497 377,200 420,207 378,457 410,461 461,219 541,240 460,481 494,492 588,240 680,247 661,508 702,508 722,202 755,180 905,178 920,190
 908,481 953,481 967,184 1053,186 1039,535 1079,537 1090,237 1138,239 1131,464 1170,466 1180,223 1243,223 1222,468 1260,471 1283,259 1345,261 1345,248 1390,260 1377,373 1527,421 1568,290""")
EAST += crop(640, 40, 6, """227,252 240,300 181,508 269,568 327,378 404,395 329,627 906,707 898,665 862,667 836,510 923,494 958,495 998,671 1040,662 984,421 1022,408 1038,462 1084,466 1097,327 1112,327 1116,292 1194,298 1194,335 1203,335 1201,384 1248,387 1253,300 1235,147 1250,147 1268,295
 1427,321 1432,290 1444,290 1449,265 1463,254 1529,267 1494,435 1540,445 1565,335""")
EAST += crop(880, 40, 4.5, "165,266 153,355 430,393 450,235 615,262 579,419 1050,537 1087,356 1115,364 1195,380 1151,545 1417,627 1449,537 1511,571 1487,640 1532,656 1547,627 1598,648 1601,640 1620,650")
# From there to the first rocks of the Battery the 1922 map is the only guide
EAST += [(1059, 925), (1081, 894), (1097, 912), (1075, 944), (1097, 952), (1106, 919), (1137, 962), (1237, 942), (1310, 912)]

# The Basin and the dry dock's outer pier, then the railway wharf; the South Side from the Reid yard to Cahill Point
HEAD = [(2, -676), (68, -618), (84, -630), (166, -538), (176, -528), (182, -536), (138, -588), (134, -606), (152, -620), (212, -578), (234, -590), (92, -760)]
SOUTH = [(180, -654), (190, -660), (176, -714), (200, -722), (212, -676), (210, -656), (258, -602), (286, -612), (281, -592), (256, -600), (298, -588), (336, -558), (350, -532), (334, -520), (328, -502), (378, -524), (382, -520), (374, -484), (400, -490), (422, -468), (440, -448), (448, -442), (438, -420), (424, -408), (440, -388), (486, -418), (480, -398), (474, -392), (496, -374), (520, -348), (510, -330),
         (524, -322), (546, -332), (548, -324), (530, -294), (540, -286), (568, -318), (578, -308), (572, -296), (624, -260), (656, -232), (706, -198), (734, -176), (738, -166), (776, -140), (798, -120), (860, -66), (928, -10), (936, 8), (1026, 78), (1040, 66), (1048, 86), (1120, 148), (1188, 186), (1196, 174), (1236, 196), (1248, 204), (1288, 232), (1282, 240), (1312, 250), (1320, 264), (1340, 294), (1354, 278), (1346, 298),
         (1372, 326), (1400, 342), (1440, 352), (1508, 350)]
RIVER = [(18, -831), (-38, -931), (-100, -1038), (-162, -1112), (-206, -1140), (-196, -1144), (-100, -1088), (-25, -988), (62, -862), (69, -819)]
DOCK = [(24, -750), (8, -732), (100, -644), (128, -612), (140, -622)]
# Outside a line from the Battery to Cahill Point the rocks are where the lidar has them; only the breakwater of the small-boat basin is new
MOUTH = [(1310, 912), (1330, 1100), (1700, 1100), (1700, 150), (1520, 200), (1508, 350)]
MOLE = [(1655, 452), (1752, 452), (1752, 482), (1655, 482)]

def quay():
    """The whole north side, west to east, one line."""
    g = [tuple(p) for p in json.loads((ROOT / "web/public/data/ground.json").read_text())["quay"]]; near = lambda q: min(range(len(g)), key=lambda i: math.dist(g[i], q))
    return WEST[:-2] + MIDWEST + g[near((143.1, -213.4)):near((315, 4.9)) + 1] + MIDEAST + EAST


def water():
    """The harbour from the Basin to the Battery and Cahill Point as it lay before the piers were filled in."""
    return quay() + SOUTH[::-1] + HEAD[::-1] + [st(-665, 225), st(-670, 206.5)]


def modern(dtm):
    """Land round the harbour as the lidar of 2020 saw it (metres above mean sea level, see land.py), sides straightened. Harbour Drive and the container pier of the 1960s have hardly moved since."""
    import cv2
    from shapely.geometry import Polygon
    from shapely.ops import unary_union
    x0, y0, x1, y1 = -150, -950, 1650, 1010; z = np.array(np.load(dtm, mmap_mode="r")[y0 + 2400:y1 + 2400, x0 + 2600:x1 + 2600], np.float32) / 100 + .355
    cs, h = cv2.findContours((cv2.GaussianBlur(z, (0, 0), .8) > .6).astype(np.uint8), cv2.RETR_CCOMP, cv2.CHAIN_APPROX_NONE); at = lambda c: c[:, 0] + [x0 + .5, y0 + .5]
    land = unary_union([Polygon(at(c), [at(cs[k]) for k in range(len(cs)) if h[0][k][3] == i and len(cs[k]) > 80]).buffer(0) for i, c in enumerate(cs) if h[0][i][3] < 0 and len(c) > 80]).simplify(1.6).buffer(0)
    # barges and pontoons at the quays show as bumps a few metres wide; take them off
    for r in (-5, 5, 5, -5): land = land.buffer(r, join_style="mitre")
    return land.simplify(.8)


if __name__ == "__main__":
    q = quay(); print(len(q), "points of quay"); print(q[:3], q[-3:])
