import {FENCE_YARD} from './fence';
import {smoothstep} from './terrain';

type Point=readonly [number,number];
// Each quadratic curve describes one continuous outcrop, in world metres.
export const INSTALLATION_ROCK_REGIONS:ReadonlyArray<{path:readonly [Point,Point,Point];radius:number}>=[
  {path:[[-26,-4],[-28,-12],[-23,-20]],radius:2.4},
  {path:[[-21,-32],[-13,-40],[-4,-34]],radius:2.8},
  {path:[[-42,8],[-34,16],[-26,10]],radius:3.5},
  {path:[[-48,-25],[-50,-32],[-40,-38]],radius:3.4},
  {path:[[-9,10],[-5,17],[-10,25]],radius:2.3},
  {path:[[-34,-50],[-26,-54],[-18,-49]],radius:3.1},
];

const curves=INSTALLATION_ROCK_REGIONS.map(({path:[a,b,c],radius})=>({radius,points:Array.from({length:33},(_,i)=>{
  const t=i/32,s=1-t;return [s*s*a[0]+2*s*t*b[0]+t*t*c[0],s*s*a[1]+2*s*t*b[1]+t*t*c[1]] as Point;
})}));

export function distanceOutsideYard(x:number,z:number){
  return Math.hypot(Math.max(FENCE_YARD.minX-x,0,x-FENCE_YARD.maxX),Math.max(FENCE_YARD.minZ-z,0,z-FENCE_YARD.maxZ));
}

export function installationRockCoverage(x:number,z:number){
  const clearance=smoothstep(1,2.5,distanceOutsideYard(x,z));
  if(clearance===0)return 0;
  let coverage=0;
  for(const {radius,points} of curves){
    let distance=Infinity;
    for(let i=1;i<points.length;i++){
      const a=points[i-1],b=points[i],dx=b[0]-a[0],dz=b[1]-a[1];
      const t=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz)));
      distance=Math.min(distance,Math.hypot(x-a[0]-t*dx,z-a[1]-t*dz));
    }
    const edge=.22*Math.sin(x*.8+z*.31)+.12*Math.cos(z*.9-x*.24);
    coverage=Math.max(coverage,1-smoothstep(radius-.4,radius+1.1,distance+edge));
  }
  return coverage*clearance;
}
