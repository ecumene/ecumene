"""Write what the website shows when a house is clicked. Used by build_histories.py publish.

Joins three things for every building on the plans:
  data/histories/candidates/<block>.json   directory and telephone records matched by street, number and year
  data/plan/YEAR/<block>.txt               what each plan prints on the building
  data/histories/<block>.json              work checked by hand: corrections, stories, summaries. {place: {title, summary, summary_src, drop: [quote...],
                                           fix: [{quote, who, last, work, tenure, said}], signs: [[from, to, name, trade]], names: [[from, to, name]], entries: [{year, kind, text, quote, checked, src, page, basis, why, who}]}}
                                           `title` heads the whole history. Where `names` is given, the place is only called by those names in those years, and by none when the list is empty.
  data/histories/names.json                the same, only fix and drop: names and trades the machine read wrongly, for all blocks
  data/histories/withheld/*.json           the same, for lines of 1957 and later that name a person. Git ignores this folder: see OPEN. An entry in it gives the surname as `last`.
Output: web/public/data/history/<block>.json, names.json, signs.json (who kept shop where, for the boards over the doors), sources.json."""
import csv, json, pathlib, re, zlib
from collections import defaultdict
ROOT = pathlib.Path(__file__).resolve().parent.parent; WEB = ROOT / "web/public/data"; HIST = ROOT / "data/histories"
MUN = "Memorial University Digital Archives Initiative"
VOLUME = {"1864-65": "Hutchinson’s Newfoundland Directory, 1864–65", "1870-71": "City directory, 1870–71", "1871": "Lovell’s Newfoundland Directory, 1871", "1877": "Directory, 1877", "1885-86": "Sharpe’s directory, 1885–86", "1890": "Might & Co.’s directory, 1890", "1892-burnt-out": "Names and present addresses of those burnt out, July 1892",
          "1894-97": "McAlpine’s Newfoundland Directory, 1894–97", "1897": "Devine and O’Mara’s City Directory, 1897", "1898": "McAlpine’s Newfoundland Directory, 1898", "1904": "McAlpine’s Newfoundland Directory, 1904", "1908-09": "McAlpine’s Newfoundland Directory, 1908–09", "1913": "St. John’s Directory, 1913", "1915": "McAlpine’s St. John’s City Directory, 1915", "1919": "St. John’s City Directory, 1919", "1924": "St. John’s City Directory, 1924", "1928": "Newfoundland Directory, 1928",
          "1932": "St. John’s Classified Business and City Directory, 1932", "1936": "Newfoundland Directory, 1936", "1948": "St. John’s Business Directory, 1948", "1949-50": "St. John’s Business Directory, 1949–50", "1951": "St. John’s Business Directory, 1951", "1955": "Newfoundland Year Book and Business Directory, 1955", "1956": "Newfoundland Year Book and Business Directory, 1956", "1960-61": "Polk’s St. John’s City Directory, 1960–61", "1966": "St. John’s City Directory, 1966", "1968": "Henderson’s St. John’s City Directory, 1968", "1970": "Henderson’s St. John’s City Directory, 1970"}
CITY = "https://www.stjohns.ca/media-manager/media-pages/city-archive-holdings"; ARCH = "City of St. John’s Archives"; CNS = "Centre for Newfoundland Studies, Memorial University"; COPY = "Research and education"
# Each plan: title, page of its file, the years its house numbers are taken to hold for (none on the two early maps), address, holder, rights, and its name on the small map.
PLANS = {"1846": ("Map of St. John’s, showing extent of fire of 1846", None, None, "https://collections.mun.ca/digital/collection/maps/id/901", CNS, "Rights not stated by the library", "Map of the 1846 fire"),
         "1856": ("Chart of the harbour and narrows, and plan of the town of St. John’s, 1856", None, None, "https://collections.mun.ca/digital/collection/maps/id/291", CNS, "Rights not stated by the library", "Town plan, 1856"),
         "1880": ("Insurance plan of St. John’s, November 1880, revised to March 1884", 8, (1871, 1888), f"{CITY}/1880-insurance-map/", ARCH, COPY, "Insurance plan, 1880"),
         "1889": ("Insurance plan of St. John’s, 1880, corrected by hand to about 1889", 7, (1889, 1891), f"{CITY}/1889-insurance-map/", ARCH, COPY, "Insurance plan, corrected to about 1889"),
         "1893": ("Insurance plan of St. John’s, September 1893, revised August 1902 and later", 7, (1892, 1907), f"{CITY}/1893-insurance-map/", ARCH, COPY, "Insurance plan, 1893, with later corrections"),
         "1914": ("Insurance plan of St. John’s, September 1914", 8, (1908, 1926), "https://www.stjohns.ca/media/wbqdp5nm/1914-insurance-map.pdf", ARCH, COPY, "Insurance plan, 1914"),
         "1925": ("Insurance plan of St. John’s, 1925", 10, (1927, 1938), "https://www.stjohns.ca/media/kzols54k/1925-insurance-map.pdf", ARCH, COPY, "Insurance plan, 1925"),
         "1946": ("Insurance plan of St. John’s, July 1946", 9, (1939, 1966), f"{CITY}/1946-insurance-map/", ARCH, "Copyright reserved: not reproduced here", "Drawn from the insurance plan of 1946"),
         "1968": ("Insurance plan of St. John’s, October 1967, revised September 1968", 22, (1967, 2027), f"{CITY}/1967-1969-insurance-map/", ARCH, "Copyright reserved: not reproduced here", "Drawn from the insurance plan of 1967–68")}
