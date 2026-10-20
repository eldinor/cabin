import {createInstallationBiomes} from './installation-biomes';
import {INSTALLATION_GROUND} from './installation-terrain';
import {installationLakeDistance} from './installation-lake';
import {FENCE_YARD} from './fence';
import {sampleHeight,type TerrainData} from './terrain';
import type {GrassExclusion} from './grass-placement';

export function createTrunkPlacement(terrain:TerrainData,exclusions:readonly GrassExclusion[],firs:readonly {x:number;z:number}[]=[]){
  const biome=createInstallationBiomes(),area=INSTALLATION_GROUND,placements:Array<{x:number;y:number;z:number;yaw:number;scale:number;variant:number}>=[];
  let seed=49137;const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  for(let attempt=0;attempt<2500&&placements.length<12;attempt++){
    let x=-34+random()*40,z=-36+random()*40;
    if(placements.length%3===1){const previous=placements.at(-1)!,angle=random()*Math.PI*2,distance=2.8+random();x=previous.x+Math.cos(angle)*distance;z=previous.z+Math.sin(angle)*distance;}
    if(x<-38||x>7||z<-39||z>7)continue;
    const margin=.9;
    if(x>FENCE_YARD.minX-1.5&&x<FENCE_YARD.maxX+1.5&&z>FENCE_YARD.minZ-1.5&&z<FENCE_YARD.maxZ+1.5)continue;
    if(exclusions.some(b=>x>b.minX-margin&&x<b.maxX+margin&&z>b.minZ-margin&&z<b.maxZ+margin))continue;
    if(installationLakeDistance(x,z)>-6||firs.some(t=>Math.hypot(x-t.x,z-t.z)<1.7)||placements.some(t=>Math.hypot(x-t.x,z-t.z)<2.7))continue;
    const col=Math.round((x-area.minX)/(area.maxX-area.minX)*(biome.size-1)),row=Math.round((area.maxZ-z)/(area.maxZ-area.minZ)*(biome.size-1)),i=(row*biome.size+col)*4;
    if(biome.mask[i+1]<100||biome.mask[i+2]>65)continue;
    const slope=Math.hypot(sampleHeight(terrain,x+.4,z)-sampleHeight(terrain,x-.4,z),sampleHeight(terrain,x,z+.4)-sampleHeight(terrain,x,z-.4))/.8;
    if(slope>.25)continue;
    placements.push({x,y:sampleHeight(terrain,x,z)-.07,z,yaw:random()*Math.PI*2,scale:.42+random()*.23,variant:placements.length%2});
  }
  return placements;
}
