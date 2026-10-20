import {expect,it} from 'vitest';
import {readFileSync} from 'node:fs';
import {PNG} from 'pngjs';

// UV raster comparison against the supplied source atlas, not just the
// preparation report: visible source texels must still have supporting geometry.
it('trimmed grass retains opaque atlas coverage without adding triangles',()=>{
  function glb(path:string){const b=readFileSync(path),length=b.readUInt32LE(12);return {json:JSON.parse(b.subarray(20,20+length).toString()),bin:b.subarray(28+length)};}
  const source=glb('public/glb/grass_pack_lowpoly_game-ready.glb'),prepared=glb('public/grass/grass-lods.glb');
  function read(file:ReturnType<typeof glb>,id:number){const a=file.json.accessors[id],v=file.json.bufferViews[a.bufferView],components=a.type==='VEC2'?2:1,bytes=a.componentType===5123?2:4;
    return Array.from({length:a.count},(_,i)=>Array.from({length:components},(_,c)=>{const o=(v.byteOffset??0)+(a.byteOffset??0)+i*(v.byteStride??components*bytes)+c*bytes;
      return a.componentType===5126?file.bin.readFloatLE(o):file.bin.readUInt16LE(o);
    }));
  }
  const cross=(a:number[],b:number[],c:number[])=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
  const inside=(p:number[],tri:number[][])=>{const s=[cross(tri[0],tri[1],p),cross(tri[1],tri[2],p),cross(tri[2],tri[0],p)];return s.every(v=>v>=-1e-8)||s.every(v=>v<=1e-8);};
  for(const [index,meshId] of [6,0,3,12].entries()){
    const full=source.json.meshes[meshId].primitives[0],trim=prepared.json.meshes[index*2].primitives[0];
    const original=read(source,full.indices).flat(),indices=read(prepared,trim.indices).flat();expect(indices).toHaveLength(original.length);
    const uv0=read(source,full.attributes.TEXCOORD_0),uv1=read(prepared,trim.attributes.TEXCOORD_0);
    const texture=source.json.textures[source.json.materials[full.material].pbrMetallicRoughness.baseColorTexture.index],image=source.json.images[texture.source],view=source.json.bufferViews[image.bufferView];
    const png=PNG.sync.read(source.bin.subarray(view.byteOffset,view.byteOffset+view.byteLength));
    const oldTriangles=Array.from({length:original.length/3},(_,i)=>original.slice(i*3,i*3+3).map(v=>uv0[v]));
    const newTriangles=Array.from({length:indices.length/3},(_,i)=>indices.slice(i*3,i*3+3).map(v=>uv1[v]));
    let checked=0,lost=0;
    for(let y=0;y<png.height;y++)for(let x=0;x<png.width;x++){
      if(png.data[(y*png.width+x)*4+3]<12)continue;const point=[(x+.5)/png.width,(y+.5)/png.height];
      if(!oldTriangles.some(t=>inside(point,t)))continue;checked++;if(!newTriangles.some(t=>inside(point,t)))lost++;
    }
    expect(checked).toBeGreaterThan(1000);expect(lost).toBe(0);
  }
},20000);
