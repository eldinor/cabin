import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { chromium } from '@playwright/test';
import { PNG } from 'pngjs';

// Browser sampling matches loadTerrain's canvas resampling exactly. This only
// serves source modules for generation; it does not build the application.
const server = await createServer({ server: { host: '127.0.0.1', port: 0, strictPort: false, hmr: false }, logLevel: 'error' });
server.middlewares.use('/__terrain_maps', (_req, res) => { res.setHeader('Content-Type', 'text/html'); res.end('<!doctype html><title>Terrain map generator</title>'); });
let browser;
try {
  await server.listen();
  const address = server.httpServer.address();
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  const page = await browser.newPage();
  await page.goto(`http://127.0.0.1:${address.port}/__terrain_maps`);
  const result = await page.evaluate(async () => {
    const { loadTerrain, HEIGHTMAP_FILE, WORLD_SIZE, PLAYABLE_SIZE } = await import('/src/terrain.ts');
    const { createForestMaps, FOREST_MAP_SIZE, FOREST_TILE_METRES } = await import('/src/forest-biome.ts');
    const data = await loadTerrain();
    const maps = createForestMaps(data);
    return { size: FOREST_MAP_SIZE, tileMetres: FOREST_TILE_METRES, heightmap: HEIGHTMAP_FILE,
      worldSize: WORLD_SIZE, playableSize: PLAYABLE_SIZE,
      mask: Array.from(maps.mask), colors: Array.from(maps.colors), preview: Array.from(maps.preview),
      shore: Array.from(maps.shore), shorePreview: Array.from(maps.shorePreview), grassPreview: Array.from(maps.grassPreview),
      rockyPreview: Array.from(maps.rockyPreview) };
  });
  const directory = fileURLToPath(new URL('../public/terrain/', import.meta.url));
  // RGB remains display-space biome colour; alpha is linear shoreline coverage.
  for(let i=0;i<result.colors.length;i+=4)result.colors[i+3]=result.shore[i];
  for (const [name, channel] of [['forest-mask', 'mask'], ['biome-colors', 'colors'], ['forest-regions', 'preview'],
    ['lakebed-mask', 'shore'], ['lakebed-regions', 'shorePreview'], ['grass-regions', 'grassPreview'], ['rocky-regions', 'rockyPreview']]) {
    fs.writeFileSync(`${directory}${name}.png`, PNG.sync.write({ width: result.size, height: result.size, data: Buffer.from(result[channel]) }));
  }
  fs.writeFileSync(`${directory}forest-map.json`, JSON.stringify({
    generator: 'src/forest-biome.ts', heightmap: result.heightmap, resolution: [result.size, result.size],
    worldSizeMetres: result.worldSize, playableSizeMetres: result.playableSize, tileMetres: result.tileMetres,
    orientation: 'top = north (+Z), left = west (-X)', material: 'forrest_ground_01_2k',
    mask: { R: 'forest texture coverage', G: 'mixed forest biome weight', B: 'rocky terrain coverage', A: 'meadow texture coverage' },
    rocky: { material: 'rock_ground_02_2k', tileMetres: 2, reliefMetres: 0.06,
      coverage: 'smoothstep(0.22, 0.55, rockyWeight) * (1 - forestCoverage) * (1 - meadowCoverage)' },
    meadow: { material: 'leafy_grass_2k', tileMetres: 2, coverage: 'smoothstep(0.22, 0.55, meadowWeight) * (1 - forestCoverage)' },
    coverage: 'smoothstep(0.27, 0.62, mixedForestWeight)',
    regions: 'mixed forest areas across the map, suppressed by meadow, farmland, rocky slopes, wetland, lake and roads',
  }, null, 2) + '\n');
  fs.writeFileSync(`${directory}lakebed-map.json`, JSON.stringify({
    generator: 'src/forest-biome.ts', heightmap: result.heightmap, resolution: [result.size, result.size],
    orientation: 'top = north (+Z), left = west (-X)', material: 'ganges_river_pebbles_2k', tileMetres: 2,
    reliefMetres: 0.06, heightRange: [0, 255], mask: { R: 'pebble coverage', G: 'wetness', B: 'submerged', A: 'opaque' },
    coverage: 'southeast lake basin; full below water level + 0.15 m, fading to zero at water level + 1.15 m',
  }, null, 2) + '\n');
  console.log(`Saved ${result.size} x ${result.size} forest mask, biome colors, region preview and metadata in public/terrain.`);
} finally {
  await browser?.close();
  await server.close();
}
