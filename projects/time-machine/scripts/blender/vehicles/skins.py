"""The surfaces vehicles are made of, packed as one grid of squares so that every vehicle can be drawn with one material.

Run with a Python that has numpy, scipy and Pillow:  python skins.py
Reads web/public/textures (all CC0), writes web/public/models/vehicles/skins-{color,normal,mask}.webp and skins.json.
color: sRGB. normal: r, g = slope, b = roughness. mask: r = how soon the surface wears through, g = metalness, b = hollows.
"""
import json, os
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy.ndimage import gaussian_filter, zoom
from notices import RECTS

HERE = os.path.dirname(os.path.abspath(__file__)); WEB = os.path.join(HERE, '../../../web/public'); TEX, OUT = os.path.join(WEB, 'textures'), os.path.join(WEB, 'models/vehicles')
N, COLS = 512, 5
rng = np.random.default_rng(7)
lin = lambda c: np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)
srgb = lambda c: np.where(c <= .0031308, c * 12.92, 1.055 * np.clip(c, 1e-9, None) ** (1 / 2.4) - .055)


def noise(scale, octaves=4, seed=0, stretch=1.0):
    """Repeating noise from 0 to 1; `scale` cells across the square, longer along u when stretch > 1."""
    r = np.random.default_rng(seed); out = np.zeros((N, N)); amp = 1.0
    for o in range(octaves):
        cx, cy = max(2, int(round(scale * 2 ** o / stretch))), max(2, int(scale * 2 ** o)); g = np.pad(r.random((cy, cx)), 3, mode='wrap'); z = zoom(g, (N / cy, N / cx), order=3, mode='nearest')
        y, x = int(3 * N / cy), int(3 * N / cx); out += amp * z[y:y + N, x:x + N]; amp *= .5
    out -= out.min(); return out / out.max()


def load(name, kind, metres=None, tile=None):
    """One map of a texture set as an N-pixel square. With `metres`, cut that much out of a larger tile and make it repeat again."""
    im = Image.open(f'{TEX}/{name}/{kind}.webp').convert('RGB')
    if metres is None: return np.asarray(im.resize((N, N), Image.LANCZOS), float) / 255
    px = int(im.width * metres / tile); k = N / px; im = im.resize((int(im.width * k), int(im.height * k)), Image.LANCZOS); a = np.asarray(im, float) / 255; m = N // 4; b = a[:N + m, :N + m]
    w = np.linspace(0, 1, m); w = w * w * (3 - 2 * w); out = b[:N, :N].copy()
    out[:, :m] = b[:N, :m] * w[None, :, None] + b[:N, N:N + m] * (1 - w[None, :, None]); c = b.copy(); c[:, :m] = b[:, :m] * w[None, :, None] + np.roll(b, -N, 1)[:, :m] * (1 - w[None, :, None])
    out[:m] = c[:m, :N] * w[:, None, None] + c[N:N + m, :N] * (1 - w[:, None, None]); return out


def bumps(h, px=1.0):
    """Slope map (r, g in 0..1) of a height field in pixels."""
    gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * .5 * px; gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * .5 * px; l = np.sqrt(gx * gx + gy * gy + 1); return np.stack([.5 - .5 * gx / l, .5 + .5 * gy / l], -1)


class Skin:
    def __init__(s, name, size, color, slope, rough, wear, metal=0.0, hollow=1.0):
        f = lambda v: np.broadcast_to(np.asarray(v, float), (N, N)) if np.ndim(v) < 3 else v
        s.name, s.size = name, size; s.color = np.clip(color, 0, 1); s.normal = np.clip(np.concatenate([slope, f(rough)[..., None]], -1), 0, 1); s.mask = np.clip(np.stack([f(wear), f(metal), f(hollow)], -1), 0, 1)
        s.mean = lin(s.color).reshape(-1, 3).mean(0)


