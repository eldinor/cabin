import fs from 'node:fs';
import {PNG} from 'pngjs';

const folder='public/boulders';fs.mkdirSync(folder,{recursive:true});
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
function hash(x,y,z=0){let h=Math.imul(x,374761393)^Math.imul(y,668265263)^Math.imul(z,2147483647);h=Math.imul(h^(h>>>13),1274126177);return ((h^(h>>>16))>>>0)/4294967295;}
const mix=(a,b,t)=>a+(b-a)*t,smooth=t=>t*t*(3-2*t);
function noise(x,y,z,seed){
  const ix=Math.floor(x),iy=Math.floor(y),iz=Math.floor(z),u=smooth(x-ix),v=smooth(y-iy),w=smooth(z-iz);
  const at=(a,b,c)=>hash(a+seed,b,c);
  return mix(mix(mix(at(ix,iy,iz),at(ix+1,iy,iz),u),mix(at(ix,iy+1,iz),at(ix+1,iy+1,iz),u),v),
    mix(mix(at(ix,iy,iz+1),at(ix+1,iy,iz+1),u),mix(at(ix,iy+1,iz+1),at(ix+1,iy+1,iz+1),u),v),w);
}
function tileNoise(u,v,cells,seed){
  const x=u*cells,y=v*cells,ix=Math.floor(x),iy=Math.floor(y),wrap=n=>(n%cells+cells)%cells;
  const at=(a,b)=>hash(wrap(a),wrap(b),seed);
  return mix(mix(at(ix,iy),at(ix+1,iy),smooth(x-ix)),mix(at(ix,iy+1),at(ix+1,iy+1),smooth(x-ix)),smooth(y-iy));
}

/** Periodic jittered mineral cells. Bisector distance makes connected fracture
 * edges, while cell identity gives angular inclusions instead of blurry noise. */
function voronoiField(cells,seed){
  const points=Array.from({length:cells*cells},(_,i)=>[.15+.7*hash(i%cells,Math.floor(i/cells),seed),.15+.7*hash(i%cells,Math.floor(i/cells),seed+1),hash(i%cells,Math.floor(i/cells),seed+2)]);
  return (u,v)=>{
    const x=u*cells,y=v*cells,ix=Math.floor(x),iy=Math.floor(y);let first=Infinity,second=Infinity,ax=0,ay=0,bx=0,by=0,a=0,b=0;
    for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++){
      const cx=ix+i,cy=iy+j,p=points[((cy%cells+cells)%cells)*cells+(cx%cells+cells)%cells],dx=cx+p[0]-x,dy=cy+p[1]-y,d=dx*dx+dy*dy;
      if(d<first){second=first;bx=ax;by=ay;b=a;first=d;ax=dx;ay=dy;a=p[2];}
      else if(d<second){second=d;bx=dx;by=dy;b=p[2];}
    }
    return {edge:(second-first)/(2*Math.max(.001,Math.hypot(ax-bx,ay-by))),radius:Math.sqrt(first),cell:a,
      pair:hash(Math.round(Math.min(a,b)*65535),Math.round(Math.max(a,b)*65535),seed)};
  };
}

