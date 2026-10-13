import {readFileSync} from 'node:fs';
import {expect,it} from 'vitest';
import {createTreePlacement,TREE_DEFAULTS,validTrees} from '../src/tree-placement';
import {createInstallationTerrain} from '../src/installation-terrain';
import {FENCE_YARD} from '../src/fence';

it('places repeatable forest trees with spacing and an open yard',()=>{
  const terrain=createInstallationTerrain(),exclusion={minX:0,maxX:10,minZ:0,maxZ:10};
  const trees=createTreePlacement(terrain,[exclusion]);expect(trees).toEqual(createTreePlacement(terrain,[exclusion]));
  expect(trees.length).toBeGreaterThan(20);expect(trees.length).toBeLessThan(150);expect(new Set(trees.map(t=>t.variant)).size).toBe(9);
  for(const t of trees){expect(t.x>FENCE_YARD.minX-1.5&&t.x<FENCE_YARD.maxX+1.5&&t.z>FENCE_YARD.minZ-1.5&&t.z<FENCE_YARD.maxZ+1.5).toBe(false);
    expect(t.x>-2&&t.x<12&&t.z>-2&&t.z<12).toBe(false);expect(Math.abs(t.x-t.chunkX)).toBeLessThan(8);expect(Math.abs(t.z-t.chunkZ)).toBeLessThan(8);}
  for(let i=0;i<trees.length;i++)for(let j=i+1;j<trees.length;j++)expect(Math.hypot(trees[i].x-trees[j].x,trees[i].z-trees[j].z)).toBeGreaterThanOrEqual(TREE_DEFAULTS.spacing);
  expect(createTreePlacement(terrain,[],{...TREE_DEFAULTS,enabled:false})).toHaveLength(0);
  expect(createTreePlacement(terrain,[],{...TREE_DEFAULTS,density:0})).toHaveLength(0);
  expect(validTrees({...TREE_DEFAULTS,drawDistance:10,lodDistance:20})).toBe(false);
});

it('prepares two matching tree LODs with shared opaque bark and cutout foliage',()=>{
  const b=readFileSync('public/trees/firs-lod0-lod1.glb'),length=b.readUInt32LE(12),json=JSON.parse(b.subarray(20,20+length).toString());
  expect(json.meshes).toHaveLength(36);expect(json.materials).toHaveLength(2);expect(json.images).toHaveLength(6);
  expect(json.materials[0].alphaMode).toBe('OPAQUE');expect(json.materials[1].alphaMode).toBe('MASK');expect(json.materials[1].doubleSided).toBe(true);
  for(let variant=0;variant<9;variant++)for(const part of ['bark','foliage']){
    const full=json.meshes.find((m:{name:string})=>m.name===`fir-${variant}-lod0-${part}`).primitives[0],low=json.meshes.find((m:{name:string})=>m.name===`fir-${variant}-lod1-${part}`).primitives[0];
    expect(json.accessors[low.indices].count).toBeLessThanOrEqual(json.accessors[full.indices].count);
    if(part==='bark'){expect(json.accessors[full.attributes.POSITION].min[1]).toBeCloseTo(0,5);expect(json.accessors[low.attributes.POSITION].min[1]).toBeCloseTo(0,5);}
  }
});
