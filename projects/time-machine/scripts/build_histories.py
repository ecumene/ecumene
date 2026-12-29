#!/usr/bin/env python3
"""Tie people in the directories and telephone books to the houses on the plans, by street, number and year.

  build_histories.py candidates   write data/histories/candidates/<block>.json: every record whose printed address is a numbered building on a plan
  build_histories.py publish      merge the candidates with the checked histories in data/histories/<block>.json and write web/public/data/history/,
                                  names.json and sources.json
Most streets were renumbered between 1924 and 1928. So each directory is read against the numbers printed on the plan of its own period. See NUMBERS."""
import json, math, pathlib, re, sqlite3, sys
from collections import defaultdict
ROOT = pathlib.Path(__file__).resolve().parent.parent; PLAN = ROOT / "data/plan"; OUT = ROOT / "data/histories"; WEB = ROOT / "web/public/data"
sys.path.insert(0, str(ROOT / "scripts"))

STREET = {"newgower": ("New Gower Street", r"^n(ew|\.)? gow"), "gower": ("Gower Street", r"^gower"), "duckworth": ("Duckworth Street", r"^duckw"), "water": ("Water Street", r"^water( (see|c))?$"), "george": ("George Street", r"^george?s?$"),
          "adelaide": ("Adelaide Street", r"^adela"), "queen": ("Queen Street", r"^queens?$"), "queensroad": ("Queen’s Road", r"^queens? r"), "holdsworth": ("Holdsworth Street", r"^holds"), "bartershill": ("Barter’s Hill", r"^barters?( h|$)"),
          "cartershill": ("Carter’s Hill", r"^carters?( h|$)"), "cuddihy": ("Cuddihy’s Lane", r"^cudd?[iyh]"), "finn": ("Finn’s Lane", r"^finn?(is|s|ie)?( lane)?$"), "simms": ("Simms Street", r"^sim(m|in|u)"), "lion": ("Lion Square", r"^l[iy]ons? ?(sq|lane|$)|^lyons?"),
          "notredame": ("Notre Dame Street", r"^notre"), "dammerill": ("Dammerill’s Lane", r"^dam+er"), "lime": ("Lime Street", r"^lime( (large|p|black))?$|^williams( lane)?$"), "moore": ("Moore Street", r"^moore"), "james": ("James Street", r"^james$"),
          "wickford": ("Wickford Street", r"^wickf"), "livingstone": ("Livingstone Street", r"^livingst"), "codnerslane": ("Codner’s Lane", r"^codn"), "mahonslane": ("Mahon’s Lane", r"^mahon"), "beckscovehill": ("Beck’s Cove Hill", r"^becks (cove )?hill"), "beckscove": ("Beck’s Cove", r"^becks cove$"),
          "codnerscove": ("Codner’s Cove", r"(?!)")}  # on the plans only: the directories mean the lane
