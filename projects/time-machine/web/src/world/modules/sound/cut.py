"""Cuts the recordings in web/public/sounds out of the originals and writes cuts.json and LICENSES.json beside them.

    python3 -I cut.py ORIGINALS OUT [file ...]     needs numpy, scipy, ffmpeg

ORIGINALS keeps the downloaded files, one per key of SOURCES; what is missing is fetched. Every cut is brought to the same
loudness (-20 dB, K-weighted; for single strokes the loudest 50 ms), so the module can speak of levels in the street only.
AAC decoders put a different amount of silence in front, so each file opens with a click at TICK by which the loader finds its place."""
import json, os, subprocess, sys, time, urllib.parse
import numpy as np
from scipy.signal import butter, lfilter, oaconvolve, sosfiltfilt

SR, RATE, TICK, HEAD, GAP, WRAP = 48000, 32000, 0.05, 0.2, 0.06, 0.12
CC0, PD = 'CC0 1.0', 'Public domain'
USC = 'USC School of Cinematic Arts and Sunset Editorial sound effects collection, digitised by Craig Smith'
SOURCES = {  # key: archive.org item, file
    'fs_hard': ('Red_Library_Footsteps_4', 'R27-45-Footsteps on Hard Surface.flac'),
    'fs_wood1': ('Red_Library_Footsteps_1', 'R10-09-Heavy Boots on Wooden Floor.flac'),
    'fs_leather': ('Red_Library_Footsteps_1', 'R10-23-Steady Leather Shoe.flac'),
    'fs_mud': ('Red_Library_Footsteps_4', 'R25-21-Muddy Footsteps with Bridle Rattles.flac'),
    'fs_walk1': ('Red_Library_Footsteps_3', 'R11-06-Walking Slowly Outside.flac'),
    'fs_snow1': ('Red_Library_Footsteps_2', 'R10-35-Footsteps in Deep Snow.flac'),
    'fs_water': ('Red_Library_Footsteps_2', 'R10-31-Walking in Water.flac'),
    'ho_stone1': ('Red_Library_Animals_Horses_1', 'R13-17-Horse on Stone.flac'),
    'ho_stone3': ('Red_Library_Animals_Horses_2', 'R13-53-Horse Trotting on Stone.flac'),
    'ho_dirt1': ('Red_Library_Animals_Horses_1', 'R13-13-Horse Steady on Dirt.flac'),
    'ho_snow': ('Red_Library_Animals_Horses_2', 'R13-64-Horses Through Snow or Brush.flac'),
    'ho_snort': ('GOLD_TAPE_38_Horses', 'G38-16-Four Horse Snorts.flac'),
    'ho_whinny': ('GOLD_TAPE_38_Horses', 'G38-15-Perfect Horse Whinny.flac'),
    'wh_hard1': ('Red_Library_Wagons', 'R21-59-Wagon on Hard Surface.flac'),
    'wh_hard2': ('Red_Library_Wagons', 'R21-58-Wagon Rolls on hard Ground.flac'),
    'tr_idle': ('GOLD_TAPE_50_Trolley', 'G50-04-Trolley Low Motor Idling.flac'),
    'tr_clang': ('GOLD_TAPE_50_Trolley', 'G50-02-Trolley Rumbling with Clangs.flac'),
    'tr_squeak': ('GOLD_TAPE_50_Trolley', 'G50-03-Trolley Squeak and Rumbling.flac'),
    'tr_bell': ('Red_Library_Bells_Horns_Whistles', 'R04-39-Trolley Bell.flac'),
    'mo_tidle': ('SSE_Library_VEHICLES', 'ANTIQUE/VEHAntq_Model T Ford Car steady idle_CS_USC.flac'),
    'mo_t': ('GOLD_TAPE_13_13.1_Cars', 'G13-31-Model T.flac'),
    'mo_a': ('GOLD_TAPE_13_13.1_Cars', 'G13.1-02-Ford Model A.flac'),
    'mo_minx': ('GOLD_TAPE_13_13.1_Cars', 'G13.1-16-Hillman Minx.flac'),
    'mo_30': ('GOLD_TAPE_13_13.1_Cars', 'G13-19-Car Steady 30 MPH.flac'),
    'mo_truck': ('GOLD_TAPE_14_Trucks', 'G14-15-Model A Truck.flac'),
    'mo_city': ('GOLD_TAPE_16_17_18_Ambience', 'G16-19-Medium Perspective City Traffic.flac'),
    'wa_pier': ('GOLD_TAPE_53_54_Water', 'G54-04-Pier Lap.flac'),
    'wa_wood': ('Red_Library_Water_2', 'R23-43-Water Against Wood.flac'),
    'ra_trickle': ('GOLD_TAPE_53_54_Water', 'G53-17-Water Trickle.flac'),
    'ra_roof': ('Red_Library_Nature_Rain', 'R30-24-Rain on Roof and Concrete.flac'),
    'ra_hard': ('Red_Library_Nature_Rain', 'R22-16-Rain on Hard Surface.flac'),
    'cr_dock': ('SSE_Library_BOATS', 'MISC/BOATMisc-CREAKS_Boat creaking; moving against dock_CS_USC.flac'),
    'cr_boat': ('SSE_Library_BOATS', 'MISC/BOATMisc-CREAKS_Boat creaking_CS_USC.flac'),
    'cr_old': ('SSE_Library_BOATS', 'MISC/BOATMisc-CREAKS_Creak and roll of old sailing boat; closer;_CS_USC.flac'),
    'st_barge': ('GOLD_TAPE_22_Boats', 'G22-24-Steam Boat or Barge.flac'),
    'bo_putt': ('GOLD_TAPE_22_Boats', 'G22-06-Engine Chugging at Medium Speed.flac'),
    'st_boat': ('Red_Library_Bells_Horns_Whistles', 'R20-36-Boat Steam Whistle.flac'),
    'tn_high': ('Red_Library_Bells_Horns_Whistles', 'R21-49-High Train Whistle.flac'),
    'tn_long': ('Red_Library_Bells_Horns_Whistles', 'R21-50-Long Train Whistles.flac'),
    'tn_diesel': ('Red_Library_Bells_Horns_Whistles', 'R20-39-Diesel Train Whistles.flac'),
    'fo_ship': ('GOLD_TAPE_37_Horns', 'G37-08-Ship Horn.flac'),
    'fo_dock': ('GOLD_TAPE_16_17_18_Ambience', 'G17-11-Horns at Dock.flac'),
    'fo_echo': ('SSE_Library_HORNS', 'AIR POWERED/HORNAir_Fog horn with echo_CS_USC.flac'),
    'gn_shot': ('Red_Library_Guns_Artillery', 'R12-28-Cannon Shot and Whistling.flac'),
    'hm_anvil': ('SSE_Library_METAL', 'IMPACT/METLImpt_Blacksmith hitting anvil with hammer; two_CS_USC.flac'),
    'hm_chisel': ('SSE_Library_TOOLS', 'HAND/TOOLHand_Chiseling; Striking chisel with wooden hammer_CS_USC.flac'),
    'hm_barrel': ('SSE_Library_METAL', 'IMPACT/METLImpt_Metal barrel being hit with wooden hammer;_CS_USC.flac'),
    'do_bark': ('Red_Library_Animals_Dogs', 'R24-15-Dog Barking.flac'),
    'do_large': ('Red_Library_Animals_Dogs', 'R29-56-Large Dog Barks Outdoors.flac'),
    'ki_out': ('Red_Library_Crowds_Children', 'R08-12-Kids Playing Outside.flac'),
    'he_cluck': ('Red_Library_Animals_Birds', 'R05-05-Chickens Clucking.flac'),
    'co_crow': ('Red_Library_Animals_Birds', 'R01-73-Rooster Crowing.flac'),
    'co_gold': ('GOLD_TAPE_12_Animals', 'G12-24-Rooster Crow.flac'),
    'go_calls': ('SSE_Library_ANIMALS', 'FARM/ANMLFarm_Goat calls_CS_USC.flac'),
    'pi_coo': ('Red_Library_Animals_Birds', 'R01-28-Pigeon Coos.flac'),
    'to_west': ('SSE_Library_AMBIENCE', 'HISTORICAL/AMBHist_Western town murmuring; wagons; movement_CS_USC.flac'),
}
OTHERS = {  # key: address, bytes wanted, title, author, licence, page
    'gull': ('https://static.inaturalist.org/sounds/1595660.wav', None, 'American herring gull, St. John\'s, 2 August 2025', 'kalvinchan, iNaturalist', CC0, 'https://www.inaturalist.org/observations/304325761'),
    'ro_cove': ('https://static.inaturalist.org/sounds/756293.wav', None, 'American robin, Portugal Cove-St. Philip\'s, 30 June 2023', 'Drew Hillier (soggywizard), iNaturalist', CC0, 'https://www.inaturalist.org/observations/170338508'),
    'ro_ottawa': ('https://static.inaturalist.org/sounds/187373.wav', None, 'American robin, Ottawa, 13 April 2021', 'Andrew Macumber (amacumber), iNaturalist', CC0, 'https://www.inaturalist.org/observations/73896756'),
    'sp_edin': ('https://static.inaturalist.org/sounds/677176.wav', None, 'House sparrow, Edinburgh, 2 May 2023', 'Sarah Adamson (sauciepepper), iNaturalist', CC0, 'https://www.inaturalist.org/observations/159169559'),
    'sp_york': ('https://static.inaturalist.org/sounds/983773.wav', None, 'House sparrow, York, 26 April 2024', 'freyagreaves, iNaturalist', CC0, 'https://www.inaturalist.org/observations/209465296'),
    'sl_commons': ('https://upload.wikimedia.org/wikipedia/commons/c/ce/Sleigh_bells.wav', None, 'Sleigh bells', 'The Midnite Wolf, Wikimedia Commons', CC0, 'https://commons.wikimedia.org/wiki/File:Sleigh_bells.wav'),
    **{k: (f'https://archive.org/download/{item}/{name}', span, title, f'read by {who} for LibriVox', PD, f'https://archive.org/details/{item}') for k, item, name, span, title, who in (
        ('li_sue', 'snf081_2104_librivox', 'snf081_gulls_usda_sa_128kb.mp3', '1600000-3400000', 'Short Nonfiction Collection 81, part 6', 'Sue Anderson'),
        ('li_betty', 'snf081_2104_librivox', 'snf081_coffeeteacocoa_parloa_bbs_128kb.mp3', '1600000-3400000', 'Short Nonfiction Collection 81, part 3', 'BettyB'),
        ('li_david', 'snf081_2104_librivox', 'snf081_someoldtime_koch_dw_128kb.mp3', '1600000-3400000', 'Short Nonfiction Collection 81, part 15', 'David Wales'),
        ('li_scott', 'snf081_2104_librivox', 'snf081_hmelvilleswhale_anon_sm_128kb.mp3', '1600000-3400000', 'Short Nonfiction Collection 81, part 7', 'Scott McKinley'))},
}

