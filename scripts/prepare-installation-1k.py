"""Generate the isolated installation WebP texture profile. Requires Pillow with WebP."""
from pathlib import Path
from PIL import Image, ImageMath, features
import io
import json
import struct

ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / 'public'
OUTPUT = PUBLIC / 'inst-1k'
SIZE = (1024, 1024)
QUALITY = 80
if not features.check('webp'):
    raise RuntimeError('Pillow needs WebP support')
OUTPUT.mkdir(parents=True, exist_ok=True)
records = []


def convert(data, normal=False):
    image = Image.open(io.BytesIO(data))
    original_size = list(image.size)
    alpha = image.getchannel('A').resize(SIZE, Image.Resampling.LANCZOS) if 'A' in image.getbands() else None
    rgb = image.convert('RGB')
    if normal:
        planes = [ImageMath.lambda_eval(lambda a: a['v'] * (2 / 255) - 1, v=channel.convert('F')).resize(SIZE, Image.Resampling.LANCZOS) for channel in rgb.split()]
        length = ImageMath.lambda_eval(lambda a: (a['x']*a['x'] + a['y']*a['y'] + a['z']*a['z'] + 1e-8)**.5, x=planes[0], y=planes[1], z=planes[2])
        rgb = Image.merge('RGB', [ImageMath.lambda_eval(lambda a: (a['v']/a['n']*.5+.5)*255, v=channel, n=length).convert('L') for channel in planes])
    else:
        rgb = rgb.resize(SIZE, Image.Resampling.LANCZOS)
    if alpha is not None:
        rgb.putalpha(alpha)
    result = io.BytesIO()
    rgb.save(result, format='WEBP', quality=QUALITY, method=6, exact=True)
    return result.getvalue(), original_size


def image_file(relative, normal=False):
    source = PUBLIC / relative
    target = OUTPUT / Path(relative).with_suffix('.webp')
    target.parent.mkdir(parents=True, exist_ok=True)
    data = source.read_bytes()
    result, dimensions = convert(data, normal)
    target.write_bytes(result)
    records.append(dict(source=relative, output=target.relative_to(PUBLIC).as_posix(), sourceDimensions=dimensions,
                        dimensions=list(SIZE), quality=QUALITY, sourceBytes=len(data), bytes=len(result), normalRenormalized=normal))
    print(target.relative_to(PUBLIC), flush=True)


for name in ['forrest_ground_01', 'leafy_grass', 'rock_ground_02', 'ganges_river_pebbles']:
    for suffix in ['diff', 'nor_gl', 'arm', 'disp']:
        image_file(f'roads/add/{name}_2k/textures/{name}_{suffix}_2k.png', suffix == 'nor_gl')
for filename in ['forest-mask.png', 'biome-colors.png']:
    image_file(f'installations/biomes/{filename}')
for filename in ['Color', 'NormalGL', 'Roughness', 'AmbientOcclusion', 'Displacement']:
    image_file(f'decals/Ground103_2K-PNG/Ground103_2K-PNG_{filename}.png', filename == 'NormalGL')
for suffix in ['diff', 'nor_gl', 'arm']:
    image_file(f'boulders/rock-face-03/rock_face_03_{suffix}_2k.png', suffix == 'nor_gl')

# Repack embedded rock images without retaining their original full-sized bytes.
relative = 'glb/pine_wood_stone_1-opt.glb'
source = (PUBLIC / relative).read_bytes()
json_length, json_type = struct.unpack_from('<II', source, 12)
document = json.loads(source[20:20 + json_length])
bin_start = 20 + json_length
bin_length, bin_type = struct.unpack_from('<II', source, bin_start)
binary = source[bin_start + 8:bin_start + 8 + bin_length]
if len(document['buffers']) != 1 or any(v.get('extensions') for v in document['bufferViews']):
    raise RuntimeError('Rock GLB requires a more complex buffer repacker')
normal_images = set()
for material in document.get('materials', []):
    texture = material.get('normalTexture')
    if texture:
        record = document['textures'][texture['index']]
        normal_images.add(record.get('source', record.get('extensions', {}).get('EXT_texture_webp', {}).get('source')))
image_views = {image['bufferView']: i for i, image in enumerate(document.get('images', []))}
rebuilt = bytearray()
for i, view in enumerate(document['bufferViews']):
    offset = view.get('byteOffset', 0)
    payload = binary[offset:offset + view['byteLength']]
    if i in image_views:
        index = image_views[i]
        previous = len(payload)
        payload, dimensions = convert(payload, index in normal_images)
        document['images'][index]['mimeType'] = 'image/webp'
        records.append(dict(source=f'{relative}#image-{index}', output=f'inst-1k/{relative}#image-{index}', sourceDimensions=dimensions,
                            dimensions=list(SIZE), quality=QUALITY, sourceBytes=previous, bytes=len(payload), normalRenormalized=index in normal_images))
    while len(rebuilt) % 4:
        rebuilt.append(0)
    view['byteOffset'], view['byteLength'] = len(rebuilt), len(payload)
    rebuilt.extend(payload)
document['buffers'][0]['byteLength'] = len(rebuilt)
while len(rebuilt) % 4:
    rebuilt.append(0)
json_bytes = json.dumps(document, separators=(',', ':')).encode('utf8')
json_bytes += b' ' * (-len(json_bytes) % 4)
result = struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(json_bytes) + 8 + len(rebuilt))
result += struct.pack('<II', len(json_bytes), json_type) + json_bytes + struct.pack('<II', len(rebuilt), bin_type) + rebuilt
target = OUTPUT / relative
target.parent.mkdir(parents=True, exist_ok=True)
target.write_bytes(result)
print(target.relative_to(PUBLIC), flush=True)
(OUTPUT / 'manifest.json').write_text(json.dumps(dict(version=1, size=1024, format='WebP', quality=QUALITY,
    filter='Lanczos; normal vectors renormalized before lossy encoding; alpha retained', textures=records,
    rockModel=dict(source=relative, output=target.relative_to(PUBLIC).as_posix(), sourceBytes=len(source), bytes=len(result))), indent=2), encoding='utf8')
print(f'{len(records)} textures: {sum(r["sourceBytes"] for r in records)/1e6:.2f} MB -> {sum(r["bytes"] for r in records)/1e6:.2f} MB', flush=True)