def from_set(name, set_, size, metres=None, tile=None, wear=None, gain=1.0, colour=None, rough=None, metal=0.0):
    c, n, a = (load(set_, k, metres, tile) for k in ('color', 'normal', 'arm')); nm = .5 + (n[..., :2] - .5) * gain
    return Skin(name, size, c if colour is None else colour(c), nm, a[..., 1] if rough is None else rough(a[..., 1]), .5 if wear is None else wear, metal, a[..., 0])


flat = np.full((N, N, 2), .5); grey = lambda v: srgb(np.stack([np.broadcast_to(v, (N, N))] * 3, -1))
u, v = np.meshgrid((np.arange(N) + .5) / N, (np.arange(N) + .5) / N); fine = rng.random((N, N))
streak = noise(48, 3, 3, stretch=9); blotch = noise(5, 5, 4); chips = .22 * blotch + .36 * noise(34, 3, 5) + .42 * noise(70, 2, 6, stretch=10); chips = np.argsort(np.argsort(chips.ravel())).reshape(N, N) / (N * N)


def strands(n, length, width, colours, bend=.6, seed=1, bg=(20, 16, 10), across=False):
    """Straw, hay or twigs: many thin curved lines on a wrapping sheet, later ones on top. Returns colour and height."""
    r = np.random.default_rng(seed); k = 2; im = Image.new('RGB', (N * k, N * k), bg); hi = Image.new('L', (N * k, N * k), 0); d, dh = ImageDraw.Draw(im), ImageDraw.Draw(hi)
    for i in range(n):
        x, y = r.random(2) * N * k; a = r.normal(0, bend) + (np.pi / 2 if across else 0); L = length * k * r.uniform(.5, 1.2); c = np.array(colours[r.integers(len(colours))]) * r.uniform(.6, 1.1) * (.45 + .55 * i / n); w = max(1, int(round(width * k * r.uniform(.6, 1.4)))); t = np.linspace(-.5, .5, 9); cv = r.normal(0, .5); px = x + np.cos(a + cv * t) * L * t; py = y + np.sin(a + cv * t) * L * t
        for ox in (-N * k, 0, N * k):
            for oy in (-N * k, 0, N * k):
                if px.max() + ox < 0 or px.min() + ox > N * k or py.max() + oy < 0 or py.min() + oy > N * k: continue
                p = list(zip(px + ox, py + oy)); d.line(p, tuple(int(q) for q in np.clip(c, 0, 255)), w); dh.line(p, int(60 + 195 * i / n), w)
    return np.asarray(im.resize((N, N), Image.LANCZOS), float) / 255, gaussian_filter(np.asarray(hi.resize((N, N), Image.LANCZOS), float) / 255, .6, mode='wrap')


def lumps(cells, seed, dark=.4):
    """Coal or stone: Voronoi lumps with rounded tops. Returns height, cell number and depth of the gaps."""
    r = np.random.default_rng(seed); p = r.random((cells * cells, 2)); g = np.stack(np.meshgrid(np.arange(cells), np.arange(cells)), -1).reshape(-1, 2); p = (g + p * .9) / cells
    from scipy.spatial import cKDTree
    q = np.concatenate([p + [i, j] for i in (-1, 0, 1) for j in (-1, 0, 1)]); t = cKDTree(q); d, k = t.query(np.stack([u, v], -1).reshape(-1, 2), k=2); e = ((d[:, 1] - d[:, 0]) * cells).reshape(N, N); return np.clip(e * 1.6, 0, 1) ** .6, (k[:, 0] % len(p)).reshape(N, N), e


def font(px, narrow=False):
    for f in ('/System/Library/Fonts/Supplemental/Arial Narrow Bold.ttf' if narrow else '/System/Library/Fonts/Supplemental/Arial Bold.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'):
        if os.path.exists(f): return ImageFont.truetype(f, px)
    return ImageFont.load_default()


