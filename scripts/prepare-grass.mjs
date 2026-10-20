import fs from 'node:fs';
import {coverageLod} from './grass-coverage-lod.mjs';
import {trimGrassAlpha} from './trim-grass-alpha.mjs';
import {PNG} from 'pngjs';

const flowers=process.argv.includes('--dandelions');
const benchmarkBaseline=process.argv.includes('--benchmark-baseline');
const outputDir=process.argv.find(arg=>arg.startsWith('--out='))?.slice(6)??'public/grass';
const input=fs.readFileSync(`public/glb/${flowers?'undergrowth_pack_lowpoly_game-ready':'grass_pack_lowpoly_game-ready'}.glb`),length=input.readUInt32LE(12);
const json=JSON.parse(input.subarray(20,20+length)),bin=input.subarray(28+length);
const sizes={SCALAR:1,VEC2:2,VEC3:3,VEC4:4},identity=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1];
function multiply(a,b){return Array.from({length:16},(_,i)=>[0,1,2,3].reduce((v,k)=>v+a[k*4+i%4]*b[Math.floor(i/4)*4+k],0));}
const worlds=new Map();function visit(id,parent){const node=json.nodes[id],world=multiply(parent,node.matrix??identity);if(node.mesh!==undefined)worlds.set(node.mesh,world);for(const child of node.children??[])visit(child,world);}json.scenes[0].nodes.forEach(id=>visit(id,identity));
function read(id){const a=json.accessors[id],v=json.bufferViews[a.bufferView],n=sizes[a.type],bytes=a.componentType===5123?2:4;
  return Array.from({length:a.count},(_,i)=>Array.from({length:n},(_,c)=>{const offset=(v.byteOffset??0)+(a.byteOffset??0)+i*(v.byteStride??n*bytes)+c*bytes;return a.componentType===5126?bin.readFloatLE(offset):bytes===4?bin.readUInt32LE(offset):bin.readUInt16LE(offset);}));}
// Collapse short edges into existing vertices, protecting silhouette extremes
// and rejecting face flips. UVs stay attached to the retained source vertex.
function simplify(positions,original,uvs){
  let indices=[...original];const target=Math.ceil(original.length*.58/3)*3,locked=new Set();
  for(let axis=0;axis<3;axis++)for(const value of [Math.min(...positions.map(p=>p[axis])),Math.max(...positions.map(p=>p[axis]))])positions.forEach((p,i)=>{if(Math.abs(p[axis]-value)<1e-5)locked.add(i);});
  // Dandelion heads occupy the right half of the atlas. Protect complete
  // triangles touching that region, including their stem connections.
  if(flowers)for(let i=0;i<original.length;i+=3){const tri=original.slice(i,i+3);if(tri.some(v=>uvs[v][0]>=.5))tri.forEach(v=>locked.add(v));}
  function normal(tri){const [a,b,c]=tri.map(i=>positions[i]),u=b.map((v,i)=>v-a[i]),v=c.map((v,i)=>v-a[i]);return [u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];}
  while(indices.length>target){const edges=new Map();for(let i=0;i<indices.length;i+=3)for(const [a,b]of [[indices[i],indices[i+1]],[indices[i+1],indices[i+2]],[indices[i+2],indices[i]]]){
    const key=[Math.min(a,b),Math.max(a,b)].join(',');if(!edges.has(key))edges.set(key,{a,b,cost:Math.hypot(...positions[a].map((v,k)=>v-positions[b][k]))});}
    let accepted=false;for(const edge of [...edges.values()].sort((a,b)=>a.cost-b.cost)){
      let {a,b}=edge;if(locked.has(a)&&locked.has(b))continue;if(locked.has(a))[a,b]=[b,a];
      const next=[];let valid=true;for(let i=0;i<indices.length;i+=3){const old=indices.slice(i,i+3),tri=old.map(v=>v===a?b:v);if(new Set(tri).size<3)continue;
        if(old.includes(a)){const n=normal(old),m=normal(tri),dot=n.reduce((v,c,k)=>v+c*m[k],0);if(dot<.5*Math.hypot(...n)*Math.hypot(...m)||Math.hypot(...m)<1e-8){valid=false;break;}}
        next.push(...tri);}
      const used=new Set(next);
      if(valid&&next.length<indices.length&&next.length>=target&&[...locked].every(i=>used.has(i))){indices=next;accepted=true;break;}}
    if(!accepted)break;
  }return indices;
}
const chunks=[bin],nodes=[],meshes=[],report=[];let offset=bin.length;
function append(values,type,componentType=5126){const n=sizes[type],bytes=componentType===5126?4:2,buffer=Buffer.alloc(Math.ceil(values.length*n*bytes/4)*4);
  values.forEach((row,i)=>row.forEach((v,c)=>componentType===5126?buffer.writeFloatLE(v,(i*n+c)*bytes):buffer.writeUInt16LE(v,(i*n+c)*bytes)));
  const view=json.bufferViews.length;json.bufferViews.push({buffer:0,byteOffset:offset,byteLength:values.length*n*bytes});chunks.push(buffer);offset+=buffer.length;
  const id=json.accessors.length;json.accessors.push({bufferView:view,componentType,count:values.length,type});return id;}
