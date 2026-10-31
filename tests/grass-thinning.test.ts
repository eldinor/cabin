import {expect,it} from 'vitest';
import {grassDensityFraction,grassPriority} from '../src/grass-thinning';
import {GRASS_DEFAULTS,upgradeGrassBudget,validGrass} from '../src/vegetation-settings';

it('protects foreground density and smoothly reduces it to the chosen minimum',()=>{
  const fractions=[0,8,12,18,24,28,40].map(d=>grassDensityFraction(d,8,28,.3));
  expect(fractions[0]).toBe(1);expect(fractions[1]).toBe(1);expect(fractions.at(-1)).toBeCloseTo(.3);
  for(let i=1;i<fractions.length;i++)expect(fractions[i]).toBeLessThanOrEqual(fractions[i-1]);
  expect(grassDensityFraction(25,8,28,1)).toBe(1);
  expect(validGrass({...GRASS_DEFAULTS,thinningEnd:GRASS_DEFAULTS.thinningStart})).toBe(false);
});

it('upgrades the previous default budget without overwriting custom settings',()=>{
  const previous={...GRASS_DEFAULTS,density:20,lodDistance:12,lodBand:3,drawDistance:35,thinningStart:8,thinningEnd:28,farDensity:.3};
  expect(upgradeGrassBudget({...previous,cloverDensity:2,seed:123})).toEqual({...GRASS_DEFAULTS,cloverDensity:2,seed:123});
  const custom={...previous,lodDistance:9};expect(upgradeGrassBudget(custom)).toEqual(custom);
  expect(validGrass({...GRASS_DEFAULTS,density:32})).toBe(true);
  expect(validGrass({...GRASS_DEFAULTS,density:33})).toBe(false);
});

it('retained prefixes are stable, spatially spread and nested across distances',()=>{
  const plants=Array.from({length:1000},(_,i)=>({x:i%40,z:Math.floor(i/40)}));
  const ranked=plants.toSorted((a,b)=>grassPriority(a.x,a.z,0,718923)-grassPriority(b.x,b.z,0,718923));
  expect(ranked).toEqual(plants.toSorted((a,b)=>grassPriority(a.x,a.z,0,718923)-grassPriority(b.x,b.z,0,718923)));
  const near=new Set(ranked.slice(0,600)),far=ranked.slice(0,300);
  expect(far.every(p=>near.has(p))).toBe(true);
  for(let x=0;x<40;x+=10)expect(far.filter(p=>p.x>=x&&p.x<x+10).length).toBeGreaterThan(40);
});
