import { readFileSync } from 'node:fs';
import { PNG } from 'pngjs';
import { describe, it, expect } from 'vitest';
import HavokPhysics from '@babylonjs/havok';
import {
  createNullEngine, createSceneContext, createHavokWorld, createTransformNode,
  physicsRaycast, runHeadlessSteps, onPhysicsAfterStep, disposePhysics, disposeScene, type Mesh,
} from '@babylonjs/lite';
import { LiteCharacterController } from '../packages/LiteCC/src/index';
import { buildTerrain, smoothHeights, sampleHeight, biomeWeights, LOCATIONS, GRID, HEIGHT_SPAN, HEIGHTMAP_FILE, WATER_LEVEL, ROADS, biomeAt, WORLD_SIZE, PLAYABLE_SIZE, LANDSCAPE_BORDER, LAYOUT_SCALE } from '../src/terrain';
import { addTerrainCollider } from '../src/world';
import { buildRoadGeometry } from '../src/roads';
import { forestCoverage, lakebedCoverage, FOREST_MAP_SIZE } from '../src/forest-biome';

const png = PNG.sync.read(readFileSync(new URL(`../public/${HEIGHTMAP_FILE}`, import.meta.url)));
const heights = new Float32Array(GRID * GRID);
for (let y = 0; y < GRID; y++) for (let x = 0; x < GRID; x++) {
  const px = Math.round(x / (GRID - 1) * (png.width - 1)), py = Math.round(y / (GRID - 1) * (png.height - 1));
  const i = (py * png.width + px) * 4;
  heights[y * GRID + x] = (png.data[i] * 0.2126 + png.data[i + 1] * 0.7152 + png.data[i + 2] * 0.0722) / 255 * HEIGHT_SPAN;
}
const data = buildTerrain(smoothHeights(heights, GRID), GRID);

