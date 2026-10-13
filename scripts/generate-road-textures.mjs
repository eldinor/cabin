import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import { generateRoadTextures, ROAD_WIDTH, ROAD_TILE_LENGTH } from '../src/road-textures.ts';

const directory = fileURLToPath(new URL('../public/roads/', import.meta.url));
fs.mkdirSync(directory, { recursive: true });
for (const [name, tracks, width, height] of [['road', true, 512, 2048], ['junction', false, 512, 512]]) {
  const maps = generateRoadTextures(width, height, tracks);
  for (const channel of ['albedo', 'normal', 'orm']) {
    const output = path.join(directory, `${name}-${channel}.png`);
    fs.writeFileSync(output, PNG.sync.write({ width, height, data: Buffer.from(maps[channel]) }));
  }
}
fs.writeFileSync(path.join(directory, 'material.json'), JSON.stringify({
  generator: 'src/road-textures.ts', seed: 'fixed integer hashes',
  road: { widthMetres: ROAD_WIDTH, repeatLengthMetres: ROAD_TILE_LENGTH, resolution: [512, 2048] },
  junction: { widthMetres: 12, repeatLengthMetres: 12, resolution: [512, 512] },
  maps: { albedo: 'sRGB', normal: 'linear tangent-space RGB, +Y', orm: 'linear: R occlusion, G roughness, B metallic' },
}, null, 2) + '\n');
console.log('Generated directional road and junction albedo, normal, and ORM maps in public/roads.');