ORIGINALS, OUT = sys.argv[1:3]
rng = np.random.default_rng(1914)
used: dict[str, set[str]] = {}
now = ''

# ---------------------------------------------------------------- reading and measuring

def address(key):
    if key in OTHERS: return OTHERS[key][0]
    item, name = SOURCES[key]; return f'https://archive.org/download/{item}/{urllib.parse.quote(name)}'

def read(key, a=0.0, b=None):
    ext = address(key).rsplit('.', 1)[1]; path = f'{ORIGINALS}/{key}.{ext}'
    if not os.path.exists(path):
        span = ['-r', OTHERS[key][1]] if key in OTHERS and OTHERS[key][1] else []
        subprocess.run(['curl', '-sSL', '--fail', '--max-time', '180', '-A', 'sound-cutter/1.0', *span, '-o', path, address(key)], check=True); time.sleep(1)
    used.setdefault(now, set()).add(key)
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True).stdout
    x = np.frombuffer(raw, np.float32).astype(float)
    return x[int(a * SR):None if b is None else int(b * SR)].copy()

def db(v): return 20 * np.log10(np.maximum(v, 1e-9))
def filt(x, kind, f, order=3): return sosfiltfilt(butter(order, f, kind, fs=SR, output='sos'), np.pad(x, 2400))[2400:-2400]
def hp(x, f): return filt(x, 'high', f, 2)
def lp(x, f): return filt(x, 'low', f, 2)