def sheet(cells, cols, rows, ss=3):
    """Lettering in a grid. Each cell is (text, ink, ground, narrow). Returns linear-looking sRGB."""
    im = Image.new('RGB', (N * ss, N * ss), (128, 128, 128)); d = ImageDraw.Draw(im); w, h = N * ss // cols, N * ss // rows
    for i, (text, ink, ground, *more) in enumerate(cells):
        x, y = i % cols * w, i // cols * h; d.rectangle([x, y, x + w, y + h], fill=ground); lines = text.split('|'); size = [1.0] * len(lines) if len(lines) == 1 else [.34, .8] if len(lines[0]) >= len(lines[1]) else [.8, .34]; total = sum(size); at = y + h * .06
        for t, s in zip(lines, size):
            hh = h * .88 * s / total; f = font(int(hh * .98), more[0] if more else False); b = d.textbbox((0, 0), t, font=f); k = min(1, w * .9 / max(1, b[2] - b[0]))
            if k < 1: f = font(int(hh * .98 * k), more[0] if more else False); b = d.textbbox((0, 0), t, font=f)
            d.text((x + (w - (b[2] - b[0])) / 2 - b[0], at + (hh - (b[3] - b[1])) / 2 - b[1]), t, fill=ink, font=f); at += hh
        if len(more) > 1 and more[1]: d.rectangle([x + ss * 2, y + ss * 2, x + w - ss * 2, y + h - ss * 2], outline=ink, width=ss)
    return np.asarray(im.resize((N, N), Image.LANCZOS), float) / 255


def plates():
    """Number plates in four eras, eight to an era. Colours and numbers are made up."""
    r = np.random.default_rng(3); out = []
    for era, (top, ink, ground) in enumerate([('NFLD', (232, 226, 205), (28, 40, 66)), ('NFLD 1941', (30, 30, 32), (206, 176, 74)), ('NEWFOUNDLAND', (236, 236, 228), (24, 62, 46)), ('NEWFOUNDLAND', (150, 28, 34), (228, 228, 222))]):
        for _ in range(8): n = str(r.integers(120, 1900)) if era == 0 else f'{r.integers(1, 9)}-{r.integers(100, 999)}' if era == 1 else f'{r.integers(10, 60)}-{r.integers(100, 999)}' if era == 2 else ''.join(r.choice(list('ABCDEFHJKM'), 3)) + f' {r.integers(100, 999)}'; out.append((f'{top}|{n}' if era != 2 else f'{n}|{top}', ink, ground, True, True))
    return sheet(out, 4, 8)


