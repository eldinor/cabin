import {expect,it} from 'vitest';
import {lootCameraRotation,lootRelativeRotation,multiplyLootRotation,levelLootRotation,interpolateLootRotation} from '../src/loot-orientation';

it('retains the horizontal grab angle through yaw and yaw wrap while staying level',()=>{
  const original=lootCameraRotation(.7),start=lootCameraRotation(2.4);
  const relative=lootRelativeRotation(start,original);
  for(const yaw of [2.4,-1.5,5.8,5.8+Math.PI*2]){
    const camera=lootCameraRotation(yaw),world=multiplyLootRotation(camera,relative);
    const recovered=lootRelativeRotation(camera,world);
    for(const k of ['x','y','z','w'] as const)expect(recovered[k]).toBeCloseTo(relative[k],10);
    expect(Math.hypot(world.x,world.y,world.z,world.w)).toBeCloseTo(1,10);
    expect(world.x).toBe(0);expect(world.z).toBe(0);
  }
  const restored=multiplyLootRotation(start,relative);
  for(const k of ['x','y','z','w'] as const)expect(restored[k]).toBeCloseTo(original[k],10);
});
it('levels tipped items and handles a vertical forward axis',()=>{
  const yaw=lootCameraRotation(.7),tilt={x:Math.sin(.4),y:0,z:0,w:Math.cos(.4)};
  const level=levelLootRotation(multiplyLootRotation(yaw,tilt));
  expect(level.x).toBe(0);expect(level.z).toBe(0);expect(level.y).toBeCloseTo(yaw.y,10);
  const vertical=levelLootRotation(multiplyLootRotation(yaw,{x:Math.SQRT1_2,y:0,z:0,w:Math.SQRT1_2}));
  expect(vertical.y).toBeCloseTo(yaw.y,10);
});
it('turns across the shortest arc and handles equivalent quaternion signs',()=>{
  const start=lootCameraRotation(170*Math.PI/180),end=lootCameraRotation(-170*Math.PI/180);
  const half=interpolateLootRotation(start,end,.5);
  expect(Math.abs(half.y)).toBeCloseTo(1,8);expect(half.w).toBeCloseTo(0,8);
  const same=interpolateLootRotation(start,{x:-start.x,y:-start.y,z:-start.z,w:-start.w},.5);
  expect(same.y).toBeCloseTo(start.y,8);expect(same.w).toBeCloseTo(start.w,8);
  expect(Math.hypot(same.x,same.y,same.z,same.w)).toBeCloseTo(1,8);
});
