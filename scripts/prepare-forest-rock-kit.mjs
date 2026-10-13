import fs from 'node:fs';

// Separate disconnected rocks while retaining the original shared PBR textures.
const input=fs.readFileSync('public/glb/forest_rock_kit_pbr_game_ready-opt.glb');
const length=input.readUInt32LE(12),json=JSON.parse(input.subarray(20,20+length));
const bin=input.subarray(28+length),primitive=json.meshes[0].primitives[0];
const sizes={SCALAR:1,VEC2:2,VEC3:3,VEC4:4};
function read(id){const a=json.accessors[id],v=json.bufferViews[a.bufferView],n=sizes[a.type],bytes=a.componentType===5126?4:2;
  return Array.from({length:a.count},(_,i)=>Array.from({length:n},(_,c)=>{
    const offset=(v.byteOffset??0)+(a.byteOffset??0)+i*(v.byteStride??n*bytes)+c*bytes;
    return bytes===4?bin.readFloatLE(offset):bin.readUInt16LE(offset);
  }));}
const positions=read(primitive.attributes.POSITION),indices=read(primitive.indices).flat();
const parents=positions.map((_,i)=>i),weld=new Map();
function find(i){while(parents[i]!==i){parents[i]=parents[parents[i]];i=parents[i];}return i;}
function union(a,b){parents[find(a)]=find(b);}
positions.forEach((p,i)=>{const key=p.map(v=>Math.round(v*1e5)).join(',');if(weld.has(key))union(i,weld.get(key));else weld.set(key,i);});
for(let i=0;i<indices.length;i+=3){union(indices[i],indices[i+1]);union(indices[i],indices[i+2]);}
const groups=new Map();
for(let i=0;i<indices.length;i+=3){const key=find(indices[i]);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(...indices.slice(i,i+3));}
if(groups.size!==5)throw new Error(`Expected five rocks, found ${groups.size}`);
const chunks=[bin],meshes=[],nodes=[];let offset=bin.length;
function append(values,type){const components=sizes[type],bytes=Buffer.alloc(values.length*components*4);
  values.forEach((row,i)=>row.forEach((v,c)=>bytes.writeFloatLE(v,(i*components+c)*4)));
  const view=json.bufferViews.length;json.bufferViews.push({buffer:0,byteOffset:offset,byteLength:bytes.length});chunks.push(bytes);offset+=bytes.length;
  const id=json.accessors.length;json.accessors.push({bufferView:view,componentType:5126,count:values.length,type});return id;}
const attributes=Object.fromEntries(Object.entries(primitive.attributes).map(([key,id])=>[key,read(id)]));
for(const group of groups.values()){
  const ids=[...new Set(group)],map=new Map(ids.map((id,i)=>[id,i]));
  const p=ids.map(id=>{const [x,y,z]=positions[id];return [x,z,-y];});
  const min=[0,1,2].map(c=>Math.min(...p.map(v=>v[c]))),max=[0,1,2].map(c=>Math.max(...p.map(v=>v[c])));
  const center=[(min[0]+max[0])/2,min[1],(min[2]+max[2])/2];
  const out={};
  for(const [key,rows] of Object.entries(attributes)){
    const values=ids.map((id,i)=>{
      if(key==='POSITION')return p[i].map((v,c)=>v-center[c]);
      if(key==='NORMAL'||key==='TANGENT'){const [x,y,z,...rest]=rows[id];return [x,z,-y,...rest];}
      return rows[id];
    });
    out[key]=append(values,json.accessors[primitive.attributes[key]].type);
    if(key==='POSITION'){json.accessors[out[key]].min=min.map((v,c)=>v-center[c]);json.accessors[out[key]].max=max.map((v,c)=>v-center[c]);}
  }
  const data=Buffer.alloc(Math.ceil(group.length*2/4)*4);group.forEach((id,i)=>data.writeUInt16LE(map.get(id),i*2));
  const view=json.bufferViews.length;json.bufferViews.push({buffer:0,byteOffset:offset,byteLength:group.length*2});chunks.push(data);offset+=data.length;
  const accessor=json.accessors.length;json.accessors.push({bufferView:view,componentType:5123,count:group.length,type:'SCALAR'});
  const name=`forest-kit-rock-${meshes.length+1}`;nodes.push({name,mesh:meshes.length});meshes.push({name,primitives:[{attributes:out,indices:accessor,material:primitive.material,mode:4}]});
}
json.meshes=meshes;json.nodes=nodes;json.scenes=[{nodes:nodes.map((_,i)=>i)}];json.scene=0;json.buffers[0].byteLength=offset;
const encoded=Buffer.from(JSON.stringify(json)),header=Buffer.alloc(20),jsonChunk=Buffer.alloc(Math.ceil(encoded.length/4)*4,32);encoded.copy(jsonChunk);
header.writeUInt32LE(0x46546c67);header.writeUInt32LE(2,4);header.writeUInt32LE(28+jsonChunk.length+offset,8);header.writeUInt32LE(jsonChunk.length,12);header.writeUInt32LE(0x4e4f534a,16);
const binHeader=Buffer.alloc(8);binHeader.writeUInt32LE(offset);binHeader.writeUInt32LE(0x004e4942,4);
fs.mkdirSync('public/forest-rocks',{recursive:true});fs.writeFileSync('public/forest-rocks/forest-rock-kit.glb',Buffer.concat([header,jsonChunk,binHeader,...chunks]));
console.log(`Prepared ${nodes.length} individual rocks with shared original textures.`);
