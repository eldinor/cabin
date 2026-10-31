import {expect,it} from 'vitest';
import {readFileSync} from 'node:fs';
import {createInstallationTerrain} from '../src/installation-terrain';
import {createGrassPlacement} from '../src/grass-placement';
import {GRASS_DEFAULTS,validGrass,vegetationJSON} from '../src/vegetation-settings';

it('creates repeatable chunked grass outside the reserved footprint',()=>{
  const terrain=createInstallationTerrain(),excluded={minX:-12,maxX:-4,minZ:-20,maxZ:2};
  const chunks=createGrassPlacement(terrain,[excluded]);
  expect(chunks).toEqual(createGrassPlacement(terrain,[excluded]));
  const tufts=chunks.flatMap(c=>c.tufts);expect(tufts.length).toBeGreaterThan(500);expect(tufts.length).toBeLessThan(150000);
  expect(new Set(tufts.filter(t=>t.variant<4).map(t=>t.variant)).size).toBe(4);
  for(const chunk of chunks)for(const t of chunk.tufts){
    expect(Math.abs(t.x-chunk.x)).toBeLessThan(4);expect(Math.abs(t.z-chunk.z)).toBeLessThan(4);
    expect(t.x>excluded.minX&&t.x<excluded.maxX&&t.z>excluded.minZ&&t.z<excluded.maxZ).toBe(false);
  }
});

it('density adds tufts without relocating existing placements and disabled chunks can return',()=>{
  const terrain=createInstallationTerrain(),low=createGrassPlacement(terrain,[],{...GRASS_DEFAULTS,density:2});
  const high=createGrassPlacement(terrain,[],{...GRASS_DEFAULTS,density:10});
  const tufts=high.flatMap(c=>c.tufts),positions=new Set(tufts.map(t=>`${t.x},${t.z}`));
  expect(tufts.length).toBeGreaterThan(low.flatMap(c=>c.tufts).length);
  for(const t of low.flatMap(c=>c.tufts))expect(positions.has(`${t.x},${t.z}`)).toBe(true);
  const hidden=createGrassPlacement(terrain,[],{...GRASS_DEFAULTS,enabled:false});
  expect(hidden).toHaveLength(high.length);expect(hidden.every(c=>c.tufts.length===0)).toBe(true);
  const zero=createGrassPlacement(terrain,[],{...GRASS_DEFAULTS,density:0,flowerDensity:0,cloverDensity:0});expect(zero.every(c=>c.tufts.length===0)).toBe(true);
});

it('applies the mix and scale settings and validates saved vegetation data',()=>{
  const settings={...GRASS_DEFAULTS,fresh:0,aged:0,dry:0,tall:100,scaleMin:1.5,scaleMax:1.5,flowerDensity:0,cloverDensity:0};
  const tufts=createGrassPlacement(createInstallationTerrain(),[],settings).flatMap(c=>c.tufts);
  expect(tufts.length).toBeGreaterThan(0);expect(tufts.every(t=>t.variant===3&&t.scale===1.5)).toBe(true);
  const saved=JSON.parse(vegetationJSON(settings));expect(saved.version).toBe(1);expect(validGrass(saved.grass)).toBe(true);
  expect(validGrass({...settings,drawDistance:5,lodDistance:10})).toBe(false);
  expect(validGrass({...settings,density:NaN})).toBe(false);
  expect(validGrass({...settings,tall:0})).toBe(false);
});

it('prepared LODs retain the tuft height and reduce actual indexed geometry',()=>{
  const buffer=readFileSync('public/grass/grass-lods.glb'),length=buffer.readUInt32LE(12),json=JSON.parse(buffer.subarray(20,20+length).toString()),bin=buffer.subarray(28+length);
  expect(json.meshes).toHaveLength(8);expect(json.materials.every((m:{alphaMode:string;doubleSided:boolean})=>m.alphaMode==='MASK'&&m.doubleSided)).toBe(true);
  for(let i=0;i<8;i+=2){const a=json.meshes[i].primitives[0],b=json.meshes[i+1].primitives[0];
    const full=json.accessors[a.indices],low=json.accessors[b.indices];expect(low.count).toBeLessThan(full.count);
    const heights=(p:{indices:number;attributes:{POSITION:number}})=>{
      const indices=json.accessors[p.indices],iv=json.bufferViews[indices.bufferView],positions=json.accessors[p.attributes.POSITION],pv=json.bufferViews[positions.bufferView];
      return Array.from({length:indices.count},(_,k)=>{const index=bin.readUInt16LE(iv.byteOffset+k*2);return bin.readFloatLE(pv.byteOffset+index*12+4);});};
    const fullY=heights(a),lowY=heights(b);expect(Math.max(...lowY)).toBeCloseTo(Math.max(...fullY),6);expect(Math.min(...lowY)).toBeCloseTo(Math.min(...fullY),6);
    const readIndices=(id:number)=>{const ac=json.accessors[id],v=json.bufferViews[ac.bufferView];return Array.from({length:ac.count},(_,k)=>bin.readUInt16LE(v.byteOffset+k*2));};
    const fi=readIndices(a.indices),li=readIndices(b.indices),components:Set<number>[]=[];
    for(let k=0;k<fi.length;k+=3){const vertices=new Set(fi.slice(k,k+3));
      for(let c=components.length-1;c>=0;c--)if([...vertices].some(v=>components[c].has(v))){components[c].forEach(v=>vertices.add(v));components.splice(c,1);}
      components.push(vertices);
    }
    let retained=0;for(const card of components){const original=fi.filter(v=>card.has(v)).length,remaining=li.filter(v=>card.has(v)).length;
      // Every card is retained whole or completely removed; no partial collapse.
      expect(remaining===0||remaining===original).toBe(true);if(remaining)retained++;
    }
    expect(retained).toBe(Math.ceil(components.length*.5));
  }
});