SERIES = {"almanac": "Newfoundland Almanac, ", "yearbook": "Year Book and Almanac of Newfoundland, ", "quarterly": "Newfoundland Quarterly, "}
BOOKS = {"great-fire-1892": "Moses Harvey, The Great Fire in St. John’s, Newfoundland, 8 July 1892", "sewerage-report-1889": "Rudolph Hering, Report on a Proposed System of Sewerage for St. John’s, 1889", "guide-book-1905": "The Newfoundland Guide Book, 1905", "newfoundland-1877-tocque": "Philip Tocque, Newfoundland: As It Was, and As It Is in 1877", "newfoundland-1897": "Moses Harvey, Newfoundland in 1897", "newfoundland-1894-tourists": "Moses Harvey, Newfoundland As It Is in 1894: a Hand-book and Tourists’ Guide", "history-of-churches-1895": "A History of the Churches in Newfoundland, 1895", "might-gazetteer-1899": "Might’s Dominion of Canada and Colony of Newfoundland Gazetteer, 1899", "dalzell-housing-1926": "Arthur G. Dalzell, St. John’s Town Planning, Zoning and Housing, 1926"}
USES = {"D": "dwelling", "S": "shop", "S+D": "shop and dwelling", "stable": "stable", "warehouse": "warehouse", "factory": "workshop or factory", "public": "public building", "shed": "shed", "church": "church"}


def sources():
    """Every volume in downloads.tsv, with a title a reader would recognise."""
    out = {}
    for row in csv.reader(open(ROOT / "sources/downloads.tsv"), delimiter="\t"):
        if len(row) < 3 or "/" not in row[0]: continue
        kind, name = row[0].split("/", 1); url = row[2]
        if kind == "directories": out[f"dir-{name}"] = dict(id=f"dir-{name}", title=VOLUME.get(name, f"Directory, {name}"), year=int(name[:4]), holder=ARCH if "stjohns.ca" in url else MUN, url=url, rights="No rights stated")
        elif kind == "telephone": out[f"tel-{name}"] = dict(id=f"tel-{name}", title=f"Telephone directory, {name}", year=int(name[:4]), holder=MUN, url=url, rights="No rights stated")
        elif kind == "newspapers": d = name[-8:]; paper = name[:-9].replace("-", " ").title(); out[f"news-{name}"] = dict(id=f"news-{name}", title=f"{paper}, {int(d[6:])} {['January','February','March','April','May','June','July','August','September','October','November','December'][int(d[4:6]) - 1]} {d[:4]}", year=int(d[:4]), holder=MUN, url=url, rights="Public domain")
    for y, (title, page, _, url, holder, rights, _) in PLANS.items(): out[f"plan-{y}"] = {k: v for k, v in dict(id=f"plan-{y}", title=title, year=int(y), holder=holder, url=url, rights=rights, page=page).items() if v}
    out["plan-2000"] = dict(id="plan-2000", title="Today’s buildings on OpenStreetMap, with heights from the federal lidar survey", year=2026, holder="© OpenStreetMap contributors; Natural Resources Canada", url="https://www.openstreetmap.org/#map=18/47.56150/-52.71220", rights="Open Database Licence 1.0; Open Government Licence – Canada")
    seen = ROOT / "data/reference/house-types.json"  # photographs, surveys and books the looks of the houses were read from
    if seen.exists():
        h = json.loads(seen.read_text())
        for k, v in h["sources"].items(): out["look-" + k] = {"id": "look-" + k, "title": v["title"], "year": v.get("year"), "holder": v.get("author") or "", "url": v.get("url", ""), "rights": v.get("rights", "No rights stated")}
    for name, item, year in (r[:3] for r in csv.reader(open(ROOT / "sources/books.tsv"), delimiter="\t") if len(r) > 2 and r[2].isdigit()):  # books on the Internet Archive; better titles for some are in sources.json
        kind, _, when = name.partition("-"); when = re.sub(r"^(\d\d)(\d\d)-(\d\d)$", r"\1\2 to \g<1>\3", when)
        out[name] = dict(id=name, title=BOOKS.get(name) or (SERIES[kind] + when if kind in SERIES else name.replace("-", " ").capitalize()), year=int(year), holder="Internet Archive", url=f"https://archive.org/details/{item}", rights="No rights stated")
    extra = ROOT / "data/reference/sources.json"
    if extra.exists(): out.update({s["id"]: s for s in json.loads(extra.read_text())})
    return Sources(out)


class Sources(dict):
    """Any issue of the Evening Telegram can be cited: its address at the university follows from its date."""
    def __contains__(s, k): return dict.__contains__(s, k) or bool(re.fullmatch(r"news-evening-telegram-(18|19)\d{6}", k))
    def __missing__(s, k):
        if k not in s: raise KeyError(k)
        d = k[-8:]; month = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"][int(d[4:6]) - 1]
        s[k] = dict(id=k, title=f"Evening Telegram, {int(d[6:])} {month} {d[:4]}", year=int(d[:4]), holder=MUN, url=f"https://dai.mun.ca/PDFs/telegram/{d}.pdf", rights="No rights stated"); return s[k]
    def get(s, k, other=None): return s[k] if k in s else other


def near(a, b):
    """Edit distance of at most one."""
    if a == b: return True
    if abs(len(a) - len(b)) > 1 or min(len(a), len(b)) < 5: return False
    i = 0
    while i < min(len(a), len(b)) and a[i] == b[i]: i += 1
    return a[i + 1:] == b[i + 1:] or a[i:] == b[i + 1:] or a[i + 1:] == b[i:]


