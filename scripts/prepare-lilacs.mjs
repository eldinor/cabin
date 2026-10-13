import fs from 'node:fs';
const input=fs.readFileSync('public/glb/lilac_bush_pack_12_vars_lods_game_ready.glb'),length=input.readUInt32LE(12),source=JSON.parse(input.subarray(20,20+length)),bin=input.subarray(28+length);
const sizes={SCALAR:1,VEC2:2,VEC3:3,VEC4:4},I=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1];
function mul(a,b){return Array.from({length:16},(_,i)=>[0,1,2,3].reduce((s,k)=>s+a[k*4+i%4]*b[Math.floor(i/4)*4+k],0));}
const worlds=new Map();function walk(id,parent){const n=source.nodes[id],world=mul(parent,n.matrix??I);worlds.set(id,world);for(const c of n.children??[])walk(c,world);}source.scenes[0].nodes.forEach(id=>walk(id,I));
function read(id){const a=source.accessors[id],v=source.bufferViews[a.bufferView],n=sizes[a.type],bytes=a.componentType===5123?2:4;
  return Array.from({length:a.count},(_,i)=>Array.from({length:n},(_,c)=>{const p=(v.byteOffset??0)+(a.byteOffset??0)+i*(v.byteStride??n*bytes)+c*bytes;return a.componentType===5126?bin.readFloatLE(p):bytes===4?bin.readUInt32LE(p):bin.readUInt16LE(p);}));}
function worldPositions(node){const p=source.meshes[source.nodes[node].mesh].primitives[0],m=worlds.get(node);return read(p.attributes.POSITION).map(([x,y,z])=>[m[0]*x+m[4]*y+m[8]*z+m[12],m[1]*x+m[5]*y+m[9]*z+m[13],m[2]*x+m[6]*y+m[10]*z+m[14]]);}
const json={asset:source.asset,extensionsUsed:source.extensionsUsed,materials:source.materials.slice(0,2).map((m,i)=>({...m,doubleSided:i===1,alphaMode:i===1?'MASK':'OPAQUE',...i===1?{alphaCutoff:.45}:{}})),samplers:source.samplers,textures:source.textures.slice(0,6),images:[],buffers:[{byteLength:0}],bufferViews:[],accessors:[],meshes:[],nodes:[],scenes:[{nodes:[]}],scene:0};
const chunks=[];let offset=0;
function view(bytes){const padded=Buffer.alloc(Math.ceil(bytes.length/4)*4);bytes.copy(padded);const id=json.bufferViews.length;json.bufferViews.push({buffer:0,byteOffset:offset,byteLength:bytes.length});chunks.push(padded);offset+=padded.length;return id;}
function append(rows,type,componentType=5126){const n=sizes[type],b=Buffer.alloc(rows.length*n*4);rows.forEach((r,i)=>r.forEach((v,c)=>componentType===5126?b.writeFloatLE(v,(i*n+c)*4):b.writeUInt32LE(v,(i*n+c)*4)));const id=json.accessors.length;json.accessors.push({bufferView:view(b),componentType,count:rows.length,type});if(type==='VEC3')Object.assign(json.accessors[id],{min:[0,1,2].map(c=>Math.min(...rows.map(r=>r[c]))),max:[0,1,2].map(c=>Math.max(...rows.map(r=>r[c])))});return id;}
for(const image of source.images.slice(0,6)){const v=source.bufferViews[image.bufferView];json.images.push({...image,bufferView:view(bin.subarray(v.byteOffset??0,(v.byteOffset??0)+v.byteLength))});}
const descriptors=[];
for(const [variant,tree]of source.nodes.filter(n=>/^Lilac_(?:small_bush|sapling)_[123]$/.test(n.name)).entries()){
  let descriptor;
  for(const lod of [0,2]){
    const children=source.nodes[tree.children[lod]].children,barkNode=children.find(id=>source.meshes[source.nodes[id].mesh].primitives[0].material===0),bark=worldPositions(barkNode),bottom=Math.min(...bark.map(p=>p[1])),base=bark.filter(p=>p[1]<bottom+.12);
    const pivot=[base.reduce((s,p)=>s+p[0],0)/base.length,bottom,base.reduce((s,p)=>s+p[2],0)/base.length];
    let top=0,radius=0,triangles=0;
    for(const node of children){const primitive=source.meshes[source.nodes[node].mesh].primitives[0],m=worlds.get(node),positions=worldPositions(node).map(p=>p.map((v,c)=>v-pivot[c])),attributes={};
      top=Math.max(top,...positions.map(p=>p[1]));
      if(primitive.material===0)radius=Math.max(radius,...positions.filter(p=>p[1]<.3).map(p=>Math.hypot(p[0],p[2])));
      for(const [key,id]of Object.entries(primitive.attributes)){const values=key==='POSITION'?positions:read(id).map(row=>{if(key!=='NORMAL'&&key!=='TANGENT')return row;const [x,y,z,...rest]=row,v=[m[0]*x+m[4]*y+m[8]*z,m[1]*x+m[5]*y+m[9]*z,m[2]*x+m[6]*y+m[10]*z],len=Math.hypot(...v);return [...v.map(c=>c/len),...rest];});attributes[key]=append(values,source.accessors[id].type);}
      const indices=read(primitive.indices).flat();triangles+=indices.length/3;const name=`lilac-${variant}-lod${lod}-${primitive.material===0?'bark':'foliage'}`,mesh=json.meshes.length;
      json.meshes.push({name,primitives:[{attributes,indices:append(indices.map(i=>[i]),'SCALAR',5125),material:primitive.material,mode:4}]});json.nodes.push({name,mesh});json.scenes[0].nodes.push(mesh);
    }
    if(lod===0)descriptor={variant,name:tree.name,height:top,trunkRadius:Math.max(.045,radius*.7),lod0:triangles};else descriptor.lod2=triangles;
  }descriptors.push(descriptor);
}
json.buffers[0].byteLength=offset;const bytes=Buffer.from(JSON.stringify(json)),text=Buffer.alloc(Math.ceil(bytes.length/4)*4,32);bytes.copy(text);
const header=Buffer.alloc(20),bh=Buffer.alloc(8);header.writeUInt32LE(0x46546c67);header.writeUInt32LE(2,4);header.writeUInt32LE(28+text.length+offset,8);header.writeUInt32LE(text.length,12);header.writeUInt32LE(0x4e4f534a,16);bh.writeUInt32LE(offset);bh.writeUInt32LE(0x004e4942,4);
fs.mkdirSync('public/bushes',{recursive:true});const output=Buffer.concat([header,text,bh,...chunks]);fs.writeFileSync('public/bushes/lilacs-lod0-lod2.glb',output);fs.writeFileSync('public/bushes/lilacs.json',JSON.stringify(descriptors,null,2));console.log({bytes:output.length,descriptors});
