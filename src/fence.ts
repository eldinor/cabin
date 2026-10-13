import { addHierarchyInstance, addToScene, composeMat4, createHierarchyInstancePool, createPhysicsBody,
  createPhysicsShape, createTransformNode, createTranslationMat4, decomposeMat4, loadGltf, multiplyMat4,
  PhysicsMotionType, PhysicsShapeType, setHierarchyInstanceMatrix, setPhysicsBodyShape, setPhysicsBodyTransform,
  setPhysicsShapeMaterial, type EngineContext, type Mesh, type PhysicsWorld, type SceneContext, type SceneNode } from '@babylonjs/lite';
import { createDoorInteraction } from './door-interaction';
import { sampleHeight, type TerrainData } from './terrain';

export const FENCE_YARD = { minX: -15.5, maxX: -0.5, minZ: -20, maxZ: -2 } as const;
export const FENCE_GATE_X = -5.76;

function measure(root: SceneNode) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  function visit(node: SceneNode) {
    const mesh = node as Partial<Mesh>, m = node.worldMatrix;
    if (mesh.boundMin && mesh.boundMax) for (const x of [mesh.boundMin[0], mesh.boundMax[0]])
      for (const y of [mesh.boundMin[1], mesh.boundMax[1]]) for (const z of [mesh.boundMin[2], mesh.boundMax[2]]) {
        const p = [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13],
          m[2] * x + m[6] * y + m[10] * z + m[14]];
        for (let i = 0; i < 3; i++) { min[i] = Math.min(min[i], p[i]); max[i] = Math.max(max[i], p[i]); }
      }
    node.children.forEach(visit);
  }
  visit(root);
  return { min, max, width: max[0] - min[0], height: max[1] - min[1], depth: max[2] - min[2] };
}

