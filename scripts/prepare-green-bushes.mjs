import fs from 'node:fs';
import {composeMat4,multiplyMat4} from '@babylonjs/lite';
const bytes=fs.readFileSync('public/glb/bush_models_pack_gameready_lods.glb'),length=bytes.readUInt32LE(12),source=JSON.parse(bytes.subarray(20,20+length)),bin=bytes.subarray(28+length);
const selected=['Bush_big_005','Bush_medium_002','Bush_medium_004','Bush_small_004'];
const sizes={SCALAR:1,VEC2:2,VEC3:3,VEC4:4},worlds=new Map();
function walk(id,parent){const n=source.nodes[id],m=multiplyMat4(parent,n.matrix??composeMat4(...(n.translation??[0,0,0]),...(n.rotation??[0,0,0,1]),...(n.scale??[1,1,1])));worlds.set(id,m);(n.children??[]).forEach(c=>walk(c,m));}
source.scenes[source.scene??0].nodes.forEach(id=>walk(id,composeMat4(0,0,0,0,0,0,1,1,1,1)));
function read(id){const a=source.accessors[id],v=source.bufferViews[a.bufferView],n=sizes[a.type],width=a.componentType===5123?2:4;
  return Array.from({length:a.count},(_,i)=>Array.from({length:n},(_,k)=>{const p=(v.byteOffset??0)+(a.byteOffset??0)+i*(v.byteStride??n*width)+k*width;return a.componentType===5126?bin.readFloatLE(p):width===2?bin.readUInt16LE(p):bin.readUInt32LE(p);}));}
// Discard only the showroom translations. Shared linear transforms put the
// Z-up authoring data into metres/Y-up with every LOD in the same root frame.
function positions(id){const p=source.meshes[source.nodes[id].mesh].primitives[0],m=worlds.get(id);return read(p.attributes.POSITION).map(([x,y,z])=>[m[0]*x+m[4]*y+m[8]*z,m[1]*x+m[5]*y+m[9]*z,m[2]*x+m[6]*y+m[10]*z]);}
const out={asset:{version:'2.0',generator:'Cabin selected green bushes'},materials:[],textures:[],images:[],samplers:source.samplers,buffers:[{byteLength:0}],bufferViews:[],accessors:[],meshes:[],nodes:[],scenes:[{nodes:[]}],scene:0};
const chunks=[],materialMap=new Map(),textureMap=new Map();let offset=0;
function view(data){const padded=Buffer.alloc(Math.ceil(data.length/4)*4);data.copy(padded);const id=out.bufferViews.length;out.bufferViews.push({buffer:0,byteOffset:offset,byteLength:data.length});chunks.push(padded);offset+=padded.length;return id;}
function append(rows,type,componentType=5126){const n=sizes[type],data=Buffer.alloc(rows.length*n*4);rows.forEach((r,i)=>r.forEach((v,k)=>componentType===5126?data.writeFloatLE(v,(i*n+k)*4):data.writeUInt32LE(v,(i*n+k)*4)));const a={bufferView:view(data),componentType,count:rows.length,type},id=out.accessors.length;
  if(type==='VEC3'){a.min=[0,1,2].map(k=>Math.min(...rows.map(r=>r[k])));a.max=[0,1,2].map(k=>Math.max(...rows.map(r=>r[k])));}out.accessors.push(a);return id;}
function texture(index){if(textureMap.has(index))return textureMap.get(index);const t=source.textures[index],image=source.images[t.source],v=source.bufferViews[image.bufferView],imageId=out.images.length;out.images.push({mimeType:image.mimeType,bufferView:view(bin.subarray(v.byteOffset??0,(v.byteOffset??0)+v.byteLength))});const id=out.textures.length;out.textures.push({...t,source:imageId});textureMap.set(index,id);return id;}
function material(index){if(materialMap.has(index))return materialMap.get(index);const s=source.materials[index],bark=index===1,billboard=/Billboard/.test(s.name),p={...s.pbrMetallicRoughness,metallicFactor:0,roughnessFactor:1};
  p.baseColorTexture={...p.baseColorTexture,index:texture(p.baseColorTexture.index)};
  if(billboard)delete p.metallicRoughnessTexture;else if(p.metallicRoughnessTexture)p.metallicRoughnessTexture={...p.metallicRoughnessTexture,index:texture(p.metallicRoughnessTexture.index)};
  const m={name:s.name,pbrMetallicRoughness:p,doubleSided:!bark,alphaMode:bark?'OPAQUE':'MASK',...!bark?{alphaCutoff:.45}:{}};
  for(const key of ['normalTexture','occlusionTexture'])if(!billboard&&s[key])m[key]={...s[key],index:texture(s[key].index)};
  const id=out.materials.length;out.materials.push(m);materialMap.set(index,id);return id;}
