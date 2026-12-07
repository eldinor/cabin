import {expect,it} from 'vitest';
import {Headbob} from '../src/headbob';

function gait(crouching=false,sprinting=false,intensity=50){
  const bob=new Headbob(),samples=[];
  const speed=crouching?1.8:sprinting?5.5:3;
  for(let i=0;i<360;i++){
    bob.advance(1/60,{distance:speed/60,grounded:true,active:true,crouching,sprinting});
    const sample=bob.sample(1/60,intensity);if(i>120)samples.push(sample);
  }
  return {bob,samples};
}
it('keeps the default gait controlled and makes crouching softer and sprinting heavier',()=>{
  const range=(samples:ReturnType<typeof gait>['samples'])=>Math.max(...samples.map(s=>s.y))-Math.min(...samples.map(s=>s.y));
  const walk=gait(),crouch=gait(true),sprint=gait(false,true);
  expect(range(walk.samples)).toBeGreaterThan(.004);
  expect(range(walk.samples)).toBeLessThan(.03);
  expect(range(crouch.samples)).toBeLessThan(range(walk.samples)*.6);
  expect(range(sprint.samples)).toBeGreaterThan(range(walk.samples));
  expect(Math.max(...walk.samples.map(s=>Math.abs(s.roll)))).toBeLessThan(.003);
});
it('provides a clearly stronger upper intensity range',()=>{
  const span=(intensity:number)=>{const values=gait(false,false,intensity).samples.map(s=>s.y);return Math.max(...values)-Math.min(...values);};
  const moderate=span(50),strong=span(99);
  expect(strong).toBeGreaterThan(.035);
  expect(strong).toBeLessThan(.065);
  expect(strong/moderate).toBeGreaterThan(2.9);
});
it('settles when stationary or airborne and disables all motion at zero intensity',()=>{
  const {bob}=gait();
  for(let i=0;i<120;i++){
    bob.advance(1/60,{distance:0,grounded:true,active:true,crouching:false,sprinting:false});bob.sample(1/60,50);
  }
  expect(Math.abs(bob.sample(1/60,50).y)).toBeLessThan(.00001);
  bob.reset();
  for(let i=0;i<60;i++){bob.advance(1/60,{distance:.05,grounded:false,active:true,crouching:false,sprinting:false});expect(bob.sample(1/60,50).y).toBe(0);}
  bob.land(-8);expect(bob.sample(1/60,0)).toEqual({x:0,y:-0,roll:-0});
  expect(bob.sample(1/60,50).y).toBeLessThan(0);
  bob.reset();expect(bob.sample(1/60,50).y).toBe(0);
});