def weighted(x):
    """K-weighting of ITU-R BS.1770: what a level meter for ears hears."""
    y = lfilter([1.53512485958697, -2.69169618940638, 1.19839281085285], [1, -1.69065929318241, 0.73248077421585], x)
    return lfilter([1, -2, 1], [1, -1.99004745483398, 0.99007225036621], y)

def loud(x, ms=None):
    y = weighted(x) ** 2
    if ms is None: return 10 * np.log10(y.mean() + 1e-12)
    n = int(SR * ms / 1000); c = np.cumsum(np.pad(y, (n, n))); return 10 * np.log10((c[n:] - c[:-n]).max() / n + 1e-12)

def level(x, ms=None, keep=0.0, over=0.0):
    """To -20 dB (plus `over`), leaving a part `keep` of what was special about this one, and never past -1 dB peak."""
    x = x * 10 ** ((-20 + over - loud(x, ms) * (1 - keep) + 20 * keep) / 20) if keep else x * 10 ** ((-20 + over - loud(x, ms)) / 20)
    return x * min(1, 0.89 / np.abs(x).max())

# ---------------------------------------------------------------- shaping

def fade(x, a=0.004, z=0.05):
    x = x.copy(); n, m = max(2, int(a * SR)), max(2, int(z * SR)); x[:n] *= 0.5 - 0.5 * np.cos(np.linspace(0, np.pi, n)); x[-m:] *= 0.5 + 0.5 * np.cos(np.linspace(0, np.pi, m)); return x

def shot(x, t, length, a=0.005, z=None):
    """One stroke at t seconds: a hair before it, then dying away over the second half so that no room tone is cut off."""
    i = max(0, int((t - a) * SR)); return fade(x[i:i + int((length + a) * SR)], a, z or length * 0.55)

def stft(x, n=1024):
    h = n // 4; w = np.sqrt(np.hanning(n + 1)[:-1]); y = np.pad(x, n); k = 1 + (len(y) - n) // h
    return np.fft.rfft(np.lib.stride_tricks.sliding_window_view(y, n)[::h][:k] * w, axis=1), w, h

def istft(s, w, h, size):
    n = len(w); f = np.fft.irfft(s, n, axis=1) * w; y = np.zeros(h * (len(f) - 1) + n); g = np.zeros_like(y)
    for i, v in enumerate(f): y[i * h:i * h + n] += v; g[i * h:i * h + n] += w * w
    return (y / np.maximum(g, 1e-6))[n:n + size]

def clean(x, floor=-18, q=0.12, over=2.2):
    """Takes steady hiss and hum away: a Wiener gain against the quietest tenth of each band, smoothed so that it does not chirp."""
    s, w, h = stft(x); p = np.abs(s) ** 2; noise = np.quantile(p, q, axis=0) * over; g = np.zeros_like(p); last = np.ones(p.shape[1])
    for i in range(len(p)):
        snr = 0.92 * last + 0.08 * np.maximum(p[i] / noise - 1, 0); g[i] = snr / (1 + snr); last = np.maximum(g[i] ** 2 * p[i] / noise, 0)
    return istft(s * np.maximum(g, 10 ** (floor / 20)), w, h, len(x))

def even(x, secs=0.6, how=1.0):
    """Irons out slow swells, which would come round again with every turn of a loop."""
    n = int(secs * SR); k = np.hanning(2 * n + 1); k /= k.sum(); e = np.sqrt(np.maximum(oaconvolve(np.pad(x ** 2, n, 'reflect'), k, 'valid'), 0)); return x * (np.median(e) / np.maximum(e, 1e-6)) ** how

