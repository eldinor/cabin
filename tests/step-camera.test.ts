import { expect, it } from 'vitest';
import { StepCameraSmoothing } from '../src/step-camera';

it('absorbs a stair rise and smoothly catches up without an abrupt camera lift', () => {
  const camera = new StepCameraSmoothing();
  const rise = 0.2;
  camera.correct(rise);
  const firstFrameRise = rise + camera.update(1 / 60);
  expect(firstFrameRise).toBeGreaterThan(0);
  expect(firstFrameRise).toBeLessThan(0.025);
  let previous = firstFrameRise;
  for (let i = 0; i < 40; i++) {
    const current = rise + camera.update(1 / 60);
    expect(current).toBeGreaterThanOrEqual(previous);
    expect(current).toBeLessThanOrEqual(rise);
    if (i === 4) expect(current).toBeLessThan(0.1); // Still easing after 100 ms.
    previous = current;
  }
  expect(previous).toBeGreaterThan(0.195);
});

it('smooths descent, bounds accumulated corrections and resets for jumps or teleports', () => {
  const camera = new StepCameraSmoothing(0.45);
  camera.correct(-0.2);
  expect(-0.2 + camera.update(1 / 60)).toBeGreaterThan(-0.05);
  camera.correct(-2);
  expect(camera.update(0)).toBe(0.45);
  camera.reset();
  expect(camera.update(1 / 60)).toBe(0);
  // Continuous movement receives no damping unless a stair event occurs.
  expect(camera.update(1)).toBe(0);
});

it('absorbs unreported support corrections without double-counting step events',()=>{
  const camera=new StepCameraSmoothing();
  camera.beginStep();camera.finishStep(.25,0,true);
  expect(.25+camera.update(1/60)).toBeLessThan(.03);
  camera.reset();camera.beginStep();camera.correct(.25);camera.finishStep(.25,0,true);
  expect(camera.update(0)).toBeCloseTo(-.25);
});

it('keeps correction continuous when stepping off support and preserves airborne travel',()=>{
  const camera=new StepCameraSmoothing();camera.correct(.3);
  const before=camera.update(1/60);
  camera.beginStep();camera.finishStep(-.01,-.01,false);
  const after=camera.update(1/60);expect(Math.abs(after-before)).toBeLessThanOrEqual(.025);
  camera.reset();camera.beginStep();camera.finishStep(.12,.12,false);expect(camera.update(1/60)).toBe(0);
});
