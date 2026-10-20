import fs from 'node:fs';
import {composeMat4,multiplyMat4,invertMat4} from '@babylonjs/lite';
const file=fs.readFileSync('public/glb/realistic_fir_trees_pack_lods_gameready.glb'),length=file.readUInt32LE(12),g=JSON.parse(file.subarray(20,20+length)),bin=file.subarray(28+length);
const worlds=new Map(),identity=composeMat4(0,0,0,0,0,0,1,1,1,1),sizes={SCALAR:1,VEC2:2,VEC3:3,VEC4:4};
function walk(id,parent){const n=g.nodes[id],m=multiplyMat4(parent,n.matrix??composeMat4(...(n.translation??[0,0,0]),...(n.rotation??[0,0,0,1]),...(n.scale??[1,1,1])));worlds.set(id,m);(n.children??[]).forEach(c=>walk(c,m));}g.scenes[g.scene??0].nodes.forEach(id=>walk(id,identity));
function read(id){const a=g.accessors[id],v=g.bufferViews[a.bufferView],n=sizes[a.type],bytes=a.componentType===5123?2:4;
  return Array.from({length:a.count},(_,i)=>Array.from({length:n},(_,k)=>{const p=(v.byteOffset??0)+(a.byteOffset??0)+i*(v.byteStride??n*bytes)+k*bytes;return a.componentType===5126?bin.readFloatLE(p):bytes===2?bin.readUInt16LE(p):bin.readUInt32LE(p);}));}
const transform=(m,p,w=1)=>[0,1,2].map(i=>m[i]*p[0]+m[4+i]*p[1]+m[8+i]*p[2]+m[12+i]*w);
const out={asset:{version:'2.0',generator:'Cabin fir impostor extraction'},materials:[],textures:[],images:[],samplers:g.samplers,buffers:[{byteLength:0}],bufferViews:[],accessors:[],meshes:[],nodes:[],scenes:[{nodes:[]}],scene:0},chunks=[],report=[];let offset=0;
function view(bytes){const padded=Buffer.alloc(Math.ceil(bytes.length/4)*4);bytes.copy(padded);const id=out.bufferViews.length;out.bufferViews.push({buffer:0,byteOffset:offset,byteLength:bytes.length});chunks.push(padded);offset+=padded.length;return id;}
function append(rows,type,componentType=5126){const n=sizes[type],b=Buffer.alloc(rows.length*n*4);rows.forEach((r,i)=>r.forEach((v,k)=>componentType===5126?b.writeFloatLE(v,(i*n+k)*4):b.writeUInt32LE(v,(i*n+k)*4)));const id=out.accessors.length,a={bufferView:view(b),componentType,type,count:rows.length};if(type==='VEC3'){a.min=[0,1,2].map(k=>Math.min(...rows.map(p=>p[k])));a.max=[0,1,2].map(k=>Math.max(...rows.map(p=>p[k])));}out.accessors.push(a);return id;}
for(const [variant,tree]of g.nodes.filter(n=>/^(Large|Medium|Small) tree_/.test(n.name)).entries()){
  const nearGroup=g.nodes[tree.children[0]],farGroup=g.nodes[tree.children[3]],barkId=nearGroup.children.find(id=>g.meshes[g.nodes[id].mesh].primitives[0].material===0),barkPrimitive=g.meshes[g.nodes[barkId].mesh].primitives[0];
  const bark=read(barkPrimitive.attributes.POSITION).map(p=>transform(worlds.get(barkId),p)),bottom=Math.min(...bark.map(p=>p[1])),base=bark.filter(p=>p[1]<bottom+.12),pivot=[base.reduce((s,p)=>s+p[0],0)/base.length,bottom,base.reduce((s,p)=>s+p[2],0)/base.length];
  // Reuse exactly the original fir preparation's LOD0 pivot, transferred to
  // the showroom's separated LOD3 group. Never independently centre the crown.
  const farPivot=transform(multiplyMat4(worlds.get(tree.children[3]),invertMat4(worlds.get(tree.children[0]))),pivot);
  const nodeId=farGroup.children[0],p=g.meshes[g.nodes[nodeId].mesh].primitives[0],m=worlds.get(nodeId),attributes={};
  for(const [name,id]of Object.entries(p.attributes)){if(!['POSITION','NORMAL','TEXCOORD_0'].includes(name))continue;const rows=read(id).map(row=>{if(name==='POSITION')return transform(m,row).map((v,k)=>v-farPivot[k]);if(name==='NORMAL'){const n=transform(m,row,0),len=Math.hypot(...n);return n.map(v=>v/len);}return row;});attributes[name]=append(rows,g.accessors[id].type);}
  const src=g.materials[p.material],tex=g.textures[src.pbrMetallicRoughness.baseColorTexture.index],im=g.images[tex.source],v=g.bufferViews[im.bufferView];
  out.images.push({mimeType:im.mimeType,bufferView:view(bin.subarray(v.byteOffset??0,(v.byteOffset??0)+v.byteLength))});out.textures.push({...tex,source:variant});
  out.materials.push({name:`fir-${variant}-impostor`,alphaMode:'MASK',alphaCutoff:.45,doubleSided:true,pbrMetallicRoughness:{baseColorTexture:{index:variant},metallicFactor:0,roughnessFactor:1}});
  const name=`fir-${variant}-lod3-impostor`,indices=read(p.indices);out.meshes.push({name,primitives:[{attributes,indices:append(indices,'SCALAR',5125),material:variant,mode:4}]});out.nodes.push({name,mesh:variant});out.scenes[0].nodes.push(variant);report.push({variant,name:tree.name,triangles:indices.length/3});
}
out.buffers[0].byteLength=offset;const raw=Buffer.from(JSON.stringify(out)),json=Buffer.alloc(Math.ceil(raw.length/4)*4,32);raw.copy(json);const header=Buffer.alloc(20),bh=Buffer.alloc(8);header.writeUInt32LE(0x46546c67);header.writeUInt32LE(2,4);header.writeUInt32LE(28+json.length+offset,8);header.writeUInt32LE(json.length,12);header.writeUInt32LE(0x4e4f534a,16);bh.writeUInt32LE(offset);bh.writeUInt32LE(0x004e4942,4);
const output=Buffer.concat([header,json,bh,...chunks]);fs.mkdirSync('public/trees',{recursive:true});fs.writeFileSync('public/trees/fir-impostors.glb',output);fs.writeFileSync('public/trees/fir-impostors.json',JSON.stringify(report,null,2));console.log({bytes:output.length,report});