def notices(ss=4):
    """Boards and signs in a sign painter's casual hand. The four adverts copy those on the streetcars in photographs of the 1940s; the coal and petrol are Cashin's, the ale Dominion."""
    im = Image.new('RGB', (N * ss, N * ss), (128, 126, 120)); d = ImageDraw.Draw(im); black, red, blue, white = (26, 25, 27), (150, 34, 28), (38, 52, 92), (222, 218, 204)
    MARK, ROUND, BOLD = ('/System/Library/Fonts/MarkerFelt.ttc', 1), ('/System/Library/Fonts/Supplemental/Arial Rounded Bold.ttf', 0), ('/System/Library/Fonts/Supplemental/Arial Bold.ttf', 0)
    for name, (x0, y0, x1, y1) in RECTS.items(): d.rectangle([x0 * ss, y0 * ss, x1 * ss, y1 * ss], fill=white); d.rectangle([(x0 + 2) * ss, (y0 + 2) * ss, (x1 - 2) * ss - 1, (y1 - 2) * ss - 1], outline=(168, 162, 148), width=ss)

    def write(name, text, x, y, wide, high, face, ink=black, turn=0):
        """A line of text fitted to a box, its middle at x, y (shares of the board)."""
        x0, y0, x1, y1 = RECTS[name]; f = ImageFont.truetype(face[0], 60 * ss, index=face[1]); b = d.textbbox((0, 0), text, font=f); m = Image.new('L', (b[2] - b[0] + 8, b[3] - b[1] + 8)); ImageDraw.Draw(m).text((4 - b[0], 4 - b[1]), text, fill=255, font=f)
        m = m.resize((int(wide * (x1 - x0) * ss), int(high * (y1 - y0) * ss)), Image.LANCZOS).rotate(turn, Image.BICUBIC, expand=True); im.paste(Image.new('RGB', m.size, ink), (int((x0 + x * (x1 - x0)) * ss - m.width / 2), int((y0 + y * (y1 - y0)) * ss - m.height / 2)), m)

    write('coal', 'CASH IN', .50, .13, .84, .15, MARK); write('coal', 'on', .60, .35, .28, .13, MARK); write('coal', "CASHIN'S", .62, .60, .62, .15, MARK, red, 6); write('coal', 'COAL', .68, .85, .44, .13, MARK)
    x, y = 26, 122; d.polygon([(q[0] * ss, q[1] * ss) for q in ((x - 17, y - 34), (x + 17, y - 34), (x + 17, y + 16), (x, y + 30), (x - 17, y + 16))], outline=blue, width=2 * ss); [write('coal', t, .175, h, .17, .045, BOLD, blue) for t, h in (('EXTRA', .50), ('CLEAN', .58), ('FUEL', .66))]
    write('ale', 'A grand opening', .50, .13, .90, .14, MARK); write('ale', 'anytime', .55, .31, .50, .13, MARK); write('ale', 'DOMINION', .66, .57, .62, .17, ROUND, red, 7); write('ale', 'ALE', .70, .81, .34, .16, ROUND, red); d.line([(262 * ss, 184 * ss), (340 * ss, 181 * ss)], fill=black, width=2 * ss)
    d.polygon([(q[0] * ss, q[1] * ss) for q in ((160, 190), (164, 140), (174, 122), (178, 92), (190, 94), (188, 124), (192, 142), (186, 192))], fill=(64, 36, 22)); d.polygon([(q[0] * ss, q[1] * ss) for q in ((163, 176), (165, 150), (190, 152), (187, 178))], fill=(206, 170, 92)); d.arc([170 * ss, 74 * ss, 200 * ss, 98 * ss], 150, 60, fill=black, width=3 * ss)
    write('petrol', 'PEERLESS', .50, .11, .62, .11, ROUND); write('petrol', 'GASOLENE', .50, .31, .86, .20, ROUND, red); write('petrol', 'BETTER MILEAGE', .50, .49, .70, .08, BOLD, blue); write('petrol', 'Cashin Oils', .50, .68, .84, .15, MARK); write('petrol', 'Ltd.', .62, .87, .26, .12, MARK)
    write('cash', 'Save', .30, .20, .42, .24, MARK, turn=8); write('cash', 'Cash', .56, .47, .46, .22, MARK, turn=6); write('cash', "CASHIN'S", .52, .78, .84, .22, ROUND, red)
    write('taxi', 'TAXI', .50, .50, .74, .60, BOLD); return np.asarray(im.resize((N, N), Image.LANCZOS), float) / 255


INK, PINE = (34, 28, 24), (188, 160, 118)
STENCILS = ['FLOUR', 'SOAP', 'TEA', 'PORK', 'NO. 1', 'SALT', 'BISCUIT', 'MOLASSES', 'FRAGILE', 'THIS SIDE UP', "ST. JOHN'S N.F.", 'RAISINS', 'NAILS', 'BUTTER', 'CORN BEEF', 'VIA HALIFAX']


