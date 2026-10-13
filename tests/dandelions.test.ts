import {readFileSync} from 'node:fs';
import {expect,it} from 'vitest';
import {createInstallationTerrain,INSTALLATION_GROUND} from '../src/installation-terrain';
import {createInstallationBiomes} from '../src/installation-biomes';
import {createGrassPlacement} from '../src/grass-placement';
import {GRASS_DEFAULTS} from '../src/vegetation-settings';

it('adds sparse meadow flowers without moving grass, with independent density and scale',()=>{
  const settings={...GRASS_DEFAULTS,cloverDensity:0};
  const terrain=createInstallationTerrain(),mixed=createGrassPlacement(terrain,[],settings),base=createGrassPlacement(terrain,[],{...settings,flowerDensity:0});
  expect(mixed.map(c=>c.tufts.filter(t=>t.variant<4))).toEqual(base.map(c=>c.tufts));
  const flowers=mixed.flatMap(c=>c.tufts).filter(t=>t.variant>=4);expect(flowers.length).toBeGreaterThan(5);expect(flowers.length).toBeLessThan(200);
  const map=createInstallationBiomes(),area=INSTALLATION_GROUND;
  const meadow=flowers.map(t=>{const col=Math.round((t.x-area.minX)/(area.maxX-area.minX)*(map.size-1)),row=Math.round((area.maxZ-t.z)/(area.maxZ-area.minZ)*(map.size-1)),i=(row*map.size+col)*4;return map.mask[i+3]/255*(1-map.mask[i+2]/255);});
  expect(meadow.reduce((sum,v)=>sum+v,0)/meadow.length).toBeGreaterThan(.7);
  const flowerOnly=createGrassPlacement(terrain,[],{...settings,density:0,flowerScale:2}).flatMap(c=>c.tufts);
  expect(flowerOnly.length).toBe(flowers.length);expect(flowerOnly.every(t=>t.variant>=4&&t.scale>=1.7&&t.scale<=2.3)).toBe(true);
});

it('keeps every flower-atlas triangle intact in the simplified dandelion LODs',()=>{
  const input=readFileSync('public/grass/dandelion-lods.glb'),length=input.readUInt32LE(12),json=JSON.parse(input.subarray(20,20+length).toString()),bin=input.subarray(28+length);
  expect(json.meshes).toHaveLength(10);expect(json.materials).toHaveLength(1);expect(json.materials[0].alphaMode).toBe('MASK');
  const triangles=(id:number)=>{const accessor=json.accessors[id],view=json.bufferViews[accessor.bufferView];return Array.from({length:accessor.count/3},(_,i)=>[0,1,2].map(c=>bin.readUInt16LE(view.byteOffset+(i*3+c)*2)));};
  for(let i=0;i<10;i+=2){const full=json.meshes[i].primitives[0],low=json.meshes[i+1].primitives[0],uv=json.bufferViews[json.accessors[full.attributes.TEXCOORD_0].bufferView];
    const fullTriangles=triangles(full.indices),lowTriangles=triangles(low.indices),retained=new Set(lowTriangles.map(t=>t.join(',')));
    const protectedTriangles=fullTriangles.filter(t=>t.some(v=>bin.readFloatLE(uv.byteOffset+v*8)>=.5));
    expect(protectedTriangles.length).toBeGreaterThan(0);expect(lowTriangles.length).toBeLessThan(fullTriangles.length);
    for(const triangle of protectedTriangles)expect(retained.has(triangle.join(','))).toBe(true);
    expect(json.accessors[low.attributes.POSITION].max[1]).toBeCloseTo(json.accessors[full.attributes.POSITION].max[1],6);
  }
});
