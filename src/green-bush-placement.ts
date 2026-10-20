import {sampleHeight,type TerrainData} from './terrain';
import {createInstallationBiomes} from './installation-biomes';
import {INSTALLATION_GROUND} from './installation-terrain';
import {FENCE_YARD} from './fence';
import {BUSH_DEFAULTS,type BushSettings} from './bush-placement';
import type {GrassExclusion} from './grass-placement';

export const GREEN_BUSH_DEFAULTS:BushSettings={...BUSH_DEFAULTS,density:3,scale:1,spacing:1.6,lodDistance:6,lodBand:2,drawDistance:42,thinningStart:12,thinningEnd:34,farDensity:.6,seed:61129};
export const GREEN_BUSH_STORAGE='installation-green-bush-settings';
export interface GreenBushDescriptor{variant:number;name:string;height:number;radius:number;hasBark:boolean;lod0:number;lod2:number;lod3:number}
export interface GreenBushPlacement{x:number;y:number;z:number;yaw:number;scale:number;variant:number;priority:number}
export interface PlantRoot{x:number;z:number;scale:number}
export function createGreenBushPlacement(terrain:TerrainData,exclusions:GrassExclusion[],lilacs:readonly PlantRoot[],roots:readonly PlantRoot[],descriptors:GreenBushDescriptor[],settings:BushSettings=GREEN_BUSH_DEFAULTS){
  const map=createInstallationBiomes(),area=INSTALLATION_GROUND,plants:GreenBushPlacement[]=[];let seed=settings.seed;
  const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  if(!settings.enabled)return plants;
  for(let z=area.minZ+3;z<area.maxZ-3;z+=2.5)for(let x=area.minX+3;x<area.maxX-3;x+=2.5){
    const px=x+(random()-.5)*2,pz=z+(random()-.5)*2,roll=random(),variant=Math.floor(random()*4),yaw=random()*Math.PI*2,scale=(.85+random()*.3)*settings.scale,priority=random(),radius=descriptors[variant].radius*scale;
    if([FENCE_YARD,...exclusions].some(b=>px>b.minX-radius-.35&&px<b.maxX+radius+.35&&pz>b.minZ-radius-.35&&pz<b.maxZ+radius+.35))continue;
    if(lilacs.some(p=>Math.hypot(p.x-px,p.z-pz)<1.2*p.scale+radius+.4)||roots.some(p=>Math.hypot(p.x-px,p.z-pz)<.4*p.scale+radius*.4))continue;
    const col=Math.round((px-area.minX)/(area.maxX-area.minX)*(map.size-1)),row=Math.round((area.maxZ-pz)/(area.maxZ-area.minZ)*(map.size-1)),i=(row*map.size+col)*4,forest=map.mask[i+1]/255,rock=map.mask[i+2]/255;
    const patch=.6+.4*Math.sin(px*.13+Math.sin(pz*.18));
    if(forest<.3||rock>.2||roll>settings.density*.055*forest*patch)continue;
    if(plants.some(p=>Math.hypot(p.x-px,p.z-pz)<settings.spacing*settings.scale))continue;
    const slope=Math.hypot(sampleHeight(terrain,px+.5,pz)-sampleHeight(terrain,px-.5,pz),sampleHeight(terrain,px,pz+.5)-sampleHeight(terrain,px,pz-.5));if(slope>.8)continue;
    plants.push({x:px,y:sampleHeight(terrain,px,pz)-.035,z:pz,yaw,scale,variant,priority});
  }return plants;
}