SLUG = {re.sub(r"[^a-z]", "", v[0].lower().replace("street", "")): k for k, v in STREET.items()}
# Directory years read against each plan's numbers. The change points were tested by asking at which plan's numbers the same families stay in the same
# houses from one directory to the next: New Gower, Adelaide, Queen, Duckworth and Barter's Hill moved from the 1914 to the 1925 numbers between the
# directories of 1924 and 1928. Nothing is known about numbers before 1880, except that they do not change between 1864 and 1871.
NUMBERS = [(1860, 1888, "1880"), (1889, 1892, "1889"), (1893, 1907, "1893"), (1908, 1926, "1914"), (1927, 1938, "1925"), (1939, 1966, "1946"), (1967, 2027, "1968")]
# Streets where that test gives another plan: Cuddihy's Lane had its 1914 numbers by 1904; James Street and Carter's Hill had their 1946 numbers by 1928, Finn's by 1932.
EXCEPT = [("cuddihy", 1904, 1907, "1914"), ("james", 1927, 1938, "1946"), ("cartershill", 1927, 1938, "1946"), ("finn", 1932, 1938, "1946")]
# Where to look when a number is not on that plan. A house is only taken from another plan when the right plan gives it no number of its own on that street.
NEXT = {"1880": ["1889", "1893", "1914"], "1889": ["1880", "1893", "1914"], "1893": ["1914", "1889"], "1914": ["1893", "1925-old"], "1925": ["1946"], "1946": ["1925", "1968"], "1968": ["1946"]}
SHORT = {"lab": "labourer", "laborer": "labourer", "emp": "employee of", "clk": "clerk", "carp": "carpenter", "wid": "widow", "fishermn": "fisherman", "seamn": "seaman", "shoemkr": "shoemaker", "boilermkr": "boilermaker", "txmn": "taxi driver", "trkmn": "truckman", "tmstr": "teamster", "msngr": "messenger", "bkpr": "bookkeeper",
         "confy": "confectionery", "gro": "grocer", "opr": "operator", "steno": "stenographer", "mach": "machinist", "elec": "electrician", "engnr": "engineer", "eng": "engineer", "slsman": "salesman", "slsmn": "salesman", "saleslady": "saleswoman", "mgr": "manager", "mfr": "manufacturer", "tlr": "tailor", "bldr": "builder", "bkr": "baker", "mstr": "master", "capt": "captain", "tchr": "teacher", "rly": "Railway", "ry": "Railway", "imp": "Imperial", "nfld": "Newfoundland", "govt": "Government", "whsemn": "warehouseman", "wholesal": "wholesale", "asst": "assistant", "janitr": "janitor", "prop": "proprietor", "props": "proprietors", "ins": "insurance", "agt": "agent", "agts": "agents", "dept": "department", "elect": "electric", "bros": "Bros", "dom": "domestic", "blksmith": "blacksmith", "plmbr": "plumber", "conf": "confectioner", "confr": "confectioner", "tinsmth": "tinsmith", "dressmakr": "dressmaker", "millnr": "milliner", "butchr": "butcher", "vict": "victualler", "vctlr": "victualler", "stmn": "stableman", "exp": "express", "expmn": "expressman", "nav": "navigator", "brklyr": "bricklayer", "longshoremn": "longshoreman", "stevdr": "stevedore", "cond": "conductor", "motormn": "motorman", "ptr": "painter", "chauf": "chauffeur", "drvr": "driver", "watchmn": "watchman", "fact": "factory", "fac": "factory", "tob": "tobacco", "brbr": "barber", "whol": "wholesale", "hdware": "hardware", "dlr": "dealer", "dlrs": "dealers", "dlr's": "dealer's", "warerms": "warerooms", "trav": "travelling", "oper": "operator", "culer": "culler", "stmr": "steamer", "firemn": "fireman", "policemn": "policeman", "const": "constable", "storekpr": "storekeeper", "hsekpr": "housekeeper", "housekpr": "housekeeper", "dressmkr": "dressmaker", "cabtmkr": "cabinetmaker", "stenog": "stenographer", "checkr": "checker", "tallymn": "tallyman", "pntr": "painter", "coopr": "cooper", "sailmkr": "sailmaker", "wtchmkr": "watchmaker", "waitrs": "waitress", "bartndr": "bartender", "pensnr": "pensioner", "restr": "restaurant", "lndry": "laundry", "phys": "physician", "plmb": "plumber", "stvdr": "stevedore", "retd": "retired", "atndt": "attendant", "sta": "station", "serv": "service", "repr": "repairs", "sup": "supplies", "whse": "warehouse", "hdw": "hardware", "jan": "janitor", "cln": "cleaner", "adj": "adjuster", "publ": "publishers", "acct": "accountants", "accts": "accountants", "hse": "house", "gds": "goods", "coml": "commercial", "furn": "furniture", "wkr": "worker", "mtr": "motor", "equip": "equipment", "dir": "director", "constn": "Construction", "bldg": "building", "mdse": "merchandise", "genl": "general", "prntr": "printer", "wkrs": "workers", "lmbr": "lumber", "sht": "sheet", "mtl": "metal", "com": "commission", "hsehldr": "householder", "groc": "grocer", "bkkpr": "bookkeeper", "secty": "secretary", "mech": "mechanic", "stenogr": "stenographer", "tlrs": "tailors", "phy": "physician", "fshrmn": "fisherman", "mesngr": "messenger", "propr": "proprietor", "mfg": "manufacturing", "engr": "engineer", "btchr": "butcher", "buicher": "butcher", "supt": "superintendent", "steongrapher": "stenographer", "insp": "inspector", "wheewright": "wheelwright", "drpr": "draper", "talres": "tailoress", "slsldy": "saleslady", "confectr": "confectioner", "confectionry": "confectionery", "tnsmiths": "tinsmiths", "pres": "president", "grocy": "grocery", "auctr": "auctioneer", "stevadore": "stevedore", "pkr": "packer", "prntrs": "printers", "jewlrs": "jewellers", "chf": "chief", "imprts": "importers", "exprts": "exporters", "mfrgs": "manufacturers"}
