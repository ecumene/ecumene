"""Townspeople in period dress as GLB files for three.js: walk, idle and talk clips, textures of 1024 px or less, under 3 MB each.

    python3 -I fetch_rocketbox.py WORK [name ...]                       once: avatars and clips (Microsoft Rocketbox, MIT licence) into WORK
    python people.py WORK OUT [name ...]                                build all outfits below, or only the named ones
    node shoot.mjs a.png "m=people/woman_1890.glb&d=2&a=idle&t=1"       look at one in headless Chrome (d: distance in metres, yaw: model@x@yaw)
    cd web; node tools/people-manifest.mjs                              tell the site about new or rebuilt figures

Python 3.11+ with numpy, scipy, numba and pillow; Blender is only needed to read the FBX files.

HOW TO MAKE A NEW PERSON
 0  Take an entry of data/reference/dress.json that has no figure yet (the manifest tool lists them) and open its photographs. Make what they show; say in the
    docstring of the outfit what is a guess, it goes into the file as its title.
 1  Pick a body whose face and hair suit the year. Its head and hands are kept, its clothes only serve as a form. A body used for the first time needs an entry in
    wardrobe.BASES: the UV boxes of its hands and shoes (they are mirrored), islands to leave out (ear rings, pony tail), and for bodies in loose clothes
    `form`: another avatar in close-fitting clothes to hang the new ones on (Male_Adult_14, Female_Adult_17, Male_Child_02).
      men     dark beard Delivery_Male_01; grey beard Male_Adult_05 (Gardener_Male_01 is the same man); goatee Male_Adult_17; clean-shaven Male_Adult_01 02 06 07 08 11
              16 (fair) 20; older 03, 13 and 14 (balding), Construction_Male_02; East Asian 09 10; Middle Eastern 15 17 21, Wood_Male_01
      women   hair up Female_Adult_02 (about fifty) 07 09 17; pony tail to be plugged 01 12; bobbed 05 14, short 13; long and loose 08 15; East Asian 03 11; head scarf 06 10
      children   only Male_Child_01 (white), Male_Child_02 (black), Female_Child_01 (fair, pony tail), Female_Child_02 (head scarf): vary them by hats, hair and complexion()
 2  Write a function here, marked @outfit(entry of dress.json). Put the garments on from the skin outwards; each one hangs on what is already worn.
      men, boys   stockings, boots, trousers, shirt (or yoke and collar for a band-necked one without a waistcoat), jersey, waistcoat, turned_collar, neckerchief,
                  jacket (open sack coat with lapels) or work_jacket (done up, small collar), hat('cap', 'boycap', 'bowler')
      women       boots, bodice, collar, Skirt.make, Skirt.apron, Skirt.bow, shawl, bun
    Lengths are given for a man of 1.81 m and scaled to the body. A new cut is a donor() garment that is cut(), refit() and worn, or a grid() laid on by hand.
 3  Choose the cloth: Cloth(colour, weave, pitch, fleck, tone, stripe, check, wear, dirt, crumple, seed). Colours are sRGB; wool of the time is dull: keep lightness
    between 15 and 35 per cent and saturation low. detail=photo('Male_Adult_03') adds the photographed wrinkles of the garment the cut was taken from; mend= leaves out
    its labels, zips and pockets. Change `seed` for every garment.
 4  Choose three clips and a scale. The scale sets the height; walking speed follows and is written to the file (animations.walk.speed). Over wide skirts use
    arms=8 and calm= so that the stride stays inside the skirt. The lids rest a fifth closed (Avatar.lids), or the stare looks waxen.
 5  Build (30 to 90 s; finished drapes are cached, so a new colour takes 20 to 50 s) and LOOK: front, side and back at 2 m, the face, nape and both wrists at 1 m, several
    moments of the walk, talk with the hands raised, everything at 8 m. Usual faults: cloth poking through the next layer (raise that layer's gap), two layers of one
    garment creeping into each other (layers(), or a scripted collar instead of the donor's), hands inside sleeves (cuff), a dark slit where a front does not close.
 6  parts() lists the avatars used: write them into web/public/models/LICENSES.json. The site has room for 27000 vertices and 31000 triangles a figure.
The mesh node carries extras.pieces: which vertices are which garment, so that a crowd can change their colours; keep the names of person.GARMENT.
Builds do not share state, so several can run side by side; one peaks at about 4 GB of memory and uses several cores, so start two to four at a time.
"""
import os, sys, time