export async function addFence(engine: EngineContext, scene: SceneContext, world: PhysicsWorld, data: TerrainData) {
  const asset = await loadGltf(engine, `${import.meta.env.BASE_URL}fence/wood_fence_modules.glb`);
  const modules = new Map<string, SceneNode>();
  function link(node: SceneNode) {
    modules.set(node.name, node);
    node.children.forEach(child => { child.parent = node; link(child); });
  }
  asset.entities.forEach(link);
  const prototype = (name: string, capacity: number) => {
    const root = modules.get(name);
    if (!root) throw new Error(`Fence module ${name} was not found`);
    const size = measure(root), pool = createHierarchyInstancePool(root, capacity);
    const origin = createTranslationMat4(-(size.min[0] + size.max[0]) / 2, -size.min[1], -(size.min[2] + size.max[2]) / 2);
    addToScene(scene, root);
    return { size, pool, origin };
  };
  const long = prototype('style1_8set', 64), short = prototype('style1_5set', 32), post = prototype('style1_linker', 64);
  const gateTemplate = prototype('style1_door_left', 1);
  const placedPosts = new Set<string>();
  const bodies: Array<ReturnType<typeof createPhysicsBody>> = [];
  function collider(name: string, transform: ReturnType<typeof composeMat4>, width: number, height: number, depth: number,
    animated = false) {
    const pose = decomposeMat4(transform);
    const node = createTransformNode(name, pose.translation.x, pose.translation.y, pose.translation.z,
      pose.rotation.x, pose.rotation.y, pose.rotation.z, pose.rotation.w);
    const body = createPhysicsBody(world, node, animated ? PhysicsMotionType.ANIMATED : PhysicsMotionType.STATIC);
    const shape = createPhysicsShape(world, { type: PhysicsShapeType.BOX, parameters: { extents: { x: width, y: height, z: depth } } });
    setPhysicsShapeMaterial(world, shape, 0.7, 0); setPhysicsBodyShape(world, body, shape); bodies.push(body);
    return body;
  }
  function placePost(x: number, z: number) {
    const key = `${x.toFixed(4)},${z.toFixed(4)}`;
    if (placedPosts.has(key)) return;
    placedPosts.add(key);
    const y = sampleHeight(data, x, z) - 0.04;
    const transform = composeMat4(x, y, z, 0, 0, 0, 1, 1, 1, 1);
    addHierarchyInstance(post.pool, multiplyMat4(transform, post.origin));
    collider('yard-fence-post', multiplyMat4(transform, createTranslationMat4(0, post.size.height / 2, 0)),
      post.size.width, post.size.height, post.size.depth);
  }
  function span(ax: number, az: number, bx: number, bz: number) {
    const distance = Math.hypot(bx - ax, bz - az), count = Math.max(1, Math.round(distance / (long.size.width + post.size.width)));
    const pitch = distance / count;
    for (let i = 0; i <= count; i++) placePost(ax + (bx - ax) * i / count, az + (bz - az) * i / count);
    for (let i = 0; i < count; i++) {
      const x1 = ax + (bx - ax) * i / count, z1 = az + (bz - az) * i / count;
      const x2 = ax + (bx - ax) * (i + 1) / count, z2 = az + (bz - az) * (i + 1) / count;
      const y1 = sampleHeight(data, x1, z1) - 0.04, y2 = sampleHeight(data, x2, z2) - 0.04;
      const yaw = Math.atan2(-(z2 - z1), x2 - x1), roll = Math.atan2(y2 - y1, pitch);
      const sy = Math.sin(yaw / 2), cy = Math.cos(yaw / 2), sr = Math.sin(roll / 2), cr = Math.cos(roll / 2);
      const panelWidth = Math.hypot(pitch, y2 - y1) - post.size.width + 0.02;
      const panel = panelWidth < 1.48 ? short : long;
      const transform = composeMat4((x1 + x2) / 2, (y1 + y2) / 2, (z1 + z2) / 2,
        sy * sr, sy * cr, cy * sr, cy * cr, panelWidth / panel.size.width, 1, 1);
      addHierarchyInstance(panel.pool, multiplyMat4(transform, panel.origin));
      collider('yard-fence-panel', multiplyMat4(transform, createTranslationMat4(0, panel.size.height / 2, 0)),
        panelWidth, panel.size.height, 0.10);
    }
  }
  const { minX, maxX, minZ, maxZ } = FENCE_YARD, gateWidth = gateTemplate.size.width;
  // Leave clear gate width between the inner faces of the two posts.
  const gateLeft = FENCE_GATE_X - gateWidth / 2, gateRight = FENCE_GATE_X + gateWidth / 2;
  span(minX, minZ, maxX, minZ); span(minX, maxZ, minX, minZ); span(maxX, minZ, maxX, maxZ);
  span(minX, maxZ, gateLeft - post.size.width / 2, maxZ);
  span(gateRight + post.size.width / 2, maxZ, maxX, maxZ);
  const gateGround = Math.max(sampleHeight(data, gateLeft, maxZ), sampleHeight(data, gateRight, maxZ));
  const hinge = createTransformNode('yard-gate-hinge', gateLeft, gateGround + 0.03, maxZ);
  const leaf = Object.assign(createTransformNode('yard-gate-plane'), {
    boundMin: [0, 0, -0.035] as [number, number, number],
    boundMax: [gateWidth, gateTemplate.size.height, 0.035] as [number, number, number],
  }); leaf.parent = hinge;
  const gateOrigin = createTranslationMat4(-gateTemplate.size.min[0], -gateTemplate.size.min[1],
    -(gateTemplate.size.min[2] + gateTemplate.size.max[2]) / 2);
  addHierarchyInstance(gateTemplate.pool, multiplyMat4(hinge.worldMatrix, gateOrigin));
  const gateCenter = createTranslationMat4(gateWidth / 2, gateTemplate.size.height / 2, 0);
  const gateBody = collider('yard-gate', multiplyMat4(hinge.worldMatrix, gateCenter), gateWidth, gateTemplate.size.height, 0.08, true);
  const gate = createDoorInteraction(hinge, leaf, () => {
    setHierarchyInstanceMatrix(gateTemplate.pool, 0, multiplyMat4(hinge.worldMatrix, gateOrigin));
    const pose = decomposeMat4(multiplyMat4(hinge.worldMatrix, gateCenter));
    setPhysicsBodyTransform(world, gateBody, pose.translation, pose.rotation);
  }, 'y');
  return { gate, asset, bodies, bounds: FENCE_YARD };
}
