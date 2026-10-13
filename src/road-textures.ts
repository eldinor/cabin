// Deterministic, tileable road material synthesis. No image assets or random seeds
// are fetched: every map is generated from the same height and wear fields.
export const ROAD_WIDTH = 3.8;
export const ROAD_TILE_LENGTH = 24;
const clamp = (n: number) => Math.max(0, Math.min(1, n));
const smooth = (a: number, b: number, n: number) => { const t = clamp((n - a) / (b - a)); return t * t * (3 - 2 * t); };
const mod = (n: number, p: number) => ((n % p) + p) % p;
function hash(x: number, y: number, seed = 0): number {
  let n = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed, 1274126177);
  n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}
function noise(x: number, y: number, period: number, seed = 0): number {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const tx = fx * fx * (3 - 2 * fx), ty = fy * fy * (3 - 2 * fy);
  const a = hash(ix, mod(iy, period), seed), b = hash(ix + 1, mod(iy, period), seed);
  const c = hash(ix, mod(iy + 1, period), seed), d = hash(ix + 1, mod(iy + 1, period), seed);
  return (a + (b - a) * tx) * (1 - ty) + (c + (d - c) * tx) * ty;
}
function gravel(x: number, y: number, period: number): { stone: number; variation: number } {
  const ix = Math.floor(x), iy = Math.floor(y); let nearest = Infinity, variation = 0;
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    const cx = ix + dx, cy = iy + dy, wrapped = mod(cy, period);
    const sx = cx + hash(cx, wrapped, 7), sy = cy + hash(cx, wrapped, 11);
    const distance = Math.hypot((x - sx) * 1.2, (y - sy) * 0.85);
    if (distance < nearest) { nearest = distance; variation = hash(cx, wrapped, 17); }
  }
  return { stone: 1 - smooth(0.14, 0.42, nearest), variation };
}
export interface RoadTextureMaps {
  width: number; height: number;
  albedo: Uint8Array; normal: Uint8Array; orm: Uint8Array;
}
export function generateRoadTextures(width = 512, height = 2048, tracks = true): RoadTextureMaps {
  const spanX = tracks ? ROAD_WIDTH : 12, spanY = tracks ? ROAD_TILE_LENGTH : 12;
  const gravelPeriod = Math.round(spanY / 0.052);
  const count = width * height, albedo = new Uint8Array(count * 4), normal = new Uint8Array(count * 4), orm = new Uint8Array(count * 4);
  const elevations = new Float32Array(count);
  for (let row = 0; row < height; row++) for (let col = 0; col < width; col++) {
    const u = col / (width - 1), v = row / (height - 1), x = (u - 0.5) * spanX;
    const coarse = noise(u * 6, v * 16, 16, 1), dirt = noise(u * 42, v * 128, 128, 2);
    const fine = noise(u * 260, v * 840, 840, 3);
    const stone = gravel(u * (spanX / 0.052), v * gravelPeriod, gravelPeriod);
    const wander = (noise(0.7, v * 12, 12, 21) - 0.5) * 0.07;
    let rut = 0, tread = 0;
    if (tracks) for (const side of [-1, 1]) {
      const distance = Math.abs(x - (side * 0.94 + wander));
      const lane = Math.exp(-((distance / 0.24) ** 2));
      rut += lane;
      const phase = mod(v * 108 + distance * 3.8 * side, 1);
      tread += lane * (1 - smooth(0.10, 0.23, Math.abs(phase - 0.5)));
    }
    const shoulder = tracks ? smooth(1.65, 3.5, Math.abs(x)) : 0;
    const stoneStrength = stone.stone * (1 - rut * 0.7);
    const variation = (coarse - 0.5) * 22 + (dirt - 0.5) * 15 + (fine - 0.5) * 10;
    const pebble = stoneStrength * (stone.variation - 0.37) * 48;
    const wear = rut * 13 + tread * 5;
    const i = row * width + col, p = i * 4;
    albedo[p] = 143 + variation + pebble - wear - shoulder * 6;
    albedo[p + 1] = 129 + variation + pebble - wear - shoulder * 7;
    albedo[p + 2] = 108 + variation + pebble - wear - shoulder * 6;
    albedo[p + 3] = 255;
    elevations[i] = stoneStrength * 0.010 + (dirt - 0.5) * 0.005 + (fine - 0.5) * 0.0015 - rut * 0.020 - tread * 0.003;
    orm[p] = Math.round((0.97 - rut * 0.07 - stoneStrength * 0.035) * 255);
    orm[p + 1] = Math.round(clamp(0.95 - rut * 0.17 + (dirt - 0.5) * 0.05) * 255);
    orm[p + 2] = 0; orm[p + 3] = 255;
  }
  const dx = spanX / (width - 1), dy = spanY / (height - 1);
  for (let row = 0; row < height; row++) for (let col = 0; col < width; col++) {
    const i = row * width + col, p = i * 4;
    const left = Math.max(0, col - 1), right = Math.min(width - 1, col + 1);
    // First and last rows are the same texels; derivatives also wrap seamlessly.
    const previous = row === 0 || row === height - 1 ? height - 2 : row - 1;
    const next = row === height - 1 ? 1 : row + 1;
    const sx = (elevations[row * width + right] - elevations[row * width + left]) / ((right - left) * dx);
    const sy = (elevations[next * width + col] - elevations[previous * width + col]) / (2 * dy);
    const length = Math.hypot(sx, sy, 1);
    normal[p] = Math.round((-sx / length * 0.5 + 0.5) * 255);
    normal[p + 1] = Math.round((-sy / length * 0.5 + 0.5) * 255);
    normal[p + 2] = Math.round((1 / length * 0.5 + 0.5) * 255); normal[p + 3] = 255;
  }
  return { width, height, albedo, normal, orm };
}