// Tileable granite colour and physical micro-height. Baking avoids shader noise
// for fine grain, and keeps all material maps aligned at every mip level.
const size=1024,height=new Float32Array(size*size),color=new PNG({width:size,height:size}),normal=new PNG({width:size,height:size}),orm=new PNG({width:size,height:size}),heightMap=new PNG({width:size,height:size});
const fractures=voronoiField(3,113),minerals=voronoiField(256,241),pits=voronoiField(56,317),chips=voronoiField(19,419);
const heightRange=[-.02,.01];let crackPixels=0,pitPixels=0;
for(let y=0;y<size;y++)for(let x=0;x<size;x++){
  const u=x/size,v=y/size,i=y*size+x,j=i*4;
  const broad=tileNoise(u,v,6,13),medium=tileNoise(u,v,24,21),fine=tileNoise(u,v,256,61);
  const warpU=(tileNoise(u,v,5,91)-.5)*.12,warpV=(tileNoise(u,v,5,93)-.5)*.12;
  const joint=fractures(u+warpU,v+warpV),width=.003+joint.pair*.004;
  const edge=smooth(clamp((joint.edge-width)/(width*1.8))),crack=(1-edge)*(joint.pair<.32?1:0);
  const shoulder=Math.exp(-Math.pow(joint.edge/(width*5),2))*(joint.pair<.32?1:0);
  const mineral=minerals(u+warpU*.12,v+warpV*.12),quartz=mineral.cell>.78?1:0,mica=mineral.cell<.16?1:0;
  const grainEdge=smooth(clamp(mineral.edge/.055));
  const pitCell=pits(u,v),pit=pitCell.cell>.88?Math.pow(clamp(1-pitCell.radius/.26),2):0;
  const chipCell=chips(u+warpU*.5,v+warpV*.5),chip=chipCell.cell<.13?smooth(clamp(chipCell.edge/.1)):0;
  const lichen=smooth(clamp((tileNoise(u,v,28,77)+tileNoise(u,v,96,97)*.14-.78)*8));
  const value=clamp(.38+(broad-.5)*.04+(medium-.5)*.03+(fine-.5)*.012
    +(mineral.cell-.5)*.012+quartz*.028*grainEdge-mica*.025*grainEdge-crack*.035-shoulder*.012-pit*.045-chip*.018+lichen*.045);
  color.data.set([Math.round(clamp(value+quartz*.006+lichen*.008)*255),Math.round(clamp(value+lichen*.014)*255),Math.round(clamp(value*.98-quartz*.006-lichen*.018)*255),255],j);
  height[i]=broad*.003+medium*.004+(tileNoise(u,v,96,153)-.5)*.0018+(fine-.5)*.0003+(mineral.cell-.5)*.0004+quartz*.0003*grainEdge
    -crack*(.006+joint.pair*.007)-shoulder*.0025-pit*(.003+pitCell.cell*.002)-chip*.0018;
  const encodedHeight=Math.round(clamp((height[i]-heightRange[0])/(heightRange[1]-heightRange[0]))*255);
  const ao=clamp(.99-crack*.22-shoulder*.08-pit*.18-chip*.04),roughness=clamp(.84+(medium-.5)*.045+crack*.09+pit*.05+chip*.025-quartz*.025,.78,.98);
  orm.data.set([Math.round(ao*255),Math.round(roughness*255),0,encodedHeight],j);
  heightMap.data.set([encodedHeight,encodedHeight,encodedHeight,255],j);
  if(crack>.3)crackPixels++;if(pit>.15)pitPixels++;
}
for(let y=0;y<size;y++)for(let x=0;x<size;x++){
  const sample=(a,b)=>height[((b+size)%size)*size+(a+size)%size];
  const nx=-(sample(x+1,y)-sample(x-1,y))*size/4,ny=-(sample(x,y+1)-sample(x,y-1))*size/4,l=Math.hypot(nx,ny,1);
  normal.data.set([Math.round((nx/l*.5+.5)*255),Math.round((ny/l*.5+.5)*255),Math.round((1/l*.5+.5)*255),255],(y*size+x)*4);
}
for(const [name,png] of [['granite-color',color],['granite-normal',normal],['granite-orm',orm],['granite-height',heightMap]])fs.writeFileSync(`${folder}/${name}.png`,PNG.sync.write(png));