for(const [meshId,label]of flowers?[0,1,2,3,4].map(i=>[i,`dandelion-${i+1}`]):[[6,'fresh'],[0,'aged'],[3,'dry'],[12,'tall']]){
  const primitive=json.meshes[meshId].primitives[0],world=worlds.get(meshId),attributes={};
  const positions=read(primitive.attributes.POSITION).map(([x,y,z])=>[world[0]*x+world[4]*y+world[8]*z+world[12],world[1]*x+world[5]*y+world[9]*z+world[13],world[2]*x+world[6]*y+world[10]*z+world[14]]);
  const min=[0,1,2].map(c=>Math.min(...positions.map(p=>p[c]))),max=[0,1,2].map(c=>Math.max(...positions.map(p=>p[c]))),pivot=[(min[0]+max[0])/2,min[1],(min[2]+max[2])/2];positions.forEach(p=>p.forEach((v,c)=>p[c]=v-pivot[c]));
  let arrays={},full=read(primitive.indices).flat(),trim;
  for(const [key,id]of Object.entries(primitive.attributes)){
    const values=key==='POSITION'?positions:read(id).map(row=>{if(key!=='NORMAL'&&key!=='TANGENT')return row;const [x,y,z,...rest]=row,v=[world[0]*x+world[4]*y+world[8]*z,world[1]*x+world[5]*y+world[9]*z,world[2]*x+world[6]*y+world[10]*z],len=Math.hypot(...v);return [...v.map(c=>c/len),...rest];});
    arrays[key]=values;}
  if(!flowers&&!benchmarkBaseline){
    const texture=json.textures[json.materials[primitive.material].pbrMetallicRoughness.baseColorTexture.index],image=json.images[texture.source],v=json.bufferViews[image.bufferView];
    const alpha=PNG.sync.read(bin.subarray(v.byteOffset??0,(v.byteOffset??0)+v.byteLength));
    const heights=positions.map(p=>p[1]),bottom=Math.min(...heights),top=Math.max(...heights);
    const protectedVertices=heights.flatMap((h,i)=>Math.abs(h-bottom)<1e-6||Math.abs(h-top)<1e-6?[i]:[]);
    const result=trimGrassAlpha(arrays,full,alpha,{protectedVertices});arrays=result.attributes;full=result.indices;trim=result.report;
  }
  for(const [key,values] of Object.entries(arrays)){
    attributes[key]=append(values,json.accessors[primitive.attributes[key]].type);
    if(key==='POSITION'){json.accessors[attributes[key]].min=[0,1,2].map(c=>Math.min(...values.map(p=>p[c])));json.accessors[attributes[key]].max=[0,1,2].map(c=>Math.max(...values.map(p=>p[c])));}
  }
  const coverage=flowers||benchmarkBaseline?undefined:coverageLod(arrays.POSITION,full);
  const low=coverage?coverage.indices:simplify(positions,full,read(primitive.attributes.TEXCOORD_0));
  for(const [lod,indices]of [full,low].entries()){const name=`grass-${label}-lod${lod}`;nodes.push({name,mesh:meshes.length});meshes.push({name,primitives:[{attributes,indices:append(indices.map(i=>[i]),'SCALAR',5123),material:primitive.material,mode:4}]});}
  report.push({variant:label,lod0:full.length/3,lod1:low.length/3,height:max[1]-min[1],
    ...(coverage?{cards:coverage.cards,lod1Cards:coverage.retainedCards,silhouetteCoverage:coverage.silhouetteCoverage,alphaTrim:trim}:{} )});
}
json.meshes=meshes;json.nodes=nodes;json.scenes=[{nodes:nodes.map((_,i)=>i)}];json.scene=0;
json.materials=json.materials.slice(0,flowers?1:2).map(m=>({...m,alphaMode:'MASK',alphaCutoff:.45,doubleSided:true}));json.textures=json.textures.slice(0,flowers?3:6);json.images=json.images.slice(0,flowers?3:6);json.buffers[0].byteLength=offset;
const encoded=Buffer.from(JSON.stringify(json)),text=Buffer.alloc(Math.ceil(encoded.length/4)*4,32);encoded.copy(text);
const header=Buffer.alloc(20);header.writeUInt32LE(0x46546c67);header.writeUInt32LE(2,4);header.writeUInt32LE(28+text.length+offset,8);header.writeUInt32LE(text.length,12);header.writeUInt32LE(0x4e4f534a,16);
const binHeader=Buffer.alloc(8);binHeader.writeUInt32LE(offset);binHeader.writeUInt32LE(0x004e4942,4);
fs.mkdirSync(outputDir,{recursive:true});fs.writeFileSync(`${outputDir}/${flowers?'dandelion':'grass'}-lods.glb`,Buffer.concat([header,text,binHeader,...chunks]));fs.writeFileSync(`${outputDir}/${flowers?'dandelion-':''}lods.json`,JSON.stringify(report,null,2));console.log(report);
