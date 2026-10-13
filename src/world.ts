import {
  addToScene, createBox, createCylinder, createGround, createMeshFromData,
  createPhysicsAggregate, createPhysicsBody, createPhysicsShape, createStandardMaterial,
  createTransformNode, enableMaterialPlugins, PhysicsMotionType, PhysicsShapeType, setPhysicsBodyShape,
  type EngineContext, type PhysicsWorld, type SceneContext,
} from '@babylonjs/lite';
import { sampleHeight, WATER_LEVEL, WORLD_SIZE, LAYOUT_SCALE, type TerrainData } from './terrain';
import { createForestGroundMaterial } from './forest-ground-material';

export function solidMaterial(rgb: [number, number, number]) {
  const material = createStandardMaterial();
  material.diffuseColor = rgb; material.specularColor = [0.015, 0.015, 0.015];
  return material;
}

export async function addTerrain(engine: EngineContext, scene: SceneContext, world: PhysicsWorld, data: TerrainData) {
  const tangents = new Float32Array(data.heights.length * 4);
  for (let i = 0; i < data.heights.length; i++) {
    const nx = data.normals[i * 3], ny = data.normals[i * 3 + 1], nz = data.normals[i * 3 + 2];
    const tx = 1 - nx * nx, ty = -nx * ny, tz = -nx * nz, length = Math.hypot(tx, ty, tz);
    tangents.set([tx / length, ty / length, tz / length, 1], i * 4);
  }
  const mesh = createMeshFromData(engine, 'terrain', data.positions, data.normals, data.indices, data.uvs, undefined, tangents);
  mesh.material = await createForestGroundMaterial(engine);
  enableMaterialPlugins(scene);
  addToScene(scene, mesh);
  // The collider uses exactly the same triangles as the visible surface.
  addTerrainCollider(world, mesh);
  return mesh;
}

export function addTerrainCollider(world: PhysicsWorld, mesh: import('@babylonjs/lite').Mesh) {
  const shape = createPhysicsShape(world, { type: PhysicsShapeType.MESH, mesh });
  return createPhysicsAggregate(world, mesh, PhysicsShapeType.MESH, { mass: 0, friction: 0.8, restitution: 0, shape });
}

export function addWater(engine: EngineContext, scene: SceneContext) {
  // The land occludes this simple water surface, exposing the heightmap basin.
  const lake = createGround(engine, { width: 86 * LAYOUT_SCALE, height: 78 * LAYOUT_SCALE });
  lake.name = 'lake-water'; lake.position.set(57 * LAYOUT_SCALE, WATER_LEVEL, -61 * LAYOUT_SCALE);
  const material = solidMaterial([0.16, 0.42, 0.49]);
  material.specularColor = [0.25, 0.30, 0.30]; material.specularPower = 80;
  material.alpha = 0.68;
  material.backFaceCulling = false;
  lake.material = material;
  addToScene(scene, lake);
  // Water is not a solid prop; the lake floor remains part of the terrain collider.
}

export function addBlockoutProps(engine: EngineContext, scene: SceneContext, world: PhysicsWorld, data: TerrainData) {
  function box(name: string, x: number, z: number, width: number, height: number, depth: number, color: [number, number, number]) {
    const corners = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
    const ground = Math.min(...corners.map(([dx, dz]) => sampleHeight(data, x + dx * width / 2, z + dz * depth / 2)));
    const topGround = Math.max(...corners.map(([dx, dz]) => sampleHeight(data, x + dx * width / 2, z + dz * depth / 2)));
    const effectiveHeight = height + topGround - ground;
    const mesh = createBox(engine, { width, height: effectiveHeight, depth });
    mesh.name = name; mesh.position.set(x, ground + effectiveHeight / 2 - 0.06, z);
    mesh.material = solidMaterial(color); addToScene(scene, mesh);
    createPhysicsAggregate(world, mesh, PhysicsShapeType.BOX, { mass: 0, friction: 0.7, restitution: 0 });
    return { top: ground + effectiveHeight - 0.06, mesh };
  }
  box('barn-blockout', -28, -13, 5, 3.5, 7, [0.56, 0.45, 0.32]);
  box('technical-blockout', 36, 43, 5, 3.2, 5, [0.55, 0.58, 0.55]);
  // Original 1.8 m x 0.7 m human-height reference beside the shed.
  const reference = createCylinder(engine, { diameter: 0.7, height: 1.8, tessellation: 32 });
  reference.name = 'height-reference-1.8m';
  reference.position.set(-12, sampleHeight(data, -12, -5) + 0.9, -5);
  reference.material = solidMaterial([0.86, 0.54, 0.19]);
  addToScene(scene, reference);
  createPhysicsAggregate(world, reference, PhysicsShapeType.CYLINDER, { mass: 0, friction: 0.7, restitution: 0 });
  const tank = createCylinder(engine, { diameter: 2.6, height: 4, tessellation: 16 });
  tank.name = 'tank-blockout'; tank.position.set(43, sampleHeight(data, 43, 43) + 1.9, 43);
  tank.material = solidMaterial([0.57, 0.62, 0.59]); addToScene(scene, tank);
  createPhysicsAggregate(world, tank, PhysicsShapeType.CYLINDER, { mass: 0, friction: 0.7 });
}

export function addWorldBounds(world: PhysicsWorld) {
  // Keep the landscape border explorable, while stopping movement at the map edge.
  const edge = WORLD_SIZE / 2 + 0.7, span = WORLD_SIZE + 2;
  for (const [x, z, sx, sz] of [[-edge, 0, 1, span], [edge, 0, 1, span], [0, -edge, span, 1], [0, edge, span, 1]]) {
    const node = createTransformNode('map-edge', x, 20, z);
    const body = createPhysicsBody(world, node, PhysicsMotionType.STATIC);
    const shape = createPhysicsShape(world, { type: PhysicsShapeType.BOX, parameters: { extents: { x: sx, y: 80, z: sz } } });
    setPhysicsBodyShape(world, body, shape);
  }
}