OUTFITS = {}


def outfit(dress):
    """dress: the entry of data/reference/dress.json that this person wears."""
    def mark(f): OUTFITS[f.__name__] = f; f.dress = dress; return f
    return mark


def clip(n): return Clip(f'{w.NPZ}/clips/{n}.npz')


MUD, DUST = '#6e604c', '#75674f'                                                  # wet earth on boots and hems, dry dust higher up


@outfit('1898-labourer-cloth-cap')
def labourer_1890():
    """Labourer in a cloth cap, about 1890 to 1919: striped shirt, neckerchief, waistcoat, jacket, heavy trousers, boots. Guesses: the neckerchief and all hues; before about 1895 bowlers were far more common than caps."""
    A = Base('Delivery_Male_01'); d = Dresser(A, clip('m_idle_neutral_01')); sc = .94
    trousers(d, Cloth('#4b4338', weave='twill', pitch=.0045, fleck=.14, tone=.14, wear=.25, dirt=(MUD, .55, .45), crumple=.0009, seed=2, detail=photo('Male_Adult_14', .6, .8)))
    shirt(d, Cloth('#b7ad97', weave='plain', pitch=.002, stripe=[(.011, .0022, '#4c5a70', .75)], fleck=.08, crumple=.0007, seed=3))
    welt = lambda x, z, l, h, a: tailoring('welt', x, z, l, h, a)
    waistcoat(d, Cloth('#2d2a27', weave='twill', pitch=.004, fleck=.16, tone=.10, wear=.2, stripe=[(.018, .0011, '#6a6258', .30)], seed=4, marks=(tailoring('front', -.012, 1.15, w=.0, h=.5), welt(.095, 1.085, .085, .018, 8), welt(-.095, 1.085, .085, .018, -8), welt(.085, 1.235, .07, .016, 10))), Plain('#3a2c20', rough=.35))
    neckerchief(d, Cloth('#7a2a22', weave='plain', pitch=.002, spots=(.016, .0026, '#d9cfc0'), fleck=.10, tone=.16, crumple=.0008, seed=5))
    jacket(d, Cloth('#3d362d', weave='herringbone', pitch=.0045, fleck=.24, tone=.13, wear=.28, crumple=.0009, dirt=(DUST, .35, 1.0), seed=6, detail=photo('Male_Adult_03', .75, 1.0), marks=(welt(.105, 1.27, .09, .02, 12),)))
    hat(d, Cloth('#3a3834', weave='twill', pitch=.004, check=[(.028, .004, '#5d574c', .5)], fleck=.2, wear=.2, seed=7))
    clips = [('walk', *motion(A, clip('m_walk_neutral_02'), 30, walk=True, scale=sc)), ('idle', *motion(A, clip('m_idle_neutral_01'), 15, scale=sc)), ('talk', *motion(A, clip('m_gestic_talk_neutral_01'), 15, scale=sc))]
    return d, clips, dict(scale=sc, shoes=Source('Delivery_Male_01', tint=(1.25, 1.12, 1.0), dirt=(MUD, .6, .16)))