letters = lambda s: re.sub(r"[^a-z]", "", (s or "").lower())
def split(e):
    w = e["who"].replace(".", ". ").split(); sex = "f" if w and w[0] in ("Mrs.", "Miss") else ""; tail = w[-1] if w and w[-1] in ("jr", "sr", "jun", "sen") else ""
    return letters(e.get("last")), [letters(x) for x in w if x not in ("Mrs.", "Miss", "Mr.", "Dr.", "Rev.", "Capt.", "Hon.", "Sir", tail) and letters(x) != letters(e.get("last"))], (w[0] if sex else ""), tail


def same(a, b):
    """Could two records at one address be one person? Same surname, forenames that agree as far as they go, and no clash of Mrs, Miss, jr or sr."""
    if not a.get("last") or not b.get("last"): return bool(not a.get("last") and not b.get("last") and letters(a["who"])[:9] == letters(b["who"])[:9])
    (la, ga, ta, ja), (lb, gb, tb, jb) = split(a), split(b)
    if not near(la, lb) and not (min(len(la), len(lb)) > 2 and abs(len(la) - len(lb)) == 1 and (la.startswith(lb) or lb.startswith(la)) and ga and gb and ga[0] == gb[0] and len(ga[0]) > 2) or ta != tb and (ta == "Mrs." or tb == "Mrs.") or ja and jb and ja != jb: return False
    if not ga or not gb: return ga == gb
    for x, y in zip(ga, gb):
        if not (x == y or x.startswith(y) or y.startswith(x) or len(x) > 3 and len(y) > 3 and x[:4] == y[:4]): return False
    return True


def runs(records):
    """Group the records of one address into people. `records` is a list of (year, record), oldest first."""
    people = []
    for y, e in records:
        hit = next((p for p in people if all(same(q, e) for _, q in p[-2:]) and y - p[-1][0] <= 32 and not (p[-1][0] == y and letters(p[-1][1]["who"]) != letters(e["who"]) and not near(letters(p[-1][1]["who"]), letters(e["who"])))), None)
        if hit: hit.append((y, e))
        else: people.append([(y, e)])
    return people


OPEN = 1957
# People listed from this year on can still be alive, or their children can. Their names are not published, and stay out of git: the site shows a made-up name instead, says that it is made up, and does not
# quote the line. Firms keep their names. These surnames are nobody's: none is in a directory from 1864 to 1970, or among the 162,000 most common of the United States census of 2010.
FAMILY = """Abbershaw Aldermoor Arkenfold Barrowmere Beckernoll Bellharbour Birkenshore Bracewold Brindlow Burrowden Calvarrow Carrickmoor Cavendrake Cloverdine Cobblewick Corrannon Cotterwold Cranmarsh Dallimoor Danbrook Dillarney Dorringale Driftwell Eastermoor Eddowick Elderwick Embercott Fallowmere
    Farrowick Finnagale Flintarrow Gatterby Glanmarrow Glennarty Greyfallow Hallowick Harrowmead Hathermoor Innisvane Ivermoor Jesserby Kellivane Kennarrow Kestrelby Kilcarrow Killamoor Kinnavane Lennarrow Lissarty Lorrimoor Mellowick Merriforth Netherwold Norrowby Oakenmoor Orrarty Osgarth Pellarrow
    Pellwick Pennimoor Quillarty Quillbrook Rannerby Rathkerrin Rennarty Rossivane Rowenmoor Sallowmere Sandarrow Scannarty Selwarren Shannamore Skerrivan Skellarty Sorrelby Tarrowby Tellivane Thistlecott Thornwick Tolvane Umberwick Vennacott Wellarrow Whinmoor Windlecott Yarrowby Yellarby Addlemoor
    Averwold Brackenby Coppermoor Dovermoor Dunmarrow Fiddlemoor Foxmarrow Gladwold Hartswold Heatherwold Islewold Jackmarrow Jorrowby Keldarby Knollarby Larchmoor Lobberwick Mistlemoor Mossgarrow Nettlewick Nightingrove Ottermoor Pebblewick Quennarby Rushenmoor Silverwold Sparrowick Tidemarrow
    Vellacombe Westermoor Yewbarrow Zellarby Ashgarrow Bannerwick Drummarty Fennarrow Gorrivane Morrowick Penderwold Rothermoor Tannivane Wickmarrow""".split()
HIS = "Albert Arthur Cecil Chesley Clarence Edgar Ernest Gilbert Gordon Harold Herbert Hubert Leonard Lloyd Norman Reginald Roland Stanley Victor Walter Wilfred".split()
HERS = "Ada Agnes Beatrice Bertha Clara Edith Emily Florence Harriet Ida Josephine Lucy Mabel Marion Martha Olive Rachel Stella Violet Winifred".split()
WOMEN = set("ernestine estelle ethel frances gertrude jane julia lillian lorraine mary rose sadie".split()) | {w.lower() for w in HERS}
def made_up(pid, e, house, taken):
    """A name for somebody whose own is left out: first name and surname. It follows from the house and from the order of the lines, so it tells nothing about the real one. One person keeps it from list to list, and
    a family shares the surname. `house` is what has been given out in this house, `taken` the surnames given out in the town."""
    last, given, title, _ = split(e); first = (given or [""])[0]; wife = title == "Mrs." and first not in WOMEN; her = bool(title) or first in WOMEN
    for l, g, w, name in house:
        if near(l, last) and w == wife and (g == first or min(len(g), len(first)) == 1 and g[0] == first[0] or len(g) > 3 and g[:4] == first[:4]): return name
    def pick(names, what, used):
        at = zlib.crc32(f"{pid} {what} {len(house)}".encode()) % len(names); return next((n for n in names[at:] + names[:at] if n not in used), names[at])
    surname = next((name[1] for l, _, _, name in house if near(l, last)), None) or pick(FAMILY, "family", taken); taken.add(surname)
    house.append((last, first, wife, (pick(HERS if her else HIS, "first", {first.capitalize()} | {name[0] for *_, name in house}), surname))); return house[-1][3]