FORE = {"wm": "William", "jas": "James", "jno": "John", "geo": "George", "chas": "Charles", "thos": "Thomas", "robt": "Robert", "jos": "Joseph", "saml": "Samuel", "danl": "Daniel", "patk": "Patrick", "michl": "Michael", "edwd": "Edward", "alex": "Alexander", "richd": "Richard", "benj": "Benjamin", "margt": "Margaret", "eliz": "Elizabeth", "matt": "Matthew", "fredk": "Frederick", "andw": "Andrew", "nichs": "Nicholas", "wal": "Walter", "hy": "Henry", "archd": "Archibald", "bart": "Bartholomew", "cath": "Catherine", "ml": "Michael", "maur": "Maurice", "thom": "Thomas", "abm": "Abraham", "stephn": "Stephen", "kath": "Katherine", "lawr": "Lawrence", "rd": "Richard", "ed": "Edward", "edw": "Edward", "fred": "Fred", "frk": "Frank", "steph": "Stephen", "timy": "Timothy", "timo": "Timothy", "philp": "Philip", "bernd": "Bernard", "franc": "Francis", "nich": "Nicholas", "arch": "Archibald", "gregy": "Gregory", "lew": "Lewis", "leond": "Leonard", "jerh": "Jeremiah", "corn": "Cornelius", "denis": "Denis", "valen": "Valentine", "augs": "Augustus", "hugh": "Hugh"}
TENURE = {"h": "householder", "bds": "boarder", "b": "boarder", "boards": "boarder", "res": "living here", "r": "living here", "house": "householder"}


def slug(s):
    s = re.sub(r"[^a-z ]", "", (s or "").lower()).strip()
    return next((k for k, (_, p) in STREET.items() if re.search(p, s)), None)


def nums(s):
    """House numbers in a plan or directory field: '12;10' -> 12 and 10; '29-31' -> 29, 30?, 31 -> 29 and 31."""
    return [n.upper().replace(" ", "").replace("½", "1/2") for n in re.findall(r"\d+(?: ?1/2|½)?[A-Za-z]?(?![a-z])", str(s or ""))]


def places():
    """{plan year: {(street, number): {place ids}}}, and what each place was called on each plan."""
    from plan_tool import read
    table, names = defaultdict(lambda: defaultdict(set)), defaultdict(dict)
    for f in sorted(PLAN.glob("[12]*/*.txt")):
        y = f.parent.name
        for r in read(y, f.stem):
            if r["kind"] != "building": continue
            st = SLUG.get(re.sub(r"[^a-z]", "", re.sub(r"\b(street|st)\b\.?", "", r["street"].lower().split("/")[0].split(";")[0]))) or slug(r["street"].split(";")[0]); now = [n for v in r["number"].split(";") for n in nums(v.split("/")[0])]
            for n in now:
                table[y][st, n].add(r["place_id"])
                if r["part"] == "main": names[r["place_id"]].setdefault(y, []).append((st, n))
            if r["part"] == "main": names[r["place_id"]].setdefault("block", r["block"]); names[r["place_id"]].setdefault("use", {})[y] = (r["use"], r["label"], r["walls"], r["storeys"])
            for v in r["number"].split(";"):  # struck-out numbers: the ones in use before
                for n in nums("/".join(v.split("/")[1:])): table[y + "-old"][st, n].add(r["place_id"])
    return table, names


def title(s): return re.sub(r"\b(Mc|Mac(?=[A-Z]))([a-z])", lambda m: m[1] + m[2].upper(), re.sub(r"[A-Za-z]+(?:'[A-Za-z]+)?", lambda m: m[0][:1].upper() + m[0][1:].lower(), s)) if s.isupper() else s


FIRM = re.compile(r"&|\d|\b(Bros|Co|Co\.|Ltd|Limited|Sons?|Company|Mission|Hotel|House|Factory|Church|School|Hall|Restaurant|Cafe|Laundry|Club|Stores?|Shop|Office|Society|Union|Bank|Theatre|Garage|Bakery|Foundry|Stables?|Warehouse|Market|Station|Depot|Dept|Army|Works|Studio|Parlou?rs?|Pharmacy|Grocery|Agency|Association|Assn|Room|Rooms|Hospital|Building|Bldg|Wharf|Premises)\b")
CAPS = lambda w: w if not (w.isupper() and len(w.strip(".")) > 2) else w[:1] + w[1:].lower()


