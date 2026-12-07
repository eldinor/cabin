import {expect,it} from 'vitest';
import {createRunningStepTravel} from '../src/footsteps/running-travel';
const m={distance:.1,surfaceRise:0,onTerrain:true,running:true,grounded:true,moving:true,active:true};
it('measures terrain travel consistently uphill and downhill without counting vertical capsule corrections',()=>{
  const uphill=createRunningStepTravel(),downhill=createRunningStepTravel(),props=createRunningStepTravel();
  expect(uphill.advance(.02,{...m,surfaceRise:.05})).toBeCloseTo(Math.hypot(.1,.05));
  expect(downhill.advance(.02,{...m,surfaceRise:-.05})).toBeCloseTo(Math.hypot(.1,.05));
  expect(props.advance(.02,{...m,surfaceRise:2,onTerrain:false})).toBe(.1);
});
it('filters alternating solver speed while retaining travel over time',()=>{
  const travel=createRunningStepTravel();travel.advance(.02,m);let sum=0;const speeds:number[]=[];
  for(let i=0;i<100;i++){const d=travel.advance(.02,{...m,distance:i%2?.14:.06});sum+=d;if(i>20)speeds.push(d/.02);}
  expect(Math.max(...speeds)-Math.min(...speeds)).toBeLessThan(.2);
  expect(sum).toBeCloseTo(10,1);
});
it('keeps walking unchanged and stops immediately at walls, jumps, pauses and teleports',()=>{
  const t=createRunningStepTravel();t.advance(.02,m);
  expect(t.advance(.02,{...m,running:false,surfaceRise:1})).toBe(.1);
  expect(t.advance(.02,{...m,distance:0})).toBe(0);
  expect(t.advance(.02,{...m,grounded:false})).toBe(0);
  expect(t.advance(.02,{...m,active:false})).toBe(0);
  expect(t.advance(.02,{...m,distance:100})).toBe(100);
  t.reset();expect(t.advance(.02,m)).toBe(.1);
});
