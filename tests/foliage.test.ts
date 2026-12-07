import {expect,it} from 'vitest';
import {createFoliageRustle,type FoliageSound} from '../src/footsteps';
const motion={distance:.05,moving:true,active:true,contact:true};
function setup(){const sounds:FoliageSound[]=[];return {sounds,layer:createFoliageRustle({samples:['a','b','c'],random:()=>.5,play:e=>sounds.push(e)})};}
it('only rustles when moving through foliage, excluding teleports and invalid travel',()=>{
  for(const patch of [{active:false},{moving:false},{contact:false},{distance:0},{distance:10},{distance:NaN}]){
    const {layer,sounds}=setup();for(let i=0;i<60;i++)layer.advance(1/60,{...motion,...patch});expect(sounds).toHaveLength(0);
  }
});
it('limits cadence and avoids immediate repeats across repeated contact',()=>{
  const {layer,sounds}=setup();for(let i=0;i<180;i++)layer.advance(1/60,motion);
  expect(sounds.length).toBeGreaterThan(3);expect(sounds.length).toBeLessThanOrEqual(6);
  sounds.slice(1).forEach((e,i)=>expect(e.sample).not.toBe(sounds[i].sample));
  // Exiting/re-entering an overlapping bush cannot bypass the cooldown.
  const count=sounds.length;for(let i=0;i<5;i++){layer.advance(1/60,{...motion,contact:false});layer.advance(1/60,motion);}
  expect(sounds.length-count).toBeLessThanOrEqual(1);
});
it('scales with speed, respects disable/volume, and resets for a new session',()=>{
  const a=setup(),b=setup();a.layer.advance(1/60,motion);b.layer.advance(1/60,{...motion,distance:.09});
  expect(b.sounds[0].volume).toBeGreaterThan(a.sounds[0].volume);
  a.layer.setEnabled(false);a.layer.reset();a.layer.advance(1/60,motion);expect(a.sounds).toHaveLength(1);
  a.layer.setEnabled(true);a.layer.setVolume(.2);a.layer.reset();a.layer.advance(1/60,motion);expect(a.sounds[1].volume).toBeLessThan(.3);
});