def trade_words(t):
    """A trade in full words, with the employer after a comma: 'lab Bowring Bros' -> 'labourer, Bowring Bros'."""
    t = re.sub(r"\s+", " ", re.sub(r"[()\"]", " ", t or "")).strip(" ,.;"); t = re.sub(r",? ?\b(h|r|bds|res)\b( r)?$", "", t).strip(" ,")
    if not t: return ""
    t = re.sub(r"^(of )?O ?A ?S\b\.?", "on active service", t)   # "Lieut (O A S)", "1st Newfoundland Regt (O A S)" in 1915 and 1919
    if m := re.match(r"wid(?:ow)?\b\.?,?(?: of)? ?(.*)", t): return ("widow of " + given_names(m[1])).strip() if m[1] else "widow"
    wire = re.search(r"\btel (opr|oper|operator)\b", t)
    if wire: t = t.replace(wire[0], ("telegraph" if re.search(r"Teleg|G ?P ?O|Cable|A ?A|Anglo", t) else "telephone" if re.search(r"Teleph|Avalon", t) else "telephone or telegraph") + " operator")
    out = []
    for w in t.split(" "):
        k = w.strip(".,").lower(); full = SHORT.get(k)
        out.append(full + ("," if w.endswith(",") else "") if full and not (w[:1].isupper() and k in ("imp",) and len(out) == 0) else w)
    t = " ".join(out); t = re.sub(r"employee of (Government|Newfoundland (?:Government|Railway)|General|Postal)", r"employee of the \1", t)
    if not t.startswith("employee of"): t = re.sub(r"^((?:[a-z][a-z'’/-]*\.?)(?: (?:and|&|of|[a-z][a-z'’/-]*))*) (?=[A-Z(])", r"\1, ", t)
    t = re.sub(r"\bN (?:G Ry|F Railway|G Railway|G Rly)\b", "Newfoundland Government Railway", t); t = re.sub(r"\bR N F Co\b", "Reid Newfoundland Co", t); t = re.sub(r"\bG ?P ?O\b", "General Post Office", t); t = re.sub(r",\s*,", ",", t)
    return t if t[:2].isupper() or re.match(r"[A-Z][a-z]", t) and not re.match(r"(Sailor|Seaman|Laborer|Clerk|Tailor)", t) else t[:1].lower() + t[1:]


def given_names(s):
    return " ".join(FORE.get(w.strip(".,").lower(), CAPS(w.strip(",")) if len(w.strip(".,")) > 1 else w.strip(".,").upper() + ".") for w in s.split() if w.strip(".,"))


KIND = r"(?:street|st|road|rd|hill|lane|sq|square|avenue|ave?|terrace|ter|cove|e|w|east|west|Street|St|Road|Rd|Hill|Lane|Sq|Square|Avenue|Ave|Cove|East|West)"
PLACE = rf"(\d+[\w½¼/-]*) ((?:New |N\.? )?[A-Z][\w'’]+(?: [A-Z][\w'’]+(?= {KIND}\b))?(?:,? {KIND}\b\.?)*)"
BARE = r"(?:Water|Duckworth|(?:New |N )?Gower|George|Adelaide|Queen|Prescott|Bond|Victoria|Cochrane|Springdale|Hamilton|Cathedral|Casey|Military|LeMarchant|Hayward|(?:Carter|Barter|Long|McBride|Church|Court House|Market House)'?s? ?[Hh]ill|(?:Job|Beck|Clift|Baird|Bowring)'?s Cove)" + rf"(?:,? {KIND}\b\.?)*"   # an address without a number
NAME = r"(?:[A-Z][A-Za-z'’]{2,}|O'[A-Z][a-z]+|[A-Z][A-Z]+),? (?:&|[A-Z(])|(?:[A-Z]\. ?){1,3}[A-Z][a-z]+,"
NEXT_LINE = re.compile(rf"(?:, ?|\s){PLACE}\.?(?=\s+(?:{NAME}))|, {BARE}\.?(?=\s+(?:{NAME}))")
def lines_of(raw):
    """In the lists by trade the machine often ran several lines into one: "Bell & Company Ellis W J, 21 Adelaide Hopkins Richard, 47 New Gower". Each address
    that is followed by another name ends a line. Returns (line, text before the address, number, street) for each, or nothing when it is a single entry."""
    cuts = [m.end() for m in NEXT_LINE.finditer(raw) if not re.match(r"\s+(?:Rear|House|Office|Telephone|Phone|Tel|See|Opp|Cor|Works|Factory|Residence|Branch|Newfoundland|Nfld|Street|Road|Hill|Lane|Square|Avenue|Cove|East|West)\b", raw[m.end():])]
    if not cuts: return []
    out = []
    for x in (raw[a:b].strip(" ,.") for a, b in zip([0] + cuts, cuts + [len(raw)])):
        if not (m := list(re.finditer(r"(?:, ?|\s)(?:h |bds |res )?" + PLACE, x))): continue
        before = x[:m[-1].start()].strip(" ,")
        if two := re.match(r".*?\w.* (?:[A-Z]|Company|Co|Ltd|Market|Supplies|Store|Stores|Cafe|Belvedere) ([A-Z][a-z'’]+ (?:[A-Z][a-z]*\.? ?){1,2})$", before): x = x[two.start(1):]; before = two[1]   # "Howlett W M Martin James T"
        out.append((x, before, m[-1][1], m[-1][2]))
    return out


