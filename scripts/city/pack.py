"""Turns the painted pictures and the pieces into the files the game loads: src/assets/city/. python pack.py

Each picture goes out twice: 1024 px for high graphics, 512 px (".s") for medium and low. What was not painted here (no file in
WORK) stays as it is in the game, so one page can be changed without painting the whole city again."""
import json, os, shutil, subprocess
from PIL import Image
from tex import WORK, OUT

HERE = os.path.dirname(os.path.abspath(__file__))
LANGS = ('tr', 'en')
LAYERS = json.load(open(f'{HERE}/layers.json'))['layers']


def main():
    total = {'': 0, '.s': 0}
    now = json.load(open(f'{OUT}/pictures.json')) if os.path.exists(f'{OUT}/pictures.json') else {'layers': [], 'atlas': {}}
    means = {l['name']: l['mean'] for l in now['layers']}
    atlas = {}
    new = []
    for l in LAYERS:
        name = l['name']
        page = f'{WORK}/{name}.json'
        # A page with words on it comes once for each language; the game loads the one it is played in.
        for file in [f'{name}-{lang}' for lang in LANGS] if l.get('spoken') else [name]:
            files = {s: (f'{OUT}/{file}_col{s}.webp', f'{OUT}/{file}_nrm{s}.jpg') for s in ('', '.s')}
            if not os.path.exists(f'{WORK}/{file}_col.png'):
                continue
            new.append(file)
            col, nrm = Image.open(f'{WORK}/{file}_col.png').convert('RGB'), Image.open(f'{WORK}/{file}_nrm.png').convert('RGB')
            for s, n in (('', 1024), ('.s', 512)):
                a, b = (im if im.width == n else im.resize((n, n), Image.BOX) for im in (col, nrm))
                a.save(files[s][0], quality=80, method=6)
                b.save(files[s][1], quality=80 if s else 78, subsampling=0, optimize=True)
            means[name] = '%02x%02x%02x' % col.resize((1, 1), Image.BOX).getpixel((0, 0))
        if l['kind'] in ('painted', 'cutout'):
            pass                        # props.py has already written its places into the pieces
        elif os.path.exists(page):
            for k, r in json.load(open(page)).items():
                atlas[k] = [name, r['x'], r['y'], r['w'], r['h'], round(r['mw'], 3), round(r['mh'], 3)]
        else:
            atlas.update({k: r for k, r in now['atlas'].items() if r[0] == name})
        for s in total:
            total[s] += sum(os.path.getsize(f) for f in files[s])
    for k in ('kit', 'props'):
        if os.path.exists(f'{WORK}/{k}.bin'):
            shutil.copy(f'{WORK}/{k}.bin', f'{OUT}/{k}.bin')
            new.append(f'{k}.bin')
    subprocess.run(['node', f'{HERE}/shades.mjs'], check=True)
    # What the code needs to know of the pictures: the surfaces in order, and where each picture lies on its page.
    with open(f'{OUT}/pictures.json', 'w') as f:
        f.write('{\n "layers": [\n' + ',\n'.join('  ' + json.dumps({**l, 'mean': means[l['name']]}) for l in LAYERS) + '\n ],\n "atlas": {\n' + ',\n'.join(f'  "{k}": {json.dumps(v)}' for k, v in atlas.items()) + '\n }\n}\n')
    print('new:', *new)
    print('full %.2f MB, small %.2f MB, pieces %.2f MB' % (total[''] / 1e6, total['.s'] / 1e6, sum(os.path.getsize(f'{OUT}/{k}.bin') for k in ('kit', 'props')) / 1e6))


if __name__ == '__main__':
    main()
