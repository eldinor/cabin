import {expect,it} from 'vitest';
import {createInstallationTerrain} from '../src/installation-terrain';
import {createGrassPlacement} from '../src/grass-placement';
import {GRASS_DEFAULTS,validGrass} from '../src/vegetation-settings';
import {pgGrassDefaults} from '../src/pg-grass-profile';

it('replaces grass density/mix without relocating flowers or clover or changing their tuning',()=>{
  const terrain=createInstallationTerrain(),original={...GRASS_DEFAULTS,density:12,flowerDensity:.3,flowerScale:1.2,cloverDensity:2,cloverScale:1.1,seed:12489};
  const next=pgGrassDefaults(original),excluded=[{minX:-12,maxX:-4,minZ:-20,maxZ:2}],lush=[{x:-2,z:-4,radius:3}];
  expect(validGrass(next)).toBe(true);
  const before=createGrassPlacement(terrain,excluded,original,lush),after=createGrassPlacement(terrain,excluded,next,lush);
  const otherPlants=(chunks:typeof before)=>chunks.map(c=>({x:c.x,z:c.z,plants:c.tufts.filter(t=>t.variant>=4)}));
  expect(otherPlants(after)).toEqual(otherPlants(before));
  expect(after.flatMap(c=>c.tufts).filter(t=>t.variant>=9).length).toBeGreaterThan(0);
  expect(after.flatMap(c=>c.tufts).filter(t=>t.variant<4).length).toBeLessThan(before.flatMap(c=>c.tufts).filter(t=>t.variant<4).length);
  expect(original.density).toBe(12);
});