@outfit('1880-wharf-labourer-bowler')
def wharfman_1885():
    """Older wharf labourer of about 1880 to 1897: bowler, pale canvas work jacket, band-necked shirt, dark trousers, dusty boots (after photograph 2940). Guesses: all hues, the slanted pockets."""
    A = Base('Male_Adult_05').complexion(lips=.7, grime=.35); d = Dresser(A, clip('m_idle_neutral_03')); sc = .95
    boots(d, Source('Delivery_Male_01', tint=(1.3, 1.18, 1.05), dirt=(DUST, .75, .22)), donor_name='Delivery_Male_01', box=BASES['Delivery_Male_01']['shoes'], heel=None, high=.235)
    trousers(d, Cloth('#2f2d2c', weave='twill', pitch=.0045, fleck=.14, tone=.14, wear=.3, dirt=(DUST, .5, .6), crumple=.0009, seed=42, detail=photo('Male_Adult_14', .6, .8)), width=1.15)
    linen = Cloth('#cfcabf', weave='plain', pitch=.002, stripe=[(.012, .0016, '#6a7488', .55)], fleck=.06, crumple=.0007, seed=43); yoke(d, linen, name='shirt'); collar(d, linen, height=.024, below=.15)
    work_jacket(d, Cloth('#b5a98c', weave='plain', pitch=.0026, fleck=.10, tone=.10, wear=.12, dirt=('#5d5344', .55, 1.15), crumple=.0010, seed=44, detail=photo('Gardener_Male_01', 1.0, 1.1, mend=[(.340, .414, .412, .493), (.590, .652, .412, .493)])), Plain('#3b3026', rough=.45))
    hat(d, Cloth('#2a2524', weave='felt', pitch=.002, fleck=.10, tone=.10, wear=.12, dirt=(DUST, .25, 2.2), stitch=(), seams=False, seed=45), style='bowler', band=Cloth('#1d1a19', weave='cord', pitch=.0012, fleck=.06, tone=.05, wear=0, crumple=0, stitch=(), seams=False, seed=46))
    clips = [('walk', *motion(A, clip('m_walk_slow_01'), 30, walk=True, scale=sc)), ('idle', *motion(A, clip('m_idle_neutral_03'), 15, scale=sc, crop=451)), ('talk', *motion(A, clip('m_gestic_talk_relaxed_01'), 15, scale=sc))]
    return d, clips, dict(scale=sc, shoes=False)


@outfit('1880-housewife-apron')
def woman_1890():
    """Woman of about 1890: dark bodice, long dark skirt, white apron, checked wool shawl, hair in a bun. Guesses: all hues, the check of the shawl, the brooch."""
    A = Base('Female_Adult_02'); d = Dresser(A, clip('f_idle_neutral_01')); sc = .925; dark = dict(weave='plain', pitch=.0022, fleck=.12, tone=.10, wear=.18, seed=21)
    boots(d, Leather('#1d1916', rough=.45, dirt=(MUD, .5, .14)))
    bodice(d, Cloth('#2b2a2e', crumple=.0007, detail=photo('Female_Adult_15', .5, .9), **dark), button=Plain('#15130f', rough=.3)); collar(d, Cloth('#2b2a2e', crumple=.0005, **dark))
    s = Skirt(d); s.make(Cloth('#26262b', weave='twill', pitch=.0035, fleck=.14, tone=.12, wear=.15, crumple=.0008, dirt=(MUD, .6, .30), seed=22))
    s.apron(Cloth('#cfcabd', weave='plain', pitch=.0018, fleck=.05, tone=.05, wear=.0, crumple=.0010, dirt=('#8a7f6c', .30, 1.0), seed=23, fold=[(.19, -.0006)]))
    shawl(d, Cloth('#5a4a3c', weave='twill', pitch=.005, check=[(.085, .030, '#2c2724', .8), (.085, .004, '#a08a66', .6)], fleck=.22, tone=.10, wear=.1, crumple=.0008, seed=24),
          fringe=Cloth('#4b3e33', weave='cord', pitch=.0017, fleck=.3, tone=.2, wear=0, crumple=0, stitch=(), seams=False, seed=25), brooch=Plain('#7d6a3c', rough=.38))
    bun(d, 'Female_Adult_02'); calm = dict(Thigh=.80, Calf=.58, Foot=.6, UpperArm=.6, Forearm=.8)
    clips = [('walk', *motion(A, clip('f_walk_slow_01'), 30, walk=True, scale=sc, arms=8, calm=calm)), ('idle', *motion(A, clip('f_idle_neutral_01'), 15, scale=sc, arms=8)), ('talk', *motion(A, clip('f_gestic_talk_neutral_01'), 15, scale=sc, arms=6))]
    return d, clips, dict(scale=sc, shoes=False)


