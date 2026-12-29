"""Make the vehicle models: Blender --background --python build.py -- [names...]
Writes web/public/models/vehicles/<name>.glb. With no names, makes everything."""
import importlib, os, sys, time
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE); sys.dont_write_bytecode = True
import numpy as np
from kit import openness, place
from pack import Pack

OUT = os.path.join(HERE, '../../../web/public/models/vehicles'); FILES = ['carts', 'loads', 'wagons', 'winter', 'tram', 'tram26', 'early', 'motors']


def where(m, name):
    """Every place a part stands in the assembled vehicle, as matrices."""
    out = [place(*(list(p[:3]) + [0]), pitch=p[3] if len(p) > 3 else 0) if len(p) < 5 else place(*p[:3], yaw=p[4], pitch=p[3]) for p in m.get('at', {}).get(name, [])]
    for w in m.get('wheels', []):
        if w[0] == name: out.append(place(w[1], w[2], w[3] if len(w) > 3 else m['radius'], yaw=0 if w[2] >= 0 else 180))
    return out or [np.eye(4)]


def make(m):
    t0 = time.time(); spec = {k: v for k, v in m.items() if k != 'parts'} | dict(parts=list(m['parts'])); pack = Pack(spec); say = []
    for d in (2, 1, 0):
        b = {k: f(d) for k, f in m['parts'].items()}; loose = set(m.get('loose', ())); stand = [(b[k], M, i == 0) for k in b if b[k].tris and k not in loose for i, M in enumerate(where(m, k))]
        if stand: openness(stand, ground=m.get('ground', True))
        for k in loose: openness([(b[k], place(), True)], ground=False)
        n = {k: pack.part(f'{k}.{d}', b[k])[0] for k in b if b[k].tris}; tot = sum(n[k] * (len(where(m, k)) if k not in loose else 1) for k in n); say.append(f'{tot}' if not loose else str(n))
    size = pack.save(f'{OUT}/{m["name"]}.glb'); print(f'{m["name"]:18s} triangles {" / ".join(say)}   {size / 1024:.0f} KB   {time.time() - t0:.1f} s', flush=True)


if __name__ == '__main__':
    want = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []; os.makedirs(OUT, exist_ok=True)
    for f in FILES:
        if not os.path.exists(f'{HERE}/{f}.py'): continue
        for m in importlib.import_module(f).MODELS:
            if not want or m['name'] in want or f in want: make(m)
