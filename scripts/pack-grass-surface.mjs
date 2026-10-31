import fs from 'node:fs';
import {PNG} from 'pngjs';

const source=fs.readFileSync('public/grass/grass-lods.glb'),length=source.readUInt32LE(12),json=JSON.parse(source.subarray(20,20+length)),bin=source.subarray(28+length);
const image=index=>{const im=json.images[json.textures[index].source],v=json.bufferViews[im.bufferView];return bin.subarray(v.byteOffset??0,(v.byteOffset??0)+v.byteLength);};
const images=[],textures=[],views=[],chunks=[],report=[];let offset=0;
function append(bytes){const index=views.length;views.push({buffer:0,byteOffset:offset,byteLength:bytes.length});const padded=Buffer.alloc(Math.ceil(bytes.length/4)*4);bytes.copy(padded);chunks.push(padded);offset+=padded.length;return index;}
// Compact referenced geometry/accessor views, discarding unused embedded images.
const used=new Set(json.accessors.map(a=>a.bufferView).filter(v=>v!==undefined)),remap=new Map();
for(const id of used){const view=json.bufferViews[id],bytes=bin.subarray(view.byteOffset??0,(view.byteOffset??0)+view.byteLength);const next=append(bytes);Object.assign(views[next],{...view,buffer:0,byteOffset:views[next].byteOffset});remap.set(id,next);}
for(const accessor of json.accessors)if(accessor.bufferView!==undefined)accessor.bufferView=remap.get(accessor.bufferView);
for(const material of json.materials){
  const pbr=material.pbrMetallicRoughness,n=material.normalTexture,orm=pbr.metallicRoughnessTexture,base=pbr.baseColorTexture;
  if(!n||!orm||n.texCoord||orm.texCoord||n.extensions||orm.extensions)throw Error('Packing requires common untransformed UV0');
  const normal=PNG.sync.read(image(n.index)),surface=PNG.sync.read(image(orm.index)),albedo=PNG.sync.read(image(base.index));
  if(normal.width!==surface.width||normal.height!==surface.height||normal.width!==albedo.width)throw Error('Atlas sizes differ');
  const packed=new PNG({width:normal.width,height:normal.height});let sum=0,max=0,count=0;
  for(let i=0;i<packed.data.length;i+=4){
    if(surface.data[i+2]!==0)throw Error('Grass metallic channel is not zero');
    packed.data[i]=normal.data[i];packed.data[i+1]=normal.data[i+1];packed.data[i+2]=surface.data[i+1];packed.data[i+3]=surface.data[i];
    if(albedo.data[i+3]>=115){const x=normal.data[i]/127.5-1,y=normal.data[i+1]/127.5-1,z=normal.data[i+2]/127.5-1,nz=Math.sqrt(Math.max(0,1-x*x-y*y));
      const dot=Math.max(-1,Math.min(1,(x*x+y*y+z*nz)/(Math.hypot(x,y,z)*Math.hypot(x,y,nz))));const angle=Math.acos(dot)*180/Math.PI;sum+=angle;max=Math.max(max,angle);count++;}
  }
  const addTexture=(bytes,name,sampler)=>{const index=images.length;images.push({name,mimeType:'image/png',bufferView:append(bytes)});textures.push({source:index,sampler});return index;};
  const baseIndex=addTexture(image(base.index),'Grass colour alpha',json.textures[base.index].sampler);
  const packedIndex=addTexture(PNG.sync.write(packed),'Grass normalXY roughness AO',json.textures[n.index].sampler);
  pbr.baseColorTexture={...base,index:baseIndex};delete pbr.metallicRoughnessTexture;material.normalTexture={...n,index:packedIndex};delete material.occlusionTexture;
  report.push({material:material.name,width:normal.width,height:normal.height,visibleNormalMeanDegrees:sum/count,visibleNormalMaxDegrees:max,roughnessAo:'bit-exact at texel centres',channels:'R normalX, G normalY, B roughness, A AO'});
}
json.images=images;json.textures=textures;json.bufferViews=views;json.buffers=[{byteLength:offset}];
const encoded=Buffer.from(JSON.stringify(json)),text=Buffer.alloc(Math.ceil(encoded.length/4)*4,32);encoded.copy(text);
const header=Buffer.alloc(20);header.writeUInt32LE(0x46546c67);header.writeUInt32LE(2,4);header.writeUInt32LE(28+text.length+offset,8);header.writeUInt32LE(text.length,12);header.writeUInt32LE(0x4e4f534a,16);
const binHeader=Buffer.alloc(8);binHeader.writeUInt32LE(offset);binHeader.writeUInt32LE(0x004e4942,4);
const output=Buffer.concat([header,text,binHeader,...chunks]);fs.writeFileSync('public/grass/grass-packed-lods.glb',output);
const result={originalBytes:source.length,packedBytes:output.length,materials:report};fs.writeFileSync('public/grass/packed-surface.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result,null,2));
