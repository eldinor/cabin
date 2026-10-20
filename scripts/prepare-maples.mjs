import fs from 'node:fs';
import {PNG} from 'pngjs';
import {composeMat4,multiplyMat4} from '@babylonjs/lite';

const input=fs.readFileSync('public/glb/maple_trees_pack_lowpoly_game_ready_lods.glb'),length=input.readUInt32LE(12);
const source=JSON.parse(input.subarray(20,20+length)),bin=input.subarray(28+length);
const selected=['Acer_large_3','Acer_medium_3','Acer_small_1','Acer_Sapling_2'];
const sizes={SCALAR:1,VEC2:2,VEC3:3,VEC4:4},worlds=new Map();
const identity=composeMat4(0,0,0,0,0,0,1,1,1,1);
function walk(id,parent){const n=source.nodes[id],m=multiplyMat4(parent,n.matrix??composeMat4(...n.translation??[0,0,0],...n.rotation??[0,0,0,1],...n.scale??[1,1,1]));worlds.set(id,m);(n.children??[]).forEach(c=>walk(c,m));}
source.scenes[source.scene??0].nodes.forEach(id=>walk(id,identity));
function read(id){const a=source.accessors[id],v=source.bufferViews[a.bufferView],n=sizes[a.type],bytes=a.componentType===5123?2:4;
  return Array.from({length:a.count},(_,i)=>Array.from({length:n},(_,k)=>{const offset=(v.byteOffset??0)+(a.byteOffset??0)+i*(v.byteStride??n*bytes)+k*bytes;
    return a.componentType===5126?bin.readFloatLE(offset):bytes===2?bin.readUInt16LE(offset):bin.readUInt32LE(offset);}));}
// Ignore the source showroom translations, preserving its authored orientation
// and scale. LOD groups are laid out 20 m apart; all need the same trunk pivot.
function positions(id){const p=source.meshes[source.nodes[id].mesh].primitives[0],m=worlds.get(id);
  return read(p.attributes.POSITION).map(([x,y,z])=>[m[0]*x+m[4]*y+m[8]*z,m[1]*x+m[5]*y+m[9]*z,m[2]*x+m[6]*y+m[10]*z]);}
const out={asset:{version:'2.0',generator:'Cabin selected maple preparation'},materials:[],textures:[],images:[],samplers:source.samplers,
  buffers:[{byteLength:0}],bufferViews:[],accessors:[],meshes:[],nodes:[],scenes:[{nodes:[]}],scene:0};
const chunks=[],materialMap=new Map(),textureMap=new Map();let offset=0;
function view(bytes){const padded=Buffer.alloc(Math.ceil(bytes.length/4)*4);bytes.copy(padded);const id=out.bufferViews.length;
  out.bufferViews.push({buffer:0,byteOffset:offset,byteLength:bytes.length});chunks.push(padded);offset+=padded.length;return id;}
function append(rows,type,componentType=5126){const n=sizes[type],bytes=Buffer.alloc(rows.length*n*4);rows.forEach((r,i)=>r.forEach((v,k)=>componentType===5126?bytes.writeFloatLE(v,(i*n+k)*4):bytes.writeUInt32LE(v,(i*n+k)*4)));
  const id=out.accessors.length,a={bufferView:view(bytes),componentType,count:rows.length,type};
  if(type==='VEC3'){a.min=[0,1,2].map(k=>Math.min(...rows.map(p=>p[k])));a.max=[0,1,2].map(k=>Math.max(...rows.map(p=>p[k])));}
  out.accessors.push(a);return id;}
function texture(id,resize){if(textureMap.has(id))return textureMap.get(id);const t=source.textures[id],image=source.images[t.source],v=source.bufferViews[image.bufferView];let bytes=bin.subarray(v.byteOffset??0,(v.byteOffset??0)+v.byteLength);
  if(resize){const p=PNG.sync.read(bytes),q=new PNG({width:p.width/2,height:p.height/2});
    for(let y=0;y<q.height;y++)for(let x=0;x<q.width;x++)for(let c=0;c<4;c++)q.data[(y*q.width+x)*4+c]=Math.round((p.data[((y*2)*p.width+x*2)*4+c]+p.data[((y*2)*p.width+x*2+1)*4+c]+p.data[((y*2+1)*p.width+x*2)*4+c]+p.data[((y*2+1)*p.width+x*2+1)*4+c])/4);
    bytes=PNG.sync.write(q);}
  const imageId=out.images.length;out.images.push({mimeType:'image/png',bufferView:view(bytes)});
  const result=out.textures.length;out.textures.push({...t,source:imageId});textureMap.set(id,result);return result;}
