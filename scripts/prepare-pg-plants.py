"""Extract a small Lite-compatible plant test asset from the supplied Toolkit demo.
Uses Python's standard library and curl; no Unity runtime.
Source content remains reference material; no redistribution licence is assumed.
"""
from pathlib import Path
import copy
import gzip
import json
import struct
import subprocess

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / 'artifacts'
OUT = ROOT / 'public/pg-plants'
BASE = 'https://repo.babylontoolkit.com/urpsamples/'


def download(url, target):
    if not target.exists():
        target.parent.mkdir(parents=True, exist_ok=True)
        subprocess.run(['curl.exe', '-fLsS', url, '-o', str(target)], check=True)
    raw = target.read_bytes()
    return gzip.decompress(raw) if raw[:2] == b'\x1f\x8b' else raw


def prepare():
    OUT.mkdir(parents=True, exist_ok=True)
    source = json.loads(download(BASE + 'terraindemo_optimized.gz.gltf', CACHE / 'terrain-reference.gltf.gz'))
    binary = download(BASE + source['buffers'][0]['uri'], CACHE / 'terrain-reference.bin.gz')
    assert len(binary) == source['buffers'][0]['byteLength']
    doc = dict(asset={'version': '2.0', 'generator': 'Cabin reference plant extractor'},
               extensionsUsed=['KHR_draco_mesh_compression', 'KHR_texture_basisu'],
               extensionsRequired=['KHR_draco_mesh_compression', 'KHR_texture_basisu'],
               buffers=[{}], bufferViews=[], accessors=[], images=[], textures=[],
               samplers=[{'magFilter': 9729, 'minFilter': 9987, 'wrapS': 10497, 'wrapT': 10497}],
               materials=[], meshes=[], nodes=[], scenes=[{'nodes': []}], scene=0)
    output = bytearray()
    views, accessors, textures, materials = {}, {}, {}, {}

    def view(index):
        if index not in views:
            old = source['bufferViews'][index]
            offset = old.get('byteOffset', 0)
            data = binary[offset:offset + old['byteLength']]
            output.extend(b'\0' * (-len(output) % 4))
            views[index] = len(doc['bufferViews'])
            doc['bufferViews'].append({'buffer': 0, 'byteOffset': len(output), 'byteLength': len(data)})
            output.extend(data)
        return views[index]

    def accessor(index):
        if index not in accessors:
            record = copy.deepcopy(source['accessors'][index])
            if 'bufferView' in record:
                record['bufferView'] = view(record['bufferView'])
            assert 'sparse' not in record
            accessors[index] = len(doc['accessors'])
            doc['accessors'].append(record)
        return accessors[index]

    def texture(index):
        if index not in textures:
            record = source['textures'][index]
            image = source['images'][record['source']]
            uri = image['uri']
            path = OUT / 'textures' / Path(uri).name
            data = download(BASE + uri, path)
            # Content-Encoding gzip may also be used for texture files.
            if path.read_bytes()[:2] == b'\x1f\x8b':
                path.write_bytes(data)
            assert data[:4] == b'\xabKTX', f'Not a KTX2 texture: {uri}'
            image_index = len(doc['images'])
            doc['images'].append({'uri': 'textures/' + path.name, 'name': image.get('name', path.stem)})
            textures[index] = len(doc['textures'])
            doc['textures'].append({'sampler': 0, 'extensions': {'KHR_texture_basisu': {'source': image_index}}})
        return textures[index]

    def material(index):
        if index not in materials:
            original = source['materials'][index]
            metadata = original['extras']['metadata']
            custom = list(metadata['customTextures'].values())
            color, normal, mask, thickness = [texture(t['index']) for t in custom[:4]]
            materials[index] = len(doc['materials'])
            doc['materials'].append(dict(name=original['name'], alphaMode='MASK',
                alphaCutoff=original.get('alphaCutoff', .45), doubleSided=True,
                pbrMetallicRoughness=dict(baseColorTexture={'index': color},
                    baseColorFactor=original.get('pbrMetallicRoughness', {}).get('baseColorFactor', [1, 1, 1, 1]),
                    metallicFactor=0, roughnessFactor=1,
                    metallicRoughnessTexture={'index': mask}),
                normalTexture={'index': normal},
                extras={'unityMaskChannels': 'R metallic, G AO, B detail, A smoothness',
                        'thicknessTexture': thickness, 'sourceMaterial': metadata['customMaterial']}))
        return materials[index]

    descriptors = []
    for mesh_index in [9, 10, 11, 67, 68, 69]:
        old = source['meshes'][mesh_index]
        primitives = []
        for p in old['primitives']:
            draco = copy.deepcopy(p['extensions']['KHR_draco_mesh_compression'])
            draco['bufferView'] = view(draco['bufferView'])
            primitives.append(dict(attributes={k: accessor(v) for k, v in p['attributes'].items()},
                indices=accessor(p['indices']), material=material(p['material']),
                extensions={'KHR_draco_mesh_compression': draco}))
        index = len(doc['meshes'])
        doc['meshes'].append({'name': old['name'], 'primitives': primitives})
        doc['nodes'].append({'name': old['name'], 'mesh': index})
        doc['scenes'][0]['nodes'].append(index)
        position = source['accessors'][old['primitives'][0]['attributes']['POSITION']]
        descriptors.append(dict(name=old['name'], height=position['max'][1],
            triangles=sum(source['accessors'][p['indices']]['count'] // 3 for p in old['primitives']),
            min=position['min'], max=position['max']))
    doc['buffers'][0]['byteLength'] = len(output)
    output.extend(b'\0' * (-len(output) % 4))
    # External KTX2 images resolve relative to this compact GLB.
    encoded = json.dumps(doc, separators=(',', ':')).encode()
    encoded += b' ' * (-len(encoded) % 4)
    raw = struct.pack('<III', 0x46546C67, 2, 28 + len(encoded) + len(output))
    raw += struct.pack('<II', len(encoded), 0x4E4F534A) + encoded
    raw += struct.pack('<II', len(output), 0x004E4942) + output
    (OUT / 'plants.glb').write_bytes(raw)
    for filename in ['draco_decoder.js', 'draco_decoder.wasm']:
        download('https://www.gstatic.com/draco/versioned/decoders/1.5.7/' + filename, OUT / 'decoder' / filename)
    (OUT / 'plants.json').write_text(json.dumps(descriptors, indent=2))
    (OUT / 'source.json').write_text(json.dumps({'scene': BASE + 'terraindemo_optimized.gz.gltf',
        'purpose': 'Local visual reference test; source licence not inferred',
        'customShader': 'Toolkit TerrainGrass replaced with Lite PBR and explicit mask-channel interpretation',
        'textures': [i['uri'] for i in doc['images']]}, indent=2))
    print(f'{len(descriptors)} plant meshes, {len(doc["images"])} original KTX2 textures, {len(raw)} GLB bytes')


if __name__ == '__main__':
    prepare()
