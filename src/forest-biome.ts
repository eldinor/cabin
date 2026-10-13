import { biomeWeights, sampleHeight, smoothstep, WATER_LEVEL, WORLD_SIZE, LAYOUT_SCALE, type TerrainData } from './terrain';

export const FOREST_TILE_METRES = 2;
export const FOREST_MAP_SIZE = 512;

export function lakebedCoverage(data: TerrainData, x: number, z: number): number {
  const h = sampleHeight(data, x, z);
  const region = smoothstep(14 * LAYOUT_SCALE, 20 * LAYOUT_SCALE, x) * (1 - smoothstep(-28 * LAYOUT_SCALE, -22 * LAYOUT_SCALE, z));
  // Cover the entire submerged basin, then fade through the dry shoreline.
  return region * (1 - smoothstep(WATER_LEVEL + 0.15, WATER_LEVEL + 1.15, h));
}

// Use the same geographic weights as terrain colors and the survey map.
export function forestCoverage(data: TerrainData, x: number, z: number): { coverage: number; meadow: number; rocky: number; weight: number; excluded: number } {
  const h = sampleHeight(data, x, z);
  const slope = Math.hypot(sampleHeight(data, x + 0.5, z) - sampleHeight(data, x - 0.5, z),
    sampleHeight(data, x, z + 0.5) - sampleHeight(data, x, z - 0.5));
  const weights = biomeWeights(x, z, h, slope);
  const coverage = smoothstep(0.27, 0.62, weights[0]);
  const meadow = smoothstep(0.22, 0.55, weights[1]) * (1 - coverage);
  return { coverage, meadow, rocky: smoothstep(0.22, 0.55, weights[4]) * (1 - coverage) * (1 - meadow),
    weight: weights[0], excluded: weights[5] + weights[6] };
}

export function createForestMaps(data: TerrainData, size = FOREST_MAP_SIZE) {
  const mask = new Uint8Array(size * size * 4);
  const colors = new Uint8Array(mask.length);
  const preview = new Uint8Array(mask.length);
  const shore = new Uint8Array(mask.length);
  const shorePreview = new Uint8Array(mask.length);
  const grassPreview = new Uint8Array(mask.length);
  const rockyPreview = new Uint8Array(mask.length);
  for (let row = 0; row < size; row++) for (let col = 0; col < size; col++) {
    const x = col / (size - 1) * WORLD_SIZE - WORLD_SIZE / 2;
    const z = WORLD_SIZE / 2 - row / (size - 1) * WORLD_SIZE;
    const { coverage, meadow, rocky, weight } = forestCoverage(data, x, z);
    const index = (row * size + col) * 4;
    const pebbles = lakebedCoverage(data, x, z);
    const h = sampleHeight(data, x, z);
    const wetness = (1 - smoothstep(WATER_LEVEL, WATER_LEVEL + 0.4, h)) * pebbles;
    shore.set([Math.round(pebbles * 255), Math.round(wetness * 255), h < WATER_LEVEL && pebbles > 0 ? 255 : 0, 255], index);
    shorePreview.set([Math.round(32 + pebbles * 150), Math.round(35 + pebbles * 125), Math.round(32 + pebbles * 80), 255], index);
    // Pack meadow coverage into A to share the biome sampler with forest ground.
    mask.set([Math.round(coverage * 255), Math.round(weight * 255), Math.round(rocky * 255), Math.round(meadow * 255)], index);
    rockyPreview.set([Math.round(32 + rocky * 150), Math.round(35 + rocky * 150), Math.round(32 + rocky * 150), 255], index);
    grassPreview.set([Math.round(32 + meadow * 110), Math.round(35 + meadow * 150), Math.round(32 + meadow * 30), 255], index);
    // Retain the original biome colors for untextured regions and the minimap.
    const gx = (x + WORLD_SIZE / 2) / WORLD_SIZE * (data.size - 1);
    const gy = (WORLD_SIZE / 2 - z) / WORLD_SIZE * (data.size - 1);
    const ix = Math.min(data.size - 2, Math.floor(gx)), iy = Math.min(data.size - 2, Math.floor(gy));
    const fx = gx - ix, fy = gy - iy;
    for (let c = 0; c < 3; c++) {
      const a = (iy * data.size + ix) * 4 + c;
      const top = data.colors[a] * (1 - fx) + data.colors[a + 4] * fx;
      const bottom = data.colors[a + data.size * 4] * (1 - fx) + data.colors[a + data.size * 4 + 4] * fx;
      colors[index + c] = Math.round((top * (1 - fy) + bottom * fy) * 255);
    }
    colors[index + 3] = 255;
    preview.set([Math.round(32 + coverage * 40), Math.round(35 + coverage * 150), Math.round(32 + coverage * 40), 255], index);
  }
  return { mask, colors, preview, shore, shorePreview, grassPreview, rockyPreview };
}
