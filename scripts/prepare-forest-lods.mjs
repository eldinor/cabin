import fs from 'node:fs';

/** Greedy removal of whole connected cards. Four geometric silhouette masks
 * must retain >=98% coverage. Protect original bounds and cap removal at 25%
 * for firs / 20% for lilacs; alpha-visible coverage is assessed visually. */
function thinCanopy(positions,indices,fraction){
  const parents=new Map(),root=i=>{if(!parents.has(i))parents.set(i,i);if(parents.get(i)!==i)parents.set(i,root(parents.get(i)));return parents.get(i);};
  for(let i=0;i<indices.length;i+=3){parents.set(root(indices[i+1]),root(indices[i]));parents.set(root(indices[i+2]),root(indices[i]));}
  const groups=new Map();for(let i=0;i<indices.length;i+=3){const r=root(indices[i]);if(!groups.has(r))groups.set(r,[]);groups.get(r).push(indices.slice(i,i+3));}
  const cards=[...groups.values()],protectedCards=new Set(),min=[0,1,2].map(c=>Math.min(...positions.map(p=>p[c]))),max=[0,1,2].map(c=>Math.max(...positions.map(p=>p[c])));
  cards.forEach((triangles,i)=>{if(triangles.flat().some(v=>[0,1,2].some(c=>Math.abs(positions[v][c]-min[c])<1e-5||Math.abs(positions[v][c]-max[c])<1e-5)))protectedCards.add(i);});
  const resolution=48,directions=[[1,0],[0,1],[Math.SQRT1_2,Math.SQRT1_2],[Math.SQRT1_2,-Math.SQRT1_2]];
  const masks=directions.map(([dx,dz])=>{
    const pp=positions.map(([x,y,z])=>[x*dx+z*dz,y]),lo=[0,1].map(c=>Math.min(...pp.map(p=>p[c]))),hi=[0,1].map(c=>Math.max(...pp.map(p=>p[c])));
    const p=pp.map(q=>q.map((v,c)=>(v-lo[c])/(hi[c]-lo[c]||1)*(resolution-1)));
    const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
    return cards.map(triangles=>{const covered=new Set();for(const tri of triangles){const [a,b,c]=tri.map(i=>p[i]);if(Math.abs(cross(a,b,c))<1e-6)continue;
      for(let y=Math.max(0,Math.floor(Math.min(a[1],b[1],c[1])));y<=Math.min(resolution-1,Math.ceil(Math.max(a[1],b[1],c[1])));y++)
        for(let x=Math.max(0,Math.floor(Math.min(a[0],b[0],c[0])));x<=Math.min(resolution-1,Math.ceil(Math.max(a[0],b[0],c[0])));x++){
          const q=[x+.5,y+.5],u=cross(a,b,q),v=cross(b,c,q),w=cross(c,a,q);if(u>=0&&v>=0&&w>=0||u<=0&&v<=0&&w<=0)covered.add(y*resolution+x);
        }
    }return [...covered];});
  });
  const counts=masks.map(view=>{const count=new Uint16Array(resolution*resolution);for(const card of view)for(const i of card)count[i]++;return count;});
  const totals=counts.map(c=>c.reduce((s,n)=>s+Number(n>0),0)),lost=totals.map(()=>0),removed=new Set();
  const target=Math.floor(cards.length*(1-fraction));
  while(removed.size<target){let best=-1,bestCost=Infinity;
    for(let c=0;c<cards.length;c++){if(removed.has(c)||protectedCards.has(c))continue;
      const delta=masks.map((view,v)=>view[c].reduce((n,i)=>n+Number(counts[v][i]===1),0));
      if(delta.some((n,v)=>lost[v]+n>totals[v]*.02))continue;
      // Prefer redundant cards covering the fewest unique silhouette pixels.
      const cost=delta.reduce((s,n)=>s+n,0)+masks.reduce((s,view)=>s+view[c].length,0)*.0001;
      if(cost<bestCost){bestCost=cost;best=c;}
    }
    if(best<0)break;removed.add(best);
    masks.forEach((view,v)=>{for(const i of view[best]){if(counts[v][i]===1)lost[v]++;counts[v][i]--;}});
  }
  return {indices:cards.flatMap((tris,i)=>removed.has(i)?[]:tris.flat()),report:{cards:cards.length,retainedCards:cards.length-removed.size,
    triangles:indices.length/3,retainedTriangles:cards.reduce((s,t,i)=>s+(removed.has(i)?0:t.length),0),
    geometricSilhouetteCoverage:totals.map((n,v)=>Number((1-lost[v]/Math.max(1,n)).toFixed(4)))}};
}

for(const [kind,name,low,fraction] of [['trees','firs-lod0-lod1',1,.75],['bushes','lilacs-lod0-lod2',2,.8]]){
  const bytes=fs.readFileSync(`public/${kind}/${name}.glb`),len=bytes.readUInt32LE(12),json=JSON.parse(bytes.subarray(20,20+len)),bin=bytes.subarray(28+len),chunks=[bin],report=[];let offset=bin.length;
  function read(id){const a=json.accessors[id],v=json.bufferViews[a.bufferView],n=a.type==='VEC3'?3:1,b=a.componentType===5123?2:4;
    return Array.from({length:a.count},(_,i)=>Array.from({length:n},(_,c)=>{const p=(v.byteOffset??0)+(a.byteOffset??0)+i*(v.byteStride??n*b)+c*b;return a.componentType===5126?bin.readFloatLE(p):b===2?bin.readUInt16LE(p):bin.readUInt32LE(p);}));}
  for(const mesh of json.meshes)if(mesh.name.includes(`-lod${low}-foliage`)){
    const p=mesh.primitives[0],result=thinCanopy(read(p.attributes.POSITION),read(p.indices).flat(),fraction),buffer=Buffer.alloc(result.indices.length*4);result.indices.forEach((v,i)=>buffer.writeUInt32LE(v,i*4));
    const view=json.bufferViews.length;json.bufferViews.push({buffer:0,byteOffset:offset,byteLength:buffer.length});chunks.push(buffer);offset+=buffer.length;
    p.indices=json.accessors.length;json.accessors.push({bufferView:view,componentType:5125,count:result.indices.length,type:'SCALAR'});report.push({mesh:mesh.name,...result.report});
  }
  json.buffers[0].byteLength=offset;const encoded=Buffer.from(JSON.stringify(json)),text=Buffer.alloc(Math.ceil(encoded.length/4)*4,32);encoded.copy(text);
  const header=Buffer.alloc(20),bh=Buffer.alloc(8);header.writeUInt32LE(0x46546c67);header.writeUInt32LE(2,4);header.writeUInt32LE(28+text.length+offset,8);header.writeUInt32LE(text.length,12);header.writeUInt32LE(0x4e4f534a,16);bh.writeUInt32LE(offset);bh.writeUInt32LE(0x004e4942,4);
  fs.writeFileSync(`public/${kind}/${name}-optimized.glb`,Buffer.concat([header,text,bh,...chunks]));fs.writeFileSync(`public/${kind}/canopy-optimization.json`,JSON.stringify(report,null,2));console.log(kind,report);
}
