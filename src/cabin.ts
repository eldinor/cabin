import { addToScene, createPhysicsBody, createPhysicsShape, createTransformNode, decomposeMat4, invertMat4, loadGltf, multiplyMat4,
  PhysicsMotionType, PhysicsShapeType, releasePhysicsShape, removePhysicsBody, removeFromScene, setPhysicsBodyShape, setPhysicsBodyTransform, setPhysicsShapeMaterial,
  type EngineContext, type Mesh, type PhysicsWorld, type SceneContext, type SceneNode } from '@babylonjs/lite';
import { sampleHeight, type TerrainData } from './terrain';
import { createDoorInteraction } from './door-interaction';
import { addStairRamp } from './stair-ramp';
import {installationModelUrl} from './installation-assets';

export const CABIN_FILE = 'glb/worn_shed_pbr_game-ready.glb';
const CABIN_X = -8, CABIN_Z = -8;
// This asset's FBX export uses centimeter-scale transforms (100x).
export const CABIN_METRES_PER_UNIT = 0.01;

function bounds(nodes: readonly SceneNode[]) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  function visit(node: SceneNode) {
    const mesh = node as Partial<Mesh>;
    if (mesh.boundMin && mesh.boundMax) {
      const m = node.worldMatrix;
      for (const x of [mesh.boundMin[0], mesh.boundMax[0]])
        for (const y of [mesh.boundMin[1], mesh.boundMax[1]])
          for (const z of [mesh.boundMin[2], mesh.boundMax[2]]) {
            const p = [m[0] * x + m[4] * y + m[8] * z + m[12],
              m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]];
            for (let i = 0; i < 3; i++) { min[i] = Math.min(min[i], p[i]); max[i] = Math.max(max[i], p[i]); }
          }
    }
    node.children.forEach(visit);
  }
  nodes.forEach(visit);
  if (!min.every(Number.isFinite) || max[0] <= min[0]) throw new Error('Shed model has no usable geometry bounds');
  return { min, max };
}

