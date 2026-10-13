import { addToScene, createPhysicsBody, createPhysicsShape, createTransformNode, loadGltf, decomposeMat4,
  multiplyMat4, invertMat4, createTranslationMat4, releasePhysicsShape, setPhysicsBodyTransform,
  PhysicsMotionType, PhysicsShapeType, setPhysicsBodyShape, setPhysicsShapeMaterial,
  type EngineContext, type Mesh, type PhysicsWorld, type SceneContext, type SceneNode } from '@babylonjs/lite';
import { sampleHeight, WATER_LEVEL, type TerrainData } from './terrain';

export const PIER_FILE = 'glb/old_pier_game_ready.glb';
export const PIER_ENTRANCE = { x: 23, z: -32 };
// Cancel the file's 100x export transform while preserving its authored metre dimensions.
const METRES_PER_UNIT = 0.01;
const DECK_LOCAL_HEIGHT = 1.02;

export async function addPier(engine: EngineContext, scene: SceneContext, world: PhysicsWorld, data: TerrainData) {
  const asset = await loadGltf(engine, `${import.meta.env.BASE_URL}${PIER_FILE}`);
  const placement = createTransformNode('lake-pier');
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  placement.scaling.set(METRES_PER_UNIT, METRES_PER_UNIT, METRES_PER_UNIT);
  function measure(node: SceneNode) {
    const mesh = node as Partial<Mesh>, m = node.worldMatrix;
    if (mesh.boundMin && mesh.boundMax) for (const x of [mesh.boundMin[0], mesh.boundMax[0]])
      for (const y of [mesh.boundMin[1], mesh.boundMax[1]]) for (const z of [mesh.boundMin[2], mesh.boundMax[2]]) {
        const p = [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13],
          m[2] * x + m[6] * y + m[10] * z + m[14]];
        for (let i = 0; i < 3; i++) { min[i] = Math.min(min[i], p[i]); max[i] = Math.max(max[i], p[i]); }
      }
    node.children.forEach(child => { child.parent = node; measure(child); });
  }
  asset.entities.forEach(node => { node.parent = placement; placement.children.push(node); measure(node); });
  if (!min.every(Number.isFinite)) throw new Error('Pier model has no geometry bounds');
  const centerX = (min[0] + max[0]) / 2;
  // Local +Z becomes world south. The near end is nestled into the pebble shore.
  // Use the walking approach, rather than the uphill outer post: the shoreline
  // slopes across the pier, and lifting the entire deck to that post makes a tall step.
  const shore = sampleHeight(data, PIER_ENTRANCE.x, PIER_ENTRANCE.z);
  const deckHeight = Math.max(WATER_LEVEL + 0.55, shore + 0.025);
  placement.rotation.y = Math.PI;
  placement.position.set(PIER_ENTRANCE.x + centerX, deckHeight - DECK_LOCAL_HEIGHT, PIER_ENTRANCE.z + min[2]);
  placement.metadata = { source: PIER_FILE, metresPerSourceUnit: METRES_PER_UNIT, deckHeight,
    dimensionsMetres: { width: max[0] - min[0], height: max[1] - min[1], length: max[2] - min[2] } };
  addToScene(scene, asset);
  const body = createPhysicsBody(world, placement, PhysicsMotionType.STATIC);
  let shape = createPhysicsShape(world, { type: PhysicsShapeType.MESH, mesh: placement, includeChildMeshes: true });
  setPhysicsShapeMaterial(world, shape, 0.8, 0); setPhysicsBodyShape(world, body, shape);
  // Keep the worn plank gaps and bevels from snagging the capsule. The narrow
  // collision-only walking strip stays within the deck; posts and tires retain
  // their detailed mesh collision.
  const deckStartZ = placement.position.z + 0.24944, deckEndZ = placement.position.z - 5.920002;
  const walkNode = createTransformNode('pier-walking-surface', PIER_ENTRANCE.x, deckHeight - 0.015,
    (deckStartZ + deckEndZ) / 2);
  const walkBody = createPhysicsBody(world, walkNode, PhysicsMotionType.STATIC);
  let walkShape = createPhysicsShape(world, { type: PhysicsShapeType.BOX,
    parameters: { extents: { x: 1.65, y: 0.08, z: deckStartZ - deckEndZ } } });
  setPhysicsShapeMaterial(world, walkShape, 0.8, 0); setPhysicsBodyShape(world, walkBody, walkShape);
  const walkingLocal=multiplyMat4(invertMat4(placement.worldMatrix)!,createTranslationMat4(walkNode.position.x,walkNode.position.y,walkNode.position.z));
  function refreshCollision() {
    const next=createPhysicsShape(world,{type:PhysicsShapeType.MESH,mesh:placement,includeChildMeshes:true});
    setPhysicsShapeMaterial(world,next,.8,0);setPhysicsBodyShape(world,body,next);releasePhysicsShape(world,shape);shape=next;
    const pose=decomposeMat4(placement.worldMatrix);setPhysicsBodyTransform(world,body,pose.translation,pose.rotation);
    const walkPose=decomposeMat4(multiplyMat4(placement.worldMatrix,walkingLocal)),ratio=placement.scaling.x/METRES_PER_UNIT;
    const nextWalk=createPhysicsShape(world,{type:PhysicsShapeType.BOX,parameters:{extents:{x:1.65*ratio,y:.08*ratio,z:(deckStartZ-deckEndZ)*ratio}}});
    setPhysicsShapeMaterial(world,nextWalk,.8,0);setPhysicsBodyShape(world,walkBody,nextWalk);releasePhysicsShape(world,walkShape);walkShape=nextWalk;
    setPhysicsBodyTransform(world,walkBody,walkPose.translation,walkPose.rotation);
  }
  return { placement, asset, body, get shape(){return shape;}, deckHeight, walkBody, refreshCollision };
}