def ring(x, xf=0.5):
    """A loop: its end melts into what came before its beginning."""
    n = int(xf * SR); y = x[n:].copy(); a = np.linspace(0, np.pi / 2, n); y[-n:] = y[-n:] * np.cos(a) + x[:n] * np.sin(a); return y

def noise(secs, slope=0.0, seed=0):
    """Noise falling by `slope` dB an octave."""
    n = int(secs * SR); s = np.fft.rfft(np.random.default_rng(seed).standard_normal(n)); f = np.fft.rfftfreq(n, 1 / SR); s *= (np.maximum(f, 20) / 1000) ** (-slope / 6.02); return np.fft.irfft(s, n)

def shuffled(x, secs, grain=(0.25, 0.5), xf=0.06, seed=0):
    """The same sounds in another order: a crowd is still a crowd, but nobody says anything."""
    r = np.random.default_rng(seed); n = int(secs * SR); out = np.zeros(n + SR); i = 0; m = int(xf * SR); up = np.sin(np.linspace(0, np.pi / 2, m))
    while i < n:
        g = int(r.uniform(*grain) * SR) + 2 * m; a = r.integers(0, len(x) - g); p = x[a:a + g].copy(); p[:m] *= up; p[-m:] *= up[::-1]; out[i:i + g] += p[:len(out) - i]; i += g - m
    return out[:n]

def echo(secs, seed, bumps):
    """What the hills round the harbour send back: a thickening tail with a swell for each slope, duller the later it comes."""
    t = np.arange(int(secs * SR)) / SR; out = np.zeros(len(t))
    for i, (at, wide, amp, top) in enumerate(bumps):
        env = np.where(t < at, np.exp(-((t - at) / (wide * 0.35)) ** 2), np.exp(-(t - at) / wide)); out += lp(noise(secs, 0, seed + i), top) * env * amp
    return out

def through(x, ir, wet): n = len(x) + len(ir); return np.pad(x, (0, len(ir))) + wet * np.fft.irfft(np.fft.rfft(x, n) * np.fft.rfft(ir, n), n) / np.sqrt((ir ** 2).sum())

# ---------------------------------------------------------------- voices that say nothing

