import {readFileSync} from 'node:fs';
import {expect,it} from 'vitest';

function glb(path:string){const file=readFileSync(path),length=file.readUInt32LE(12);return {json:JSON.parse(file.subarray(20,20+length).toString()),bin:file.subarray(28+length)};}
it('keeps all six authored clover LOD pairs and removes the presentation plane',()=>{
  const source=glb('public/glb/clover_game_ready_lowpoly.glb'),prepared=glb('public/grass/clover-lods.glb');
  const meshes=source.json.meshes.filter((m:{name:string})=>m.name.startsWith('clover_'));
  expect(prepared.json.meshes).toHaveLength(12);expect(prepared.json.nodes).toHaveLength(12);
  prepared.json.meshes.forEach((mesh:{name:string;primitives:Array<{indices:number;attributes:{POSITION:number}}>},i:number)=>{
    const primitive=mesh.primitives[0],original=meshes[i].primitives[0];
    expect(prepared.json.accessors[primitive.indices].count).toBe(source.json.accessors[original.indices].count);
    expect(prepared.json.accessors[primitive.attributes.POSITION].count).toBe(source.json.accessors[original.attributes.POSITION].count);
    expect(mesh.name).toMatch(/^grass-clover-[123](?:-flower)?-lod[01]$/);
    const bounds=prepared.json.accessors[primitive.attributes.POSITION];
    expect(Math.abs((bounds.min[0]+bounds.max[0])/2)).toBeLessThan(.04);expect(Math.abs((bounds.min[2]+bounds.max[2])/2)).toBeLessThan(.04);
    expect(bounds.max[0]-bounds.min[0]).toBeGreaterThan(.35);expect(bounds.max[0]-bounds.min[0]).toBeLessThan(.6);
    expect(bounds.max[1]).toBeGreaterThan(.02);expect(bounds.max[1]).toBeLessThan(.07);
  });
  const metadata=JSON.parse(readFileSync('public/grass/clover-lods.json','utf8'));
  expect(metadata).toHaveLength(6);for(const variant of metadata){expect(variant.lods[1].triangles).toBeLessThan(variant.lods[0].triangles);
    if(variant.flowering)expect(variant.lods[1].maxHeight).toBeCloseTo(variant.lods[0].maxHeight,5);}
});

it('preserves the original PBR atlas bytes and maps them to one cutout material',()=>{
  const source=glb('public/glb/clover_game_ready_lowpoly.glb'),prepared=glb('public/grass/clover-lods.glb');
  expect(prepared.json.materials).toHaveLength(1);expect(prepared.json.images).toHaveLength(3);
  const material=prepared.json.materials[0];expect(material.alphaMode).toBe('MASK');expect(material.alphaCutoff).toBe(.45);expect(material.doubleSided).toBe(true);
  expect(material.pbrMetallicRoughness.baseColorTexture.index).toBe(0);expect(material.pbrMetallicRoughness.metallicRoughnessTexture.index).toBe(1);expect(material.occlusionTexture.index).toBe(1);expect(material.normalTexture.index).toBe(2);
  for(let i=0;i<3;i++){const oldImage=source.json.images[source.json.textures[i+1].source],oldView=source.json.bufferViews[oldImage.bufferView],newView=prepared.json.bufferViews[prepared.json.images[i].bufferView];
    const original=source.bin.subarray(oldView.byteOffset??0,(oldView.byteOffset??0)+oldView.byteLength),output=prepared.bin.subarray(newView.byteOffset,(newView.byteOffset??0)+newView.byteLength);expect(output.equals(original)).toBe(true);}
});