def person(surname, rest, details, occ, raw):
    """(surname, given names, name in reading order, trade in full words). Surname is None for a firm."""
    raw = raw or f"{surname} {rest}"; last = re.match(r"\s*([A-Za-z'’.\- ]*?[A-Za-z'’]{2,})(?=[ ,.]|$)", raw); last = title(last[1].strip()) if last else title(surname); last = title(surname) if last.lower().replace(" ", "") != surname.lower().replace(" ", "") else last
    head = (details or raw)[len(surname):].strip(" ,"); occ = (occ or "").strip(" ,."); fore = head
    if occ and occ in head: fore = head[:head.index(occ)]
    if not occ and (m := re.match(r"((?:[A-Z][\w'’.]*\.? ){1,3}?)((?:emp|prop|propr|mgr|clk|clerk|lab|wtr|waiter|cook|driver)\b .+)$", head)): occ = m[2]; fore = m[1]   # "Lee Yee, emp Yee Lee Laundry" is a person, not a firm
    if not occ and (m := re.search(r",? ?\(?(wid(?:ow)?\b[^)]*?)\)?(?:, | h | bds |$)", head)): occ = m[1]; fore = head[:m.start()]
    if not occ and (m := re.search(r"(?:^|,? )(of [A-Z].*?)(?:, h\b|, bds\b| h | bds |$)", fore)): occ = m[1]; fore = fore[:m.start()]
    if not occ and (m := re.search(r"(?:^| )(?!jr\b|sr\b|wid\b)([a-z]{3,}.*)$", fore.split(",")[0])) and not FIRM.search(fore): occ = m[1]; fore = fore[:m.start()]
    fore = fore.split(",")[0].strip(" ,."); firm = re.search(r"\(([^)]*)\)", head); fore = re.sub(r"\(.*", "", fore).strip()
    if FIRM.search(f"{last} {fore}"): return None, None, re.sub(r"\s+", " ", f"{last} {' '.join(CAPS(w) for w in fore.split())}").strip(" ,."), trade_words(occ)
    words = [w for w in fore.split() if w]; honor = [w for w in words if w.strip(".").lower() in ("mrs", "miss", "mr", "dr", "rev", "capt", "captain", "sir", "hon", "sgt", "sergt", "const", "lieut", "wid")]; tail = [w.strip(".").lower() for w in words if w.strip(".").lower() in ("jr", "sr", "jun", "sen")]; words = [w for w in words if w not in honor and w.strip(".").lower() not in ("jr", "sr", "jun", "sen")]
    if len(words) > 4: return None, None, f"{last} {fore}".strip(), trade_words(occ)
    given = given_names(" ".join(words)); widow = "Wid" in [h.strip(".").capitalize() for h in honor] or "wid" in honor
    title_ = " ".join(h.strip(".").capitalize() + ("" if h.lower().strip(".") in ("miss", "captain") else ".") for h in honor if h.lower().strip(".") != "wid"); name = " ".join(filter(None, [title_, given, last] + tail)); work = trade_words(occ)
    if firm and not work and not re.match(r"wid", firm[1]): work = f"of {firm[1]}" if firm[1][:1].isupper() else trade_words(firm[1])
    if widow and not work: work = "widow"
    return last, given, name, work


