"""Prepare a selected Poly Haven ground trial at 2K, WebP quality 80."""
from pathlib import Path
from PIL import Image
import hashlib
import json
import subprocess
import argparse

ROOT = Path(__file__).resolve().parents[1]
ASSETS = {
    'forest_ground_06': ('forest-ground-06', 2.1, 'Charlotte Baglioni'),
    'brown_mud_leaves_01': ('brown-mud-leaves-01', 1.3, 'Rob Tuytel'),
}


def fetch(url, target):
    if not target.exists():
        target.parent.mkdir(parents=True, exist_ok=True)
        temporary = target.with_suffix(target.suffix + '.download')
        subprocess.run(['curl.exe', '-fLsS', '--retry', '2', url, '-o', str(temporary)], check=True)
        temporary.replace(target)
    return target.read_bytes()


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('asset', nargs='?', default='forest_ground_06', choices=ASSETS)
    asset = parser.parse_args().asset
    folder, tile, author = ASSETS[asset]
    CACHE = ROOT / f'artifacts/{folder}-source'
    OUT = ROOT / f'public/pg-plants/{folder}'
    files = json.loads(fetch(f'https://api.polyhaven.com/files/{asset}', CACHE / 'files.json'))
    OUT.mkdir(parents=True, exist_ok=True)
    records = []
    for aliases, channel in [(['Diffuse', 'diff'], 'color'), (['nor_gl'], 'normal'), (['arm'], 'arm'), (['Displacement', 'disp'], 'height')]:
        key = next(key for key in aliases if key in files)
        entry = files[key]['2k']['png']
        path = CACHE / Path(entry['url']).name
        raw = fetch(entry['url'], path)
        assert hashlib.md5(raw).hexdigest() == entry['md5'], f'Checksum mismatch: {path.name}'
        picture = Image.open(path)
        assert picture.size == (2048, 2048)
        # Preserve scalar 16-bit displacement range when converting to browser-friendly 8-bit.
        if channel == 'height' and picture.mode in ['I;16', 'I', 'I;16B']:
            picture = picture.point(lambda v: v / 257).convert('L')
        else:
            picture = picture.convert('RGB' if channel != 'height' else 'L')
        if channel == 'height':
            extrema = picture.getextrema()
        target = OUT / f'{channel}.webp'
        picture.save(target, format='WEBP', quality=80, method=6, exact=True)
        decoded = Image.open(target)
        assert decoded.size == (2048, 2048) and decoded.format == 'WEBP'
        records.append(dict(channel=channel, source=entry['url'], dimensions=list(picture.size),
                            sourceBytes=len(raw), bytes=target.stat().st_size))
        print(channel, target.stat().st_size, flush=True)
    manifest = dict(source=f'https://polyhaven.com/a/{asset}', author=author, license='CC0',
                    size=2048, quality=80, tileMetres=tile, heightRange=[extrema[0]/255, max(1, extrema[1]-extrema[0])/255],
                    reliefMetres=.04, maps=records)
    (OUT / 'manifest.json').write_text(json.dumps(manifest, indent=2), encoding='utf8')