function material(id){if(materialMap.has(id))return materialMap.get(id);const s=source.materials[id],billboard=/Billboard/.test(s.name),bark=id===1;
  const pbr={...s.pbrMetallicRoughness,metallicFactor:0,roughnessFactor:1};
  pbr.baseColorTexture={...pbr.baseColorTexture,index:texture(pbr.baseColorTexture.index,bark)};
  if(billboard)delete pbr.metallicRoughnessTexture;
  else if(pbr.metallicRoughnessTexture)pbr.metallicRoughnessTexture={...pbr.metallicRoughnessTexture,index:texture(pbr.metallicRoughnessTexture.index,bark)};
  const result={name:s.name,pbrMetallicRoughness:pbr,doubleSided:!bark,alphaMode:bark?'OPAQUE':'MASK',...!bark?{alphaCutoff:.45}:{}};
  if(!billboard&&s.normalTexture)result.normalTexture={...s.normalTexture,index:texture(s.normalTexture.index,bark)};
  if(!billboard&&s.occlusionTexture)result.occlusionTexture={...s.occlusionTexture,index:texture(s.occlusionTexture.index,bark)};
  const index=out.materials.length;out.materials.push(result);materialMap.set(id,index);return index;}
const descriptors=[];
for(const [variant,name]of selected.entries()){
  const tree=source.nodes.find(n=>n.name===name),group=lod=>source.nodes[tree.children.find(id=>source.nodes[id].name===`${name}_${lod===3?'Billboard_LOD3':`LOD${lod}`}`)].children;
  const barkId=group(0).find(id=>source.meshes[source.nodes[id].mesh].primitives[0].material===1),bark=positions(barkId),bottom=Math.min(...bark.map(p=>p[1])),base=bark.filter(p=>p[1]<bottom+.12);
  const pivot=[base.reduce((sum,p)=>sum+p[0],0)/base.length,bottom,base.reduce((sum,p)=>sum+p[2],0)/base.length];
  const descriptor={variant,name,height:0,crownRadius:0,trunkRadius:Math.max(.06,...base.map(p=>Math.hypot(p[0]-pivot[0],p[2]-pivot[2])))*.7,lod0:0,lod2:0,lod3:0};
  for(const lod of [0,2,3])for(const id of group(lod)){
    const primitive=source.meshes[source.nodes[id].mesh].primitives[0],m=worlds.get(id),pos=positions(id).map(p=>p.map((v,k)=>v-pivot[k])),attributes={};
    if(lod===0){descriptor.height=Math.max(descriptor.height,...pos.map(p=>p[1]));descriptor.crownRadius=Math.max(descriptor.crownRadius,...pos.map(p=>Math.hypot(p[0],p[2])));}
    for(const [key,index]of Object.entries(primitive.attributes)){
      if(!['POSITION','NORMAL','TANGENT','TEXCOORD_0'].includes(key))continue;
      const values=key==='POSITION'?pos:read(index).map(row=>{if(key!=='NORMAL'&&key!=='TANGENT')return row;const [x,y,z,...rest]=row,n=[m[0]*x+m[4]*y+m[8]*z,m[1]*x+m[5]*y+m[9]*z,m[2]*x+m[6]*y+m[10]*z],len=Math.hypot(...n);return [...n.map(v=>v/len),...rest];});
      attributes[key]=append(values,source.accessors[index].type);
    }
    const indices=read(primitive.indices),part=lod===3?'impostor':primitive.material===1?'bark':'foliage',meshName=`maple-${variant}-lod${lod}-${part}`,mesh=out.meshes.length;
    descriptor[`lod${lod}`]+=indices.length/3;
    out.meshes.push({name:meshName,primitives:[{attributes,indices:append(indices,'SCALAR',5125),material:material(primitive.material),mode:4}]});
    out.nodes.push({name:meshName,mesh});out.scenes[0].nodes.push(out.nodes.length-1);
  }descriptors.push(descriptor);
}
out.buffers[0].byteLength=offset;const raw=Buffer.from(JSON.stringify(out)),json=Buffer.alloc(Math.ceil(raw.length/4)*4,32);raw.copy(json);
const header=Buffer.alloc(20),bh=Buffer.alloc(8);header.writeUInt32LE(0x46546c67);header.writeUInt32LE(2,4);header.writeUInt32LE(28+json.length+offset,8);header.writeUInt32LE(json.length,12);header.writeUInt32LE(0x4e4f534a,16);bh.writeUInt32LE(offset);bh.writeUInt32LE(0x004e4942,4);
fs.mkdirSync('public/trees',{recursive:true});const output=Buffer.concat([header,json,bh,...chunks]);fs.writeFileSync('public/trees/maples.glb',output);fs.writeFileSync('public/trees/maples.json',JSON.stringify(descriptors,null,2));console.log({bytes:output.length,descriptors});
