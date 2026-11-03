import {expect,it} from 'vitest';
import {installationTerrainSound,installationWaterContact} from '../src/installation-footstep-surfaces';
import {createFoliageContactIndex} from '../src/footsteps';
it('matches grass/forest/rock/shore packing with water and dirt decal priority',()=>{
  const map={size:2,mask:new Uint8Array([255,0,0,255,255,255,0,0,255,0,255,0,255,0,0,0]),shore:new Uint8Array(16)};
  map.shore[12]=255;const area={minX:0,maxX:1,minZ:0,maxZ:1};
  const sound=(x:number,z:number,y=0,soil=0)=>installationTerrainSound(map,area,x,z,y,-.8,soil);
  expect(sound(0,1)).toBe('grass');expect(sound(1,1)).toBe('forest');expect(sound(0,0)).toBe('rock');expect(sound(1,0)).toBe('gravel');
  expect(sound(0,1,0,1)).toBe('dirt');expect(sound(0,1,-1,1)).toBe('water');expect(sound(-10,10)).toBe('grass');
});
it('uses water sounds at first contact and the foam lip, while preserving dry banks and raised props',()=>{
  expect(installationWaterContact(-.8,-.8,0)).toBe(true);
  expect(installationWaterContact(-.74,-.8,-.2)).toBe(true);
  expect(installationWaterContact(-.9,-.8,2)).toBe(true);
  expect(installationWaterContact(-.74,-.8,-2)).toBe(false);
  expect(installationWaterContact(-.5,-.8,0)).toBe(false);
  expect(installationWaterContact(.2,-.8,4)).toBe(false);
});
it('tests scaled foliage canopy height, not just proximity to the trunk',()=>{
  const bounds=new Map([[0,{min:[-1,2,-1],max:[1,3,1]}]]);
  const index=createFoliageContactIndex([{x:3.9,y:0,z:0,yaw:0,scale:1,variant:0}],bounds);
  expect(index.touches(4.1,0,0,1.65)).toBe(false);expect(index.touches(4.1,0,1,2.65)).toBe(true);
  expect(index.touches(7,0,1,2.65)).toBe(false);expect(index.touches(4.1,0,3.5,5)).toBe(false);
});
it('rotates off-centre canopy bounds and rebuilds cleanly after replanting',()=>{
  const bounds=new Map([[0,{min:[1,0,-.1],max:[2,1,.1]}]]);
  const p={x:0,y:0,z:0,yaw:Math.PI/2,scale:2,variant:0};
  const index=createFoliageContactIndex([p],bounds);
  expect(index.touches(0,-3,0,1.6)).toBe(true);expect(index.touches(3,0,0,1.6)).toBe(false);
  expect(createFoliageContactIndex([],bounds).touches(0,-3,0,1.6)).toBe(false);
});
