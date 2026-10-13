import { addToScene, createMeshFromData, createPbrMaterial, enableMaterialPlugins, loadTexture2D, type EngineContext, type SceneContext } from '@babylonjs/lite';
import { clamp, ROAD_JUNCTIONS, ROADS, sampleHeight, smoothstep, WORLD_SIZE, type TerrainData } from './terrain';
import { ROAD_WIDTH, ROAD_TILE_LENGTH } from './road-textures';
import { createForestRoadMaterial, createRockRoadMaterial, FOREST_TILE_METRES, ROCK_TILE_METRES } from './rock-road-material';

const SURFACE_OFFSET = 0.018;
const CROSS_SEGMENTS = 20;
interface RoadSample { x: number; z: number; distance: number }
export interface RoadGeometry {
  positions: Float32Array; normals: Float32Array; tangents: Float32Array;
  uvs: Float32Array; colors: Float32Array; indices: Uint32Array;
}
function pathSamples(path: readonly (readonly [number, number])[]): RoadSample[] {
  const samples: RoadSample[] = [{ x: path[0][0], z: path[0][1], distance: 0 }];
  function append(x: number, z: number) {
    const last = samples[samples.length - 1], length = Math.hypot(x - last.x, z - last.z);
    if (length > 1e-6) samples.push({ x, z, distance: last.distance + length });
  }
  function lineTo(x: number, z: number) {
    const last = samples[samples.length - 1], count = Math.ceil(Math.hypot(x - last.x, z - last.z) / 0.45);
    const ax = last.x, az = last.z;
    for (let j = 1; j <= count; j++) append(ax + (x - ax) * j / count, az + (z - az) * j / count);
  }
  // Wide quadratic fillets keep the inside shoulder from folding when the
  // centreline changes direction; distance is accumulated along the curve.
  for (let i = 1; i < path.length - 1; i++) {
    const [px, pz] = path[i - 1], [cx, cz] = path[i], [nx, nz] = path[i + 1];
    const incoming = Math.hypot(cx - px, cz - pz), outgoing = Math.hypot(nx - cx, nz - cz);
    const trim = Math.min(18, incoming * 0.45, outgoing * 0.45);
    const ax = cx - (cx - px) / incoming * trim, az = cz - (cz - pz) / incoming * trim;
    const bx = cx + (nx - cx) / outgoing * trim, bz = cz + (nz - cz) / outgoing * trim;
    lineTo(ax, az);
    const count = Math.ceil(trim * 2 / 0.4);
    for (let j = 1; j <= count; j++) {
      const t = j / count, s = 1 - t;
      append(s * s * ax + 2 * s * t * cx + t * t * bx, s * s * az + 2 * s * t * cz + t * t * bz);
    }
  }
  const last = path[path.length - 1]; lineTo(last[0], last[1]);
  return samples;
}
function surfaceBasis(data: TerrainData, x: number, z: number, rx: number, rz: number) {
  const hx = (sampleHeight(data, x + 0.1, z) - sampleHeight(data, x - 0.1, z)) / 0.2;
  const hz = (sampleHeight(data, x, z + 0.1) - sampleHeight(data, x, z - 0.1)) / 0.2;
  const nl = Math.hypot(hx, 1, hz), ty = hx * rx + hz * rz, tl = Math.hypot(rx, ty, rz);
  return { normal: [-hx / nl, 1 / nl, -hz / nl], tangent: [rx / tl, ty / tl, rz / tl, -1] };
}
export function buildRoadGeometry(data: TerrainData, path: readonly (readonly [number, number])[], roadIndex: number): RoadGeometry {
  const samples = pathSamples(path), columns = CROSS_SEGMENTS + 1, count = samples.length * columns;
  const positions = new Float32Array(count * 3), normals = new Float32Array(count * 3), tangents = new Float32Array(count * 4);
  const uvs = new Float32Array(count * 2), colors = new Float32Array(count * 4), indices = new Uint32Array((samples.length - 1) * CROSS_SEGMENTS * 6);
  for (let row = 0; row < samples.length; row++) {
    const point = samples[row], previous = samples[Math.max(0, row - 1)], next = samples[Math.min(samples.length - 1, row + 1)];
    const length = Math.hypot(next.x - previous.x, next.z - previous.z);
    const rx = (next.z - previous.z) / length, rz = -(next.x - previous.x) / length;
    for (let col = 0; col < columns; col++) {
      const u = col / CROSS_SEGMENTS, lateral = (u - 0.5) * ROAD_WIDTH;
      const x = clamp(point.x + rx * lateral, -WORLD_SIZE / 2, WORLD_SIZE / 2), z = clamp(point.z + rz * lateral, -WORLD_SIZE / 2, WORLD_SIZE / 2);
      const i = row * columns + col, basis = surfaceBasis(data, x, z, rx, rz);
      positions.set([x, sampleHeight(data, x, z) + SURFACE_OFFSET + roadIndex * 0.002, z], i * 3);
      normals.set(basis.normal, i * 3); tangents.set(basis.tangent, i * 4);
      // Physical distance keeps tire marks consistent through every bend.
      uvs.set([u, point.distance / ROAD_TILE_LENGTH], i * 2);
      const edgeVariation = (Math.sin(point.distance * 0.83 + col * 0.21) * 0.09 + Math.sin(point.distance * 2.1) * 0.04) * ROAD_WIDTH / 7;
      const alpha = (1 - smoothstep(ROAD_WIDTH * 2.25 / 7 + edgeVariation, ROAD_WIDTH / 2, Math.abs(lateral))) * 0.98;
      colors.set([1, 1, 1, alpha], i * 4);
      if (row < samples.length - 1 && col < CROSS_SEGMENTS) {
        const a = i, b = i + columns;
        indices.set([a, a + 1, b, a + 1, b + 1, b], (row * CROSS_SEGMENTS + col) * 6);
      }
    }
  }
  return { positions, normals, tangents, uvs, colors, indices };
}

