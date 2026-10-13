import { ROAD_WIDTH } from './road-textures';

export const WORLD_SIZE = 150;
export const PLAYABLE_SIZE = 100;
export const LANDSCAPE_BORDER = (WORLD_SIZE - PLAYABLE_SIZE) / 2;
export const HEIGHT_SPAN = 8;
export const LAYOUT_SCALE = WORLD_SIZE / 200;
export const HEIGHTMAP_FILE = 'terrain/heightmap-soft-8m-v2.png';
export const GRID = 257;
const ELEVATION_SCALE = HEIGHT_SPAN / 25;
export const WATER_LEVEL = 7.4 * ELEVATION_SCALE;
export const CONTOUR_INTERVAL = 2 * ELEVATION_SCALE;
export const BIOMES = [
  { name: 'Mixed forest', color: [0.22, 0.37, 0.25], hex: '#385e40' },
  { name: 'Meadow', color: [0.56, 0.65, 0.34], hex: '#8fa657' },
  { name: 'Farmland', color: [0.72, 0.60, 0.36], hex: '#b8995c' },
  { name: 'Wetland', color: [0.35, 0.53, 0.48], hex: '#59877a' },
  { name: 'Rocky terrain', color: [0.58, 0.59, 0.56], hex: '#94968f' },
  { name: 'Lake', color: [0.16, 0.42, 0.49], hex: '#296b7d' },
  { name: 'Road', color: [0.68, 0.63, 0.49], hex: '#ada17d' },
] as const;

type Point = readonly [number, number];
export const ROAD_JUNCTIONS = [
  { name: 'West junction', x: -30, z: 12 },
  { name: 'East junction', x: 32, z: 4 },
].map(junction => ({ ...junction, x: junction.x * LAYOUT_SCALE, z: junction.z * LAYOUT_SCALE }));
export const ROADS: readonly (readonly Point[])[] = [
  // Through road, with separate north and south approaches terminating at T's.
  [[-100, 23], [-70, 18], [-30, 12], [0, 8], [32, 4], [70, 8], [100, 18]],
  // Sweeping bends on the textured approach, easing into the west T-junction.
  [[0, 100], [8, 80], [-4, 60], [-14, 48], [-28, 38], [-36, 25], [-30, 12]],
  [[32, 4], [26, -8], [5, -23], [-8, -45], [-24, -77], [-32, -100]],
].map(road => road.map(([x, z]) => [x * LAYOUT_SCALE, z * LAYOUT_SCALE] as Point));
export const LOCATIONS = [
  { name: 'West junction', x: -30, z: 12, yaw: 1.45 },
  { name: 'Lakeshore', x: 28, z: -38, yaw: 2.2 },
  { name: 'West ridge', x: -48, z: 48, yaw: 2.15 },
  { name: 'Farmland', x: -22, z: -19, yaw: 0.75 },
  { name: 'Rocky road', x: -14, z: 48, yaw: 0.8 },
  { name: 'Forest road', x: -8, z: -45, yaw: 3.6 },
  { name: 'Forest floor', x: -65, z: 10, yaw: 2.2 },
  { name: 'Meadow', x: 0, z: 0, yaw: 0.35 },
  { name: 'Rocky shore', x: 43, z: -31, yaw: 1.59 },
  { name: 'Shed', x: -13, z: -8, yaw: Math.PI / 2 },
  { name: 'Door', x: -5.76, z: -6, yaw: Math.PI },
  { name: 'Gate', x: -5.76, z: -0.7, yaw: Math.PI },
  { name: 'Pier', x: 23, z: -30.5, yaw: Math.PI },
].map(location => ['Shed', 'Door', 'Gate', 'Pier'].includes(location.name) ? location :
  { ...location, x: location.x * LAYOUT_SCALE, z: location.z * LAYOUT_SCALE });

