import fs from 'node:fs';
import {chromium} from '@playwright/test';

const bytes=fs.readFileSync('public/glb/low_poly_tree_trunk_variety_pack-opt.glb'),length=bytes.readUInt32LE(12);
const source=JSON.parse(bytes.subarray(20,20+length)),bin=bytes.subarray(28+length),sizes={SCALAR:1,VEC2:2,VEC3:3,VEC4:4};
const json={asset:source.asset,materials:[],samplers:source.samplers,textures:[],images:[],buffers:[{byteLength:0}],bufferViews:[],accessors:[],meshes:[],nodes:[],scenes:[{nodes:[]}],scene:0};
const chunks=[];let offset=0;
function view(bytes){const aligned=Buffer.alloc(Math.ceil(bytes.length/4)*4);bytes.copy(aligned);const index=json.bufferViews.length;json.bufferViews.push({buffer:0,byteOffset:offset,byteLength:bytes.length});chunks.push(aligned);offset+=aligned.length;return index;}
function append(rows,type,componentType=5126){const n=sizes[type],data=Buffer.alloc(rows.length*n*4);rows.forEach((row,i)=>row.forEach((v,c)=>componentType===5126?data.writeFloatLE(v,(i*n+c)*4):data.writeUInt32LE(v,(i*n+c)*4)));
  const index=json.accessors.length;json.accessors.push({bufferView:view(data),componentType,count:rows.length,type});return index;}
function read(index){const a=source.accessors[index],v=source.bufferViews[a.bufferView],n=sizes[a.type],width=a.componentType===5123?2:4;
  return Array.from({length:a.count},(_,i)=>Array.from({length:n},(_,k)=>{const p=(v.byteOffset??0)+(a.byteOffset??0)+i*(v.byteStride??n*width)+k*width;return a.componentType===5126?bin.readFloatLE(p):width===2?bin.readUInt16LE(p):bin.readUInt32LE(p);}));}
