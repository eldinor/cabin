const directions=Array.from({length:8},(_,i)=>[Math.cos(i*Math.PI/4),Math.sin(i*Math.PI/4)]);
const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
const inside=(p,a,b,c)=>{const s=[cross(a,b,p),cross(b,c,p),cross(c,a,p)];return s.every(v=>v>=-1e-6)||s.every(v=>v<=1e-6);};
function area(positions,indices){let sum=0;for(let i=0;i<indices.length;i+=3){const [a,b,c]=indices.slice(i,i+3).map(k=>positions[k]),u=b.map((v,k)=>v-a[k]),v=c.map((x,k)=>x-a[k]);sum+=Math.hypot(u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0])/2;}return sum;}

/** Production path: tighten existing card vertices without adding triangles.
 * Every accepted move preserves the card's conservative alpha/edge samples,
 * winding, original height extrema and the source's bent surface. */
export function trimGrassAlpha(attributes,indices,image,{padding=4,threshold=12,protectedVertices=[]}={}){
  const out=structuredClone(attributes),uv=attributes.TEXCOORD_0.map(([u,v])=>[u*image.width,v*image.height]),components=[];
  for(let i=0;i<indices.length;i+=3){const vertices=new Set(indices.slice(i,i+3));
    for(let k=components.length-1;k>=0;k--)if([...vertices].some(v=>components[k].has(v))){components[k].forEach(v=>vertices.add(v));components.splice(k,1);}components.push(vertices);
  }
  const protectedSet=new Set(protectedVertices);let samples=0,moved=0;
  for(const card of components){const triangles=[];for(let i=0;i<indices.length;i+=3)if(card.has(indices[i]))triangles.push(indices.slice(i,i+3));
    const points=[...card].map(i=>uv[i]),guard=[];
    const inCard=(p,coords)=>triangles.some(t=>inside(p,...t.map(i=>coords[i])));
    for(let y=Math.max(0,Math.floor(Math.min(...points.map(p=>p[1]))));y<=Math.min(image.height-1,Math.ceil(Math.max(...points.map(p=>p[1]))));y++)
      for(let x=Math.max(0,Math.floor(Math.min(...points.map(p=>p[0]))));x<=Math.min(image.width-1,Math.ceil(Math.max(...points.map(p=>p[0]))));x++){
        if(image.data[(y*image.width+x)*4+3]<threshold)continue;
        const p=[x+.5,y+.5];if(!inCard(p,uv))continue;samples++;
        const border=[[1,0],[-1,0],[0,1],[0,-1]].some(([dx,dy])=>{
          const nx=x+dx,ny=y+dy;return nx<0||ny<0||nx>=image.width||ny>=image.height||image.data[(ny*image.width+nx)*4+3]<threshold||!inCard([nx+.5,ny+.5],uv);
        });
        if(border){guard.push(p);for(const [dx,dy] of directions){const q=[p[0]+dx*padding,p[1]+dy*padding];if(inCard(q,uv))guard.push(q);}}
      }
    if(!guard.length)continue;
    const center=[0,1].map(c=>points.reduce((s,p)=>s+p[c],0)/points.length),current=uv.map(p=>[...p]);
    for(const id of card){if(protectedSet.has(id))continue;const p=current[id],incident=triangles.filter(tri=>tri.includes(id));
      const targets=[center,...[...new Set(incident.flat())].filter(i=>i!==id).map(i=>uv[i])];
      const originalArea=incident.reduce((s,tri)=>s+Math.abs(cross(...tri.map(i=>current[i]))),0);
      let candidate,sourceTri,bestArea=originalArea;
      for(const target of targets){const distance=Math.hypot(target[0]-p[0],target[1]-p[1]);if(distance<1)continue;
        for(const pixels of [1,2,4,8,12,16]){const t=Math.min(.2,pixels/distance),q=p.map((v,c)=>v+(target[c]-v)*t);current[id]=q;
          const nextArea=incident.reduce((s,tri)=>s+Math.abs(cross(...tri.map(i=>current[i]))),0);
          if(nextArea>=bestArea-1e-6)continue;
          const tri=triangles.find(tri=>inside(q,...tri.map(i=>uv[i])));
          const valid=tri&&incident.every(tri=>cross(...tri.map(i=>uv[i]))*cross(...tri.map(i=>current[i]))>1e-6)&&guard.every(q=>inCard(q,current));
          if(valid){candidate=q;sourceTri=tri;bestArea=nextArea;}
        }
      }
      current[id]=candidate??p;if(!candidate)continue;
      const [a,b,c]=sourceTri.map(i=>uv[i]),det=cross(a,b,c),weights=[cross(candidate,b,c)/det,cross(a,candidate,c)/det,cross(a,b,candidate)/det];
      if(!Number.isFinite(weights[0])){current[id]=old;continue;}
      for(const [key,rows] of Object.entries(attributes)){
        const row=rows[id].map((_,c)=>weights.reduce((s,w,k)=>s+w*rows[sourceTri[k]][c],0));
        if(key==='NORMAL'||key==='TANGENT'){const len=Math.hypot(...row.slice(0,3));if(len)for(let c=0;c<3;c++)row[c]/=len;}
        out[key][id]=row;
      }moved++;
    }
  }
  const before=area(attributes.POSITION,indices),after=area(out.POSITION,indices);
  return {attributes:out,indices:[...indices],report:{method:'vertex-tightening',paddingTexels:padding,alphaThreshold:threshold,
    visibleTexels:samples,movedVertices:moved,originalTriangles:indices.length/3,trimmedTriangles:indices.length/3,areaReduction:Number((1-after/before).toFixed(4))}};
}