TRADING = re.compile(FIRM.pattern[:-3] + r"|Tavern|Motors?|Electrical|Electric|Services?|TV|Salon|Snack|Lunch|Bar|Cleaners?|Cleaning|Furnace|Furn(?:iture)?|Taxi|Radio|Delicatessen|Hdw|Hardware|Drugs?|Sales|Supply|Supplies|Equipment|Machinery|Insurance|Finance|Agencies|Estate|Appliances?|Mart|Meats?|Barber|Beauty|Tailoring|Printing|Press|Trade|Centre|Center|Exchange|Fish|Assocs?|Assn|Corp|Inc|Tractor|Paint|Clothing|Fashions?|Dress|Shoes?|Jewell?ers|Studios?|Lines|Lodge|Inn|Billiards?|Bowling|Dept|Mfg|Products|Freight|Transport|Express|Wholesale|Distributors?|Headquarters|Hdqrs|Mission|Playground|Parking|Lot|Agency|Tel|Britannic\w+|Decorators|Advertising|Planning|Pub|Assoc|Top Tip)\b", re.I)
LONG = [(r"\bServ\b", "Service"), (r"\bTelev\b", "Television"), (r"\bM[ki]t\b|\bInkt\b|\bAlkt\b", "Market"), (r"\bHdw\b", "Hardware"), (r"\bFurn\b", "Furniture"), (r"\bTa[l,.y]ern\b", "Tavern"), (r"\bGrocerv\b", "Grocery"), (r"\bNfld\b", "Newfoundland"), (r"\bMfg\b", "Manufacturing"), (r"\bAssocs\b", "Associates"), (r"\bA[Il]rs\b", "Mrs"), (r"\bA[Il]otors\b", "Motors"), (r"\bLId\b|\bLtcl\b", "Ltd"), (r"\bWrn\b", "Wm"), (r"(\w) ?['’] s\b", r"\1's"), (r"\bAIrs\b|\bAirs\b", "Mrs"), (r"\bGrocer[vy]\b", "Grocery"), (r"\bDownev's\b", "Downey's"), (r"\bHai·ber\b", "Barber"), (r"\bAlac(?=[A-Z])", "Mac"), (r"\bMeC", "McC"), (r"\bMeG", "McG"), (r"\bTe[il]\b", "Tel"), (r"\bLtIi\b", "Ltd"), (r"\bComl\b", "Commercial"), (r"\bSup\b", "Supplies"), (r"\bEquip\b", "Equipment"), (r"\bRestr\b", "Restaurant"), (r"\bGenl\b", "General"), (r"\bWhol\b", "Wholesale")]
def listed(name):
    """A line of the 1960s street lists: who first, in capitals, then the trade in small letters. 'Gosse's Tavern beer' is a business in reading order; 'Doe John clk' is a person."""
    for a, b in LONG: name = re.sub(a, b, name)
    m = re.match(r"((?:[^a-z\s]\S*|of|the|and|de)(?:\s+(?:[^a-z\s]\S*|of|the|and|de))*)(?:\s+(.*))?$", name.strip(" .,")); who, job = (m[1].strip(" .,"), m[2] or "") if m else (name, "")
    if re.match(r"[A-Z][A-Za-z]+['’]s\b", who) or TRADING.search(who): return None, None, who, trade_words(job)
    first = re.match(r"([A-Za-z'’\-]{2,})", name); return person(first[1], name[len(first[1]):], "", "", name)


LABEL = re.compile(r"^(?:see|at|bank|bds|bldg|box|p\.? ?o\.? ?box|phone|dial|tel|telephone|office|ch|co|ltd|sons|lime|taxi|address|furs|oke|john|household utensils|oil stores|day or night|boot and shoe mfgrs|laundry)\b[\s\d.,&-]*$|^(?:bldg|dial|phone|box|day or night)\b", re.I)
def neat(who):
    """A name without the house number, leader dots or next line that the scan ran into it. None when no name is left."""
    w = re.sub(r"^[^A-Za-z]+", "", who); w = re.sub(r"\s*(?:\.{3,}|…|\. \.|_|>|=|\|).*$", "", w); m = re.match(r"^(.*?[A-Za-z.)’'])[\s,]*(?:r\.?\s*)?\d.*$", w); w = (m[1] if m else w).strip(" ,-—–'"); w = re.sub(r",? r\.?$", "", w).strip(" ,"); w = w if re.search(r"(?:\b[A-Z]|Ltd|Co|Bros|Mrs|Bldg|jr|sr)\.$", w) else w.rstrip(".")
    return None if len(w) < 4 or LABEL.match(w) or not re.match(r"[A-Z]", w) or not re.search(r"[a-z]{2}|[A-Z]{3}|&", w) else w