KEEPER = re.compile(r"manager|propri|^[A-Z][a-z]+ [A-Z]")  # a firm's line that also says who ran it
def withhold(pid, y, e, house, taken):
    """A line as it may be published: from OPEN on without the names of people. A trade stays, but not for whom somebody worked, or whose widow she was."""
    work = e.get("work")
    if y < OPEN: return e
    if not e.get("last"): return {**e, "work": None} if KEEPER.search(work or "") else e
    first, last = made_up(pid, e, house, taken); trade = re.sub(r"(?:,| of\b| with\b).*", "", work or "")
    return {**e, "who": f"{first} {last}", "last": last, "work": trade or None, "quote": "", "page": None, "made": True, "hired": trade != (work or "")}


DIAL = r"(?<![\w-])[$«°]?\d{3}[-–—·. ]{1,2}\d[\d-]{3,6}\b|(?<![\w-])[$«°]?\d{4,8}(?:\s?[A-Z])?\b"  # a telephone number, more or less as read
WIFE = r"\s*\(\s*[A-Z][a-z]+(?: [A-Z])?\s*\)"  # her first name, as directories print it in brackets after her husband's
def said(e, year):
    """The printed line as the site shows it. Telephone books, and directories from 1940 on, without telephone numbers, wives' names and the neighbours the scan ran into the line; … stands for what is left out."""
    if e.get("said"): return e["said"]  # a firm called after somebody, without the first name
    q = " ".join(e["quote"].split()); tel = str(e["volume"]).startswith("telephone-")
    if not tel and year < 1940: return q
    if not tel: q = re.sub(WIFE, " …", q)
    if tel and (a := re.match(r"(\d+)\D.*?([A-Z][a-z]{2,5})", e["address"])) and (m := re.search(rf"\b{a[1]}[\w½-]*\s+(?:to \d+ )?{a[2]}[\w'’]*(?:\s+(?:Gower|Dame|Lane|Hill|St|Street|W|West|E|East)\b\.?)*", q)):
        cut = [c.end() for c in re.finditer(rf"\||\.{{2,}}|{DIAL}|^\W*\w{{2,5}}\s?—", q[:m.start()])]; i = max(cut, default=0); line = q[i:m.end()].strip(" .|—-–‘’'*·,;:/=~_")
        if letters(line)[:3] and letters(e.get("last") or e["who"])[:4] in letters(line): return ("… " if letters(q[:i]) else "") + line + (" …" if re.search(r"\w", q[m.end():]) else "")
    q = re.sub(rf"\s\W*(?:{DIAL}).*$", " …", q) if year >= 1960 else re.sub(rf"[\s.]*(?:{DIAL})[\s.]*", " … ", q)
    return re.sub(r"(?:\s*…)+", " …", re.sub(r"[\s.]*\.{3,}[\s.]*", " … ", q)).strip()


def owner(e):
    """'Central Fruit Store D McRae', proprietor -> 'Central Fruit Store', proprietor, D McRae."""
    if e.get("last") or not (w := re.match(r"(?:proprie|manager|agent)\w*$", e.get("work") or "")): return e
    m = re.match(r"(.*\b(?:Co|Ltd|Stores?|Shop|Cafe|Restaurant|Hotel|House|Laundry|Works|Bookstore)\b\.?),?( The)?,? ((?:(?:Mrs|Miss|Capt|Hon|[A-Z][a-z]*)\.? ){1,3}[A-Z][A-Za-z'’]+)$", e["who"])
    return {**e, "who": ("The " if m[2] else "") + m[1], "work": f"{w[0]}, {m[3]}"} if m else e


FULL = {"mkr": "maker", "drsmkr": "dressmaker", "blksmth": "blacksmith", "fcty": "factory", "frt": "freight", "chekr": "checker", "pckr": "packer", "engrr": "engineer", "rstrnt": "restaurant", "jwlrs": "jewellers", "wtchmkrs": "watchmakers", "warerm": "wareroom", "prov": "provision", "insur": "insurance", "manf": "manufacturers’", "bdg": "boarding", "shoewkr": "shoe worker", "freman": "fireman", "shoemiaker": "shoemaker", "skiffinaster": "skiff master",
        "talores": "tailoress", "tfrs": "tailoress", "flrldy": "floorlady", "merch": "merchant", "ag": "agent", "moto": "motor", "mgrs": "managers", "bagg": "baggage", "milinery": "millinery", "wh": "wholesale", "app": "apprentice", "lidw": "hardware", "reld": "retired", "regis,rar": "registrar", "To bacco": "Tobacco", "Clo co": "Clothing Co", "hleat, Market": "meat market", "twid, Michl": "widow of Michael",
        "Fcty": "Factory", "Clthg": "Clothing", "Clthng": "Clothing", "Clo Co": "Clothing Co", "Bkry": "Bakery", "Rly": "Railway", "'Rly": "Railway", "Gen Hosp": "General Hospital", "Gen Post": "General Post", "Pub Wks": "Public Works", "W Wrks": "Water Works", "Cdn": "Canadian", "Aval Tel": "Avalon Telephone", "Avalon Tel": "Avalon Telephone",
        "Postal Tel": "Postal Telegraph", "Anglo Tel": "Anglo-American Telegraph", "Anglo Am Tel": "Anglo-American Telegraph", "Anglo Amer Tel": "Anglo-American Telegraph", "B & Shoe": "Boot & Shoe", "Bt & Shoe": "Boot & Shoe", "B. & S.": "Boot & Shoe", "Mary Sch": "Mary School"}  # short forms and misread words that are left
