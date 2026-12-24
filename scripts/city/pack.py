"""Turns the painted pictures and the kit into the files the game loads: src/assets/city/. python pack.py

Each picture goes out twice: 1024 px for high graphics, 512 px (".s") for medium and low."""
import json, os, shutil
from PIL import Image
from tex import WORK, OUT

HERE = os.path.dirname(os.path.abspath(__file__))
LAYERS = json.load(open(f'{HERE}/layers.json'))['layers']


def main():
    total = {'': 0, '.s': 0}
    means = {}
    atlas = {}
    for l in LAYERS:
        name = l['name']
        col, nrm = Image.open(f'{WORK}/{name}_col.png').convert('RGB'), Image.open(f'{WORK}/{name}_nrm.png').convert('RGB')
        for s, n in (('', 1024), ('.s', 512)):
            a, b = (im if im.width == n else im.resize((n, n), Image.BOX) for im in (col, nrm))
            files = f'{OUT}/{name}_col{s}.webp', f'{OUT}/{name}_nrm{s}.jpg'
            a.save(files[0], quality=80, method=6)
            b.save(files[1], quality=80 if s else 78, subsampling=0, optimize=True)
            total[s] += sum(os.path.getsize(f) for f in files)
        means[name] = '%02x%02x%02x' % col.resize((1, 1), Image.BOX).getpixel((0, 0))
        page = f'{WORK}/{name}.json'
        if os.path.exists(page):
            for k, r in json.load(open(page)).items():
                atlas[k] = [name, r['x'], r['y'], r['w'], r['h'], round(r['mw'], 3), round(r['mh'], 3)]
    shutil.copy(f'{WORK}/kit.bin', f'{OUT}/kit.bin')
    # What the code needs to know of the pictures: the surfaces in order, and where each picture lies on its page.
    with open(f'{OUT}/pictures.json', 'w') as f:
        f.write('{\n "layers": [\n' + ',\n'.join('  ' + json.dumps({**l, 'mean': means[l['name']]}) for l in LAYERS) + '\n ],\n "atlas": {\n' + ',\n'.join(f'  "{k}": {json.dumps(v)}' for k, v in atlas.items()) + '\n }\n}\n')
    print('full %.2f MB, small %.2f MB, kit %.2f MB' % (total[''] / 1e6, total['.s'] / 1e6, os.path.getsize(f'{OUT}/kit.bin') / 1e6))


if __name__ == '__main__':
    main()