PHONE_NOISE = re.compile(r"^[^A-Za-z]*(?:\d{1,4}[A-Z]?\s*[—–-]+)?\s*")
def phone(who):
    """Name from a telephone-book line: 'Stick, J. R. & Co., Ltd' or '1570J—Lacey, Michael, Res'."""
    who = who.split("|")[-1]; who = PHONE_NOISE.sub("", who); who = re.sub(r"[,.]?\s*\b(?:Res(?:idence)?|r|h|Office|Ofc)\b\.?\s*,?\s*$", "", who).strip(" .,;:"); who = neat(re.sub(r"\s+", " ", who)) or ""
    if not re.match(r"[A-Z][a-z'’]|[A-Z]\.|(Mc|Mac|O'|O’)[A-Z]", who) or len(who) < 4: return None
    if FIRM.search(who): return None, None, who, ""
    m = re.match(r"([A-Za-z'’\- ]{2,}?), ?(.+)$", who) or re.match(r"((?:Mc|Mac|O['’])?[A-Z][a-z'’-]+) ((?:(?:Mrs|Miss|Dr|Capt|Rev)\.? ?)?(?:[A-Z]\.? ?){1,3}|(?:Mrs|Miss|Dr|Capt|Rev)\.? [A-Z][a-z]+(?: [A-Z])?)$", who)
    if not m: return None, None, who, ""
    bits = [b.strip() for b in m[2].split(",") if b.strip()]; work = " ".join(b for b in bits[1:] if len(b) > 3); a, g, n, _ = person(m[1], bits[0] if bits else "", "", "", f"{m[1]} {bits[0] if bits else ''}"); return a, g, n, trade_words(work)


