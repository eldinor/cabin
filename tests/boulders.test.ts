import {readFileSync} from 'node:fs';
import {expect,it} from 'vitest';
import {PNG} from 'pngjs';
import {createInstallationTerrain} from '../src/installation-terrain';
import {installationRockPlacements} from '../src/rock-placement';
import {boulderPlacement} from '../src/boulder-placement';
import {installationRockCoverage,distanceOutsideYard} from '../src/installation-rock-regions';
const manifest=JSON.parse(readFileSync('public/boulders/boulders.json','utf8'));
it('uses 1K maps for the boulders',()=>{
  for(const [name,size] of [['granite-color',1024],['granite-normal',1024],['granite-orm',1024],['granite-height',1024]] as const){
    const png=readFileSync(`public/boulders/${name}.png`);expect(png.readUInt32BE(16)).toBe(size);expect(png.readUInt32BE(20)).toBe(size);
  }
  expect(manifest.textureResolution).toEqual({near:1024,far:1024});
});
it('aligns height with packed relief and darkens occlusion in the deeper crevices',()=>{
  const height=PNG.sync.read(readFileSync('public/boulders/granite-height.png'));
  const orm=PNG.sync.read(readFileSync('public/boulders/granite-orm.png'));
  let mismatched=0,deep=0,flat=0,deepAo=0,flatAo=0;
  for(let i=0;i<height.data.length;i+=4){
    if(height.data[i]!==orm.data[i+3])mismatched++;
    if(height.data[i]<115){deep++;deepAo+=orm.data[i]/255;}
    if(height.data[i]>173){flat++;flatAo+=orm.data[i]/255;}
  }
  expect(mismatched).toBe(0);expect(deep).toBeGreaterThan(300);expect(flat).toBeGreaterThan(1000);
  expect(deepAo/deep).toBeLessThan(flatAo/flat-.15);
  expect(manifest.surfaceDetail.crackCoverage).toBeGreaterThan(.002);expect(manifest.surfaceDetail.crackCoverage).toBeLessThan(.04);
  expect(manifest.surfaceDetail.pitCoverage).toBeGreaterThan(.002);
});

it('places three distinct dry boulders on rocky footprints outside the yard',()=>{
  const terrain=createInstallationTerrain(),occupied=installationRockPlacements().map(p=>({x:p.x,z:p.z}));
  for(const [i,v] of manifest.variants.entries()){
    const p=boulderPlacement(terrain,i,v.width,v.depth,occupied);
    expect(p.coverage).toBeGreaterThanOrEqual(.4);expect(installationRockCoverage(p.x,p.z)).toBeGreaterThan(.85);
    expect(distanceOutsideYard(p.x,p.z)).toBeGreaterThan(3);
    for(const q of occupied)expect(Math.hypot(p.x-q.x,p.z-q.z)).toBeGreaterThanOrEqual(4.5);
    occupied.push(p);
  }
});
it('generates valid two-LOD GLBs and compact hull sources',()=>{
  for(const v of manifest.variants){
    const bytes=readFileSync(`public/${v.source}`),length=bytes.readUInt32LE(12),gltf=JSON.parse(bytes.subarray(20,20+length).toString());
    expect(bytes.readUInt32LE(0)).toBe(0x46546c67);expect(bytes.readUInt32LE(8)).toBe(bytes.length);
    expect(gltf.meshes).toHaveLength(2);expect(v.triangles).toEqual([12288,768]);
    expect(v.collision.positions.length/3).toBeLessThan(100);
    for(const m of gltf.meshes){
      const p=m.primitives[0],a=gltf.accessors[p.attributes.NORMAL],view=gltf.bufferViews[a.bufferView],binStart=28+length;
      for(let i=0;i<a.count;i++){
        const n=[0,1,2].map(c=>bytes.readFloatLE(binStart+view.byteOffset+i*12+c*4));
        expect(Math.hypot(...n)).toBeCloseTo(1,4);
      }
    }
  }
});