export async function addCabin(engine: EngineContext, scene: SceneContext, world: PhysicsWorld, data: TerrainData,
  position={x:CABIN_X,z:CABIN_Z}) {
  const {x:CABIN_X,z:CABIN_Z}=position;
  const asset = await loadGltf(engine, installationModelUrl(`${import.meta.env.BASE_URL}${CABIN_FILE}`));
  const placement = createTransformNode('cabin-shed');
  asset.entities.forEach(node => { node.parent = placement; placement.children.push(node); });
  // Lite materializes imported parent links during scene insertion. Do it before
  // measuring bounds so the file's scale and axis-conversion nodes are included.
  function linkChildren(node: SceneNode) {
    node.children.forEach(child => { child.parent = node; linkChildren(child); });
  }
  asset.entities.forEach(linkChildren);
  placement.scaling.set(CABIN_METRES_PER_UNIT, CABIN_METRES_PER_UNIT, CABIN_METRES_PER_UNIT);
  const sized = bounds(asset.entities);
  const width = sized.max[0] - sized.min[0];
  const centerX = (sized.min[0] + sized.max[0]) / 2, centerZ = (sized.min[2] + sized.max[2]) / 2;
  const halfDepth = (sized.max[2] - sized.min[2]) / 2;
  let ground = -Infinity;
  for (let ix = 0; ix <= 4; ix++) for (let iz = 0; iz <= 4; iz++) {
    ground = Math.max(ground, sampleHeight(data, CABIN_X + (ix / 4 - 0.5) * width,
      CABIN_Z + (iz / 4 - 0.5) * halfDepth * 2));
  }
  placement.position.set(CABIN_X - centerX, ground - sized.min[1] - 0.03, CABIN_Z - centerZ);
  placement.metadata = { source: CABIN_FILE, metresPerSourceUnit: CABIN_METRES_PER_UNIT,
    dimensionsMetres: { width, height: sized.max[1] - sized.min[1], depth: halfDepth * 2 } };
  addToScene(scene, asset);
  const body = createPhysicsBody(world, placement, PhysicsMotionType.STATIC);
  let shape = createPhysicsShape(world, { type: PhysicsShapeType.MESH, mesh: placement, includeChildMeshes: true });
  setPhysicsShapeMaterial(world, shape, 0.7, 0);
  setPhysicsBodyShape(world, body, shape);
  function find(node: SceneNode, name: string, meshOnly = false): SceneNode | undefined {
    if (node.name === name && (!meshOnly || 'boundMin' in node)) return node;
    for (const child of node.children) { const result = find(child, name, meshOnly); if (result) return result; }
  }
  let doorNode = find(placement, 'Door');
  const doorLeaf = find(placement, 'Door_Exterior4_0', true) as Mesh | undefined;
  if (!doorNode || !doorLeaf?.boundMin || !doorLeaf.boundMax) throw new Error('Shed door hierarchy was not found');
  // Imported matrix-authored nodes retain a locked local matrix in Lite. Replace
  // the hinge with an editable public TRS node while preserving its local pose.
  const parent = doorNode.parent as SceneNode;
  const inverse = invertMat4(parent.worldMatrix);
  if (!inverse) throw new Error('Door parent transform is not invertible');
  const pose = decomposeMat4(multiplyMat4(inverse, doorNode.worldMatrix));
  const hinge = createTransformNode('Door', pose.translation.x, pose.translation.y, pose.translation.z,
    pose.rotation.x, pose.rotation.y, pose.rotation.z, pose.rotation.w, pose.scale.x, pose.scale.y, pose.scale.z);
  hinge.parent = parent;
  parent.children[parent.children.indexOf(doorNode)] = hinge;
  for (const child of doorNode.children) { child.parent = hinge; hinge.children.push(child); }
  doorNode.children.length = 0; doorNode.parent = null; doorNode = hinge;
  // Keep the moving door out of the permanent building collider.
  const hingeIndex = parent.children.indexOf(hinge);
  parent.children.splice(hingeIndex, 1);
  let buildingShape;
  try {
    buildingShape = createPhysicsShape(world, { type: PhysicsShapeType.MESH, mesh: placement, includeChildMeshes: true });
  } finally { parent.children.splice(hingeIndex, 0, hinge); }
  setPhysicsShapeMaterial(world, buildingShape, 0.7, 0);
  setPhysicsBodyShape(world, body, buildingShape);
  releasePhysicsShape(world, shape); shape = buildingShape;

  const worldPose = decomposeMat4(hinge.worldMatrix);
  const carrier = createTransformNode('door-collision', worldPose.translation.x, worldPose.translation.y, worldPose.translation.z,
    worldPose.rotation.x, worldPose.rotation.y, worldPose.rotation.z, worldPose.rotation.w);
  // Accumulate geometry in a meter-scale rigid frame; keep its render parent intact.
  carrier.children.push(hinge);
  let doorShape = createPhysicsShape(world, { type: PhysicsShapeType.MESH, mesh: carrier, includeChildMeshes: true });
  carrier.children.length = 0;
  setPhysicsShapeMaterial(world, doorShape, 0.7, 0);
  const doorBody = createPhysicsBody(world, carrier, PhysicsMotionType.ANIMATED);
  setPhysicsBodyShape(world, doorBody, doorShape);
  const door = createDoorInteraction(doorNode, doorLeaf, () => {
    const current = decomposeMat4(hinge.worldMatrix);
    setPhysicsBodyTransform(world, doorBody, current.translation, current.rotation);
  });
  let stairRamp = addStairRamp(engine, scene, world, data, door.plane());
  function refreshCollision() {
    const index=parent.children.indexOf(hinge);parent.children.splice(index,1);
    let next;
    try {next=createPhysicsShape(world,{type:PhysicsShapeType.MESH,mesh:placement,includeChildMeshes:true});}
    finally {parent.children.splice(index,0,hinge);}
    setPhysicsShapeMaterial(world,next,.7,0);setPhysicsBodyShape(world,body,next);releasePhysicsShape(world,shape);shape=next;
    const pose=decomposeMat4(placement.worldMatrix);setPhysicsBodyTransform(world,body,pose.translation,pose.rotation);
    const current=decomposeMat4(hinge.worldMatrix);
    carrier.position.set(current.translation.x,current.translation.y,current.translation.z);
    carrier.rotationQuaternion.set(current.rotation.x,current.rotation.y,current.rotation.z,current.rotation.w);
    carrier.children.push(hinge);
    const nextDoor=createPhysicsShape(world,{type:PhysicsShapeType.MESH,mesh:carrier,includeChildMeshes:true});carrier.children.length=0;
    setPhysicsShapeMaterial(world,nextDoor,.7,0);setPhysicsBodyShape(world,doorBody,nextDoor);releasePhysicsShape(world,doorShape);doorShape=nextDoor;
    setPhysicsBodyTransform(world,doorBody,current.translation,current.rotation);
    removePhysicsBody(world,stairRamp.body);releasePhysicsShape(world,stairRamp.shape);removeFromScene(scene,stairRamp.mesh);
    stairRamp=addStairRamp(engine,scene,world,data,door.closedPlane());
  }
  return { placement, asset, body, door, get stairRamp(){return stairRamp;}, refreshCollision, get shape() { return shape; } };
}