export const clamp = (n: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, n));
export function smoothstep(lo: number, hi: number, value: number): number {
  const t = clamp((value - lo) / (hi - lo)); return t * t * (3 - 2 * t);
}
function patch(x: number, z: number, cx: number, cz: number, rx: number, rz: number): number {
  return Math.exp(-2 * (((x / LAYOUT_SCALE - cx) / rx) ** 2 + ((z / LAYOUT_SCALE - cz) / rz) ** 2));
}
export function roadDistance(x: number, z: number): number {
  let distance = Infinity;
  for (const road of ROADS) for (let i = 1; i < road.length; i++) {
    const [ax, az] = road[i - 1], [bx, bz] = road[i];
    const t = clamp(((x - ax) * (bx - ax) + (z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2));
    distance = Math.min(distance, Math.hypot(x - ax - t * (bx - ax), z - az - t * (bz - az)));
  }
  return distance;
}
export function inLakeRegion(x: number, z: number): boolean { return x > 14 * LAYOUT_SCALE && z < -22 * LAYOUT_SCALE; }

export interface TerrainData {
  bounds?: { minX:number;maxX:number;minZ:number;maxZ:number };
  size: number;
  heights: Float32Array;
  positions: Float32Array;
  normals: Float32Array;
  indices: Uint32Array;
  colors: Float32Array;
  uvs: Float32Array;
}

// Separable box smoothing removes residual small crags without shifting geography.
export function smoothHeights(source: Float32Array, size: number, radius = 2, passes = 2): Float32Array {
  let current = source.slice();
  const tmp = new Float32Array(current.length);
  for (let pass = 0; pass < passes; pass++) {
    for (let row = 0; row < size; row++) for (let col = 0; col < size; col++) {
      let sum = 0;
      for (let k = -radius; k <= radius; k++) sum += current[row * size + clamp(col + k, 0, size - 1)];
      tmp[row * size + col] = sum / (radius * 2 + 1);
    }
    const next = new Float32Array(current.length);
    for (let row = 0; row < size; row++) for (let col = 0; col < size; col++) {
      let sum = 0;
      for (let k = -radius; k <= radius; k++) sum += tmp[clamp(row + k, 0, size - 1) * size + col];
      next[row * size + col] = sum / (radius * 2 + 1);
    }
    current = next;
  }
  return current;
}

export function sampleHeight(data: Pick<TerrainData, 'size' | 'heights' | 'bounds'>, x: number, z: number): number {
  const bounds=data.bounds??{minX:-WORLD_SIZE/2,maxX:WORLD_SIZE/2,minZ:-WORLD_SIZE/2,maxZ:WORLD_SIZE/2};
  const gx = clamp((x-bounds.minX)/(bounds.maxX-bounds.minX)) * (data.size - 1);
  const gz = clamp((bounds.maxZ-z)/(bounds.maxZ-bounds.minZ)) * (data.size - 1);
  const ix = Math.min(data.size - 2, Math.floor(gx)), iz = Math.min(data.size - 2, Math.floor(gz));
  const fx = gx - ix, fz = gz - iz, a = iz * data.size + ix;
  // Match the two actual rendered/collided triangles, not bilinear interpolation.
  const h00 = data.heights[a], h10 = data.heights[a + 1];
  const h01 = data.heights[a + data.size], h11 = data.heights[a + data.size + 1];
  return fx + fz <= 1 ? h00 + fx * (h10 - h00) + fz * (h01 - h00)
    : h11 + (1 - fx) * (h01 - h11) + (1 - fz) * (h10 - h11);
}

export function biomeWeights(x: number, z: number, h: number, slope: number): number[] {
  const meadow = 0.12 + 2.5 * patch(x, z, 6, 4, 50, 54) + 1.4 * patch(x, z, -57, -43, 28, 35);
  const farm = 3.6 * patch(x, z, -22, -19, 23, 27) + 2.4 * patch(x, z, 30, 15, 19, 22);
  const wet = inLakeRegion(x, z) ? 3.5 * (1 - smoothstep(WATER_LEVEL + 0.6 * ELEVATION_SCALE, WATER_LEVEL + 4 * ELEVATION_SCALE, h)) : 0;
  const rock = 2.2 * smoothstep(15 * ELEVATION_SCALE, 23 * ELEVATION_SCALE, h) + 2 * smoothstep(0.33 * ELEVATION_SCALE, 0.8 * ELEVATION_SCALE, slope);
  const weights = [0.9, meadow, farm, wet, rock, 0, 0];
  const sum = weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < weights.length; i++) weights[i] /= sum;
  const road = (1 - smoothstep(ROAD_WIDTH * 0.22, ROAD_WIDTH / 2, roadDistance(x, z))) * 0.96;
  for (let i = 0; i < weights.length; i++) weights[i] *= 1 - road;
  weights[6] = road;
  const lake = inLakeRegion(x, z) ? 1 - smoothstep(WATER_LEVEL - 0.2 * ELEVATION_SCALE, WATER_LEVEL + 0.5 * ELEVATION_SCALE, h) : 0;
  for (let i = 0; i < weights.length; i++) weights[i] *= 1 - lake;
  weights[5] = lake;
  return weights;
}
export function blendedColor(weights: readonly number[]): [number, number, number] {
  const rgb: [number, number, number] = [0, 0, 0];
  weights.forEach((w, i) => { for (let k = 0; k < 3; k++) rgb[k] += BIOMES[i].color[k] * w; });
  return rgb;
}
export function biomeAt(data: TerrainData, x: number, z: number): string {
  const h = sampleHeight(data, x, z);
  const slope = Math.hypot(sampleHeight(data, x + 0.5, z) - sampleHeight(data, x - 0.5, z), sampleHeight(data, x, z + 0.5) - sampleHeight(data, x, z - 0.5));
  const w = biomeWeights(x, z, h, slope);
  return BIOMES[w.indexOf(Math.max(...w))].name;
}