@outfit('1880-boy')
def boy_1890():
    """Boy of about ten, about 1890: small peaked cap, dark jacket, white collar, knee trousers, dark stockings, ankle boots (as the boys in photograph 2717). Guesses: all hues, the jersey."""
    A = Base('Male_Child_01').complexion(lips=.5, grime=.30); d = Dresser(A, clip('m_idle_neutral_01'), girth=.78); sc = .92; knit = dict(weave='knit', crumple=.0004, wear=0, stitch=(), seams=False)
    stockings(d, Cloth('#25231f', pitch=.0035, fleck=.18, tone=.10, dirt=(MUD, .55, .35), seed=31, **knit))
    boots(d, Source('Delivery_Male_01', tint=(.9, .82, .75), dirt=(MUD, .55, .13)), donor_name='Delivery_Male_01', box=BASES['Delivery_Male_01']['shoes'], heel=None, high=.235, slim=.80)
    trousers(d, Cloth('#3b3732', weave='twill', pitch=.0045, fleck=.16, tone=.12, wear=.25, crumple=.0009, seed=32, detail=photo('Male_Adult_14', .5, .7)), bottom=.425, width=1.18, flare=.10)
    jersey(d, Cloth('#2a3242', pitch=.004, fleck=.14, tone=.08, seed=33, **knit))
    jacket(d, Cloth('#34312f', weave='twill', pitch=.0045, fleck=.18, tone=.12, wear=.26, crumple=.0009, dirt=(DUST, .3, .9), seed=34, detail=photo('Male_Adult_03', .7, .9)), close=1.27, gap=.022, sweep=.075, cuff=.93)
    turned_collar(d, Cloth('#d8d2c2', weave='plain', pitch=.0018, fleck=.05, tone=.05, wear=0, crumple=.0006, seed=35), gapw=1.2); hat(d, Cloth('#2f2c2a', weave='twill', pitch=.004, fleck=.2, wear=.2, seed=36), style='boycap')
    clips = [('walk', *motion(A, clip('m_walk_neutral_01'), 30, walk=True, scale=sc)), ('idle', *motion(A, clip('m_idle_neutral_02'), 15, scale=sc)), ('talk', *motion(A, clip('m_gestic_talk_neutral_02'), 15, scale=sc))]
    return d, clips, dict(scale=sc, shoes=False)


def walks(A, sc, walk, idle, talk, **k):
    return [('walk', *motion(A, clip(walk), 30, walk=True, scale=sc, **k)), ('idle', *motion(A, clip(idle), 15, scale=sc, **{q: v for q, v in k.items() if q == 'arms'})), ('talk', *motion(A, clip(talk), 15, scale=sc, **{q: v for q, v in k.items() if q == 'arms'}))]


@outfit('1931-man-white-cap')
def man_1935():
    """Working man of about 1931 to 1946: old dark suit jacket worn open, white shirt without a tie, wide grey trousers, very pale cap (as in photograph 4036 of 1935). Guesses: all hues."""
    A = Base('Male_Adult_07').complexion(lips=.7, grime=.25); d = Dresser(A, clip('m_idle_neutral_02')); sc = .95; linen = dict(weave='plain', pitch=.0018, fleck=.05, tone=.05, wear=0, crumple=.0007)
    shirt(d, Cloth('#d9d5ca', marks=(tailoring('front', 0, 1.2, w=.030, h=.62),), seed=61, **linen), low=.99, half=.15); turned_collar(d, Cloth('#d9d5ca', seed=62, **linen), gapw=13, leaf=.060)
    trousers(d, Cloth('#4a4a4e', weave='twill', pitch=.0045, fleck=.14, tone=.13, wear=.22, dirt=(DUST, .40, .40), crumple=.0009, seed=63, detail=photo('Male_Adult_14', .6, .8)), width=1.34)
    jacket(d, Cloth('#2b2c33', weave='twill', pitch=.0045, fleck=.18, tone=.12, wear=.24, crumple=.0009, dirt=(DUST, .25, 1.0), seed=64, detail=photo('Male_Adult_03', .75, 1.0), marks=(tailoring('welt', .105, 1.27, .09, .02, 12),)), gap=.055, sweep=.10)
    hat(d, Cloth('#cfcabb', weave='twill', pitch=.004, fleck=.08, tone=.06, wear=.05, seed=65))
    return d, walks(A, sc, 'm_walk_neutral_01', 'm_idle_neutral_02', 'm_gestic_talk_neutral_02'), dict(scale=sc, shoes=Source('Male_Adult_07', tint=(.42, .36, .34), dirt=(DUST, .4, .12)))


