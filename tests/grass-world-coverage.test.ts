import {createHash} from 'node:crypto';
import {expect,it} from 'vitest';
import {createGrassPlacement} from '../src/grass-placement';
import {createInstallationTerrain,INSTALLATION_GROUND} from '../src/installation-terrain';
import {createInstallationBiomes} from '../src/installation-biomes';
import {INSTALLATION_WATER_LEVEL} from '../src/installation-lake';

it('preserves the authored trial-region procedural population',()=>{
  const legacy=createGrassPlacement(createInstallationTerrain(),[]).filter(c=>!c.simple).map(({simple,...chunk})=>chunk);
  expect(legacy).toHaveLength(16);
  expect(createHash('sha256').update(JSON.stringify(legacy)).digest('hex')).toBe('4295457cec2c974d39c31c15d67dd3547b8a06cf488e230bbfa027d61f5de56b');
});

it('adds only plain grass across distant dry meadow regions and respects exclusions',()=>{
  const excluded={minX:-45,maxX:-35,minZ:10,maxZ:25};
  const chunks=createGrassPlacement(createInstallationTerrain(),[excluded]),outer=chunks.filter(c=>c.simple).flatMap(c=>c.tufts);
  expect(outer.length).toBeGreaterThan(10000);
  expect(outer.some(t=>t.x< -40)).toBe(true);
  expect(outer.some(t=>t.z>20)).toBe(true);
  expect(outer.some(t=>t.z< -40)).toBe(true);
  const biome=createInstallationBiomes(),area=INSTALLATION_GROUND;
  for(const t of outer){
    expect(t.variant).toBeLessThan(4);
    expect(t.x).toBeGreaterThanOrEqual(area.minX);expect(t.x).toBeLessThanOrEqual(area.maxX);
    expect(t.z).toBeGreaterThanOrEqual(area.minZ);expect(t.z).toBeLessThanOrEqual(area.maxZ);
    expect(t.y).toBeGreaterThan(INSTALLATION_WATER_LEVEL);
    expect(t.x>excluded.minX&&t.x<excluded.maxX&&t.z>excluded.minZ&&t.z<excluded.maxZ).toBe(false);
    const c=Math.round((t.x-area.minX)/(area.maxX-area.minX)*(biome.size-1)),r=Math.round((area.maxZ-t.z)/(area.maxZ-area.minZ)*(biome.size-1));
    expect(biome.mask[(r*biome.size+c)*4+3]).toBeGreaterThan(0);
  }
});