def plain(e):
    """The record with its trade as one would say it: without the next lines and the start of the address, which the scan ran into it, and without the comma in "of, Ayre & Sons"."""
    if not e.get("work"): return e
    w = re.sub(r"\s*•.*|,? (?:h|r|res|bds|boards),? (?=[A-Z\d]).*|^of See also.*|[|~]", "", e["work"]); w = re.sub(r"[, ]+\d+(?:-|(?: Water)? and)$|,? h?-$| and$|(?<=[a-z]) n$|^res & |^jrs, ", "", w)
    w = re.sub(r"(?<![\w'’])(" + "|".join(map(re.escape, FULL)) + r")(?![\w'’])", lambda m: FULL[m[1]], w); w = re.sub(r"(?<=\w) employee of", ", employee of", w)
    w = re.sub(r"^of O ?A ?S$|(?<=, )O ?A ?S$", "on active service", w)  # soldiers in the directories of 1915 and 1919
    return {**e, "work": re.sub(r"\b(of|with|the), ", r"\1 ", w).replace("&, ", "& ").strip(" ,;")}


def cite(e): v = str(e["volume"]); return "tel-" + v[10:] if v.startswith("telephone-") else "dir-" + v


def person_entry(run):
    years = [y for y, _ in run]; best = max((e for _, e in run), key=lambda e: (bool(e.get("last")), len(e["who"]), e.get("work") is not None)); trades = []
    for y, e in run:
        w = e.get("work")
        if w and not any(letters(w) in letters(t) or letters(t) in letters(w) and not trades.__setitem__(i, w) for i, t in enumerate(trades)): trades.append(w)
    if years[-1] >= OPEN: trades = [w for w in trades if not KEEPER.search(w)]  # a firm goes on, but whoever ran it before 1957 is only named in those years
    tenure = next((e["tenure"] for _, e in run if e.get("tenure")), None); why = []
    if any(e.get("shared") for _, e in run): why.append(f"{next(e['shared'] for _, e in run if e.get('shared'))} buildings carried this number.")
    if run[0][0] < 1880: why.append(f"No plan gives the house numbers of {run[0][0]}. They are taken to be those on the plan of {str(run[0][1]['plan'])[:4]}.")
    far = sorted({(y, e["plan"]) for y, e in run if y >= 1880 and abs(int(str(e["plan"])[:4]) - y) > 13})
    if far: why.append(f"The number was read against the {far[0][1][:4]} plan" + (f", {abs(int(far[0][1][:4]) - far[0][0])} years {'later' if int(far[0][1][:4]) > far[0][0] else 'earlier'}." if len(far) else "."))
    seen, done = [], set()
    for y, e in run:
        k = (y, cite(e))
        if k in done: continue
        done.add(k); seen.append([y, cite(e), e["page"], None if e.get("made") else said(e, y)[:200], *([e["work"]] if e.get("work") else [])])
    best = dict(best, who=firm(best["who"])) if not best.get("last") else best; text = best["who"] + (f", {', then '.join(trades[:3])}" if trades else ""); out = dict(year=years[0], kind="telephone" if all(e.get("telephone") for _, e in run) else "directory", who=best["who"], text=text, src=seen[0][1], page=seen[0][2], basis="likely" if why else "printed", seen=seen, address=run[0][1]["address"])
    if years[-1] != years[0]: out["to"] = years[-1]
    if trades: out["work"] = ", then ".join(trades[:3])
    if tenure: out["tenure"] = tenure
    if why: out["why"] = " ".join(why)
    if best.get("made"): out["made"] = True; del out["page"]
    return out


SHOPS = re.compile(r"^(?:wholesale (?:and retail )?|general |retail |custom |ladies'? (?:and gents'? )?|gents'? |second ?-?hand )?(dry goods|groc|confect|tailor$|tailor and|clothier|clothing|barber|hair ?dress|shoe ?maker|boots?|druggist|pharmac|chemist|butcher|victual|meat|baker|bakery|tinsmith|tin ware|milliner|hardware|restaurant|laundry|cafe|watch ?maker|jewel|optician|photograph|wines|liquors?|draper|saddler|harness|blacksmith|wheelwright|undertaker|funeral|sail ?maker|sail loft|cooperage|boarding|board and|hotel|furniture|second ?-?hand|provision|commission|tobacco|cigar|plumber|upholster|book ?sell|stationer|printer$|crockery|glassware|fruit|fish market|clothes|furrier|gun ?smith|locksmith|marble|monument|paint(?:s| shop)|news|electric|radio|garage|taxi|bicycle|music|piano|stoves?|fancy|repair shop|store\b|shop\b|merchant|dealer|grocer)", re.I)
NOT_SHOP = re.compile(r"clerk|driver|employee|labour|assistant|salesm|saleswom|operator|helper|apprentice|collector|worker|cutter|hand$|widow|cook|waiter|waitress|manager|messenger|storekeeper", re.I)
FACE = [(r"^groc(er(ies|y)?)?( store)?$", "grocer"), (r"^confect\w*$", "confectionery"), (r"^second ?!?-?hand (clothes|store|goods).*", "second hand store"), (r"^boarding(-? ?house)?$|^board and lodging$", "boarding house"), (r"^hair ?dresser$", "hairdresser"), (r"^dry$|^dry goods.*", "dry goods"), (r"^barber shop$", "barber"), (r"^butcher shop$", "butcher"), (r"^funeral dir\w*$", "funeral director"), (r"^watch ?maker and jewel+er$", "watchmaker and jeweller"), (r"^(store|shop)$", "")]


