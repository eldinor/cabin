"""Fetch the eight original exported terrain layers for the local Lite reference page."""
from pathlib import Path
import gzip
import json
import subprocess
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / 'public/pg-plants/terrain'
BASE = 'https://repo.babylontoolkit.com/urpsamples/'


def fetch(uri, target):
    if not target.exists():
        target.parent.mkdir(parents=True, exist_ok=True)
        temporary = target.with_suffix(target.suffix + '.download')
        subprocess.run(['curl.exe', '-fLsS', '--retry', '2', BASE + uri, '-o', str(temporary)], check=True)
        raw = temporary.read_bytes()
        target.write_bytes(gzip.decompress(raw) if raw[:2] == b'\x1f\x8b' else raw)
        temporary.unlink()
    return target.read_bytes()


def prepare():
    cached = ROOT / 'artifacts/terrain-reference.gltf.gz'
    data = fetch('terraindemo_optimized.gz.gltf', cached)
    source = json.loads(gzip.decompress(data) if data[:2] == b'\x1f\x8b' else data)
    layers = {}
    for node in source['nodes']:
        for component in node.get('extras', {}).get('metadata', {}).get('components', []):
            if component.get('klass') != 'TOOLKIT.TerrainBuilder':
                continue
            terrain = component['properties']
            for layer in terrain['layers']:
                if layer['name'] in layers:
                    continue
                record = dict(layer)
                record['tileMetres'] = [terrain['size'][0] / layer['st'][0], terrain['size'][2] / layer['st'][1]]
                record['sourceFiles'] = {}
                record['dimensions'] = {}
                for channel in ['albedo', 'normal', 'mask']:
                    if not layer.get(channel):
                        continue
                    uri = layer[channel]
                    target = PUBLIC / Path(uri).name
                    fetch(uri, target)
                    with Image.open(target) as image:
                        image.verify()
                    with Image.open(target) as image:
                        record['dimensions'][channel] = list(image.size)
                    record['sourceFiles'][channel] = uri
                    record[channel] = target.name
                layers[layer['name']] = record
                print(layer['name'], record['tileMetres'], record['dimensions'], flush=True)
    PUBLIC.mkdir(parents=True, exist_ok=True)
    (PUBLIC / 'layers.json').write_text(json.dumps(dict(version=1, source=BASE + 'terraindemo_optimized.gz.gltf',
        encoding='Original exported JPEGs; no resize or re-encoding', layers=list(layers.values())), indent=2), encoding='utf8')
    print(f'{len(layers)} layers, {sum(len(l["dimensions"]) for l in layers.values())} original maps')


if __name__ == '__main__':
    prepare()
