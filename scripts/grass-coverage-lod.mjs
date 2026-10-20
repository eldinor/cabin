/** Remove complete disconnected grass cards, choosing the subset whose
 * geometric silhouettes best cover the original tuft from four directions.
 * These are geometry estimates, not alpha-aware overdraw/GPU measurements. */
export function coverageLod(positions,indices){
  const components=[];
  for(let i=0;i<indices.length;i+=3){let vertices=new Set(indices.slice(i,i+3));
    for(let k=components.length-1;k>=0;k--)if([...vertices].some(v=>components[k].has(v))){
      components[k].forEach(v=>vertices.add(v));components.splice(k,1);
    }components.push(vertices);
  }
  const cards=components.map(vertices=>{const triangles=[];for(let i=0;i<indices.length;i+=3)if(vertices.has(indices[i]))triangles.push(indices.slice(i,i+3));return triangles;});
  if(cards.length<3)throw new Error('Expected separate grass cards for coverage LOD');
  const views=[[1,0],[0,1],[Math.SQRT1_2,Math.SQRT1_2],[Math.SQRT1_2,-Math.SQRT1_2]],resolution=32;
  const masks=views.map(([dx,dz])=>{
    const projected=positions.map(([x,y,z])=>[x*dx+z*dz,y]),minX=Math.min(...projected.map(p=>p[0])),minY=Math.min(...projected.map(p=>p[1]));
    const sx=(resolution-1)/(Math.max(...projected.map(p=>p[0]))-minX||1),sy=(resolution-1)/(Math.max(...projected.map(p=>p[1]))-minY||1);
    const p=projected.map(([x,y])=>[(x-minX)*sx,(y-minY)*sy]);
    return cards.map(triangles=>{const mask=new Uint8Array(resolution*resolution);
      for(const tri of triangles){const [a,b,c]=tri.map(i=>p[i]),cross=(u,v,w)=>(v[0]-u[0])*(w[1]-u[1])-(v[1]-u[1])*(w[0]-u[0]);
        for(let y=Math.max(0,Math.floor(Math.min(a[1],b[1],c[1])));y<=Math.min(resolution-1,Math.ceil(Math.max(a[1],b[1],c[1])));y++)
          for(let x=Math.max(0,Math.floor(Math.min(a[0],b[0],c[0])));x<=Math.min(resolution-1,Math.ceil(Math.max(a[0],b[0],c[0])));x++){
            const q=[x+.5,y+.5],u=cross(a,b,q),v=cross(b,c,q),w=cross(c,a,q);
            if(Math.abs(cross(a,b,c))>1e-6&&((u>=0&&v>=0&&w>=0)||(u<=0&&v<=0&&w<=0)))mask[y*resolution+x]=1;
          }
      }return mask;
    });
  });
  const keep=Math.ceil(cards.length*.5),full=masks.map(view=>view[0].map((_,i)=>Number(view.some(m=>m[i]))));
  const minY=Math.min(...positions.map(p=>p[1])),maxY=Math.max(...positions.map(p=>p[1]));
  const cardHeights=cards.map(tris=>{const y=tris.flat().map(i=>positions[i][1]);return [Math.min(...y),Math.max(...y)];});
  let best=[],bestScore=-Infinity,bestCoverage=[];
  function choose(start,selected){if(selected.length===keep){
      if(!selected.some(i=>Math.abs(cardHeights[i][0]-minY)<1e-6)||!selected.some(i=>Math.abs(cardHeights[i][1]-maxY)<1e-6))return;
      const coverage=masks.map((view,v)=>{let covered=0,total=0;for(let i=0;i<full[v].length;i++)if(full[v][i]){total++;if(selected.some(k=>view[k][i]))covered++;}return covered/Math.max(1,total);});
      // Favour the weakest view too, rather than optimizing only one angle.
      const score=coverage.reduce((a,b)=>a+b,0)+Math.min(...coverage)*2;
      if(score>bestScore){bestScore=score;best=[...selected];bestCoverage=coverage;}return;
    }
    for(let i=start;i<=cards.length-(keep-selected.length);i++)choose(i+1,[...selected,i]);
  }choose(0,[]);
  return {indices:best.flatMap(i=>cards[i].flat()),cards:cards.length,retainedCards:keep,
    silhouetteCoverage:bestCoverage.map(v=>Number(v.toFixed(3)))};
}
