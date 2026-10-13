import fs from 'node:fs';
import {PNG} from 'pngjs';
const bytes=fs.readFileSync('public/glb/lilac_bush_pack_12_vars_lods_game_ready.glb'),length=bytes.readUInt32LE(12);
const source=JSON.parse(bytes.subarray(20,20+length)),bin=bytes.subarray(28+length);
const identity=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1],worlds=new Map();
function multiply(a,b){return Array.from({length:16},(_,i)=>[0,1,2,3].reduce((s,k)=>s+a[k*4+i%4]*b[Math.floor(i/4)*4+k],0));}
function walk(id,parent){const n=source.nodes[id];if(n.translation||n.rotation||n.scale)throw new Error('Inspector expects baked matrix nodes');
  const world=multiply(parent,n.matrix??identity);worlds.set(id,world);for(const child of n.children??[])walk(child,world);}
source.scenes[source.scene??0].nodes.forEach(id=>walk(id,identity));
function measure(root){const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];let triangles=0,vertices=0;const materials=new Set();
  function visit(id){const n=source.nodes[id],m=worlds.get(id);
    for(const p of source.meshes[n.mesh]?.primitives??[]){const a=source.accessors[p.attributes.POSITION],v=source.bufferViews[a.bufferView];
      vertices+=a.count;triangles+=(p.indices===undefined?a.count:source.accessors[p.indices].count)/3;materials.add(p.material);
      for(let i=0;i<a.count;i++){const offset=(v.byteOffset??0)+(a.byteOffset??0)+i*(v.byteStride??12),x=bin.readFloatLE(offset),y=bin.readFloatLE(offset+4),z=bin.readFloatLE(offset+8);
        const position=[m[0]*x+m[4]*y+m[8]*z+m[12],m[1]*x+m[5]*y+m[9]*z+m[13],m[2]*x+m[6]*y+m[10]*z+m[14]];
        for(let c=0;c<3;c++){min[c]=Math.min(min[c],position[c]);max[c]=Math.max(max[c],position[c]);}}
    }for(const child of n.children??[])visit(child);
  }visit(root);return {triangles,vertices,width:max[0]-min[0],height:max[1]-min[1],depth:max[2]-min[2],materials:[...materials]};
}
const variants=source.nodes.map((n,i)=>({n,i})).filter(({n})=>n.children?.length===4&&n.children.every(id=>/_LOD\d$/.test(source.nodes[id].name)))
  .map(({n})=>({name:n.name,lods:n.children.map((id,lod)=>({lod,...measure(id)}))}));
const images=source.images.map((image,id)=>{const v=source.bufferViews[image.bufferView],data=bin.subarray(v.byteOffset??0,(v.byteOffset??0)+v.byteLength),png=PNG.sync.read(data);
  return {id,width:png.width,height:png.height,bytes:data.length};});
const inventory={bytes:bytes.length,asset:source.asset,variants,images,animations:source.animations?.length??0,skins:source.skins?.length??0};
fs.mkdirSync('artifacts',{recursive:true});fs.writeFileSync('artifacts/lilac-inventory.json',JSON.stringify(inventory,null,2));
const image=source.images[source.textures[source.materials[1].pbrMetallicRoughness.baseColorTexture.index].source],view=source.bufferViews[image.bufferView];
const atlas=PNG.sync.read(bin.subarray(view.byteOffset??0,(view.byteOffset??0)+view.byteLength)),preview=new PNG({width:512,height:512});
for(let y=0;y<512;y++)for(let x=0;x<512;x++){const a=(Math.floor(y*atlas.height/512)*atlas.width+Math.floor(x*atlas.width/512))*4,i=(y*512+x)*4,alpha=atlas.data[a+3]/255;
  for(let c=0;c<3;c++)preview.data[i+c]=Math.round(atlas.data[a+c]*alpha+38*(1-alpha));preview.data[i+3]=255;}
fs.writeFileSync('artifacts/lilac-foliage.png',PNG.sync.write(preview));
console.log(JSON.stringify({bytes:inventory.bytes,variants:variants.map(v=>({name:v.name,width:v.lods[0].width.toFixed(2),height:v.lods[0].height.toFixed(2),depth:v.lods[0].depth.toFixed(2),triangles:v.lods.map(l=>l.triangles)})),textures:images.slice(0,6),animations:inventory.animations,skins:inventory.skins},null,2));
