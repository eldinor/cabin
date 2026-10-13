import { type PhysicsCharacterController, type PhysicsBody } from "@babylonjs/lite";

// Lite 1.33 exposes capsule resizing publicly. Only contact invalidation and
// animated-support inspection still require this guarded private adapter.
interface ManifoldContact {
  normal?: { x: number; y: number; z: number };
  body?: PhysicsBody;
}
interface ControllerInternals {
  _manifold: ManifoldContact[];
  _bodyTracking: WeakMap<object, unknown>;
}
function internals(controller: PhysicsCharacterController): ControllerInternals {
  const candidate = controller as unknown as ControllerInternals;
  if (!Array.isArray(candidate._manifold) || !(candidate._bodyTracking instanceof WeakMap)) {
    throw new Error("LiteCC contact adapter requires Babylon Lite 1.33.0; review it before upgrading.");
  }
  return candidate;
}
export function resizeCharacterCapsule(
  controller: PhysicsCharacterController, _oldHeight: number, newHeight: number, radius: number,
): void {
  if (newHeight < radius * 2) throw new RangeError("Capsule height cannot be smaller than its diameter");
  controller.setShapeOptions({ ...controller.shapeOptions, capsuleHeight: newHeight, capsuleRadius: radius }, true);
  resetCharacterContacts(controller);
}
export function assertLiteInternals(controller: PhysicsCharacterController): void { internals(controller); }
export function resetCharacterContacts(controller: PhysicsCharacterController): void {
  const cc = internals(controller);
  cc._manifold.length = 0;
  cc._bodyTracking = new WeakMap();
}
export function getAnimatedSupportBody(controller: PhysicsCharacterController): PhysicsBody | undefined {
  return internals(controller)._manifold.find(c => c.normal && c.normal.y > 0.08 && c.body?.motionType === 1)?.body;
}
