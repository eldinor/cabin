import {test,expect} from 'vitest';
import {createTrunkPlacement} from '../src/trunk-placement';
import {createInstallationTerrain} from '../src/installation-terrain';
import {FENCE_YARD} from '../src/fence';

test('two stump variants remain deterministic, outside the yard and clear of obstacles',()=>{
  const terrain=createInstallationTerrain(),exclusions=[{minX:-34,maxX:-28,minZ:-36,maxZ:-20}],firs=[{x:-20,z:-25}];
  const trunks=createTrunkPlacement(terrain,exclusions,firs);
  expect(trunks).toEqual(createTrunkPlacement(terrain,exclusions,firs));expect(trunks).toHaveLength(12);
  expect(new Set(trunks.map(t=>t.variant))).toEqual(new Set([0,1]));
  for(const t of trunks){
    expect(t.x<FENCE_YARD.minX-1.5||t.x>FENCE_YARD.maxX+1.5||t.z<FENCE_YARD.minZ-1.5||t.z>FENCE_YARD.maxZ+1.5).toBe(true);
    expect(exclusions.some(b=>t.x>b.minX-.9&&t.x<b.maxX+.9&&t.z>b.minZ-.9&&t.z<b.maxZ+.9)).toBe(false);
    expect(Math.hypot(t.x+20,t.z+25)).toBeGreaterThanOrEqual(1.7);
    for(const other of trunks)if(other!==t)expect(Math.hypot(t.x-other.x,t.z-other.z)).toBeGreaterThanOrEqual(2.7);
  }
});
