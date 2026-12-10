import { addToScene, createMeshFromData, createPhysicsAggregate, createPhysicsShape, PhysicsShapeType, physicsRaycast,setMeshVisible,
  type EngineContext, type PhysicsWorld, type SceneContext } from '@babylonjs/lite';
import type { DoorPlane } from './door-interaction';
import { sampleHeight, type TerrainData } from './terrain';

/** Collision-only entrance ramp spanning the shed's two authored risers. */
export function addStairRamp(engine: EngineContext, scene: SceneContext, world: PhysicsWorld, data: TerrainData, door: DoorPlane) {
  // The closed door's normal points into this asset; approach is on the opposite side.
  const outward = { x: -door.normal.x, z: -door.normal.z };
  const point = (distance: number) => ({ x: door.center.x + outward.x * distance, z: door.center.z + outward.z * distance });
  const toe = point(2.65), crest = point(1.60), landing = point(1.0);
  const hit = physicsRaycast(world, { x: landing.x, y: door.center.y, z: landing.z },
    { x: landing.x, y: sampleHeight(data, landing.x, landing.z) - 0.5, z: landing.z });
  if (!hit.hasHit) throw new Error('Shed stair landing was not found');
  const top = hit.hitPoint.y + 0.01;
  const low = Math.min(sampleHeight(data, toe.x + door.right.x * 0.525, toe.z + door.right.z * 0.525),
    sampleHeight(data, toe.x - door.right.x * 0.525, toe.z - door.right.z * 0.525)) - 0.02;
  const bottom = low - 0.15;
  const positions = new Float32Array(30);
  // A short flat cap bridges the upper tread onto the porch without another riser.
  const rows = [[toe, bottom], [toe, low], [crest, top], [landing, bottom], [landing, top]] as const;
  for (let row = 0; row < rows.length; row++) for (let side = 0; side < 2; side++) {
    const [p, y] = rows[row], lateral = (side ? 1 : -1) * 0.525;
    positions.set([p.x + door.right.x * lateral, y,
      p.z + door.right.z * lateral], (row * 2 + side) * 3);
  }
  const indices = new Uint32Array([2, 3, 4, 3, 5, 4, 4, 5, 8, 5, 9, 8, 0, 6, 1, 1, 6, 7,
    0, 1, 2, 1, 3, 2, 6, 8, 7, 7, 8, 9, 0, 2, 4, 0, 4, 8, 0, 8, 6, 1, 7, 9, 1, 9, 5, 1, 5, 3]);
  const mesh = createMeshFromData(engine, 'shed-stair-ramp-collider', positions, new Float32Array(30), indices);
  setMeshVisible(mesh,false); addToScene(scene, mesh);
  const shape = createPhysicsShape(world, { type: PhysicsShapeType.CONVEX_HULL, mesh });
  const aggregate=createPhysicsAggregate(world, mesh, PhysicsShapeType.CONVEX_HULL, { shape, mass: 0, friction: 0.7, restitution: 0 });
  return {mesh,body:aggregate.body,shape};
}
