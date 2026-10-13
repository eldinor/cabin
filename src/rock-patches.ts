/** Move disconnected rocky patches towards their closest unused neighbour.
 * The nearest dense edges overlap, rather than adding a thin connecting path. */
export function joinRockPatches(source:Float32Array,size:number){
  const seen=new Uint8Array(source.length),components:Array<{pixels:number[];edge:number[];x:number;y:number}>=[];
  for(let start=0;start<source.length;start++){
    if(seen[start]||source[start]<.02)continue;
    const pixels=[start];seen[start]=1;
    for(let cursor=0;cursor<pixels.length;cursor++){const p=pixels[cursor],x=p%size,y=Math.floor(p/size);
      for(const next of [x>0?p-1:-1,x<size-1?p+1:-1,y>0?p-size:-1,y<size-1?p+size:-1])
        if(next>=0&&!seen[next]&&source[next]>=.02){seen[next]=1;pixels.push(next);}}
    const core=pixels.filter(p=>source[p]>=.7),edge=core.filter(p=>[p-1,p+1,p-size,p+size].some(n=>n<0||n>=source.length||source[n]<.7));
    components.push({pixels,edge:edge.length?edge:[pixels.reduce((a,b)=>source[a]>source[b]?a:b)],x:pixels.reduce((sum,p)=>sum+p%size,0)/pixels.length,y:pixels.reduce((sum,p)=>sum+Math.floor(p/size),0)/pixels.length});
  }
  const output=new Float32Array(source.length),used=new Set<number>(),joins:number[]=[];
  function stamp(component:typeof components[number],dx:number,dy:number){for(const p of component.pixels){const x=p%size+dx,y=Math.floor(p/size)+dy;
    if(x>=0&&x<size&&y>=0&&y<size){const target=y*size+x;output[target]=Math.max(output[target],source[p]);}}}
  const order=components.map((_,i)=>i).sort((a,b)=>components[b].pixels.length-components[a].pixels.length);
  for(const i of order){if(used.has(i))continue;used.add(i);const a=components[i];let nearest=-1,distance=Infinity;
    components.forEach((b,j)=>{if(used.has(j))return;const d=Math.hypot(a.x-b.x,a.y-b.y);if(d<distance){distance=d;nearest=j;}});
    if(nearest<0||a.pixels.length<8){stamp(a,0,0);continue;}
    used.add(nearest);const b=components[nearest];let from=a.edge[0],to=b.edge[0],best=Infinity;
    for(const p of a.edge)for(const q of b.edge){const d=(p%size-q%size)**2+(Math.floor(p/size)-Math.floor(q/size))**2;if(d<best){best=d;from=p;to=q;}}
    const dx=to%size-from%size,dy=Math.floor(to/size)-Math.floor(from/size),ax=Math.ceil(dx/2),ay=Math.ceil(dy/2),bx=-Math.floor(dx/2),by=-Math.floor(dy/2);
    stamp(a,ax,ay);stamp(b,bx,by);
    const join=(Math.floor(from/size)+ay)*size+from%size+ax;
    // Keep the dense contact after yard-coverage normalization and filtering.
    for(let y=-1;y<=1;y++)for(let x=-1;x<=1;x++){const col=join%size+x,row=Math.floor(join/size)+y;
      if(col>=0&&col<size&&row>=0&&row<size){const q=row*size+col;output[q]=Math.max(output[q],1-Math.hypot(x,y)*.12);}}
    joins.push(join);
  }return {rock:output,joins};
}