def make():
    s = []
    s.append(from_set('wood', 'wood-bare', 1.0, 1.0, 2.0, wear=chips, gain=1.2))
    s.append(from_set('paint', 'painted-trim', 1.0, wear=chips, colour=lambda c: np.clip(c, 0, 1), rough=lambda r: np.clip(r * 1.05, .38, .9)))
    s.append(from_set('iron', 'cast-iron', .5, wear=noise(14, 4, 9), rough=lambda r: np.clip(r, .45, .95), metal=0.0))
    s.append(from_set('leather', 'leather', .4, wear=noise(9, 5, 11), rough=lambda r: np.clip(r * .85, .3, .85)))
    s.append(from_set('canvas', 'canvas', .4, wear=noise(4, 5, 12)))
    s.append(from_set('rope', 'rope', .2, wear=noise(9, 3, 13)))
    dust = noise(3, 6, 14); orange = noise(60, 2, 15)
    s.append(Skin('gloss', 1.0, grey(.72 + .03 * (fine - .5)), bumps(orange * .10 + fine * .015, 1.0), .16 + .10 * dust + .02 * fine, chips * .6 + .4 * noise(24, 4, 16)))
    s.append(Skin('rubber', .3, grey(.028 + .012 * dust + .004 * fine), bumps(gaussian_filter(fine, 1, mode='wrap') * .8), .78 + .14 * dust, dust))
    rub = np.clip(noise(90, 2, 17, stretch=30), 0, 1); s.append(Skin('bright', .5, grey(.60 + .03 * dust), bumps(rub * .05 + orange * .05), .10 + .12 * rub * dust, noise(30, 4, 18), 1.0))
    s.append(from_set('cloth', 'tweed', .27, wear=noise(5, 4, 19)))
    s.append(from_set('fur', 'horse-hair', .3, wear=noise(5, 4, 20), gain=1.4))
    s.append(Skin('plates', 1.0, plates(), flat, .42 + .2 * dust, chips))
    st = sheet([(t, INK, PINE, i % 3 == 0) for i, t in enumerate(STENCILS)], 2, 8); wood = load('wood-bare', 'color', 1.0, 2.0); g = wood / wood.mean((0, 1)); n = load('wood-bare', 'normal', 1.0, 2.0); s.append(Skin('stencil', 1.0, np.clip(st * (.35 + .65 * g), 0, 1), n[..., :2], .82, chips))
    c, h = strands(5200, 120, 1.3, [(196, 170, 104), (178, 150, 84), (150, 134, 74), (206, 184, 128)], .5, 5, (46, 36, 20)); s.append(Skin('hay', .5, c, bumps(h * 5), .88, h, 0, .4 + .6 * h))
    h, k, e = lumps(11, 6); tone = np.random.default_rng(8).uniform(.5, 1.5, 400)[k % 400]; facet = noise(40, 3, 21); s.append(Skin('coal', .5, srgb(np.stack([(.012 + .016 * facet) * tone * (.35 + .65 * h)] * 3, -1) * [1, 1, 1.05]), bumps(h * 14 + facet * 5), .30 + .45 * facet, facet, 0, .25 + .75 * h))
    c, h = strands(2600, 90, 3.4, [(62, 74, 40), (48, 62, 34), (78, 84, 48), (84, 66, 44)], 1.6, 9, (18, 18, 11)); s.append(Skin('boughs', .6, c, bumps(h * 7), .82, h, 0, .3 + .7 * h))
    ridge = noise(26, 4, 22, stretch=5); s.append(Skin('bark', .5, srgb(np.stack([.10 * (.4 + ridge), .082 * (.4 + ridge), .066 * (.4 + ridge)], -1)), bumps(ridge * 9), .9, ridge, 0, .4 + .6 * ridge))
    s.append(Skin('notice', 1.0, notices() * (.90 + .10 * dust[..., None]), flat, .40 + .25 * dust, chips))
    return s


def main():
    os.makedirs(OUT, exist_ok=True); skins = make(); rows = -(-len(skins) // COLS)
    for k in ('color', 'normal', 'mask'):
        im = np.zeros((rows * N, COLS * N, 3))
        for i, q in enumerate(skins): y, x = i // COLS * N, i % COLS * N; im[y:y + N, x:x + N] = getattr(q, k)
        Image.fromarray((np.clip(im, 0, 1) * 255 + .5).astype(np.uint8)).save(f'{OUT}/skins-{k}.webp', quality=dict(color=86, normal=90, mask=80)[k], method=6)
    json.dump(dict(px=N, cols=COLS, skins=[dict(name=q.name, size=q.size, mean=[round(float(x), 4) for x in q.mean]) for q in skins]), open(f'{OUT}/skins.json', 'w'), indent=1)
    print(len(skins), 'skins', [q.name for q in skins]); print({k: os.path.getsize(f'{OUT}/skins-{k}.webp') // 1024 for k in ('color', 'normal', 'mask')}, 'KB')


if __name__ == '__main__': main()