TRADE_FIRST = re.compile(r"^(BAKERY|HOTEL|LAUNDRY|GARAGE|STUDIO|STORE|FOUNDRY|FACTORY|CAFE|RESTAURANT|HOUSE)\s+(.+)$")
GIVEN = set("Alan Allan Albert Alexander Alfred Andrew Archibald Arthur Benjamin Bernard Charles Cornelius Daniel David Denis Edward Edwin Ellis Eric Ernest Francis Frank Fred Frederick Garrett George Gerald Gordon Harold Harry Henry Herbert Hugh Isaac Jack Jacob James Jas Jeremiah John Joseph Kaleem Kalleem Lawrence Leonard Lewis Louis Mark Martin Matthew Maurice Michael Moses Nicholas Patrick Peter Philip Ralph Richard Robert Roger Samuel Simon Stephen Theodore Thomas Timothy Walter William Wm".split())
RIGHT = set()  # names put right by hand, which stay as they are: 'Baird, Gordon & Co' is two surnames
def firm(name):
    """Business name as it would be spoken: 'Perlin I F & Co' -> 'I. F. Perlin & Co', 'BAKERY Anglo-American' -> 'Anglo-American Bakery', 'Stewart J & W' -> 'J. & W. Stewart'."""
    if name in RIGHT: return name
    name = re.sub(r"\s*(?:&|\band)$", "", name.strip(" .,'’-")); m = TRADE_FIRST.match(name)
    if m: return f"{m[2]} {m[1].capitalize()}"
    if m := re.match(r"^(.+?),? The$", name): return "The " + firm(m[1])
    if m := re.match(r"^((?:Mc|Mac|O['’])?[A-Z][a-z'’-]+),? ([A-Z])\.? (?:&|and) ([A-Z])\b\.?(.*)$", name): return f"{m[2]}. & {m[3]}. {m[1]}{m[4]}"
    name = " ".join(w if len(w) < 4 or not w.isupper() else w.capitalize() for w in name.split()); m = re.match(r"^((?:Mc|Mac|O['’])?[A-Z][a-z'’-]+),? ((?:(?:[A-Z]\.? ?|[A-Z][a-z]+\.? ))+)((?:&|\band) .*|Co\b.*|Ltd\b.*|Bros\b.*)$", name)
    if m:
        mid = m[2].split(); short = [len(w.strip(".")) == 1 for w in mid]
        if all(a or w.strip(".") in GIVEN for a, w in zip(short, mid)): return f"{' '.join(w.strip('.') + '.' if a else w for a, w in zip(short, mid))} {m[1]} {m[3]}"
    return name


DOOR = re.compile(r"\b(Stores?|Shop|Cafe|Restaurant|Laundry|Hotel|Bakery|House|Market|Parlou?r|Pharmacy|Tavern|Saloon|Lunch|Bookstore)\b")  # names of places, not of firms
def sign(e):
    """Name and trade for the board over a shop, or None when the record is not of a business here."""
    w = (e.get("seen") or [[0, 0, 0, "", ""]])[0]; work = w[4] if len(w) > 4 else ""; who = re.sub(r"[^\w.&'’ -]+$", "", e["who"]).strip(" .-"); parts = [p.strip() for p in work.split(",")] if work else [""]
    if e.get("tenure") == "boarder" or re.search(r"\d|[|~=*\[\]\"_]|Residence|^See |^Box |Insurance Co|Runs |Imperial Tobacco Co$", who) or len(who) < 4 or len(who) > 34: return None
    who = re.sub(r"^(.*\b(?:Ltd|Co|Store|House|Cafe|Fashion|Restaurant)) The$", r"The \1", who)
    # No board for a line read badly, or for someone who only worked at the shop.
    if re.search(r"\(|\b(emp|coal offi|fur)\b|\b(?!and\b|the\b|of\b|for\b|to\b|de\b|la\b|le\b|jr\b|sr\b|dry\b|van\b|von\b|at\b|in\b)[a-z]{1,3}\b(?!'s)|\bPnlrs\b|C B$|^Co\b|^S\. B\. Nfld", who.replace("’s", "").replace("'s", "")): return None
    face = next((t for p, t in FACE if re.search(p, parts[0], re.I)), parts[0]); firm_ = re.search(r"&|\b(Co|Bros|Ltd|Sons?)\b", who) or DOOR.search(who)
    if re.match(r"propr?i?e?t", parts[0]) and len(parts) > 1 and len(parts[1]) > 3 and not re.match(r"\d", parts[1]): return (firm(who), f"{parts[1]}, prop.") if firm_ and (DOOR.search(who) or not DOOR.search(parts[1])) else (parts[1], f"{who}, prop.")
    if firm_ and not re.search(r"\b(Clo|Confect|Coat|Eng) ?(Co|St)?\b", who): return firm(who), face if SHOPS.search(parts[0]) else ""
    if SHOPS.search(parts[0]) and not NOT_SHOP.search(parts[0]) and (len(parts) == 1 or re.match(r"\d", parts[1])): return who, face
    return None


def timeline(blocks):
    """The small maps and the marks on the slider: data/plan/maps.json, data/plan/moments.json."""
    sheets = [dict(m, label=PLANS[str(m["year"])][6] if str(m["year"]) in PLANS else "Drawn from today’s map", src=f"plan-{min(m['year'], 2000)}", **({"page": PLANS[str(m["year"])][1]} if str(m["year"]) in PLANS and PLANS[str(m["year"])][1] else {})) for m in json.loads((ROOT / "data/plan/maps.json").read_text())]
    f = ROOT / "data/plan/moments.json"; seen = sorted({s[0] for v in blocks.values() for p in v.values() for e in p.get("entries", []) for s in e.get("seen", [])})
    (WEB / "timeline.json").write_text(json.dumps({"plans": sorted(sheets, key=lambda m: m["year"]), "moments": json.loads(f.read_text()) if f.exists() else [], "named": seen}, ensure_ascii=False, separators=(",", ":")))


