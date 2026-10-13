import {createInstallationBiomes} from './installation-biomes';
import {INSTALLATION_GROUND} from './installation-terrain';
import {distanceOutsideYard} from './installation-rock-regions';

export const ROCK_PLACEMENT_REVISION='separated-rock-regions-v2';
export function installationRockPlacements(){
  const map=createInstallationBiomes(),area=INSTALLATION_GROUND,candidates:Array<{x:number;z:number;weight:number}>=[];
  const weight=(col:number,row:number)=>map.mask[(row*map.size+col)*4+2]/255;
  for(let row=3;row<map.size-3;row++)for(let col=3;col<map.size-3;col++){
    const x=area.minX+col/(map.size-1)*(area.maxX-area.minX),z=area.maxZ-row/(map.size-1)*(area.maxZ-area.minZ);
    if(distanceOutsideYard(x,z)<2.5)continue;
    if(x>-12&&x<-4&&z>-20&&z<-5)continue; // Cabin and rear clearance.
    if(x>-7&&x<-4.7&&z>-10&&z<2)continue; // Entrance approach.
    if(x>-16.5&&x<-11&&z>-6&&z<0)continue; // Small shed.
    const center=weight(col,row),footprint=Math.min(...[[-2,-2],[2,2],[-2,2],[2,-2]].map(([dx,dz])=>weight(col+dx,row+dz)));
    if(center>=.85&&footprint>=.5)candidates.push({x,z,weight:center+footprint});
  }
  const selected:Array<{x:number;z:number}>=[];
  return [[-26,-12],[-13,-36],[-34,12],[-2,22]].map(([x,z],i)=>{
    let best:typeof candidates[number]|undefined,cost=Infinity;
    for(const p of candidates){if(selected.some(q=>Math.hypot(q.x-p.x,q.z-p.z)<1.5))continue;
      const score=Math.hypot(p.x-x,p.z-z)-p.weight*.3;if(score<cost){cost=score;best=p;}}
    if(!best)throw new Error('No suitable rocky patch found for pine rock placement');
    selected.push(best);return {index:i*4,x:best.x,z:best.z};
  });
}
