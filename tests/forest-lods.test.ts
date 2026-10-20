import {expect,it} from 'vitest';
import {readFileSync} from 'node:fs';

function glb(path:string){const bytes=readFileSync(path),len=bytes.readUInt32LE(12);return {json:JSON.parse(bytes.subarray(20,20+len).toString()),bin:bytes.subarray(28+len)};}
it('forest far LODs retain indexed bounds, near geometry and complete foliage groups',()=>{
  for(const [kind,name] of [['trees','firs-lod0-lod1'],['bushes','lilacs-lod0-lod2']]){
    const before=glb(`public/${kind}/${name}.glb`),after=glb(`public/${kind}/${name}-optimized.glb`);
    const report=JSON.parse(readFileSync(`public/${kind}/canopy-optimization.json`,'utf8'));
    expect(before.json.meshes.length).toBe(after.json.meshes.length);
    function indices(file:ReturnType<typeof glb>,id:number){const a=file.json.accessors[id],v=file.json.bufferViews[a.bufferView];return Array.from({length:a.count},(_,i)=>file.bin.readUInt32LE(v.byteOffset+i*4));}
    for(let i=0;i<after.json.meshes.length;i++){
      const old=before.json.meshes[i],mesh=after.json.meshes[i],a=old.primitives[0],b=mesh.primitives[0],r=report.find((r:{mesh:string})=>r.mesh===mesh.name);
      expect(b.attributes).toEqual(a.attributes);
      if(!r){expect(indices(after,b.indices)).toEqual(indices(before,a.indices));continue;}
      const previous=indices(before,a.indices),current=indices(after,b.indices);expect(current.length).toBeLessThan(previous.length);
      expect(current.length/3).toBe(r.retainedTriangles);expect(Math.min(...r.geometricSilhouetteCoverage)).toBeGreaterThanOrEqual(.98);
      const ac=before.json.accessors[a.attributes.POSITION],v=before.json.bufferViews[ac.bufferView];
      for(let axis=0;axis<3;axis++){
        const oldValues=previous.map(i=>before.bin.readFloatLE(v.byteOffset+i*12+axis*4)),newValues=current.map(i=>after.bin.readFloatLE(v.byteOffset+i*12+axis*4));
        expect(Math.min(...newValues)).toBeCloseTo(Math.min(...oldValues),5);expect(Math.max(...newValues)).toBeCloseTo(Math.max(...oldValues),5);
      }
    }
  }
});