@outfit('1947-man-suit')
def man_1950():
    """Man of about 1947 to 1959: dark suit worn open, white shirt, dark red tie, pale felt hat with a dark band (photograph 2754, colour film of the 1950s)."""
    A = Base('Male_Adult_07'); d = Dresser(A, clip('m_idle_neutral_04')); sc = .955; linen = dict(weave='plain', pitch=.0018, fleck=.04, tone=.04, wear=0, crumple=.0005); suit = dict(weave='twill', pitch=.004, fleck=.14, tone=.09, wear=.10, crumple=.0007)
    shirt(d, Cloth('#e2dfd6', seed=71, **linen), low=.99, half=.15); turned_collar(d, Cloth('#e2dfd6', seed=72, **linen), gapw=11, leaf=.064, point=.026)
    trousers(d, Cloth('#2a2b34', seed=73, detail=photo('Male_Adult_14', .5, .7), **suit), width=1.28)
    tie(d, Cloth('#5f2521', weave='twill', pitch=.0022, fleck=.06, tone=.05, wear=0, crumple=.0003, stitch=(), seams=False, seed=74))
    jacket(d, Cloth('#2a2b34', seed=75, detail=photo('Male_Adult_03', .6, .9), marks=(tailoring('welt', .105, 1.27, .09, .02, 12),), **suit), gap=.050, sweep=.085, ease=.08)
    felt = dict(weave='felt', pitch=.002, stitch=(), seams=False); hat(d, Cloth('#a39c8f', fleck=.08, tone=.07, wear=.05, seed=76, **felt), style='trilby', band=Cloth('#2c2826', weave='cord', pitch=.0012, fleck=.06, tone=.05, wear=0, crumple=0, stitch=(), seams=False, seed=77))
    return d, walks(A, sc, 'm_walk_neutral_03', 'm_idle_neutral_04', 'm_gestic_talk_neutral_01'), dict(scale=sc, shoes=Source('Male_Adult_07', tint=(.20, .17, .17)))


CALM = dict(Thigh=.90, Calf=.85, Foot=.9, UpperArm=.7, Forearm=.85)


@outfit('1930-woman')
def woman_1935():
    """Woman of the 1930s: dark dress with a small print, belt at the waist, skirt to the calf, pale collar, fine stockings, small close felt hat. Guesses: the hues, the print, the collar."""
    A = Base('Female_Adult_09'); d = Dresser(A, clip('f_idle_neutral_02')); sc = .925; dress = dict(weave='plain', pitch=.0018, fleck=.06, tone=.06, wear=.05, spots=(.019, .0028, '#b9b3a4'))
    stockings(d, Cloth('#b08d70', weave='plain', pitch=.0011, fleck=.03, tone=.05, wear=0, crumple=0, stitch=(), seams=False, seed=81), donor_name='Female_Adult_02', box=((.05, .28, .015, .25), (.165, .285, .72, .83)))
    bodice(d, Cloth('#2e2f44', crumple=.0006, detail=photo('Female_Adult_15', .4, .8), seed=82, **dress), cinch=.84); turned_collar(d, Cloth('#cfc8b8', weave='plain', pitch=.0018, fleck=.04, tone=.05, wear=0, crumple=.0005, seed=83), gapw=9, leaf=.046, point=.010)
    s = Skirt(d, hem=.36, spread=(.215, .235, .285), rows=(.86, .70, .54, .40), gather=1.18); s.make(Cloth('#2e2f44', crumple=.0007, seed=84, **dress), pleats=14); belt(d, Cloth('#23222c', weave='plain', pitch=.0018, fleck=.05, tone=.05, wear=.05, crumple=.0002, seams=False, seed=85), at=1.086, height=.026, field=s.core)
    hat(d, Cloth('#7d7469', weave='felt', pitch=.002, fleck=.08, tone=.08, wear=.05, stitch=(), seams=False, seed=86), style='felt')
    return d, walks(A, sc, 'f_walk_neutral_01', 'f_idle_neutral_02', 'f_gestic_talk_neutral_02', arms=5, calm=CALM), dict(scale=sc, shoes=Source('Female_Adult_09', tint=(.40, .34, .33)))


