import type { Mesh, SceneNode, Vec3 } from '@babylonjs/lite';

export interface DoorPlane {
  center: Vec3; right: Vec3; up: Vec3; normal: Vec3;
  halfWidth: number; halfHeight: number;
}
const dot = (a: Vec3, b: Vec3) => a.x * b.x + a.y * b.y + a.z * b.z;

/** Ray must face the plane within 60 degrees (120-degree total cone). */
export function doorAimDistance(plane: DoorPlane, eye: Vec3, forward: Vec3): number | null {
  const facing = dot(forward, plane.normal);
  if (Math.abs(facing) < 0.5 - 1e-6) return null;
  const toCenter = { x: plane.center.x - eye.x, y: plane.center.y - eye.y, z: plane.center.z - eye.z };
  if (Math.abs(dot(toCenter, plane.normal)) > 2) return null;
  const distance = dot(toCenter, plane.normal) / facing;
  if (distance <= 0 || distance > 2.5) return null;
  const relative = { x: eye.x + forward.x * distance - plane.center.x,
    y: eye.y + forward.y * distance - plane.center.y, z: eye.z + forward.z * distance - plane.center.z };
  if (Math.abs(dot(relative, plane.right)) > plane.halfWidth + 0.08
    || Math.abs(dot(relative, plane.up)) > plane.halfHeight + 0.08) return null;
  return distance;
}

export function createDoorInteraction(node: SceneNode, leaf: SceneNode & Pick<Mesh, 'boundMin' | 'boundMax'>,
  refreshCollision: () => void, hingeAxis: 'z' | 'y' = 'z') {
  const q = node.rotationQuaternion;
  const closed = { x: q.x, y: q.y, z: q.z, w: q.w };
  let open = false;
  let angle = 0, startAngle = 0, elapsed = 0;
  let moving = false;
  const duration = 0.65;
  function plane(): DoorPlane {
    const min = leaf.boundMin!, max = leaf.boundMax!, m = leaf.worldMatrix;
    const x = (min[0] + max[0]) / 2, y = (min[1] + max[1]) / 2, z = (min[2] + max[2]) / 2;
    const axis = (i: number) => {
      const length = Math.hypot(m[i], m[i + 1], m[i + 2]);
      return { x: m[i] / length, y: m[i + 1] / length, z: m[i + 2] / length };
    };
    return { center: { x: m[0] * x + m[4] * y + m[8] * z + m[12],
      y: m[1] * x + m[5] * y + m[9] * z + m[13], z: m[2] * x + m[6] * y + m[10] * z + m[14] },
      right: axis(0), up: axis(hingeAxis === 'z' ? 8 : 4), normal: axis(hingeAxis === 'z' ? 4 : 8),
      halfWidth: (max[0] - min[0]) / 2 * Math.hypot(m[0], m[1], m[2]),
      halfHeight: hingeAxis === 'z' ? (max[2] - min[2]) / 2 * Math.hypot(m[8], m[9], m[10])
        : (max[1] - min[1]) / 2 * Math.hypot(m[4], m[5], m[6]) };
  }
  function toggle() {
    open = !open;
    startAngle = angle; elapsed = 0; moving = true;
  }
  function update(deltaSeconds: number) {
    if (!moving || deltaSeconds <= 0) return;
    elapsed = Math.min(duration, elapsed + deltaSeconds);
    const t = elapsed / duration, eased = t * t * (3 - 2 * t);
    angle = startAngle + ((open ? Math.PI / 2 : 0) - startAngle) * eased;
    const c = Math.cos(angle / 2), s = Math.sin(angle / 2);
    // The authored door's local Z is its vertical hinge axis after the FBX conversion.
    if (hingeAxis === 'z') node.rotationQuaternion.set(closed.x * c + closed.y * s, closed.y * c - closed.x * s,
      closed.z * c + closed.w * s, closed.w * c - closed.z * s);
    else node.rotationQuaternion.set(closed.x * c - closed.z * s, closed.y * c + closed.w * s,
      closed.z * c + closed.x * s, closed.w * c - closed.y * s);
    refreshCollision();
    moving = elapsed < duration;
  }
  function closedPlane() {
    const q=node.rotationQuaternion,saved=[q.x,q.y,q.z,q.w] as const;
    q.set(closed.x,closed.y,closed.z,closed.w);const result=plane();q.set(...saved);return result;
  }
  return { plane, closedPlane, toggle, update, get open() { return open; }, get moving() { return moving; } };
}
