"""Convert the installation's remaining 2K PNG images, retaining model geometry/resolution."""
from pathlib import Path
from PIL import Image, features
import copy
import io
import json
import struct

ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / 'public'
OUTPUT = PUBLIC / 'inst-1k'
QUALITY = 80


def read_glb(raw):
    magic, version, length = struct.unpack_from('<III', raw)
    assert magic == 0x46546C67 and version == 2 and length == len(raw)
    chunks = {}
    offset = 12
    while offset < length:
        size, kind = struct.unpack_from('<II', raw, offset)
        chunks[kind] = raw[offset + 8:offset + 8 + size]
        offset += 8 + size
    assert set(chunks) == {0x4E4F534A, 0x004E4942}
    return json.loads(chunks[0x4E4F534A]), chunks[0x004E4942]


def payload(document, binary, index):
    view = document['bufferViews'][index]
    offset = view.get('byteOffset', 0)
    return binary[offset:offset + view['byteLength']]


def repack(relative):
    source = (PUBLIC / relative).read_bytes()
    original, binary = read_glb(source)
    document = copy.deepcopy(original)
    assert len(document['buffers']) == 1 and 'uri' not in document['buffers'][0]
    assert all(v.get('buffer', 0) == 0 and not v.get('extensions') for v in document['bufferViews'])
    replacements, converted, images = {}, set(), []
    for index, image in enumerate(document.get('images', [])):
        assert 'bufferView' in image, f'External image in {relative}'
        data = payload(original, binary, image['bufferView'])
        picture = Image.open(io.BytesIO(data))
        if picture.format != 'PNG' or max(picture.size) != 2048:
            continue
        # No resize: preserve 2K source dimensions, including the narrow bark atlas.
        rgba = picture.convert('RGBA' if 'A' in picture.getbands() or 'transparency' in picture.info else 'RGB')
        encoded = io.BytesIO()
        rgba.save(encoded, format='WEBP', quality=QUALITY, method=6, exact=True)
        result = encoded.getvalue()
        decoded = Image.open(io.BytesIO(result))
        assert decoded.format == 'WEBP' and decoded.size == picture.size
        if 'A' in rgba.getbands():
            assert decoded.convert('RGBA').getchannel('A').tobytes() == rgba.getchannel('A').tobytes()
        replacements[image['bufferView']] = result
        converted.add(index)
        image['mimeType'] = 'image/webp'
        images.append(dict(index=index, dimensions=list(picture.size), sourceBytes=len(data), bytes=len(result)))
    assert converted, f'No 2K PNGs found in {relative}'
    for texture in document.get('textures', []):
        index = texture.get('source')
        if index in converted:
            texture.setdefault('extensions', {})['EXT_texture_webp'] = {'source': index}
            del texture['source']
    # WebP is the only representation for converted images (no hidden PNG fallback).
    for key in ['extensionsUsed', 'extensionsRequired']:
        extensions = document.setdefault(key, [])
        if 'EXT_texture_webp' not in extensions:
            extensions.append('EXT_texture_webp')
    rebuilt = bytearray()
    for index, view in enumerate(document['bufferViews']):
        data = replacements.get(index, payload(original, binary, index))
        rebuilt.extend(b'\0' * (-len(rebuilt) % 4))
        view['byteOffset'], view['byteLength'] = len(rebuilt), len(data)
        rebuilt.extend(data)
    document['buffers'][0]['byteLength'] = len(rebuilt)
    rebuilt.extend(b'\0' * (-len(rebuilt) % 4))
    encoded_json = json.dumps(document, separators=(',', ':')).encode('utf8')
    encoded_json += b' ' * (-len(encoded_json) % 4)
    result = struct.pack('<III', 0x46546C67, 2, 28 + len(encoded_json) + len(rebuilt))
    result += struct.pack('<II', len(encoded_json), 0x4E4F534A) + encoded_json
    result += struct.pack('<II', len(rebuilt), 0x004E4942) + rebuilt
    checked, checked_binary = read_glb(result)
    # All nonconverted buffer views, including geometry and untouched images, stay byte-identical.
    for index in range(len(original['bufferViews'])):
        if index not in replacements:
            assert payload(original, binary, index) == payload(checked, checked_binary, index)
    for key in ['accessors', 'meshes', 'nodes', 'scenes', 'materials', 'animations', 'skins']:
        assert original.get(key) == checked.get(key)
    for texture in checked.get('textures', []):
        index = texture.get('extensions', {}).get('EXT_texture_webp', {}).get('source')
        if index in converted:
            assert checked['images'][index]['mimeType'] == 'image/webp'
    target = OUTPUT / relative
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(result)
    print(f'{relative}: {len(images)} PNGs; {len(source)/1e6:.2f} -> {len(result)/1e6:.2f} MB', flush=True)
    return dict(source=relative, output=target.relative_to(PUBLIC).as_posix(), sourceBytes=len(source), bytes=len(result), images=images)


if __name__ == '__main__':
    assert features.check('webp'), 'Pillow needs WebP support'
    models = json.loads((ROOT / 'src/installation-webp-models.json').read_text())
    records = [repack(relative) for relative in models]
    manifest = dict(version=1, quality=QUALITY, format='WebP', resize=False, models=records)
    (OUTPUT / 'model-webp-manifest.json').write_text(json.dumps(manifest, indent=2), encoding='utf8')
    print(f'{sum(len(r["images"]) for r in records)} images converted; '
          f'models {sum(r["sourceBytes"] for r in records)/1e6:.2f} -> {sum(r["bytes"] for r in records)/1e6:.2f} MB')
