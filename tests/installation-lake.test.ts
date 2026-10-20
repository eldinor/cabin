import {expect,it} from 'vitest';
import {createInstallationTerrain,INSTALLATION_GROUND} from '../src/installation-terrain';
import {createInstallationBiomes} from '../src/installation-biomes';
import {INSTALLATION_WATER_LEVEL,installationShoreX,installationLakeDistance,createInstallationWaterGeometry} from '../src/installation-lake';
import {sampleHeight} from '../src/terrain';
import {FENCE_YARD} from '../src/fence';
import {createGrassPlacement} from '../src/grass-placement';
import {createTreePlacement} from '../src/tree-placement';
import {createBushPlacement} from '../src/bush-placement';

it('keeps the yard flat and all terrain borders submerged around the island',()=>{
  const terrain=createInstallationTerrain();
  for(let x=FENCE_YARD.minX;x<=FENCE_YARD.maxX;x+=1)for(let z=FENCE_YARD.minZ;z<=FENCE_YARD.maxZ;z+=1)expect(sampleHeight(terrain,x,z)).toBeCloseTo(0,5);
  for(const z of [-30,-13]){
    const shore=installationShoreX(z);expect(shore).toBeGreaterThan(FENCE_YARD.maxX+4);
    expect(Math.abs(sampleHeight(terrain,shore,z)-INSTALLATION_WATER_LEVEL)).toBeLessThan(.03);
    expect(sampleHeight(terrain,shore-3,z)).toBeGreaterThan(INSTALLATION_WATER_LEVEL);
    expect(sampleHeight(terrain,INSTALLATION_GROUND.maxX,z)).toBeLessThan(INSTALLATION_WATER_LEVEL-1.9);
  }
  const area=INSTALLATION_GROUND;
  for(let t=0;t<=1;t+=.01){
    const x=area.minX+t*(area.maxX-area.minX),z=area.minZ+t*(area.maxZ-area.minZ);
    for(const [px,pz] of [[x,area.minZ],[x,area.maxZ],[area.minX,z],[area.maxX,z]]){
      expect(installationLakeDistance(px,pz)).toBeGreaterThan(0);
      expect(sampleHeight(terrain,px,pz)).toBeLessThan(INSTALLATION_WATER_LEVEL-.1);
    }
  }
  expect(Math.max(...terrain.heights)-Math.min(...terrain.heights)).toBeLessThanOrEqual(8.01);
});

it('has continuous water strips around the complete shoreline with no open seam',()=>{
  const {positions,indices}=createInstallationWaterGeometry(),terrain=createInstallationTerrain();
  const segments=384,shoreRow=4;
  for(let col=0;col<segments;col++){
    const i=(shoreRow*segments+col)*3,x=positions[i],z=positions[i+2];
    expect(Math.abs(installationLakeDistance(x,z))).toBeLessThan(.001);
    expect(Math.abs(sampleHeight(terrain,x,z)-INSTALLATION_WATER_LEVEL)).toBeLessThan(.04);
  }
  expect([...indices].every(i=>i<positions.length/3)).toBe(true);
  expect([...indices.slice((segments-1)*6,segments*6)]).toEqual([383,0,767,0,384,767]);
  expect(positions.length/3).toBeLessThan(8000);
});

it('has separate inland hills and low areas instead of a continuous rise away from the lake',()=>{
  const terrain=createInstallationTerrain();
  expect(Math.max(...terrain.heights)-Math.min(...terrain.heights)).toBeCloseTo(8,2);
  // Walking inland over the northern hill also descends on its western side.
  expect(sampleHeight(terrain,-34,12)).toBeGreaterThan(4.8);
  expect(sampleHeight(terrain,-60,12)).toBeLessThan(1);
  expect(sampleHeight(terrain,-10,12)).toBeLessThan(1);
  // A second southern hill is separated from the northern hill by low ground.
  expect(sampleHeight(terrain,-24,-43)).toBeGreaterThan(3);
  expect(sampleHeight(terrain,-24,-24)).toBeLessThan(1);
  expect(sampleHeight(terrain,-24,-65)).toBeLessThan(1);
  for(let z=-60;z<=40;z+=10)expect(sampleHeight(terrain,-63,z)).toBeLessThan(1);
});

it('textures the shore and underwater floor while keeping vegetation out of water',()=>{
  const terrain=createInstallationTerrain(),map=createInstallationBiomes(),area=INSTALLATION_GROUND;
  for(let row=0;row<map.size;row++)for(let col=0;col<map.size;col++){
    const x=area.minX+col/(map.size-1)*(area.maxX-area.minX),z=area.maxZ-row/(map.size-1)*(area.maxZ-area.minZ);
    if(installationLakeDistance(x,z)>=0){const i=(row*map.size+col)*4;expect(map.shore[i]).toBe(255);expect([...map.mask.slice(i+1,i+4)]).toEqual([0,0,0]);}
  }
  const placements=[...createGrassPlacement(terrain,[]).flatMap(c=>c.tufts),...createTreePlacement(terrain,[]),...createBushPlacement(terrain,[])];
  for(const p of placements)expect(installationLakeDistance(p.x,p.z)).toBeLessThan(-2);
});