def candidates():
    table, names = places(); db = sqlite3.connect(ROOT / "data/index/directories.sqlite"); out = defaultdict(lambda: defaultdict(list)); seen = {}; stats = defaultdict(lambda: [0, 0])
    have = {y for y in table if table[y]}; own = defaultdict(set)
    for y in table:
        for (st, _), ids in table[y].items():
            for i in ids: own[y, st].add(i)
    def find(st, n, y):
        p = next((q for s, a, b, q in EXCEPT if s == st and a <= y <= b), None) or next((q for a, b, q in NUMBERS if a <= y <= b), None)
        for q in [p] + NEXT.get(p, []) if p else []:
            hit = {i for i in table[q].get((st, n), ()) if q == p or i not in own[p, st]} if q in have else ()
            if hit: return sorted(hit, key=lambda i: (st not in i, i)), q
        return [], None
    def add(place, y, e):
        e["who"] = neat(e["who"])
        if not e["who"]: return
        k = (place, y, e["key"]); old = seen.get(k)
        if old: old["also"] = sorted(set(old.get("also", [])) | {e["page"]} - {old["page"]}); return
        seen[k] = e; out[place][y].append(e)
    def rows():
        for r in db.execute("select volume,year,pdf_page,surname,rest,details,occupation,tenure,number,street,raw from people where number is not null and number!='' and street!=''"):
            split = lines_of(r[10]) if len(r[10]) > 30 else []
            if not split: yield r; continue
            for line, before, num, street in split:
                first, _, rest = before.partition(" "); yield (*r[:3], first.strip(",").upper(), line[len(first):].strip(), before, None, None, num, re.sub(r"[^a-z0-9 ]", "", re.sub(r" (?:street|st)\b\.?", "", street.lower())), line)
    for vol, y, page, sur, rest, det, occ, ten, num, street, raw in rows():
        st = slug(street)
        if not st or re.search(r"James, (Georgetown|Monkstown)", raw): continue  # there was a second James Street in Georgetown
        stats[y][0] += 1; hits = []
        for n in nums(num)[:1]: hits, src = find(st, n, y)
        if not hits: continue
        stats[y][1] += 1; last, given, who, work = person(sur, rest, det, occ, raw); key = re.sub(r"[^a-z]", "", f"{last}{(given or '')[:3]}{'' if last else who}".lower())
        for h in hits: add(h, y, dict(key=key, who=who, last=last, work=work or None, tenure=TENURE.get(ten), quote=re.sub(r"\s+", " ", raw).strip(), volume=vol, page=page, address=f"{nums(num)[0]} {STREET[st][0]}", plan=src, shared=len(hits) if len(hits) > 1 else None))
    for vol, y, page, street, num, name, raw in db.execute("select volume,year,pdf_page,street,number,name,raw from streets where name is not null"):
        st = slug(street)
        if not st or re.search(r"vacant|no ret|intersect|begins|ends| cont|under const|^constn| Box Tel|^PL ", name, re.I): continue
        for n in nums(num)[:1]:
            hits, src = find(st, n, y); last = re.match(r"([A-Za-z'’\-]{2,})", name)
            if not hits or not last: continue
            for h in hits:
                same = [e for e in out[h][y] if e["last"] and e["last"].lower()[:4] == last[1].lower()[:4]]
                if same: same[0]["street_list"] = page; continue
                last_, given, who, work = listed(name) if y >= 1960 else person(last[1], name[len(last[1]):], "", "", name.strip(" .,"))
                add(h, y, dict(key="s" + re.sub(r"[^a-z]", "", name.lower())[:9], who=who, last=last_, work=work or None, tenure=None, quote=raw, volume=vol, page=page, address=f"{n} {STREET[st][0]}", plan=src, shared=len(hits) if len(hits) > 1 else None, street_list=page))
    n = 0
    for vol, y, page, text in db.execute("select volume,year,pdf_page,text from pages where kind='telephone' or (kind='directory' and year between 1948 and 1959)"):
        for line in text.splitlines():
            for m in re.finditer(r"(\d+(?:½| 1/2)?[A-Za-z]?) ((?:New Gower|Barter|Carter|Adelaide|Simms|Lime|Cuddihy|Finn|Holdsworth|George|Water|Duckworth|Queen|James|Moore|Wickford|Notre Dame|Lion|Gower|Dam)[A-Za-z'’ ]{0,16}?)(?: St| Street| Rd| Road| Lane| Hill| Sq|[ ,.]|$)", line):
                st = slug(re.sub(r"[^a-z ]", "", m[2].lower()) + (" hill" if m[2][:5] in ("Barte", "Carte") else "")); hits, src = find(st, m[1].upper(), y) if st else ([], None); who = re.sub(r"[.\s·_—-]+$", "", line[:m.start()]).strip(" .,")
                if d := re.search(r"\d", who):  # two entries run together: this address goes with the second
                    tail = re.split(r"\d[\dA-Za-z]*[^A-Za-z]*", who)[-1].strip(" .,")
                    if re.match(r"(?:Mc|Mac|O['’])?[A-Z][a-z'’]+[ ,]", tail + " ") and len(tail) > 4: who = tail
                    elif re.match(r"\d+[\s,.]*$", who[d.start():]): who = who[:d.start()].strip(" .,")
                    else: continue
                if not hits or len(who) < 4 or len(who) > 90 or not (got := phone(who)): continue
                last, given, who, work = got
                for h in hits: add(h, y, dict(key="t" + re.sub(r"[^a-z]", "", who.lower())[:9], who=who, last=last, work=work or None, tenure=None, quote=line.strip(), volume=vol, page=page, address=f"{m[1]} {STREET[st][0]}", plan=src, telephone=True)); n += 1
    (OUT / "candidates").mkdir(parents=True, exist_ok=True); blocks = defaultdict(dict)
    for p, years in out.items():
        rec = names.get(p, {}); blocks[rec.get("block") or p.split("-")[0].upper()][p] = {"numbers": {y: [f"{n} {STREET[s][0] if s in STREET else s}" for s, n in v] for y, v in rec.items() if y.isdigit()}, "plan": rec.get("use", {}), "years": {str(y): [{k: v for k, v in e.items() if v not in (None, "", [])} for e in v] for y, v in sorted(years.items())}}
    for b, v in blocks.items(): (OUT / "candidates" / f"{b}.json").write_text(json.dumps(dict(sorted(v.items())), indent=1, ensure_ascii=False))
    print("directory records with a pilot street and number, and how many found a building:"); print("  " + ", ".join(f"{y}: {b}/{a}" for y, (a, b) in sorted(stats.items()))); print(f"{sum(len(v) for v in blocks.values())} places in {len(blocks)} blocks, {sum(len(e) for v in blocks.values() for p in v.values() for e in p['years'].values())} records, {n} from telephone books")


if __name__ == "__main__":
    if sys.argv[1:] == ["candidates"]: candidates()
    elif sys.argv[1:] == ["publish"]:
        from publish_histories import publish; publish()
    else: print(__doc__)