describe('terrain from the approved heightmap', () => {
  it('textures the rocky shore strip while excluding meadow cores and underwater pebbles', () => {
    expect(forestCoverage(data, 43 * LAYOUT_SCALE, -31 * LAYOUT_SCALE).rocky).toBeGreaterThan(0.7);
    expect(forestCoverage(data, 0 * LAYOUT_SCALE, 0 * LAYOUT_SCALE).rocky).toBe(0);
    expect(forestCoverage(data, 58 * LAYOUT_SCALE, -60 * LAYOUT_SCALE).rocky).toBe(0);
    const mask = PNG.sync.read(readFileSync(new URL('../public/terrain/forest-mask.png', import.meta.url)));
    const col = Math.round((43 * LAYOUT_SCALE + WORLD_SIZE / 2) / WORLD_SIZE * (mask.width - 1));
    const row = Math.round((WORLD_SIZE / 2 + 31 * LAYOUT_SCALE) / WORLD_SIZE * (mask.height - 1));
    expect(mask.data[(row * mask.width + col) * 4 + 2]).toBeGreaterThan(175);
  });
  it('places leafy grass in the meadow without covering forest cores or the lake', () => {
    expect(forestCoverage(data, 0 * LAYOUT_SCALE, 0 * LAYOUT_SCALE).meadow).toBeGreaterThan(0.95);
    expect(forestCoverage(data, -65 * LAYOUT_SCALE, 10 * LAYOUT_SCALE).meadow).toBe(0);
    expect(forestCoverage(data, 58 * LAYOUT_SCALE, -60 * LAYOUT_SCALE).meadow).toBe(0);
    expect(forestCoverage(data, -30 * LAYOUT_SCALE, 12 * LAYOUT_SCALE).meadow).toBe(0);
    const mask = PNG.sync.read(readFileSync(new URL('../public/terrain/forest-mask.png', import.meta.url)));
    const index = (Math.round((mask.height - 1) / 2) * mask.width + Math.round((mask.width - 1) / 2)) * 4;
    expect(mask.data[index + 3]).toBeGreaterThan(240);
  });
  it('covers the submerged basin with pebbles and fades out on inland ground', () => {
    expect(lakebedCoverage(data, 58 * LAYOUT_SCALE, -60 * LAYOUT_SCALE)).toBe(1);
    expect(lakebedCoverage(data, 99 * LAYOUT_SCALE, -99 * LAYOUT_SCALE)).toBe(1);
    expect(lakebedCoverage(data, -65 * LAYOUT_SCALE, 10 * LAYOUT_SCALE)).toBe(0);
    expect(lakebedCoverage(data, -22 * LAYOUT_SCALE, -19 * LAYOUT_SCALE)).toBe(0);
    const mask = PNG.sync.read(readFileSync(new URL('../public/terrain/lakebed-mask.png', import.meta.url)));
    const col = Math.round((58 * LAYOUT_SCALE + WORLD_SIZE / 2) / WORLD_SIZE * (mask.width - 1));
    const row = Math.round((WORLD_SIZE / 2 + 60 * LAYOUT_SCALE) / WORLD_SIZE * (mask.height - 1));
    expect(mask.data[(row * mask.width + col) * 4]).toBe(255);
  });
  it('maps the forest floor while excluding farmland, road centers and the lake', () => {
    expect(forestCoverage(data, -65 * LAYOUT_SCALE, 10 * LAYOUT_SCALE).coverage).toBe(1);
    expect(forestCoverage(data, -22 * LAYOUT_SCALE, -19 * LAYOUT_SCALE).coverage).toBeLessThan(0.1);
    expect(forestCoverage(data, -30 * LAYOUT_SCALE, 12 * LAYOUT_SCALE).coverage).toBe(0);
    expect(forestCoverage(data, 58 * LAYOUT_SCALE, -60 * LAYOUT_SCALE).coverage).toBe(0);
    const mask = PNG.sync.read(readFileSync(new URL('../public/terrain/forest-mask.png', import.meta.url)));
    expect(mask.width).toBe(FOREST_MAP_SIZE); expect(mask.height).toBe(FOREST_MAP_SIZE);
    for (const [x, z, expected] of [[-65, 10, 255], [58, -60, 0], [-22, -19, 0]]) {
      const col = Math.round((x * LAYOUT_SCALE + WORLD_SIZE / 2) / WORLD_SIZE * (mask.width - 1));
      const row = Math.round((WORLD_SIZE / 2 - z * LAYOUT_SCALE) / WORLD_SIZE * (mask.height - 1));
      expect(Math.abs(mask.data[(row * mask.width + col) * 4] - expected)).toBeLessThan(10);
    }
  });
  it('keeps north at +Z, bounded relief and upward-facing normals', () => {
    expect(HEIGHT_SPAN).toBe(8);
    expect(WORLD_SIZE).toBe(150); expect(PLAYABLE_SIZE).toBe(100); expect(LANDSCAPE_BORDER).toBe(25);
    expect(data.positions[0]).toBe(-WORLD_SIZE / 2); expect(data.positions[2]).toBe(WORLD_SIZE / 2);
    expect(data.positions.at(-3)).toBe(WORLD_SIZE / 2); expect(data.positions.at(-1)).toBe(-WORLD_SIZE / 2);
    for (let i = 0; i < data.heights.length; i++) {
      expect(data.heights[i]).toBeGreaterThanOrEqual(0); expect(data.heights[i]).toBeLessThanOrEqual(HEIGHT_SPAN);
      expect(data.normals[i * 3 + 1]).toBeGreaterThan(0);
    }
    expect(sampleHeight(data, 58 * LAYOUT_SCALE, -60 * LAYOUT_SCALE)).toBeLessThan(WATER_LEVEL);
    expect(sampleHeight(data, -48 * LAYOUT_SCALE, 48 * LAYOUT_SCALE)).toBeGreaterThan(HEIGHT_SPAN * 0.56);
  });
  it('normalizes smoothly mixed biome weights and distinguishes the landmarks', () => {
    for (let x = -WORLD_SIZE / 2 + 5; x <= WORLD_SIZE / 2 - 5; x += 13) for (let z = -WORLD_SIZE / 2 + 5; z <= WORLD_SIZE / 2 - 5; z += 13) {
      const w = biomeWeights(x, z, sampleHeight(data, x, z), 0.2);
      expect(w.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 6);
      expect(w.every(n => n >= 0 && Number.isFinite(n))).toBe(true);
      const neighbor = biomeWeights(x + 0.01, z, sampleHeight(data, x + 0.01, z), 0.2);
      expect(Math.max(...w.map((n, i) => Math.abs(n - neighbor[i])))).toBeLessThan(0.02);
    }
    expect(biomeAt(data, LOCATIONS[0].x, LOCATIONS[0].z)).toBe('Road');
    expect(biomeAt(data, 58 * LAYOUT_SCALE, -60 * LAYOUT_SCALE)).toBe('Lake');
    expect(biomeAt(data, -22 * LAYOUT_SCALE, -19 * LAYOUT_SCALE)).toBe('Farmland');
  });
  it('extends the lake to both map edges through the southeast corner', () => {
    const points = [[100, -55], [100, -75], [100, -95], [55, -100], [75, -100], [95, -100], [100, -100]];
    for (const [originalX, originalZ] of points) {
      const x = originalX * LAYOUT_SCALE, z = originalZ * LAYOUT_SCALE;
      expect(sampleHeight(data, x, z)).toBeLessThan(WATER_LEVEL - 0.1);
      expect(biomeAt(data, x, z)).toBe('Lake');
    }
  });
  it('uses the exact triangle height, including an edge sample', () => {
    const synthetic = buildTerrain(new Float32Array([0, 0, 0, 10]), 2);
    expect(sampleHeight(synthetic, 0, 0)).toBe(0);
    expect(sampleHeight(synthetic, WORLD_SIZE / 4, -WORLD_SIZE / 4)).toBe(5);
    expect(sampleHeight(synthetic, WORLD_SIZE / 2, -WORLD_SIZE / 2)).toBe(10);
  });
  it('keeps road UVs continuous through bends and road geometry above the terrain', () => {
    for (let road = 0; road < ROADS.length; road++) {
      const g = buildRoadGeometry(data, ROADS[road], road);
      let previousV = -1;
      for (let i = 0; i < g.positions.length / 3; i++) {
        const x = g.positions[i * 3], y = g.positions[i * 3 + 1], z = g.positions[i * 3 + 2];
        expect(y - sampleHeight(data, x, z)).toBeGreaterThan(0.01);
        expect(y - sampleHeight(data, x, z)).toBeLessThan(0.025);
        const v = g.uvs[i * 2 + 1]; expect(v).toBeGreaterThanOrEqual(previousV); previousV = v;
        const nx = g.normals[i * 3], ny = g.normals[i * 3 + 1], nz = g.normals[i * 3 + 2];
        const tx = g.tangents[i * 4], ty = g.tangents[i * 4 + 1], tz = g.tangents[i * 4 + 2];
        expect(nx * tx + ny * ty + nz * tz).toBeCloseTo(0, 4);
      }
      for (let i = 0; i < g.indices.length; i += 3) {
        const a = g.indices[i] * 3, b = g.indices[i + 1] * 3, c = g.indices[i + 2] * 3;
        const faceY = (g.positions[a + 2] - g.positions[b + 2]) * (g.positions[c] - g.positions[b]) - (g.positions[a] - g.positions[b]) * (g.positions[c + 2] - g.positions[b + 2]);
        expect(faceY).toBeGreaterThanOrEqual(-0.00001);
      }
    }
  });
  it('matches visible terrain with Havok rays and supports traversal', async () => {
    const wasmBinary = Uint8Array.from(readFileSync(new URL(import.meta.resolve('@babylonjs/havok/lib/esm/HavokPhysics.wasm')))).buffer;
    const hk = await HavokPhysics({ wasmBinary });
    const engine = createNullEngine(), scene = createSceneContext(engine, { defaultRenderTask: false });
    const world = createHavokWorld(scene, hk, { x: 0, y: -22, z: 0 });
    let character: LiteCharacterController | undefined;
    try {
      // NullEngine has no GPU upload path. Supply the retained CPU geometry on
      // a real Lite node, then exercise the production mesh-collider builder.
      const node = Object.assign(createTransformNode('terrain', 0, 0, 0), {
        _cpuPositions: data.positions, _cpuIndices: data.indices, _gpu: {},
      }) as unknown as Mesh;
      addTerrainCollider(world, node);
      for (const location of LOCATIONS) {
        const hit = physicsRaycast(world, { x: location.x, y: 35, z: location.z }, { x: location.x, y: -1, z: location.z });
        expect(hit.hasHit).toBe(true);
        expect(hit.hitPoint.y).toBeCloseTo(sampleHeight(data, location.x, location.z), 2);
        expect(hit.hitNormal.y).toBeGreaterThan(0);
      }
      for (const [originalX, originalZ] of [[99.5, -75], [75, -99.5], [99.5, -99.5]]) {
        const x = originalX * LAYOUT_SCALE, z = originalZ * LAYOUT_SCALE;
        const hit = physicsRaycast(world, { x, y: 10, z }, { x, y: -1, z });
        expect(hit.hasHit).toBe(true);
        expect(hit.hitPoint.y).toBeCloseTo(sampleHeight(data, x, z), 2);
        expect(hit.hitPoint.y).toBeLessThan(WATER_LEVEL);
      }
      character = new LiteCharacterController(world, { x: 5, y: sampleHeight(data, 5, 5) + 1, z: 5 });
      let moving = false;
      onPhysicsAfterStep(world, dt => character!.step(dt, { move: { x: moving ? 1 : 0, y: 0, z: 0 } }));
      runHeadlessSteps(engine, scene, 80);
      expect(character.snapshot().grounded).toBe(true);
      expect(character.snapshot().position.y).toBeGreaterThan(sampleHeight(data, 5, 5) + 0.7);
      moving = true; runHeadlessSteps(engine, scene, 60);
      expect(character.snapshot().position.x).toBeGreaterThan(6);
    } finally { character?.dispose(); disposePhysics(world); disposeScene(scene); }
  });
});
