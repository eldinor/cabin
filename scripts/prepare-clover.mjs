import fs from 'node:fs';

const input=fs.readFileSync('public/glb/clover_game_ready_lowpoly.glb'),length=input.readUInt32LE(12);
const source=JSON.parse(input.subarray(20,20+length)),bin=input.subarray(28+length);
const sizes={SCALAR:1,VEC2:2,VEC3:3,VEC4:4},identity=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1];
function multiply(a,b){return Array.from({length:16},(_,i)=>[0,1,2,3].reduce((v,k)=>v+a[k*4+i%4]*b[Math.floor(i/4)*4+k],0));}
const worlds=new Map();function visit(id,parent){const node=source.nodes[id],world=multiply(parent,node.matrix??identity);worlds.set(id,world);for(const child of node.children??[])visit(child,world);}source.scenes[0].nodes.forEach(id=>visit(id,identity));
function read(id){const a=source.accessors[id],v=source.bufferViews[a.bufferView],n=sizes[a.type],bytes=a.componentType===5123?2:4;
  return Array.from({length:a.count},(_,i)=>Array.from({length:n},(_,c)=>{const offset=(v.byteOffset??0)+(a.byteOffset??0)+i*(v.byteStride??n*bytes)+c*bytes;return a.componentType===5126?bin.readFloatLE(offset):bytes===4?bin.readUInt32LE(offset):bin.readUInt16LE(offset);}));}
const material=structuredClone(source.materials[1]);material.alphaMode='MASK';material.alphaCutoff=.45;material.doubleSided=true;
material.pbrMetallicRoughness.baseColorTexture.index=0;material.pbrMetallicRoughness.metallicRoughnessTexture.index=1;material.occlusionTexture.index=1;material.normalTexture.index=2;
const textures=source.textures.slice(1,4).map((t,i)=>({...t,source:i}));
const json={asset:source.asset,extensionsUsed:source.extensionsUsed,materials:[material],samplers:source.samplers,textures,images:[],buffers:[{byteLength:0}],bufferViews:[],accessors:[],meshes:[],nodes:[],scenes:[{nodes:[]}],scene:0};
const chunks=[];let offset=0;
function view(bytes){const padded=Buffer.alloc(Math.ceil(bytes.length/4)*4);bytes.copy(padded);const id=json.bufferViews.length;json.bufferViews.push({buffer:0,byteOffset:offset,byteLength:bytes.length});chunks.push(padded);offset+=padded.length;return id;}
function append(rows,type,componentType=5126){const n=sizes[type],bytes=componentType===5126?4:2,b=Buffer.alloc(rows.length*n*bytes);rows.forEach((row,i)=>row.forEach((v,c)=>componentType===5126?b.writeFloatLE(v,(i*n+c)*bytes):b.writeUInt16LE(v,(i*n+c)*bytes)));
  const id=json.accessors.length;json.accessors.push({bufferView:view(b),componentType,count:rows.length,type});if(type==='VEC3')Object.assign(json.accessors[id],{min:[0,1,2].map(c=>Math.min(...rows.map(p=>p[c]))),max:[0,1,2].map(c=>Math.max(...rows.map(p=>p[c])))});return id;}
for(const texture of source.textures.slice(1,4)){const image=source.images[texture.source],v=source.bufferViews[image.bufferView];json.images.push({...image,bufferView:view(bin.subarray(v.byteOffset??0,(v.byteOffset??0)+v.byteLength))});}
const descriptors=[];
for(const [variant,group]of source.nodes.filter(n=>/^clover_[123](?:_flower)?$/.test(n.name)).entries()){
  const label=group.name.replaceAll('_','-'),levels=[];let center;
  for(const [lod,rootId]of group.children.entries()){
    const root=source.nodes[rootId],meshNode=root.children.find(id=>source.nodes[id].mesh!==undefined),primitive=source.meshes[source.nodes[meshNode].mesh].primitives[0],m=worlds.get(meshNode),origin=worlds.get(rootId).slice(12,15);
    const positions=read(primitive.attributes.POSITION).map(([x,y,z])=>[m[0]*x+m[4]*y+m[8]*z+m[12]-origin[0],m[1]*x+m[5]*y+m[9]*z+m[13]-origin[1],m[2]*x+m[6]*y+m[10]*z+m[14]-origin[2]]);
    if(!center)center=[(Math.min(...positions.map(p=>p[0]))+Math.max(...positions.map(p=>p[0])))/2,0,(Math.min(...positions.map(p=>p[2]))+Math.max(...positions.map(p=>p[2])))/2];
    positions.forEach(p=>p.forEach((v,c)=>p[c]=v-center[c]));const attributes={};
    for(const [key,id]of Object.entries(primitive.attributes)){
      const rows=key==='POSITION'?positions:read(id).map(row=>{if(key!=='NORMAL'&&key!=='TANGENT')return row;const [x,y,z,...rest]=row,v=[m[0]*x+m[4]*y+m[8]*z,m[1]*x+m[5]*y+m[9]*z,m[2]*x+m[6]*y+m[10]*z],len=Math.hypot(...v);return [...v.map(c=>c/len),...rest];});
      attributes[key]=append(rows,source.accessors[id].type);
    }
    const indices=read(primitive.indices).flat(),name=`grass-${label}-lod${lod}`,mesh=json.meshes.length;
    json.meshes.push({name,primitives:[{attributes,indices:append(indices.map(i=>[i]),'SCALAR',5123),material:0,mode:4}]});json.nodes.push({name,mesh,extras:{pivot:'ground-center'}});json.scenes[0].nodes.push(mesh);
    levels.push({lod,triangles:indices.length/3,minHeight:Math.min(...positions.map(p=>p[1])),maxHeight:Math.max(...positions.map(p=>p[1])),width:Math.max(...positions.map(p=>p[0]))-Math.min(...positions.map(p=>p[0])),depth:Math.max(...positions.map(p=>p[2]))-Math.min(...positions.map(p=>p[2]))});
  }descriptors.push({variant,label,flowering:group.name.endsWith('_flower'),pivot:'ground-center',lods:levels});
}
json.buffers[0].byteLength=offset;const encoded=Buffer.from(JSON.stringify(json)),text=Buffer.alloc(Math.ceil(encoded.length/4)*4,32);encoded.copy(text);
const header=Buffer.alloc(20),binHeader=Buffer.alloc(8);header.writeUInt32LE(0x46546c67);header.writeUInt32LE(2,4);header.writeUInt32LE(28+text.length+offset,8);header.writeUInt32LE(text.length,12);header.writeUInt32LE(0x4e4f534a,16);binHeader.writeUInt32LE(offset);binHeader.writeUInt32LE(0x004e4942,4);
fs.mkdirSync('public/grass',{recursive:true});const output=Buffer.concat([header,text,binHeader,...chunks]);fs.writeFileSync('public/grass/clover-lods.glb',output);fs.writeFileSync('public/grass/clover-lods.json',JSON.stringify(descriptors,null,2));console.log({bytes:output.length,descriptors});