export function buildTerrain(heights: Float32Array, size: number,bounds?:TerrainData['bounds']): TerrainData {
  if (size < 2 || heights.length !== size * size) throw new Error('Height grid dimensions do not match');
  const positions = new Float32Array(size * size * 3), colors = new Float32Array(size * size * 4);
  const uvs = new Float32Array(size * size * 2), indices = new Uint32Array((size - 1) ** 2 * 6);
  const area=bounds??{minX:-WORLD_SIZE/2,maxX:WORLD_SIZE/2,minZ:-WORLD_SIZE/2,maxZ:WORLD_SIZE/2};
  const stepX=(area.maxX-area.minX)/(size-1),stepZ=(area.maxZ-area.minZ)/(size-1);
  for (let row = 0; row < size; row++) for (let col = 0; col < size; col++) {
    const i = row * size + col, x = col * stepX + area.minX, z = area.maxZ - row * stepZ;
    positions.set([x, heights[i], z], i * 3); uvs.set([col / (size - 1), row / (size - 1)], i * 2);
    if (row < size - 1 && col < size - 1) {
      const a = i, b = i + size;
      indices.set([a, b, a + 1, a + 1, b, b + 1], (row * (size - 1) + col) * 6);
    }
  }
  const normals = new Float32Array(positions.length);
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i] * 3, b = indices[i + 1] * 3, c = indices[i + 2] * 3;
    const ax = positions[a] - positions[b], ay = positions[a + 1] - positions[b + 1], az = positions[a + 2] - positions[b + 2];
    const bx = positions[c] - positions[b], by = positions[c + 1] - positions[b + 1], bz = positions[c + 2] - positions[b + 2];
    const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
    for (const v of [a, b, c]) { normals[v] += nx; normals[v + 1] += ny; normals[v + 2] += nz; }
  }
  for (let i = 0; i < normals.length; i += 3) {
    const length = Math.hypot(normals[i], normals[i + 1], normals[i + 2]);
    normals[i] /= length; normals[i + 1] /= length; normals[i + 2] /= length;
  }
  for (let i = 0; i < size * size; i++) {
    const slope = Math.hypot(normals[i * 3], normals[i * 3 + 2]) / Math.max(0.01, normals[i * 3 + 1]);
    const rgb = blendedColor(biomeWeights(positions[i * 3], positions[i * 3 + 2], heights[i], slope));
    colors.set([...rgb, 1], i * 4);
  }
  return { size, heights, positions, normals, indices, colors, uvs,...(bounds?{bounds}:{}) };
}

export async function loadTerrain(): Promise<TerrainData> {
  const image = new Image(); image.src = `${import.meta.env.BASE_URL}${HEIGHTMAP_FILE}`; await image.decode();
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = GRID;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Cannot read heightmap');
  ctx.drawImage(image, 0, 0, GRID, GRID);
  const rgba = ctx.getImageData(0, 0, GRID, GRID).data, h = new Float32Array(GRID * GRID);
  for (let i = 0; i < h.length; i++) h[i] = (rgba[i * 4] * 0.2126 + rgba[i * 4 + 1] * 0.7152 + rgba[i * 4 + 2] * 0.0722) / 255 * HEIGHT_SPAN;
  return buildTerrain(smoothHeights(h, GRID), GRID);
}
