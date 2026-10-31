import {expect,it} from 'vitest';
import {readFileSync} from 'node:fs';
import {PNG} from 'pngjs';

function glb(path:string){const b=readFileSync(path),n=b.readUInt32LE(12);return {json:JSON.parse(b.subarray(20,20+n).toString()),bin:b.subarray(28+n)};}
it('packs exact normal XY, roughness and AO while retaining original colour and geometry',()=>{
  const a=glb('public/grass/grass-lods.glb'),b=glb('public/grass/grass-packed-lods.glb');
  const bytes=(g:ReturnType<typeof glb>,texture:number)=>{const im=g.json.images[g.json.textures[texture].source],v=g.json.bufferViews[im.bufferView];return g.bin.subarray(v.byteOffset??0,(v.byteOffset??0)+v.byteLength);};
  expect(b.json.images).toHaveLength(4);expect(b.json.meshes).toHaveLength(a.json.meshes.length);
  for(let m=0;m<2;m++){
    const original=a.json.materials[m],packed=b.json.materials[m];
    expect(bytes(a,original.pbrMetallicRoughness.baseColorTexture.index).equals(bytes(b,packed.pbrMetallicRoughness.baseColorTexture.index))).toBe(true);
    const n=PNG.sync.read(bytes(a,original.normalTexture.index)),orm=PNG.sync.read(bytes(a,original.pbrMetallicRoughness.metallicRoughnessTexture.index)),p=PNG.sync.read(bytes(b,packed.normalTexture.index));
    let mismatches=0;
    for(let i=0;i<p.data.length;i+=4)if(p.data[i]!==n.data[i]||p.data[i+1]!==n.data[i+1]||p.data[i+2]!==orm.data[i+1]||p.data[i+3]!==orm.data[i])mismatches++;
    expect(mismatches).toBe(0);expect(packed.pbrMetallicRoughness.metallicRoughnessTexture).toBeUndefined();
  }
  const view=(g:ReturnType<typeof glb>,id:number)=>{const v=g.json.bufferViews[g.json.accessors[id].bufferView];return g.bin.subarray(v.byteOffset??0,(v.byteOffset??0)+v.byteLength);};
  for(let i=0;i<a.json.meshes.length;i++){
    const x=a.json.meshes[i].primitives[0],y=b.json.meshes[i].primitives[0];
    expect(view(a,x.indices).equals(view(b,y.indices))).toBe(true);
    for(const key of Object.keys(x.attributes))expect(view(a,x.attributes[key]).equals(view(b,y.attributes[key]))).toBe(true);
  }
  const report=JSON.parse(readFileSync('public/grass/packed-surface.json','utf8'));
  for(const m of report.materials){expect(m.visibleNormalMeanDegrees).toBeLessThan(.5);expect(m.visibleNormalMaxDegrees).toBeLessThan(6);}
});
