"""Fill a work folder with Microsoft Rocketbox avatars, clips and the horse (MIT licence, Copyright (c) 2020 Microsoft) and read them into .npz files.

    python3 -I fetch_rocketbox.py WORK                                     what people.py and horse.py use now (about 1 GB)
    python3 -I fetch_rocketbox.py WORK Male_Adult_05 m_walk_stroll_01      more avatars, animals or clips, by name
    python3 -I fetch_rocketbox.py WORK --list                              all there is: 115 people, 25 animals, 466 clips

Files come one at a time from github.com/microsoft/Microsoft-Rocketbox; an avatar is 40 to 240 MB, nearly all of it TGA pictures. What is there already is left alone,
so several people can share one WORK folder. Blender (set BLENDER if it is not in /Applications) only reads the FBX files, with its settings kept inside WORK.
WORK/dl/rocketbox/avatars/NAME/ pictures and FBX, WORK/dl/rocketbox/anims/ clips, WORK/npz/ and WORK/npz/clips/ what the tailor reads.
"""
import json, os, re, subprocess, sys, urllib.parse, urllib.request

REPO, HEAD = 'microsoft/Microsoft-Rocketbox', {'User-Agent': 'Mozilla/5.0 (compatible; asset-fetch)'}
NEEDED = '''Delivery_Male_01 Gardener_Male_01 Male_Adult_03 Male_Adult_05 Male_Adult_13 Male_Adult_14 Male_Child_01 Male_Child_02 Female_Adult_02 Female_Adult_15 Female_Adult_17 Horse_Brown_01
m_walk_neutral_01 m_walk_neutral_02 m_walk_slow_01 m_idle_neutral_01 m_idle_neutral_02 m_idle_neutral_03 m_gestic_talk_neutral_01 m_gestic_talk_neutral_02 m_gestic_talk_relaxed_01 f_walk_slow_01 f_idle_neutral_01 f_gestic_talk_neutral_01'''.split()
BLENDER = os.environ.get('BLENDER', '/Applications/Blender.app/Contents/MacOS/Blender')


def get(url, size=None, path=None):
    with urllib.request.urlopen(urllib.request.Request(url, headers=HEAD), timeout=180) as r: b = r.read()
    if size is not None and len(b) != size: raise SystemExit(f'{url}: {len(b)} bytes, expected {size}')
    if path: open(path + '.part', 'wb').write(b); os.replace(path + '.part', path)
    return b


def main():
    work, *names = sys.argv[1:]; work = os.path.abspath(work); box, npz = f'{work}/dl/rocketbox', f'{work}/npz'; [os.makedirs(d, exist_ok=True) for d in (f'{box}/avatars', f'{box}/anims', f'{npz}/clips', f'{work}/blender_user')]
    if not os.path.exists(f'{box}/tree.json'): get(f'https://api.github.com/repos/{REPO}/git/trees/master?recursive=1', path=f'{box}/tree.json')
    bodies, clips = {}, {}
    for e in json.load(open(f'{box}/tree.json'))['tree']:
        if e['type'] != 'blob' or e['path'].endswith('.meta'): continue
        if m := re.match(r'Assets/(?:Avatars/\w+|Animals)/(\w+)/(?:Export|Textures)/([\w.-]+)$', e['path']):
            if not m[2].endswith('_facial.fbx'): bodies.setdefault(m[1], []).append((e['path'], e['size'], m[2]))
        elif m := re.match(r'Assets/Animations/\w+/([\w-]+)\.max\.fbx$', e['path']): clips[m[1]] = (e['path'], e['size'])
    if '--list' in names: print('bodies:', *sorted(bodies), '\n\nclips:', *sorted(clips)); return
    new = []
    for n in names or NEEDED:
        if n in bodies: d = f'{box}/avatars/{n}'; todo = [(p, s, f'{d}/{f}') for p, s, f in bodies[n]]
        elif n in clips: d = f'{box}/anims'; todo = [(*clips[n], f'{d}/{n}.fbx')]
        else: raise SystemExit(f'{n}: no avatar, animal or clip of that name; see --list')
        os.makedirs(d, exist_ok=True)
        for p, s, f in todo:
            if not (os.path.exists(f) and os.path.getsize(f) == s): get(f'https://raw.githubusercontent.com/{REPO}/master/{urllib.parse.quote(p)}', s, f); print(f'{s / 1e6:7.1f} MB  {p}', flush=True)
        if not os.path.exists(f'{npz}/{n}.npz' if n in bodies else f'{npz}/clips/{n}.npz'): new.append(n)
    def run(*a):
        r = subprocess.run([BLENDER, '--background', '--factory-startup', '--python-exit-code', '1', '--python', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'extract_rocketbox.py'), '--', *a], env={**os.environ, 'BLENDER_USER_RESOURCES': f'{work}/blender_user'}, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
        if r.returncode: raise SystemExit(r.stdout[-3000:])
    for n in new:
        if n in bodies: run('avatar', f'{box}/avatars/{n}', f'{npz}/{n}.npz')
    if c := [n for n in new if n in clips]: run('clips', f'{box}/anims', f'{npz}/clips', *c)
    print(f'ready: {len(new)} read into {npz}')


if __name__ == '__main__': main()
