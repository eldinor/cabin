import {readFileSync} from 'node:fs';
import {expect,it} from 'vitest';
import {createInstallationTerrain} from '../src/installation-terrain';
import {createBushPlacement,BUSH_DEFAULTS,validBushes} from '../src/bush-placement';
import {FENCE_YARD} from '../src/fence';

it('places a small repeatable group with spacing, chunks and clear prop footprints',()=>{
  const terrain=createInstallationTerrain(),exclusion={minX:-16,maxX:-11,minZ:-6,maxZ:-2};
  const bushes=createBushPlacement(terrain,[exclusion]);
  expect(bushes).toEqual(createBushPlacement(terrain,[exclusion]));
  expect(bushes.length).toBeGreaterThanOrEqual(18);expect(bushes.length).toBeLessThanOrEqual(48);
  expect(new Set(bushes.map(b=>b.variant)).size).toBe(6);
  for(const b of bushes){expect(Math.abs(b.x-b.chunkX)).toBeLessThan(8.01);expect(Math.abs(b.z-b.chunkZ)).toBeLessThan(8.01);
    const padding=b.scale*(b.variant<3?.8:1.9)+.25;
    expect(b.x>exclusion.minX-padding&&b.x<exclusion.maxX+padding&&b.z>exclusion.minZ-padding&&b.z<exclusion.maxZ+padding).toBe(false);}
  for(let i=0;i<bushes.length;i++)for(let j=i+1;j<bushes.length;j++)expect(Math.hypot(bushes[i].x-bushes[j].x,bushes[i].z-bushes[j].z)).toBeGreaterThanOrEqual(BUSH_DEFAULTS.spacing);
  expect(createBushPlacement(terrain,[],{...BUSH_DEFAULTS,density:0})).toHaveLength(0);
  expect(createBushPlacement(terrain,[],{...BUSH_DEFAULTS,enabled:false})).toHaveLength(0);
  expect(validBushes({...BUSH_DEFAULTS,drawDistance:5,lodDistance:10})).toBe(false);
});

it('keeps bushes and their foliage outside the yard with saved density and scale settings',()=>{
  const terrain=createInstallationTerrain();
  for(const scale of [.25,1,2])for(const seed of [BUSH_DEFAULTS.seed,12345]){
    const bushes=createBushPlacement(terrain,[],{...BUSH_DEFAULTS,scale,seed});
    expect(bushes.length).toBeGreaterThan(0);
    for(const b of bushes){
      const padding=b.scale*(b.variant<3?.8:1.9)+.25;
      expect(b.x+padding<FENCE_YARD.minX||b.x-padding>FENCE_YARD.maxX||b.z+padding<FENCE_YARD.minZ||b.z-padding>FENCE_YARD.maxZ).toBe(true);
    }
  }
});

it('keeps two authored lilac LODs, grounded stems and shared cutout materials',()=>{
  const bytes=readFileSync('public/bushes/lilacs-lod0-lod2.glb'),size=bytes.readUInt32LE(12),json=JSON.parse(bytes.subarray(20,20+size).toString());
  expect(json.meshes).toHaveLength(24);expect(json.images).toHaveLength(6);expect(json.materials).toHaveLength(2);
  expect(json.materials[0].alphaMode).toBe('OPAQUE');expect(json.materials[1].alphaMode).toBe('MASK');expect(json.materials[1].alphaCutoff).toBe(.45);
  for(let v=0;v<6;v++)for(const part of ['bark','foliage']){
    const a=json.meshes.find((m:{name:string})=>m.name===`lilac-${v}-lod0-${part}`).primitives[0],b=json.meshes.find((m:{name:string})=>m.name===`lilac-${v}-lod2-${part}`).primitives[0];
    expect(json.accessors[b.indices].count).toBeLessThanOrEqual(json.accessors[a.indices].count);
    if(part==='bark')for(const p of [a,b])expect(json.accessors[p.attributes.POSITION].min[1]).toBeCloseTo(0,5);
  }
});