const variants=[{id:'slab',seed:291,width:5.6,height:2,depth:3.2},{id:'shoulder',seed:483,width:4.6,height:2.2,depth:3.5},{id:'long',seed:719,width:6,height:1.7,depth:3}];
function surface(v,variant){
  const {seed,width,height,depth}=variant,length=Math.hypot(...v),d=v.map(n=>n/length),r=1/Math.pow(d.reduce((s,n)=>s+Math.pow(Math.abs(n),4),0),.25);
  let p=d.map(n=>n*r);
  // A handful of planar fractures break the rounded box into an asymmetrical slab.
  const planes=[[.75,.3,.58,1.04],[-.68,.42,-.59,1.03],[.2,.98,-.15,.89],[-.2,-1,.12,.96],
    [1,.24,.18,.91],[-.96,-.12,.38,.96],[.22,.12,1,.96]];
  for(const [nx,ny,nz,limit] of planes){const dot=p[0]*nx+p[1]*ny+p[2]*nz,cut=limit+(hash(seed,nx*100,ny*100)-.5)*.15;
    if(dot>cut)p=p.map(n=>n*cut/dot);}
  const macro=(noise(p[0]*2+3,p[1]*2+3,p[2]*2+3,seed)-.5)*.20;
  const chips=(noise(p[0]*11+12,p[1]*11+12,p[2]*11+12,seed+17)-.5)*.018;
  p=p.map(n=>n*(1+macro+chips));
  p[1]+=.07*p[0]-.035*p[2];
  // Centimetre-scale erosion belongs in the surface shape, not painted albedo.
  // A coherent 3D field preserves continuity across source-face boundaries.
  const ridges=Math.abs(noise(p[0]*4.3+9,p[1]*4.3+9,p[2]*4.3+9,seed+31)-.5);
  const scar=smooth(clamp((.085-ridges)/.085));
  const erosion=(noise(p[0]*7+17,p[1]*7+17,p[2]*7+17,seed+43)-.5)*.045-scar*.025;
  const direction=[p[0]/width,p[1]/height,p[2]/depth],dl=Math.hypot(...direction);
  return [p[0]*width/2+direction[0]/dl*erosion,(p[1]+1)*height/2+direction[1]/dl*erosion,p[2]*depth/2+direction[2]/dl*erosion];
}
function geometry(variant,subdivisions){
  const positions=[],indices=[],normals=[],uvs=[],lookup=new Map();
  const vertex=v=>{const key=v.map(n=>n.toFixed(6)).join(',');if(lookup.has(key))return lookup.get(key);
    const i=positions.length/3,p=surface(v,variant);positions.push(...p);normals.push(0,0,0);uvs.push(p[0]/2,p[2]/2);lookup.set(key,i);return i;};
  for(const axis of [0,1,2])for(const sign of [-1,1]){
    const a=(axis+1)%3,b=(axis+2)%3,rows=[];
    for(let y=0;y<=subdivisions;y++)for(let x=0;x<=subdivisions;x++){
      const p=[0,0,0];p[axis]=sign;p[a]=x/subdivisions*2-1;p[b]=y/subdivisions*2-1;rows.push(vertex(p));}
    for(let y=0;y<subdivisions;y++)for(let x=0;x<subdivisions;x++){
      const i=y*(subdivisions+1)+x,A=rows[i],B=rows[i+1],C=rows[i+subdivisions+1],D=rows[i+subdivisions+2];
      indices.push(...(sign>0?[A,B,C,B,D,C]:[A,C,B,B,C,D]));
    }
  }
  for(let i=0;i<indices.length;i+=3){const [a,b,c]=indices.slice(i,i+3).map(n=>n*3),u=[0,1,2].map(k=>positions[b+k]-positions[a+k]),v=[0,1,2].map(k=>positions[c+k]-positions[a+k]);
    const n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];for(const j of [a,b,c])for(let k=0;k<3;k++)normals[j+k]+=n[k];}
  for(let i=0;i<normals.length;i+=3){const l=Math.hypot(...normals.slice(i,i+3));for(let k=0;k<3;k++)normals[i+k]/=l;}
  const min=[0,1,2].map(k=>Math.min(...positions.filter((_,i)=>i%3===k))),max=[0,1,2].map(k=>Math.max(...positions.filter((_,i)=>i%3===k)));
  return {positions,normals,uvs,indices,min,max};
}
function writeGlb(variant,levels){
  const json={asset:{version:'2.0',generator:'Cabin seeded boulder generator'},scene:0,scenes:[{nodes:[0,1]}],nodes:[],meshes:[],materials:[{name:'granite-placeholder',pbrMetallicRoughness:{baseColorFactor:[.4,.4,.39,1],metallicFactor:0,roughnessFactor:.9}}],buffers:[{byteLength:0}],bufferViews:[],accessors:[]},chunks=[];
  let offset=0;
  function accessor(values,components,type,min,max){const a=type===5125?new Uint32Array(values):new Float32Array(values),bytes=Buffer.from(a.buffer),view=json.bufferViews.length;
    json.bufferViews.push({buffer:0,byteOffset:offset,byteLength:bytes.length});chunks.push(bytes);offset+=bytes.length;
    const id=json.accessors.length;json.accessors.push({bufferView:view,componentType:type,count:values.length/components,type:components===3?'VEC3':components===2?'VEC2':'SCALAR',...(min?{min,max}:{})});return id;}
  levels.forEach((g,i)=>{const name=`boulder-${variant.id}-lod${i}`;
    json.nodes.push({name,mesh:i});json.meshes.push({name,primitives:[{attributes:{POSITION:accessor(g.positions,3,5126,g.min,g.max),NORMAL:accessor(g.normals,3,5126),TEXCOORD_0:accessor(g.uvs,2,5126)},indices:accessor(g.indices,1,5125),material:0}]});});
  json.buffers[0].byteLength=offset;
  const text=Buffer.from(JSON.stringify(json)),padded=Buffer.alloc(Math.ceil(text.length/4)*4,32);text.copy(padded);
  const header=Buffer.alloc(20),binHeader=Buffer.alloc(8);header.writeUInt32LE(0x46546c67);header.writeUInt32LE(2,4);header.writeUInt32LE(28+padded.length+offset,8);header.writeUInt32LE(padded.length,12);header.writeUInt32LE(0x4e4f534a,16);binHeader.writeUInt32LE(offset);binHeader.writeUInt32LE(0x004e4942,4);
  fs.writeFileSync(`${folder}/boulder-${variant.id}.glb`,Buffer.concat([header,padded,binHeader,...chunks]));
}
const manifest={version:1,tileMetres:2,textureResolution:{near:1024,far:1024},surfaceDetail:{revision:'weathered-relief-v2',heightRangeMetres:heightRange,
  crackCoverage:crackPixels/(size*size),pitCoverage:pitPixels/(size*size),ormAlpha:'normalized height for close-range relief mapping'},variants:[]};
for(const variant of variants){const high=geometry(variant,32),low=geometry(variant,8),collision=geometry(variant,3);writeGlb(variant,[high,low]);
  manifest.variants.push({...variant,source:`boulders/boulder-${variant.id}.glb`,bounds:{min:high.min,max:high.max},triangles:[high.indices.length/3,low.indices.length/3],collision:{positions:collision.positions,indices:collision.indices}});
}
fs.writeFileSync(`${folder}/boulders.json`,JSON.stringify(manifest));
console.log(manifest.variants.map(v=>({id:v.id,triangles:v.triangles,collisionPoints:v.collision.positions.length/3})));