function rotate(p,q){const [x,y,z]=p,[a,b,c,w]=q,tx=2*(b*z-c*y),ty=2*(c*x-a*z),tz=2*(a*y-b*x);return [x+w*tx+b*tz-c*ty,y+w*ty+c*tx-a*tz,z+w*tz+a*ty-b*tx];}
function components(positions,indices){const parent=positions.map((_,i)=>i),weld=new Map();
  function find(i){return parent[i]===i?i:parent[i]=find(parent[i]);}const join=(a,b)=>parent[find(a)]=find(b);
  positions.forEach((p,i)=>{const key=p.map(v=>Math.round(v*1e5)).join(',');if(weld.has(key))join(i,weld.get(key));else weld.set(key,i);});
  for(let i=0;i<indices.length;i+=3){join(indices[i],indices[i+1]);join(indices[i],indices[i+2]);}
  const groups=new Map();for(let i=0;i<indices.length;i+=3){const key=find(indices[i]);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(...indices.slice(i,i+3));}
  return [...groups.values()].sort((a,b)=>Math.min(...a.map(i=>positions[i][2]))-Math.min(...b.map(i=>positions[i][2])));
}
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'}),descriptors=[];
try{
  const page=await browser.newPage();
  for(const [variant,meshIndex,shape] of [[0,0,0],[1,2,1]]){
    const node=source.nodes.find(n=>n.mesh===meshIndex),primitive=source.meshes[meshIndex].primitives[0];
    const positions=read(primitive.attributes.POSITION).map(p=>rotate(p.map((v,i)=>v*node.scale[i]),node.rotation).map((v,i)=>(v+node.translation[i])*.01));
    const groups=components(positions,read(primitive.indices).flat());if(groups.length!==4)throw Error('Expected four trunks per material');
    const indices=groups[shape],ids=[...new Set(indices)],remap=new Map(ids.map((id,i)=>[id,i]));
    const min=[0,1,2].map(k=>Math.min(...ids.map(i=>positions[i][k]))),max=[0,1,2].map(k=>Math.max(...ids.map(i=>positions[i][k]))),pivot=[(min[0]+max[0])/2,min[1],(min[2]+max[2])/2];
    const material=structuredClone(source.materials[primitive.material]);material.doubleSided=true;material.alphaMode='OPAQUE';material.pbrMetallicRoughness.metallicFactor=0;
    for(const [field,slot,normal] of [['baseColorTexture','pbr',false],['metallicRoughnessTexture','pbr',false],['normalTexture','root',true]]){
      const target=slot==='pbr'?material.pbrMetallicRoughness:material,texture=source.textures[target[field].index];
      const image=source.images[texture.extensions.EXT_texture_webp.source],v=source.bufferViews[image.bufferView];
      const encoded=await page.evaluate(async({data,normal})=>{
        const bitmap=await createImageBitmap(new Blob([new Uint8Array(data)],{type:'image/webp'}));
        const canvas=document.createElement('canvas');canvas.width=canvas.height=1024;const ctx=canvas.getContext('2d');ctx.drawImage(bitmap,0,0,1024,1024);bitmap.close();
        if(normal){const pixels=ctx.getImageData(0,0,1024,1024);for(let i=0;i<pixels.data.length;i+=4){const n=[0,1,2].map(k=>pixels.data[i+k]/127.5-1),len=Math.hypot(...n)||1;for(let k=0;k<3;k++)pixels.data[i+k]=Math.round((n[k]/len*.5+.5)*255);}ctx.putImageData(pixels,0,0);}
        return canvas.toDataURL('image/png').split(',')[1];
      },{data:[...bin.subarray(v.byteOffset??0,(v.byteOffset??0)+v.byteLength)],normal});
      const textureId=json.textures.length;json.images.push({mimeType:'image/png',bufferView:view(Buffer.from(encoded,'base64'))});json.textures.push({source:textureId,sampler:texture.sampler});target[field].index=textureId;
    }
    json.materials.push(material);const attributes={};
    for(const key of ['POSITION','NORMAL','TANGENT','TEXCOORD_0']){
      const values=read(primitive.attributes[key]);const rows=ids.map(id=>{
        if(key==='POSITION')return positions[id].map((v,k)=>v-pivot[k]);
        if(key==='NORMAL'||key==='TANGENT'){const direction=rotate(values[id].slice(0,3).map((v,k)=>key==='NORMAL'?v/node.scale[k]:v*node.scale[k]),node.rotation),len=Math.hypot(...direction);return [...direction.map(v=>v/len),...values[id].slice(3)];}
        return values[id];
      });attributes[key]=append(rows,source.accessors[primitive.attributes[key]].type);
      if(key==='POSITION')Object.assign(json.accessors[attributes[key]],{min:min.map((v,k)=>v-pivot[k]),max:max.map((v,k)=>v-pivot[k])});
    }
    const name=`cut-trunk-${variant}`;json.meshes.push({name,primitives:[{attributes,indices:append(indices.map(id=>[remap.get(id)]),'SCALAR',5125),material:variant,mode:4}]});json.nodes.push({name,mesh:variant});json.scenes[0].nodes.push(variant);
    descriptors.push({variant,name,width:max[0]-min[0],height:max[1]-min[1],depth:max[2]-min[2],triangles:indices.length/3,sourceMaterial:primitive.material,sourceShape:shape});
  }
}finally{await browser.close();}
json.buffers[0].byteLength=offset;const text=Buffer.from(JSON.stringify(json)),padded=Buffer.alloc(Math.ceil(text.length/4)*4,32);text.copy(padded);
const header=Buffer.alloc(20),bh=Buffer.alloc(8);header.writeUInt32LE(0x46546c67);header.writeUInt32LE(2,4);header.writeUInt32LE(28+padded.length+offset,8);header.writeUInt32LE(padded.length,12);header.writeUInt32LE(0x4e4f534a,16);bh.writeUInt32LE(offset);bh.writeUInt32LE(0x004e4942,4);
fs.mkdirSync('public/trunks',{recursive:true});const output=Buffer.concat([header,padded,bh,...chunks]);fs.writeFileSync('public/trunks/cut-trunks.glb',output);fs.writeFileSync('public/trunks/trunks.json',JSON.stringify(descriptors,null,2));console.log({bytes:output.length,descriptors});
