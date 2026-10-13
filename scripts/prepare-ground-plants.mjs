import fs from 'node:fs';
const input=fs.readFileSync('public/glb/shrub_tiles_pack_3_vars_seamless.glb'),length=input.readUInt32LE(12),source=JSON.parse(input.subarray(20,20+length)),bin=input.subarray(28+length);
const sizes={SCALAR:1,VEC2:2,VEC3:3,VEC4:4},identity=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1];
function multiply(a,b){return Array.from({length:16},(_,i)=>[0,1,2,3].reduce((v,k)=>v+a[k*4+i%4]*b[Math.floor(i/4)*4+k],0));}
const worlds=new Map();function visit(id,parent){const node=source.nodes[id],world=multiply(parent,node.matrix??identity);if(node.mesh!==undefined)worlds.set(node.mesh,world);for(const c of node.children??[])visit(c,world);}source.scenes[0].nodes.forEach(id=>visit(id,identity));
function read(id){const a=source.accessors[id],v=source.bufferViews[a.bufferView],n=sizes[a.type],bytes=a.componentType===5123?2:4;
  return Array.from({length:a.count},(_,i)=>Array.from({length:n},(_,c)=>{const offset=(v.byteOffset??0)+(a.byteOffset??0)+i*(v.byteStride??n*bytes)+c*bytes;return a.componentType===5126?bin.readFloatLE(offset):bytes===4?bin.readUInt32LE(offset):bin.readUInt16LE(offset);}));}
const json={asset:source.asset,extensionsUsed:source.extensionsUsed,materials:source.materials.slice(0,2).map(m=>({...m,alphaMode:'MASK',alphaCutoff:.45,doubleSided:true})),
  samplers:source.samplers,textures:source.textures.slice(0,6),images:[],buffers:[{byteLength:0}],bufferViews:[],accessors:[],meshes:[],nodes:[],scenes:[{nodes:[]}],scene:0};
const chunks=[];let offset=0;
function view(bytes){const padded=Buffer.alloc(Math.ceil(bytes.length/4)*4);bytes.copy(padded);const id=json.bufferViews.length;json.bufferViews.push({buffer:0,byteOffset:offset,byteLength:bytes.length});chunks.push(padded);offset+=padded.length;return id;}
function append(rows,type,componentType=5126){const n=sizes[type],bytes=componentType===5126?4:2,b=Buffer.alloc(rows.length*n*bytes);rows.forEach((row,i)=>row.forEach((v,c)=>componentType===5126?b.writeFloatLE(v,(i*n+c)*bytes):b.writeUInt16LE(v,(i*n+c)*bytes)));
  const id=json.accessors.length;json.accessors.push({bufferView:view(b),componentType,count:rows.length,type});if(type==='VEC3')Object.assign(json.accessors[id],{min:[0,1,2].map(c=>Math.min(...rows.map(r=>r[c]))),max:[0,1,2].map(c=>Math.max(...rows.map(r=>r[c])))});return id;}
for(const image of source.images.slice(0,6)){const v=source.bufferViews[image.bufferView];json.images.push({...image,bufferView:view(bin.subarray(v.byteOffset??0,(v.byteOffset??0)+v.byteLength))});}
const report=[];
for(const [meshId,label,scale]of [[0,'broadleaf',1],[3,'leafy',.7]]){
  const p=source.meshes[meshId].primitives[0],world=worlds.get(meshId),rows={};
  for(const [key,id]of Object.entries(p.attributes))rows[key]=read(id);
  const positions=rows.POSITION.map(([x,y,z])=>[world[0]*x+world[4]*y+world[8]*z+world[12],world[1]*x+world[5]*y+world[9]*z+world[13],world[2]*x+world[6]*y+world[10]*z+world[14]]);
  const min=[0,1,2].map(c=>Math.min(...positions.map(p=>p[c]))),max=[0,1,2].map(c=>Math.max(...positions.map(p=>p[c]))),pivot=[(min[0]+max[0])/2,min[1],(min[2]+max[2])/2];
  rows.POSITION=positions.map(p=>p.map((v,c)=>(v-pivot[c])*scale));
  for(const key of ['NORMAL','TANGENT'])if(rows[key])rows[key]=rows[key].map(([x,y,z,...rest])=>{const v=[world[0]*x+world[4]*y+world[8]*z,world[1]*x+world[5]*y+world[9]*z,world[2]*x+world[6]*y+world[10]*z],len=Math.hypot(...v);return [...v.map(c=>c/len),...rest];});
  const sourceIndices=read(p.indices).flat();
  for(const [lod,cards]of [3,2].entries()){
    const output=Object.fromEntries(Object.keys(rows).map(key=>[key,[]])),indices=[];
    for(let card=0;card<cards;card++){const angle=card*Math.PI*2/3,cos=Math.cos(angle),sin=Math.sin(angle),base=output.POSITION.length;
      for(const [key,values]of Object.entries(rows))for(const row of values){const [x,y,z,...rest]=row;
        output[key].push(key==='POSITION'||key==='NORMAL'||key==='TANGENT'?[x*cos+z*sin,y,-x*sin+z*cos,...rest]:[...row]);}
      indices.push(...sourceIndices.map(i=>base+i));}
    const attributes=Object.fromEntries(Object.entries(output).map(([key,values])=>[key,append(values,source.accessors[p.attributes[key]].type)]));
    const name=`grass-${label}-lod${lod}`,mesh=json.meshes.length;json.meshes.push({name,primitives:[{attributes,indices:append(indices.map(i=>[i]),'SCALAR',5123),material:p.material,mode:4}]});json.nodes.push({name,mesh});json.scenes[0].nodes.push(mesh);
    report.push({name,triangles:indices.length/3,height:(max[1]-min[1])*scale});
  }
}
json.buffers[0].byteLength=offset;const encoded=Buffer.from(JSON.stringify(json)),text=Buffer.alloc(Math.ceil(encoded.length/4)*4,32);encoded.copy(text);
const header=Buffer.alloc(20),binHeader=Buffer.alloc(8);header.writeUInt32LE(0x46546c67);header.writeUInt32LE(2,4);header.writeUInt32LE(28+text.length+offset,8);header.writeUInt32LE(text.length,12);header.writeUInt32LE(0x4e4f534a,16);binHeader.writeUInt32LE(offset);binHeader.writeUInt32LE(0x004e4942,4);
fs.mkdirSync('public/grass',{recursive:true});const output=Buffer.concat([header,text,binHeader,...chunks]);fs.writeFileSync('public/grass/ground-plants-lods.glb',output);console.log({bytes:output.length,report});