def called(k): return {"names": k["names"]} if "names" in k else {}  # an empty list says something too: the place has no name, only a heading
def tidy(s): return re.sub(r"\s+", " ", re.sub(r"\s*;\s*", "; ", s)).strip(" ;")


def publish():
    import sys; sys.path.insert(0, str(ROOT / "scripts"))
    from plan_tool import read
    from build_histories import STREET, SLUG, TRADING, nums, slug
    src = sources(); plan = defaultdict(dict); names = []; blocks = defaultdict(dict); signs = defaultdict(list)
    for f in sorted((ROOT / "data/plan").glob("[12]*/*.txt")):
        for r in read(f.parent.name, f.stem):
            if r["kind"] == "building": plan[r["place_id"]].setdefault(f.parent.name, []).append(r)
    found = {}
    if not any((HIST / "candidates").glob("*.json")): raise SystemExit("data/histories/candidates/ is empty, so every directory entry would be lost. It is made from the scanned directories, which are not shared.")
    for f in sorted((HIST / "candidates").glob("*.json")): found.update(json.loads(f.read_text()))
    late = json.loads((ROOT / "data/plan/late.json").read_text()); shops = defaultdict(list)
    for pid, sheet, no, who, work in late["survey"]["shops"]: shops[pid].append(dict(year=late["survey"]["year"], kind="survey", who=who, work=work, text=f"{who}, photographed in the summer of 1984.", src=f"survey-{sheet}", basis="photo", **({"number": no} if no else {})))
    def shown(pid, entries):
        for e in shops.get(pid, []): entries.append(e); signs[pid].append([*late["survey"]["signs"], e["who"], e["work"]]); names.append([e["who"], e["work"], e["year"], e["year"], pid])
    checked = {}
    for f in [*sorted(HIST.glob("*.json")), *sorted((HIST / "withheld").glob("*.json"))]:
        for pid, v in json.loads(f.read_text()).items():  # what a block's own file says about a line goes before the general list in names.json, which comes last
            was = checked.get(pid, {}); checked[pid] = {**was, **v, "entries": was.get("entries", []) + v.get("entries", []), "fix": v.get("fix", []) + was.get("fix", []), "drop": was.get("drop", []) + v.get("drop", [])}
    RIGHT.update(x["who"] for v in checked.values() for x in v.get("fix", []) if x.get("who") and not x.get("last"))
    world = json.loads((WEB / "world.json").read_text())["buildings"]; stood = defaultdict(list)
    for b in world:
        if not b.get("standin"): stood[b["place"]].append((b["from"], b["to"] - 1))
    def landmark(pid, name):  # so that the name finder knows it
        if name and pid in stood: names.append([name, "building", min(a for a, _ in stood[pid]), max(z for _, z in stood[pid]), pid])
    taken = set()
    for pid, years in plan.items():
        house = []; c, k = found.get(pid, {}), checked.get(pid, {}); block = next(iter(years.values()))[0]["block"]; entries, address = [], {}
        for y, rows in sorted(years.items()):
            main = [r for r in rows if r["part"] == "main"] or rows; r = main[0]; st = SLUG.get(re.sub(r"[^a-z]", "", re.sub(r"\b(street|st)\b\.?", "", r["street"].lower().split("/")[0].split(";")[0]))) or slug(r["street"].split(";")[0]); now = []; way = st and ("Williams’ Lane" if st == "lime" and block in ("50", "51") else STREET[st][0])  # the lane at Water Street; further up the plans give its name to Lime Street
            for v in r["number"].split(";"): now += [n for n in nums(v.split("/")[0]) if n not in now]
            if not PLANS[y][2]: pass
            elif now and st: now.sort(key=lambda n: int(re.match(r"\d+", n)[0])); address[y] = f"{' and '.join(now) if len(now) < 3 else now[0] + ' to ' + now[-1]} {way}"
            elif st: address.setdefault(y, way)
            label = tidy("; ".join(dict.fromkeys(x["label"] for x in rows if x["label"] and x["label"] not in ("D", "S", "D.", "S.")))); use = USES.get(r["use"])
            fate = re.match(r"(burned|survived)\b", main[0]["note"] or "") if y == "1846" else None
            said = f"On the map of the great fire of 9 June 1846, this building is marked as {'burned' if fate[1] == 'burned' else 'outside the burned ground'}." if fate else f"The {y} plan marks it “{label}”." if label else f"The {y} plan shows a {use}." if use else None
            if said: entries.append(dict(year=int(y), kind="plan", text=said, src=f"plan-{y}", page=PLANS[y][1], basis="printed", **({"quote": label} if label else {})))
        drop = {letters(q) for q in k.get("drop", [])}
        fix = {letters(x["quote"]): {a: b for a, b in x.items() if a != "quote"} for x in k.get("fix", [])}
        for run in runs([(int(y), withhold(pid, int(y), plain({**owner(e), **fix.get(letters(e["quote"]), {})}), house, taken)) for y, es in sorted(c.get("years", {}).items()) for e in es if letters(e["quote"]) not in drop]):
            e = person_entry(run); entries.append(e)
            if "signs" in k: pass
            elif not e.get("made"):
                if board := sign(e): signs[pid].append([e["year"], e.get("to", e["year"]), *board])
            elif not any(q.get("hired") for _, q in run) and (trade := next((b[1] for s in e["seen"] if len(s) > 4 and (b := sign({**e, "seen": [s]})) and b[1]), None)): signs[pid].append([e["year"], e.get("to", e["year"]), "", trade])  # an empty name: the board has the trade alone
            if re.search(r"[a-z]", e["who"]): names.append([e["who"], e.get("work", ""), e["year"], e.get("to", e["year"]), pid, *([1] if e.get("made") else [])])
        if k.get("signs"): signs[pid] = [[*s, ""][:4] for s in k["signs"]]
        signs[pid] += [[*s, ""][:4] for s in k.get("signs_more", [])]
        if k.get("summary"): landmark(pid, k.get("title"))
        for e in k.get("entries", []):
            if e.get("last"): e = withhold(pid, e["year"], e, house, taken); e = {a: b for a, b in {**e, "text": ", ".join(filter(None, [e["who"], e.get("work")])) + "."}.items() if b and a not in ("last", "checked")}
            elif e["year"] >= OPEN and e.get("who") and e["kind"] in ("directory", "telephone") and not TRADING.search(e["who"]): raise SystemExit(f"{pid}: an entry of {e['year']} names {e['who']}. Move it to data/histories/withheld/ and give the surname as `last`.")
            entries.append(e)
            if e.get("who"): names.append([e["who"], e.get("work", ""), e["year"], e.get("to", e["year"]), pid, *([1] if e.get("made") else [])])
        shown(pid, entries)
        order = {"news": 0, "photo": 0, "book": 0, "court": 0, "vital": 0, "census": 1, "directory": 1, "telephone": 2, "plan": 3}; rank = {"householder": 0, None: 1, "living here": 2, "boarder": 3}
        entries.sort(key=lambda e: (e["year"], order.get(e["kind"], 1), rank.get(e.get("tenure"), 1), e.get("who") or ""))
        have = sorted(address); ranges = [[PLANS[y][2][0] if i else 1850, PLANS[y][2][1] if i < len(have) - 1 else 2027, address[y]] for i, y in enumerate(have)]
        for a, b in zip(ranges, ranges[1:]): a[1] = b[0] - 1 if b[0] > a[0] else a[1]
        joined = []
        for r in ranges:
            if joined and joined[-1][2] == r[2]: joined[-1][1] = r[1]
            else: joined.append(r)
        blocks[block][pid] = {k_: v for k_, v in dict(id=pid, name=k.get("title"), title=joined[-1][2] if joined else "", addresses=joined, summary=k.get("summary"), summarySrc=[{"id": s["id"]} if re.match(r"dir-(19[6-9]|20)", s["id"]) else s for s in k.get("summary_src", [])], entries=entries).items() if v} | called(k)  # no page of a list whose names are left out
    for b in world:  # landmarks on the neighbouring sheets
        pid, block = b["place"], b["block"]; k = checked.get(pid)
        if not b.get("around") or b.get("standin") or not k or pid in blocks[block]: continue
        blocks[block][pid] = {k_: v for k_, v in dict(id=pid, name=k.get("title"), title=b.get("address") or "", summary=k.get("summary"), summarySrc=k.get("summary_src"), entries=k.get("entries")).items() if v} | called(k)
        signs[pid] = [[*s, ""][:4] for s in k.get("signs", []) + k.get("signs_more", [])]; landmark(pid, k.get("title")); names.extend([e["who"], e.get("work", ""), e["year"], e.get("to", e["year"]), pid] for e in k.get("entries", []) if e.get("who"))
    for b in world:  # what went up after the last plan
        if b["block"] != "now" or b["place"] in blocks["now"]: continue
        k = late["places"].get(b["place"]) or late["places"].get(re.sub(r"-\d+$", "", b["place"])) or {}; entries = [*k.get("entries", [])]; shown(b["place"], entries); signs[b["place"]] += k.get("signs", []); landmark(b["place"], k.get("name")); a = k.get("address") or b.get("address")
        if k or a: blocks["now"][b["place"]] = {k_: v for k_, v in dict(id=b["place"], name=k.get("name"), title=a or "", addresses=[[b["from"], b["to"] - 1, a]] if a else [], summary=k.get("summary"), summarySrc=k.get("summary_src"), entries=entries).items() if v} | called(k)
    used = {e.get("src") for v in blocks.values() for p in v.values() for e in p.get("entries", [])} | {s[1] for v in blocks.values() for p in v.values() for e in p.get("entries", []) for s in e.get("seen", [])}
    used |= {c["id"] for v in blocks.values() for p in v.values() for c in p.get("summarySrc", []) if isinstance(c, dict)}
    for u in used: src.get(u)  # so that the list holds every issue that is cited
    (WEB / "history").mkdir(parents=True, exist_ok=True)
    for f in (WEB / "history").glob("*.json"):
        if f.stem not in blocks: f.unlink()
    for b, v in blocks.items(): (WEB / "history" / f"{b}.json").write_text(json.dumps(v, ensure_ascii=False, separators=(",", ":")))
    names.sort(key=lambda n: (letters(n[0].split()[-1] if n[0].split() else ""), n[0], n[2])); (WEB / "signs.json").write_text(json.dumps(signs, ensure_ascii=False, separators=(",", ":"))); (WEB / "names.json").write_text(json.dumps({"rows": names, "places": {p["id"]: p["addresses"] for v in blocks.values() for p in v.values() if any(re.match(r"\d", a[2]) for a in p.get("addresses", []))}}, ensure_ascii=False, separators=(",", ":"))); (WEB / "sources.json").write_text(json.dumps(dict(sorted(src.items())), ensure_ascii=False, separators=(",", ":")))
    timeline(blocks)
    print(f"{sum(len(v) for v in blocks.values())} places, {len(names)} people or firms, {sum(len(p.get('entries', [])) for v in blocks.values() for p in v.values())} entries; sources cited but not listed: {sorted(u for u in used if u not in src) or 'none'}")
