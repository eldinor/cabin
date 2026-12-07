import {readFileSync} from 'node:fs';
import {test,expect} from 'vitest';
import {createMaplePlacement,type MapleDescriptor} from '../src/maple-placement';
import {createTreePlacement} from '../src/tree-placement';
import {createInstallationTerrain} from '../src/installation-terrain';
import {createInstallationBiomes} from '../src/installation-biomes';
import {INSTALLATION_GROUND} from '../src/installation-terrain';
import {FENCE_YARD} from '../src/fence';

const descriptors=JSON.parse(readFileSync('public/trees/maples.json','utf8')) as MapleDescriptor[];
test('maples fill repeatable forest gaps with fir clearance and no yard/prop overlap',()=>{
  const terrain=createInstallationTerrain(),excluded={minX:-30,maxX:-20,minZ:-35,maxZ:-25},firs=createTreePlacement(terrain,[excluded]);
  const trees=createMaplePlacement(terrain,[excluded],firs,descriptors),map=createInstallationBiomes(),area=INSTALLATION_GROUND;
  console.log('Maple placement:',trees.length,'variants',descriptors.map(d=>trees.filter(t=>t.variant===d.variant).length));
  // The island conversion leaves fewer eligible gaps than the former full land map.
  expect(trees.length).toBeGreaterThan(0);expect(trees.length).toBeLessThan(100);expect(new Set(trees.map(t=>t.variant)).size).toBe(4);
  expect(trees).toEqual(createMaplePlacement(terrain,[excluded],firs,descriptors));
  for(const t of trees){
    expect(t.x>FENCE_YARD.minX-3&&t.x<FENCE_YARD.maxX+3&&t.z>FENCE_YARD.minZ-3&&t.z<FENCE_YARD.maxZ+3).toBe(false);
    const pad=Math.max(2,t.radius*.5);expect(t.x>excluded.minX-pad&&t.x<excluded.maxX+pad&&t.z>excluded.minZ-pad&&t.z<excluded.maxZ+pad).toBe(false);
    for(const fir of firs)expect(Math.hypot(t.x-fir.x,t.z-fir.z)).toBeGreaterThanOrEqual(3.5*fir.scale+t.radius*.65);
    const col=Math.round((t.x-area.minX)/(area.maxX-area.minX)*(map.size-1)),row=Math.round((area.maxZ-t.z)/(area.maxZ-area.minZ)*(map.size-1));
    expect(map.mask[(row*map.size+col)*4+1]).toBeGreaterThanOrEqual(140);
  }
  const crowded=[...firs,...trees];expect(createMaplePlacement(terrain,[excluded],crowded,descriptors)).not.toEqual(trees);
});

test('prepared maples retain only four variants, three aligned LODs and cutout foliage',()=>{
  const b=readFileSync('public/trees/maples.glb'),json=JSON.parse(b.subarray(20,20+b.readUInt32LE(12)).toString());
  expect(json.meshes).toHaveLength(20);expect(json.materials).toHaveLength(6);
  expect(json.materials.every((m:{alphaMode:string})=>m.alphaMode!=='BLEND')).toBe(true);
  for(const d of descriptors){
    for(const lod of [0,2]){const mesh=json.meshes.find((m:{name:string})=>m.name===`maple-${d.variant}-lod${lod}-bark`),a=json.accessors[mesh.primitives[0].attributes.POSITION];
      expect(a.min[1]).toBeCloseTo(0,3);}
    const impostor=json.meshes.find((m:{name:string})=>m.name===`maple-${d.variant}-lod3-impostor`);
    expect(json.accessors[impostor.primitives[0].indices].count/3).toBe(36);
  }
});