@outfit('1947-woman-new-look')
def woman_1950():
    """Woman of about 1947 to 1959: fitted dark jacket with a nipped waist, white collar, very full black skirt to the calf, flat shoes, no hat. Guesses: the hues."""
    A = Base('Female_Adult_09'); d = Dresser(A, clip('f_idle_neutral_03')); sc = .93; wool = dict(weave='twill', pitch=.003, fleck=.10, tone=.07, wear=.05)
    stockings(d, Cloth('#b8957a', weave='plain', pitch=.0011, fleck=.03, tone=.05, wear=0, crumple=0, stitch=(), seams=False, seed=91), donor_name='Female_Adult_02', box=((.05, .28, .015, .25), (.165, .285, .72, .83)))
    bodice(d, Cloth('#26304a', crumple=.0005, detail=photo('Female_Adult_15', .4, .8), seed=92, **wool), cinch=.76, button=Plain('#c9c2b2', rough=.35), throat=False); turned_collar(d, Cloth('#ddd8cc', weave='plain', pitch=.0018, fleck=.04, tone=.05, wear=0, crumple=.0005, seed=93), gapw=8, leaf=.056)
    s = Skirt(d, hem=.33, spread=(.34, .36, .42), rows=(.84, .68, .52, .37), gather=1.7); s.make(Cloth('#232329', crumple=.0008, seed=94, **wool), pleats=22); belt(d, Cloth('#1b1a1c', weave='plain', pitch=.0018, fleck=.04, tone=.04, wear=.05, crumple=.0002, seams=False, seed=95), at=1.088, height=.030, field=s.core)
    return d, walks(A, sc, 'f_walk_neutral_02', 'f_idle_neutral_03', 'f_gestic_talk_relaxed_01', arms=8, calm=CALM), dict(scale=sc, shoes=Source('Female_Adult_09', tint=(.30, .27, .28)))


@outfit('1880-girl-pinafore')
def girl_1890():
    """Girl of about ten, about 1880 to 1910: dull frock with long sleeves, white pinafore, black stockings, ankle boots, no hat. Guesses: the hues, the hair tied back instead of loose or in a plait."""
    A = Base('Female_Child_01').complexion(lips=.6, grime=.30); d = Dresser(A, clip('f_idle_neutral_01'), girth=.78); sc = .92; frock = dict(weave='plain', pitch=.0024, fleck=.12, tone=.10, wear=.15); white = dict(weave='plain', pitch=.0018, fleck=.05, tone=.06, wear=0, crumple=.0008, dirt=('#8a7f6c', .35, .9))
    stockings(d, Cloth('#201e20', weave='knit', pitch=.0035, fleck=.15, tone=.08, wear=0, stitch=(), seams=False, crumple=.0004, seed=101))
    boots(d, Source('Delivery_Male_01', tint=(.72, .66, .64), dirt=(MUD, .5, .13)), donor_name='Delivery_Male_01', box=BASES['Delivery_Male_01']['shoes'], heel=None, high=.235, slim=.78)
    own_top(d, Cloth('#4d3c3b', crumple=.0007, seed=102, **frock)); s = Skirt(d, hem=.36, spread=(.235, .245, .285), rows=(.86, .70, .54, .40), gather=1.5); s.make(Cloth('#4d3c3b', crumple=.0008, seed=103, **frock), pleats=18)
    own_top(d, Cloth('#d8d3c6', seed=104, **white), name='apron_bib', sleeves=False, low=1.06, scale=1.04, gap=.005); s.apron(Cloth('#d8d3c6', seed=105, **white), half=128, length=.62, flare=1.3, pleats=13)
    return d, walks(A, sc, 'f_walk_neutral_01', 'f_idle_neutral_01', 'f_gestic_talk_neutral_02', arms=6, calm=CALM), dict(scale=sc, shoes=False)