export async function addRoads(engine: EngineContext, scene: SceneContext, data: TerrainData) {
  async function material(name: string) {
    const baseURL = `${import.meta.env.BASE_URL}roads/${name}`;
    const [baseColorTexture, normalTexture, ormTexture] = await Promise.all([
      loadTexture2D(engine, `${baseURL}-albedo.png`, { srgb: true, mipMaps: true, addressModeU: 'clamp-to-edge', addressModeV: 'repeat' }),
      loadTexture2D(engine, `${baseURL}-normal.png`, { mipMaps: true, addressModeU: 'clamp-to-edge', addressModeV: 'repeat' }),
      loadTexture2D(engine, `${baseURL}-orm.png`, { mipMaps: true, addressModeU: 'clamp-to-edge', addressModeV: 'repeat' }),
    ]);
    return createPbrMaterial({ baseColorTexture, normalTexture, ormTexture,
      baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: 1,
      normalTextureScale: 0.75, alphaBlend: true, reflectance: 0.025, occlusionStrength: 0.5 });
  }
  const [roadMaterial, junctionMaterial, rockyRoadMaterial, forestRoadMaterial] = await Promise.all([
    material('road'), material('junction'), createRockRoadMaterial(engine), createForestRoadMaterial(engine),
  ]);
  enableMaterialPlugins(scene);
  ROADS.forEach((path, i) => {
    const g = buildRoadGeometry(data, path, i);
    if (i === 1 || i === 2) {
      // Physical square tiles preserve proportions; V still follows the road.
      const tileMetres = i === 2 ? FOREST_TILE_METRES : ROCK_TILE_METRES;
      for (let v = 0; v < g.uvs.length; v += 2) {
        g.uvs[v] *= ROAD_WIDTH / tileMetres; g.uvs[v + 1] *= ROAD_TILE_LENGTH / tileMetres;
      }
    }
    const mesh = createMeshFromData(engine, `directional-road-${i}`, g.positions, g.normals, g.indices, g.uvs, undefined, g.tangents, g.colors);
    mesh.material = i === 1 ? rockyRoadMaterial : i === 2 ? forestRoadMaterial : roadMaterial;
    mesh.hasVertexAlpha = true; mesh.renderOrder = 1; addToScene(scene, mesh);
  });
  // A gravel apron blends the three arms at each separated T-junction.
  for (const [junctionIndex, centre] of ROAD_JUNCTIONS.entries()) {
  const size = 33, half = ROAD_WIDTH * 6 / 7, count = size * size;
  const p = new Float32Array(count * 3), n = new Float32Array(count * 3), t = new Float32Array(count * 4), uv = new Float32Array(count * 2), c = new Float32Array(count * 4), idx = new Uint32Array((size - 1) ** 2 * 6);
  for (let row = 0; row < size; row++) for (let col = 0; col < size; col++) {
    const i = row * size + col, dx = col / (size - 1) * half * 2 - half, dz = half - row / (size - 1) * half * 2;
    const x = centre.x + dx, z = centre.z + dz, basis = surfaceBasis(data, x, z, 1, 0);
    p.set([x, sampleHeight(data, x, z) + SURFACE_OFFSET + 0.007, z], i * 3);
    n.set(basis.normal, i * 3); t.set([basis.tangent[0], basis.tangent[1], basis.tangent[2], 1], i * 4);
    uv.set([0.5 + dx / 12, 0.5 - dz / 12], i * 2);
    c.set([1, 1, 1, 1 - smoothstep(half * 3.8 / 6, half * 5.8 / 6, Math.hypot(dx, dz))], i * 4);
    if (row < size - 1 && col < size - 1) idx.set([i, i + size, i + 1, i + 1, i + size, i + size + 1], (row * (size - 1) + col) * 6);
  }
  const junction = createMeshFromData(engine, `road-junction-${junctionIndex}`, p, n, idx, uv, undefined, t, c);
  junction.material = junctionMaterial; junction.hasVertexAlpha = true; junction.renderOrder = 2; addToScene(scene, junction);
  }
  // These are thin surface material meshes. Havok collides with the matching
  // terrain underneath, avoiding duplicate contacts and artificial road steps.
}