const descriptors=[];
for(const [variant,name]of selected.entries()){
  const tree=source.nodes.find(n=>n.name===name),group=lod=>source.nodes[tree.children.find(id=>source.nodes[id].name===`${name}_${lod===3?'Billboard':`LOD${lod}`}`)].children;
  const near=group(0),barkId=near.find(id=>source.meshes[source.nodes[id].mesh].primitives[0].material===1),basePoints=positions(barkId??near[0]),bottom=Math.min(...basePoints.map(p=>p[1])),base=basePoints.filter(p=>p[1]<bottom+(barkId===undefined?.04:.12));
  const pivot=[base.reduce((sum,p)=>sum+p[0],0)/base.length,bottom,base.reduce((sum,p)=>sum+p[2],0)/base.length];
  const d={variant,name,height:0,radius:0,hasBark:barkId!==undefined,lod0:0,lod2:0,lod3:0};
  for(const lod of [0,2,3])for(const id of group(lod)){
    const p=source.meshes[source.nodes[id].mesh].primitives[0],m=worlds.get(id),pos=positions(id).map(r=>r.map((v,k)=>v-pivot[k])),attributes={};
    if(lod===0){d.height=Math.max(d.height,...pos.map(p=>p[1]));d.radius=Math.max(d.radius,...pos.map(p=>Math.hypot(p[0],p[2])));}
    for(const [key,a]of Object.entries(p.attributes)){if(!['POSITION','NORMAL','TANGENT','TEXCOORD_0'].includes(key))continue;
      const rows=key==='POSITION'?pos:read(a).map(row=>{if(key!=='NORMAL'&&key!=='TANGENT')return row;const [x,y,z,...rest]=row,n=[m[0]*x+m[4]*y+m[8]*z,m[1]*x+m[5]*y+m[9]*z,m[2]*x+m[6]*y+m[10]*z],len=Math.hypot(...n);return [...n.map(v=>v/len),...rest];});attributes[key]=append(rows,source.accessors[a].type);}
    const indices=read(p.indices),part=lod===3?'impostor':p.material===1?'bark':'foliage',meshName=`green-bush-${variant}-lod${lod}-${part}`,mesh=out.meshes.length;d[`lod${lod}`]+=indices.length/3;
    out.meshes.push({name:meshName,primitives:[{attributes,indices:append(indices,'SCALAR',5125),material:material(p.material),mode:4}]});out.nodes.push({name:meshName,mesh});out.scenes[0].nodes.push(out.nodes.length-1);
  }descriptors.push(d);
}
out.buffers[0].byteLength=offset;const raw=Buffer.from(JSON.stringify(out)),json=Buffer.alloc(Math.ceil(raw.length/4)*4,32);raw.copy(json);const header=Buffer.alloc(20),bh=Buffer.alloc(8);header.writeUInt32LE(0x46546c67);header.writeUInt32LE(2,4);header.writeUInt32LE(28+json.length+offset,8);header.writeUInt32LE(json.length,12);header.writeUInt32LE(0x4e4f534a,16);bh.writeUInt32LE(offset);bh.writeUInt32LE(0x004e4942,4);
const output=Buffer.concat([header,json,bh,...chunks]);fs.mkdirSync('public/bushes',{recursive:true});fs.writeFileSync('public/bushes/green-bushes.glb',output);fs.writeFileSync('public/bushes/green-bushes.json',JSON.stringify(descriptors,null,2));console.log({bytes:output.length,meshes:out.meshes.length,textures:out.textures.length,descriptors});