@outfit('1930-girl')
def girl_1935():
    """Girl of about ten in the 1930s and 40s: washed-out print frock with a round white collar, brown stockings, dark shoes. Guesses: the hues, the print, the hair."""
    A = Base('Female_Child_01').complexion(lips=.6, grime=.15); d = Dresser(A, clip('f_idle_neutral_02'), girth=.78); sc = .92; frock = dict(weave='plain', pitch=.0018, fleck=.05, tone=.07, wear=.10, spots=(.021, .0034, '#e6e0d4'))
    stockings(d, Cloth('#6f5847', weave='knit', pitch=.0025, fleck=.08, tone=.06, wear=0, stitch=(), seams=False, crumple=.0003, seed=111), donor_name='Female_Adult_02', box=((.05, .28, .015, .25), (.165, .285, .72, .83)))
    own_top(d, Cloth('#7f8fa0', crumple=.0007, seed=112, **frock)); turned_collar(d, Cloth('#dcd7ca', weave='plain', pitch=.0018, fleck=.04, tone=.05, wear=0, crumple=.0005, seed=113), gapw=7, leaf=.044, point=.004)
    s = Skirt(d, hem=.47, spread=(.235, .245, .275), rows=(.90, .77, .64, .51), gather=1.5); s.make(Cloth('#7f8fa0', crumple=.0008, seed=114, **frock), pleats=18); belt(d, Cloth('#74849a', weave='plain', pitch=.0018, fleck=.05, tone=.05, wear=.05, crumple=.0002, seams=False, seed=115), at=1.086, height=.026, field=s.core)
    return d, walks(A, sc, 'f_walk_neutral', 'f_idle_neutral_02', 'f_gestic_talk_neutral_01', arms=5, calm=CALM), dict(scale=sc, shoes=Source('Female_Child_01', tint=(.16, .15, .14)))


@outfit('1980-man')
def man_1985():
    """Man of the last decades: tweed jacket, open shirt, jeans. The clothes are the body's own, not made after a picture of St. John's."""
    A = Base('Male_Adult_07'); d = Dresser(A, clip('m_idle_neutral_02')); own_clothes(d); sc = .96; return d, walks(A, sc, 'm_walk_neutral_02', 'm_idle_neutral_02', 'm_gestic_talk_neutral_01'), dict(scale=sc)


@outfit('1980-woman')
def woman_1985():
    """Woman of the last decades: long cardigan, blouse, dark trousers. The clothes are the body's own, not made after a picture of St. John's."""
    A = Base('Female_Adult_09'); d = Dresser(A, clip('f_idle_neutral_02')); own_clothes(d); sc = .93; return d, walks(A, sc, 'f_walk_neutral_02', 'f_idle_neutral_02', 'f_gestic_talk_neutral_01'), dict(scale=sc)


@outfit('1980-boy')
def boy_1985():
    """Boy of the last decades: sweatshirt, jeans, canvas shoes. The clothes are the body's own, not made after a picture of St. John's."""
    A = Base('Male_Child_01'); d = Dresser(A, clip('m_idle_neutral_01')); own_clothes(d); sc = .92; return d, walks(A, sc, 'm_walk_neutral_01', 'm_idle_neutral_02', 'm_gestic_talk_neutral_02'), dict(scale=sc)


@outfit('1980-girl')
def girl_1985():
    """Girl of the last decades: T-shirt over long sleeves, pale jeans, canvas shoes. The clothes are the body's own, not made after a picture of St. John's."""
    A = Base('Female_Child_01'); d = Dresser(A, clip('f_idle_neutral_01')); own_clothes(d); sc = .92; return d, walks(A, sc, 'f_walk_neutral', 'f_idle_neutral_01', 'f_gestic_talk_neutral_02'), dict(scale=sc)


if __name__ == '__main__':
    work, out = (os.path.abspath(a) for a in sys.argv[1:3]); names = sys.argv[3:] or list(OUTFITS); os.environ.setdefault('NUMBA_CACHE_DIR', f'{work}/numba')
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import wardrobe as w
from wardrobe import *
from person import *


def parts():
    """The avatars whose mesh or texture went into the last person built."""
    return sorted(set(w._cache) | w.textures)


if __name__ == '__main__':
    w.NPZ, w.TEX, w.CACHE = f'{work}/npz', f'{work}/dl/rocketbox/avatars', f'{work}/cache'; [os.makedirs(p, exist_ok=True) for p in (w.CACHE, out)]
    for n in names:
        t = time.time(); w._cache.clear(); w.textures.clear(); print(n, flush=True); d, clips, more = OUTFITS[n](); export(d, f'{out}/{n}.glb', clips, extras=dict(title=OUTFITS[n].__doc__, dress=OUTFITS[n].dress), **more); print(f'  parts from {", ".join(parts())}; {time.time() - t:.0f} s in all', flush=True)
