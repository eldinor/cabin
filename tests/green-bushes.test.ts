import {readFileSync} from 'node:fs';
import {test,expect} from 'vitest';
import {createGreenBushPlacement,GREEN_BUSH_DEFAULTS,type GreenBushDescriptor} from '../src/green-bush-placement';
import {greenBushLodRanges} from '../src/green-bush-lod';
import {createInstallationTerrain} from '../src/installation-terrain';
import {createBushPlacement} from '../src/bush-placement';
import {createTreePlacement} from '../src/tree-placement';
import {FENCE_YARD} from '../src/fence';

const descriptors=JSON.parse(readFileSync('public/bushes/green-bushes.json','utf8')) as GreenBushDescriptor[];
test('selected bushes have aligned root frames and a three-sided plus top impostor',()=>{
  const b=readFileSync('public/bushes/green-bushes.glb'),length=b.readUInt32LE(12),g=JSON.parse(b.subarray(20,20+length).toString()),bin=b.subarray(28+length);
  expect(g.meshes).toHaveLength(18);expect(g.materials).toHaveLength(6);expect(g.images).toHaveLength(10);expect(g.materials.every((m:{alphaMode:string})=>m.alphaMode!=='BLEND')).toBe(true);
  for(const d of descriptors){const near=g.meshes.find((m:{name:string})=>m.name===`green-bush-${d.variant}-lod0-${d.hasBark?'bark':'foliage'}`),low=g.meshes.find((m:{name:string})=>m.name===`green-bush-${d.variant}-lod2-${d.hasBark?'bark':'foliage'}`);
    expect(g.accessors[near.primitives[0].attributes.POSITION].min[1]).toBeCloseTo(0,3);expect(Math.abs(g.accessors[low.primitives[0].attributes.POSITION].min[1])).toBeLessThan(.06);
    const p=g.meshes.find((m:{name:string})=>m.name===`green-bush-${d.variant}-lod3-impostor`).primitives[0];expect(g.accessors[p.indices].count/3).toBe(16);
    const a=g.accessors[p.attributes.NORMAL],v=g.bufferViews[a.bufferView],normals=new Set<string>();
    for(let i=0;i<a.count;i++)normals.add([0,1,2].map(k=>Math.round(bin.readFloatLE(v.byteOffset+i*12+k*4)*100)/100).join(','));expect(normals.size).toBe(4);
  }
});
test('forest groups preserve yard/prop/tree/lilac clearance, density and deterministic placement',()=>{
  const terrain=createInstallationTerrain(),excluded={minX:-30,maxX:-20,minZ:-30,maxZ:-20},lilacs=createBushPlacement(terrain,[excluded]),trees=createTreePlacement(terrain,[excluded]);
  const plants=createGreenBushPlacement(terrain,[excluded],lilacs,trees,descriptors);
  console.log('Green bushes:',plants.length,descriptors.map(d=>plants.filter(p=>p.variant===d.variant).length));
  // The authored density produces 20 bushes on both Lite 1.33 and 1.44.
  expect(plants.length).toBe(20);expect(new Set(plants.map(p=>p.variant)).size).toBe(4);
  expect(plants).toEqual(createGreenBushPlacement(terrain,[excluded],lilacs,trees,descriptors));
  for(const p of plants){const radius=descriptors[p.variant].radius*p.scale;
    for(const b of [FENCE_YARD,excluded])expect(p.x>b.minX-radius-.35&&p.x<b.maxX+radius+.35&&p.z>b.minZ-radius-.35&&p.z<b.maxZ+radius+.35).toBe(false);
    for(const b of lilacs)expect(Math.hypot(b.x-p.x,b.z-p.z)).toBeGreaterThanOrEqual(1.2*b.scale+radius+.4);
    for(const b of trees)expect(Math.hypot(b.x-p.x,b.z-p.z)).toBeGreaterThanOrEqual(.4*b.scale+radius*.4);
  }
  expect(createGreenBushPlacement(terrain,[],[],[],descriptors,{...GREEN_BUSH_DEFAULTS,density:0})).toHaveLength(0);
  expect(createGreenBushPlacement(terrain,[],[],[],descriptors,{...GREEN_BUSH_DEFAULTS,enabled:false})).toHaveLength(0);
  expect(createGreenBushPlacement(terrain,[excluded],lilacs,trees,descriptors,{...GREEN_BUSH_DEFAULTS,density:6}).length).toBeGreaterThan(plants.length);
  expect(greenBushLodRanges(GREEN_BUSH_DEFAULTS)).toEqual({nearStart:5,nearEnd:7,farStart:20,farEnd:26,drawStart:37,drawEnd:42});
});