def pitch(x):
    """Pitch every 10 ms (0 where there is none) and level, by autocorrelation."""
    y = x[:len(x) // 4 * 4].reshape(-1, 4).mean(1); r = SR // 4; n, h = int(.04 * r), int(.01 * r); k = 1 + (len(y) - n) // h
    f = np.lib.stride_tricks.sliding_window_view(y, n)[::h][:k] * np.hanning(n); a = np.fft.irfft(np.abs(np.fft.rfft(f, 2 * n, axis=1)) ** 2, axis=1)[:, :n]
    w = np.fft.irfft(np.abs(np.fft.rfft(np.hanning(n), 2 * n)) ** 2)[:n]; a = a / np.maximum(a[:, :1], 1e-9) / (w / w[0] + 1e-3); lo, hi = r // 400, r // 70
    i = lo + np.argmax(a[:, lo:hi], 1); e = np.sqrt((f ** 2).mean(1)); return np.where((a[np.arange(k), i] > .5) & (e > e.max() * .03), r / i, 0), e

def murmur(x, count, seed):
    """Phrases made of a reader's syllables put together again in another order, joined where pitch, level and vowel nearly agree.
    The tune of talk is left, the words are not."""
    r = np.random.default_rng(seed); p, e = pitch(x); L = db(e); top = np.quantile(L, .95); s = np.convolve(L, np.hanning(9) / 4, 'same')
    dips = [i for i in range(8, len(s) - 8) if s[i] == s[i - 6:i + 7].min() and s[i] < top - 5]; units = []
    for i in dips:
        j = next((k for k in dips if k - i >= 11), None)
        if j is None or j - i > 34 or L[i:j].max() < top - 14 or (p[i:j] > 0).mean() < .4: continue
        v = p[i:j][p[i:j] > 0]; units.append((i, j, v[0], v[-1], L[max(0, i - 14):i].max() < top - 24, L[j:j + 14].max() < top - 24))
    sp = np.abs(stft(x, 960)[0]); hop = 240; tone = lambda i: np.log(sp[min(len(sp) - 1, (i * 480 + 960) // hop)][2:80:3] + 1e-4)
    first, last = [u for u in units if u[4]], [u for u in units if u[5]]; out = []; tried = 0
    while len(out) < count:
        tried += 1; want = int(r.integers(4, 11)); line = [first[r.integers(len(first))]]
        while len(line) < want:
            u = line[-1]; pool = last if len(line) == want - 1 else [v for v in units if not v[4] and not v[5]]
            cost = [abs(np.log2(v[2] / u[3])) * 3 + .06 * np.abs(tone(v[0]) - tone(u[1])).mean() + (9 if abs(v[0] - u[1]) < 25 or v in line else 0) + r.random() * .25 for v in pool]; line.append(pool[int(np.argmin(cost))])
        m = int(.018 * SR); up = np.sin(np.linspace(0, np.pi / 2, m)); y = np.zeros(m)
        for i, j, *_ in line:
            q = x[i * 480:j * 480 + m + 480].copy(); q[:m] *= up; q[-m:] *= up[::-1]; y = np.concatenate([y, np.zeros(len(q) - m)]); y[-len(q):] += q
        out.append(fade(y, .01, .06))
    return out

# ---------------------------------------------------------------- bells

def bell(strike, secs, partials, seed, clapper):
    """A cast bell from its partials (ratio to the strike note, dB, seconds to die by 60 dB), each split in two a little apart, as the
    uneven wall of a real bell does, so that the hum beats."""
    r = np.random.default_rng(seed); t = np.arange(int(secs * SR)) / SR; y = np.zeros(len(t))
    for ratio, d, die in partials:
        f = strike * ratio; split = f * r.uniform(.0006, .0018)
        for q, a in ((f, .62), (f + split, .38)): y += a * 10 ** (d / 20) * np.sin(2 * np.pi * q * t + r.uniform(0, 6.28)) * 10 ** (-3 * t / die) * (1 - np.exp(-t * q / 1.5))
    return y + clapper * lp(noise(secs, 3, seed), 2500) * np.exp(-t / .012)
# Partials of the tolling bell R04-59 of the same collection, an old one with a sharp hum note and flat prime.
OLD = [(.65, -5, 1.), (.98, -4, .62), (1.22, 0, .5), (1.52, -14, .3), (2., -7, .3), (2.93, -10, .17), (4., -15, .11), (5.2, -21, .07), (6.5, -26, .05)]

# ---------------------------------------------------------------- the files

def beats(key, times, length, ms=50, keep=.35, high=60, prep=lambda x: x, **k): x = prep(hp(read(key), high)); return [level(shot(x, t, length, **k), ms, keep=0) * 10 ** (keep * (loud(shot(x, t, length, **k), ms) - np.median([loud(shot(x, u, length, **k), ms) for u in times])) / 20) for t in times]

def steps():
    yield 'stone', beats('fs_hard', (.70, 1.51, 2.30, 2.98, 3.71, 4.35, 4.94, 5.56, 6.16, 7.80, 9.93, 10.44), .38)
    yield 'plank', beats('fs_wood1', (.35, 1.22, 2.00, 2.74, 3.72, 4.48, 7.30, 8.64, 9.52, 11.03, 11.73, 12.60), .42, high=45)
    yield 'gravel', beats('fs_leather', (53.48, 54.38, 57.13, 58.00, 58.90, 59.81, 60.70, 61.61, 62.52, 63.36, 78.08, 80.10), .34, high=80, prep=clean)
    yield 'dirt', beats('fs_walk1', (12.88, 14.69, 16.05, 16.94, 17.69, 18.56, 19.41, 20.41, 21.52), .4, high=50, prep=clean)
    yield 'mud', beats('fs_mud', (9.15, 9.78, 10.40, 11.02, 11.61, 12.26, 12.81, 13.42, 16.82, 17.68), .42, high=70, prep=lambda x: lp(clean(x), 4500), a=.03)
    yield 'snow', beats('fs_snow1', (7.75, 10.63, 12.47, 13.39, 15.42, 16.32, 32.29, 35.11, 36.96, 39.91, 47.54, 55.71), .5, high=90, prep=clean, a=.03)
    yield 'wet', beats('fs_water', (1.22, 1.91, 3.34, 3.66, 5.77, 7.21, 9.21, 10.63, 11.37, 12.05, 14.89, 19.74), .33, high=250, prep=clean, a=.012)

def horse():
    yield 'hard', beats('ho_stone3', (1.41, 2.11, 3.16, 5.14, 7.49, 8.71, 9.50, 11.67, 13.70), .23, high=70) + beats('ho_stone1', (4.87, 6.06, 9.23, 10.42), .23, high=110)
    yield 'soft', beats('ho_dirt1', (1.83, 3.61, 4.42, 5.97, 6.54, 7.06, 8.16, 9.22, 11.35, 12.14, 15.49, 17.51), .2, high=55)
    yield 'shake', beats('sl_commons', (.57, 1.16, 2.35, 2.93, 3.86, 4.46, 5.31, 5.62, 6.21, 6.56), .5, ms=100, high=900, a=.04)
    x = clean(hp(read('ho_snort'), 120)); yield 'snort', [level(shot(x, t, .55, a=.06, z=.2), 100) for t in (1.98, 4.33, 6.15, 8.50)]
    x = clean(hp(read('ho_whinny'), 200)); yield 'whinny', [level(shot(x, 10.74, 1.75, a=.05, z=.35), 100)]
    yield 'iron', ring(level(even(clean(hp(read('wh_hard1', 1.3, 13.6), 110), -10))), .6)
    yield 'earth', ring(level(even(clean(hp(read('wh_hard2', 1.2, 9.3), 90), -10))), .6)
    x = clean(hp(read('ho_snow', 1, 12), 300)); n = filt(noise(9, 3, 7), 'band', (500, 5200), 1); slow = np.interp(np.arange(len(n)) / SR, np.arange(46) * .2, rng.uniform(.55, 1, 46))
    yield 'runner', ring(level(level(n * slow) + .35 * level(shuffled(x, 9, (.1, .3), .04, 3))), .5)

def tram():
    yield 'gong', [level(shot(hp(read('tr_bell'), 200), t, d, z=d * .6), 50) for t, d in ((.29, .93), (1.25, 1.9))]
    x = clean(hp(read('tr_squeak'), 500), -20); yield 'squeal', [level(fade(x[int(a * SR):int(b * SR)], .25, .5)) for a, b in ((12.3, 14.4), (20.2, 22.4))]
    yield 'hum', ring(level(even(hp(read('tr_idle', 14, 24.5), 45), .5)), .6)
    yield 'roll', ring(level(even(hp(read('tr_clang', 3.2, 18.4), 45), .8)), .8)

def motor():
    yield 'horn20', [level(fade(clean(hp(read('mo_t', a, b), 220)), .02, .18), 100) for a, b in ((3.68, 4.42), (4.80, 5.85))]
    yield 'horn40', [level(fade(clean(hp(read('mo_truck', a, b), 220)), .02, .2), 100) for a, b in ((17.38, 18.5),)]
    # Later cars have two horns a third apart, each a buzzing plate behind a short trumpet that favours the notes about 2300 Hz, and a little flat as it begins.
    def toot(secs): t = np.arange(int(secs * SR)) / SR; t += 6e-4 * np.exp(-t / .02); return sum(np.sin(2 * np.pi * f * k * t + k * k) / k ** .8 / (1 + ((k * f - 2300) / 1400) ** 2) for f in (415, 519) for k in range(1, 16))
    yield 'horn80', [level(fade(toot(d), .012, .07), 100) for d in (.3, .75)]
    yield 't', ring(level(even(hp(read('mo_tidle', 4, 13), 60), .4)), .5)
    yield 'a', ring(level(even(hp(read('mo_a', 8.6, 16.2), 60), .4)), .5)
    yield 'minx', ring(level(even(hp(read('mo_minx', 48.6, 57.4), 60), .5)), .5)
    yield 'late', ring(level(even(lp(hp(read('mo_30', 8, 17), 45), 900), .5)), .5)
    yield 'tyre', ring(level(filt(noise(6.5, 3.5, 11), 'band', (320, 2400), 1)), .4)

def harbour():
    x = clean(hp(read('gull'), 550), -24)
    yield 'gull', [level(fade(x[int(a * SR):int(b * SR)], .02, .15), 200) for a, b in ((.03, .72), (1.0, 1.72), (2.37, 3.1), (3.32, 4.05), (4.33, 4.95), (12.5, 13.1), (14.06, 14.75), (25.0, 26.3))]
    yield 'long', [level(fade(x[int(a * SR):int(b * SR)], .04, .3), 200) for a, b in ((6.95, 11.3), (29.85, 36.2), (36.48, 42.1), (19.5, 22.4))]
    yield 'creak', [level(fade(clean(hp(read(k), 90))[int(a * SR):int(b * SR)], .08, (b - a) * .4), 200) for k, a, b in (('cr_dock', 1.88, 2.55), ('cr_dock', 4.0, 5.9), ('cr_dock', 5.86, 8.2), ('cr_boat', .97, 2.5), ('cr_boat', 3.25, 4.9), ('cr_old', 2.62, 3.42), ('cr_old', 3.3, 4.6))]
    yield 'lap', ring(level(even(clean(hp(read('wa_pier', 2, 31), 60), -8), 3, .5)), 1.5)
    yield 'slap', ring(level(even(clean(hp(read('wa_wood', 4, 26), 90), -10), 2, .4)), 1.)
    yield 'steam', ring(level(even(hp(read('st_barge', 4, 14.2), 50), .8)), .46)
    # The tape was a loop of 12.913 s itself, so it joins at that length without a seam.
    x = even(hp(read('bo_putt', 18, 38), 55), 1.3, .5); yield 'putt', ring(level(x[int(3.45 * SR):int(16.4633 * SR)]), .1)

def whistles():
    x = clean(hp(read('st_boat'), 100)); yield 'whistle', [level(fade(x[int(a * SR):int(b * SR)], .02, .7), 200) for a, b in ((.6, 3.8), (17.95, 21.4), (36.15, 40.3))]
    yield 'train', [level(fade(clean(hp(read(k), 300))[int(a * SR):int(b * SR)], .03, z), 200) for k, a, b, z in (('tn_long', 2.6, 10.9, .7), ('tn_high', 8.76, 9.95, .5), ('tn_high', 10.9, 12.5, .7), ('tn_high', 19.22, 21.7, .8))]

def horns():
    ship, dock = clean(hp(read('fo_ship'), 90)), [clean(hp(hp(read('fo_dock'), f), f)) for f in (95, 140, 180)]
    def of(*cuts): return [level(fade(x[int(a * SR):int(b * SR)], .04, z), 200) for x, a, b, z in cuts]
    # Four ships, at 140, 188, 235 and 462 Hz.
    yield 'blow', of((dock[0], 1.66, 5.9, .4), (dock[1], 6.6, 10.35, .5), (dock[2], 25.03, 27.6, .3), (ship, 12.85, 17.3, .6))
    yield 'toot', of((dock[0], 32.2, 32.95, .2), (dock[1], 8.5, 9.2, .2), (dock[2], 25.03, 25.7, .2), (ship, 3.64, 4.95, .5))
    yield 'diesel', [level(fade(clean(hp(read('tn_diesel'), 200))[int(a * SR):int(b * SR)], .03, .4), 200) for a, b in ((.6, 5.7), (25.1, 29.5))]

def town():
    b = clean(hp(read('do_bark'), 170)); d = clean(hp(read('do_large'), 200))
    yield 'bark', [level(shot(b, t, n, a=.02, z=.12), 100) for t, n in ((4.75, .35), (6.0, .6), (7.9, .55), (9.7, .6), (11.9, .35), (14.0, .35), (19.1, .65))] + [level(shot(d, t, n, a=.02, z=.12), 100) for t, n in ((.53, .6), (3.47, .4), (4.98, .4), (5.54, .4), (6.25, .4), (8.55, .95))]
    yield 'anvil', beats('hm_anvil', (8.76, 9.63, 10.47, 11.84, 12.59, 13.10, 13.72, 14.65, 16.43, 18.58), .5, high=300, z=.35)
    knock = beats('hm_chisel', (.35, 1.00, 1.64, 4.16, 5.21, 5.73, 6.17, 7.94, 8.41, 9.85), .4, high=90)
    yield 'chisel', [level(hp(x, 700), 50) for x in knock[:8]]
    # A cooper's driver on a hoop: the wooden knock, with the hollow of the cask under it.
    drum = lp(hp(read('hm_barrel'), 90), 900); yield 'cask', [level(np.pad(lp(x, 3200), (0, int(.05 * SR)))[:int(.42 * SR)] + 1.1 * level(shot(drum, t, .42), 50)[:int(.42 * SR)], 50) for x, t in zip([level(k, 50) for k in knock], (.14, 1.40, 2.69, 4.15, 5.47, 6.87, 8.25, 9.58, 10.92, 12.24))]
    x = clean(np.concatenate([hp(read('ki_out', a, b), 350) for a, b in ((1.2, 17.8), (20, 46.5))])); yield 'child', [level(fade(shuffled(x, n, (.22, .42), .035, 40 + i), .05, .3), 200) for i, n in enumerate((1.3, 2.1, 1.1, 1.8, 2.6, 1.5, 2.2, 1.2))]
    for k, name, seed in (('li_sue', 'woman1', 3), ('li_betty', 'woman2', 4), ('li_david', 'man1', 5), ('li_scott', 'man2', 6)): yield name, [level(lp(hp(p, 130), 3400), 200) for p in murmur(hp(read(k), 70), 7, seed)]
    yield 'far', ring(level(even(even(shuffled(lp(hp(read('to_west', 1, 58), 90), 2200), 25, (.35, .8), .12, 9), 1.5), .12, .6)), 1.)
    yield 'cars', ring(level(even(lp(hp(read('mo_city', 24, 62), 60), 1800), 3, .6)), 2.)

def yard():
    x = clean(hp(read('he_cluck'), 380), -20); yield 'hen', [level(fade(x[int(a * SR):int(b * SR)], .03, .12), 100) for a, b in ((.25, 1.3), (2.3, 3.2), (3.34, 4.75), (5.15, 5.95), (7.15, 7.95), (8.5, 9.35), (9.75, 11.0), (11.9, 12.55), (13.55, 14.4), (15.55, 16.75))]
    yield 'cock', [level(fade(clean(hp(read(k), 380), -20)[int(a * SR):int(b * SR)], .03, .25), 200) for k, a, b in (('co_crow', .38, 2.75), ('co_gold', 7.6, 10.25))]
    x = clean(hp(read('go_calls'), 160), -20); yield 'goat', [level(fade(x[int(a * SR):int(b * SR)], .03, .2), 200) for a, b in ((.08, .85), (1.75, 2.6), (2.9, 3.75), (4.7, 5.75), (6.4, 7.4), (13.05, 14.0), (14.98, 15.7))]

def birds():
    def of(key, low, *spans): x = clean(clean(hp(hp(read(key), low), low), -14, .25, 2.5), -14, .25, 2.5); return [level(fade(x[int(a * SR):int(b * SR)], .02, .12), 200) for a, b in spans]
    yield 'robin', of('ro_ottawa', 1900, (3.38, 6.5), (7.9, 10.6), (13.9, 16.05), (19.1, 21.)) + of('ro_cove', 1900, (1.5, 4.35))
    yield 'sparrow', of('sp_edin', 2100, (.84, 1.2), (1.58, 2.4), (2.54, 2.98), (5.78, 6.9)) + of('sp_york', 2300, (.28, .7), (4., 4.45), (5.34, 6.6), (7.66, 8.5))
    yield 'coo', of('pi_coo', 170, (.78, 2.95), (3.44, 5.45), (5.94, 8.05), (8.58, 10.5), (12.08, 13.95))

def rain():
    yield 'roof', ring(level(even(hp(read('ra_roof', 4, 22), 120), 1.)), 1.)
    yield 'road', ring(level(even(hp(read('ra_hard', 3, 20.5), 200), 1.)), 1.)
    yield 'gutter', ring(level(even(clean(hp(read('ra_trickle', 8, 24), 250), -14), 1.5, .6)), 1.)

def far():
    air = lambda x, top: lp(lp(x, top), top * 1.6)
    c4 = 261.6; long = [(r, d, 13. * s) for r, d, s in OLD]; short = [(r, d, 8.5 * s) for r, d, s in OLD]; town = echo(2.4, 50, ((.12, .25, 1, 2500), (.7, .3, .35, 1500), (1.5, .4, .2, 1000)))
    yield 'great', [level(fade(through(air(bell(c4, 12, long, 1, .5), 2200), town, .22)[:12 * SR], .002, 3), 200)]
    yield 'angelus', [level(fade(through(air(bell(c4 * 9 / 8, 7, short, 2, .5), 2400), town, .22)[:7 * SR], .002, 2), 200)]
    yield 'ship', [level(fade(bell(1046, 2.6, [(1, 0, 2.6), (1.66, -5, 1.8), (2.38, -9, 1.2), (3.6, -14, .7)], 4, .4), .001, 1), 50)]
    hills = echo(7, 60, ((.35, .3, 1, 900), (1.1, .5, .5, 700), (2.6, .8, .6, 520), (4.6, .9, .22, 400)))
    x = read('gn_shot'); g = lp(fade(hp(x[int(.415 * SR):int(1.5 * SR)], 28), .002, .8), 1100); g *= 1 + 2.5 * np.exp(-np.arange(len(g)) / SR / .08); yield 'gun', [level(fade(through(g, hills, .32)[:int(7.5 * SR)], .002, 2.5), 200)]
    # A diaphone lets go of its note with a grunt: the piston slows as the air is shut off, and the pitch falls.
    h = hp(read('fo_echo'), 60); m = int(.12 * SR); up = np.sin(np.linspace(0, np.pi / 2, m)); slow = 2.2 + np.cumsum(np.linspace(1, .45, int(.5 * SR))) / SR
    def blast(secs): a = h[int(.06 * SR):int((.06 + secs - .4) * SR)].copy(); g = np.interp(slow * SR, np.arange(len(h)), h) * np.linspace(1, .5, len(slow)); g[:m] *= up; a[-m:] *= up[::-1]; y = np.concatenate([a, np.zeros(len(g) - m)]); y[-len(g):] += g; return fade(y, .05, .12)
    t = np.arange(int(2 * SR)) / SR; yield 'electric', [level(fade(through(air(fade(sum(a * np.sin(2 * np.pi * 370 * k * t) for k, a in ((1, 1), (2, .2), (3, .12))), .06, .1), 1400), hills, .2)[:int(5 * SR)], .03, 1.5), 400)]
    yield 'diaphone', [level(fade(through(air(blast(d), 1200), hills, .2)[:int((d + 3.5) * SR)], .03, 1.8), 400) for d in (3.5, 2.5)]

FILES = {f.__name__: f for f in (steps, horse, tram, motor, harbour, whistles, horns, town, yard, birds, rain, far)}

# ---------------------------------------------------------------- writing

def main():
    global now
    index = json.load(open(f'{OUT}/cuts.json')) if os.path.exists(f'{OUT}/cuts.json') else {}
    note = {f['file'][:-4]: f for f in json.load(open(f'{OUT}/LICENSES.json'))['files']} if os.path.exists(f'{OUT}/LICENSES.json') else {}
    for name in sys.argv[3:] or FILES:
        now = name; t = np.arange(int(HEAD * SR)) / SR; parts = [.6 * np.exp(-((t - TICK) / .0004) ** 2) * np.cos(2 * np.pi * 1500 * (t - TICK))]; at = HEAD; shots, loops = {}, {}
        for what, cut in FILES[name]():
            if isinstance(cut, list):
                shots[what] = []
                for x in cut: shots[what].append([round(at, 4), round(len(x) / SR, 4)]); parts += [x, np.zeros(int(GAP * SR))]; at += len(parts[-2]) / SR + len(parts[-1]) / SR
            else:
                w = int(WRAP * SR); loops[what] = [round(at + WRAP, 4), round(at + WRAP + len(cut) / SR, 4)]; parts += [cut[-w:], cut, cut[:w], np.zeros(int(GAP * SR))]; at += sum(map(len, parts[-4:])) / SR
        y = np.concatenate(parts); path = f'{OUT}/{name}.m4a'
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-ar', str(RATE), '-c:a', 'aac_at', '-b:a', '48k', '-map_metadata', '-1', '-movflags', '+faststart', path], input=y.astype(np.float32).tobytes(), check=True)
        index[name] = {'shots': shots, 'loops': loops}; note[name] = {'file': f'{name}.m4a', 'from': [credit(k) for k in sorted(used.get(name, ()))]}
        print(f'{name}: {at:.1f} s, {os.path.getsize(path) / 1024:.0f} KB')
    json.dump({k: index[k] for k in FILES if k in index}, open(f'{OUT}/cuts.json', 'w'), separators=(',', ':'))
    json.dump({'about': 'Short cuts made by web/src/world/modules/sound/cut.py: trimmed, cleaned of hiss, brought to one loudness, turned into loops. '
        'Voices are syllables of public-domain readings put together in another order, so that nothing is said. '
        'The church bells, the ship\'s bell and the electric fog horn in far.m4a, the tyre noise and the later horn in motor.m4a and most of the sleigh runner in horse.m4a are synthesised for this site.',
        'files': [note[k] for k in FILES if k in note]}, open(f'{OUT}/LICENSES.json', 'w'), indent=1, ensure_ascii=False)

def credit(key):
    if key in OTHERS: url, _, title, author, licence, page = OTHERS[key]
    else: item, name = SOURCES[key]; url, title, author, licence, page = address(key), name.rsplit('.', 1)[0].split('/')[-1].replace('_CS_USC', ''), USC, CC0, f'https://archive.org/details/{item}'
    return {'title': title, 'author': author, 'licence': licence, 'licence_url': 'https://creativecommons.org/publicdomain/' + ('zero/1.0/' if licence == CC0 else 'mark/1.0/'), 'address': url, 'page': page}

main()
