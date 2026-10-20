import {sampleHeight,type TerrainData} from './terrain';
import {createInstallationBiomes} from './installation-biomes';
import {INSTALLATION_GROUND} from './installation-terrain';
import {FENCE_YARD} from './fence';
import type {GrassExclusion} from './grass-placement';

export interface MapleDescriptor{variant:number;name:string;height:number;crownRadius:number;trunkRadius:number;lod0:number;lod2:number;lod3:number}
export interface MaplePlacement{x:number;y:number;z:number;yaw:number;scale:number;variant:number;radius:number}
export function createMaplePlacement(terrain:TerrainData,exclusions:GrassExclusion[],firs:readonly {x:number;z:number;scale:number}[],descriptors:MapleDescriptor[]){
  const map=createInstallationBiomes(),area=INSTALLATION_GROUND,trees:MaplePlacement[]=[];let seed=5101826;
  const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  for(let z=area.minZ+5;z<area.maxZ-5;z+=4)for(let x=area.minX+5;x<area.maxX-5;x+=4){
    const px=x+(random()-.5)*3,pz=z+(random()-.5)*3,roll=random(),type=random(),yaw=random()*Math.PI*2,scale=.85+random()*.25;
    const variant=type<.12?0:type<.44?1:type<.76?2:3,d=descriptors[variant],radius=d.crownRadius*scale;
    if(px>FENCE_YARD.minX-3&&px<FENCE_YARD.maxX+3&&pz>FENCE_YARD.minZ-3&&pz<FENCE_YARD.maxZ+3)continue;
    const pad=Math.max(2,radius*.5);
    if(exclusions.some(b=>px>b.minX-pad&&px<b.maxX+pad&&pz>b.minZ-pad&&pz<b.maxZ+pad))continue;
    const col=Math.round((px-area.minX)/(area.maxX-area.minX)*(map.size-1)),row=Math.round((area.maxZ-pz)/(area.maxZ-area.minZ)*(map.size-1)),index=(row*map.size+col)*4;
    if(map.mask[index+1]<140||map.mask[index+2]>64||roll>.5)continue;
    if(firs.some(t=>Math.hypot(t.x-px,t.z-pz)<3.5*t.scale+radius*.65))continue;
    if(trees.some(t=>Math.hypot(t.x-px,t.z-pz)<Math.max(5,(t.radius+radius)*.75)))continue;
    const slope=Math.hypot(sampleHeight(terrain,px+.5,pz)-sampleHeight(terrain,px-.5,pz),sampleHeight(terrain,px,pz+.5)-sampleHeight(terrain,px,pz-.5));
    if(slope>.7)continue;
    trees.push({x:px,y:sampleHeight(terrain,px,pz)-.06,z:pz,yaw,scale,variant,radius});
  }return trees;
}
