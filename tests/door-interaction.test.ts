import { expect, it } from 'vitest';
import { createTransformNode } from '@babylonjs/lite';
import { createDoorInteraction, doorAimDistance, type DoorPlane } from '../src/door-interaction';

const plane: DoorPlane = { center: { x: 0, y: 1, z: 0 }, right: { x: 1, y: 0, z: 0 },
  up: { x: 0, y: 1, z: 0 }, normal: { x: 0, y: 0, z: 1 }, halfWidth: 0.5, halfHeight: 1 };

it('opens a single gate around its upright Y hinge and keeps its height', () => {
  const hinge = createTransformNode('gate');
  const leaf = Object.assign(createTransformNode('leaf'), {
    boundMin: [0, 0, -0.03] as [number, number, number],
    boundMax: [1.23, 1.56, 0.03] as [number, number, number],
  }); leaf.parent = hinge;
  const gate = createDoorInteraction(hinge, leaf, () => {}, 'y');
  expect(gate.plane().center.x).toBeCloseTo(0.615);
  gate.toggle(); gate.update(0.65);
  expect(gate.plane().center.x).toBeCloseTo(0);
  expect(gate.plane().center.z).toBeCloseTo(-0.615);
  expect(gate.plane().up.y).toBeCloseTo(1);
  expect(gate.plane().halfHeight).toBeCloseTo(0.78);
});

it('requires proximity, near-perpendicular facing and aim inside the door plane', () => {
  const eye = { x: 0, y: 1.6, z: 1.5 }, forward = { x: 0, y: 0, z: -1 };
  expect(doorAimDistance(plane, eye, forward)).toBe(1.5);
  expect(doorAimDistance(plane, { ...eye, z: 3 }, forward)).toBeNull();
  expect(doorAimDistance(plane, eye, { x: 1, y: 0, z: 0 })).toBeNull();
  expect(doorAimDistance(plane, eye, { x: 0, y: 0, z: 1 })).toBeNull();
  expect(doorAimDistance(plane, { ...eye, x: 1 }, forward)).toBeNull();
  expect(doorAimDistance(plane, { ...eye, z: -1.5 }, { x: 0, y: 0, z: 1 })).toBe(1.5);
  const angle = 55 * Math.PI / 180;
  expect(doorAimDistance(plane, { x: Math.sin(angle) * 1.5, y: 1, z: Math.cos(angle) * 1.5 },
    { x: -Math.sin(angle), y: 0, z: -Math.cos(angle) })).toBeCloseTo(1.5);
  const outside = 65 * Math.PI / 180;
  expect(doorAimDistance(plane, { x: Math.sin(outside), y: 1, z: Math.cos(outside) },
    { x: -Math.sin(outside), y: 0, z: -Math.cos(outside) })).toBeNull();
});

it('turns the authored hinge by 90 degrees, updates collision and restores its closed pose', () => {
  const node = createTransformNode('Door'); node.rotation.x = -Math.PI / 2;
  const leaf = Object.assign(createTransformNode('leaf'), {
    boundMin: [-0.5, -0.02, -1] as [number, number, number],
    boundMax: [0.5, 0.02, 1] as [number, number, number],
  }); leaf.parent = node;
  let updates = 0;
  const door = createDoorInteraction(node, leaf, () => updates++);
  const closed = door.plane();
  door.toggle();
  expect(door.plane().normal.z).toBeCloseTo(closed.normal.z); // No instant rotation.
  door.update(0.325);
  const middle = door.plane();
  const midDot = Math.abs(closed.normal.x * middle.normal.x + closed.normal.y * middle.normal.y + closed.normal.z * middle.normal.z);
  expect(midDot).toBeCloseTo(Math.SQRT1_2);
  door.update(0.325); const open = door.plane();
  expect(door.open).toBe(true);
  expect(Math.abs(closed.normal.x * open.normal.x + closed.normal.y * open.normal.y + closed.normal.z * open.normal.z)).toBeLessThan(0.00001);
  expect(updates).toBe(2);
  door.toggle();
  expect(door.open).toBe(false);
  door.update(0.65);
  expect(updates).toBe(3); expect(door.moving).toBe(false);
  expect(door.plane().normal.z).toBeCloseTo(closed.normal.z);
});
