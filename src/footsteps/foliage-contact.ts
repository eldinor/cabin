export interface FoliageBounds {min:readonly number[];max:readonly number[]}
export interface FoliagePlacement {x:number;y:number;z:number;yaw:number;scale:number;variant:number}
/** Small spatial index for body contact; no physics shapes or render meshes. */
export function createFoliageContactIndex(plants:readonly FoliagePlacement[],bounds:ReadonlyMap<number,FoliageBounds>){
  const cells=new Map<string,Array<{x:number;z:number;radius:number;bottom:number;top:number}>>(),cellSize=4;
  for(const p of plants){
    const b=bounds.get(p.variant);if(!b)continue;
    const cx=(b.min[0]+b.max[0])*.5*p.scale,cz=(b.min[2]+b.max[2])*.5*p.scale;
    const volume={x:p.x+cx*Math.cos(p.yaw)+cz*Math.sin(p.yaw),z:p.z-cx*Math.sin(p.yaw)+cz*Math.cos(p.yaw),
      radius:Math.hypot(b.max[0]-b.min[0],b.max[2]-b.min[2])*.5*p.scale*.8,
      bottom:p.y+b.min[1]*p.scale,top:p.y+b.max[1]*p.scale};
    // Include capsule radius in cell coverage; the test below uses actual distance.
    const r=volume.radius+.4;
    for(let z=Math.floor((volume.z-r)/cellSize);z<=Math.floor((volume.z+r)/cellSize);z++)
      for(let x=Math.floor((volume.x-r)/cellSize);x<=Math.floor((volume.x+r)/cellSize);x++){
        const key=`${x}:${z}`;if(!cells.has(key))cells.set(key,[]);cells.get(key)!.push(volume);
      }
  }
  return {touches(x:number,z:number,bottom:number,top:number,radius=.25){
    return (cells.get(`${Math.floor(x/cellSize)}:${Math.floor(z/cellSize)}`)??[]).some(v=>
      top>v.bottom&&bottom<v.top&&(x-v.x)**2+(z-v.z)**2<(radius+v.radius)**2);
  }};
}
