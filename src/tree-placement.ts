import {sampleHeight,type TerrainData} from './terrain';
import {createInstallationBiomes} from './installation-biomes';
import {INSTALLATION_GROUND} from './installation-terrain';
import {FENCE_YARD} from './fence';
import {type GrassExclusion} from './grass-placement';

export interface TreeSettings{enabled:boolean;density:number;spacing:number;scaleMin:number;scaleMax:number;large:number;medium:number;small:number;lodDistance:number;lodBand:number;drawDistance:number;seed:number}
export const TREE_DEFAULTS:TreeSettings={enabled:true,density:.05,spacing:3.5,scaleMin:.85,scaleMax:1.15,large:30,medium:50,small:50,lodDistance:8,lodBand:5,drawDistance:50,seed:84219};
export const TREE_STORAGE='installation-fir-settings';
export const TREE_PRESET='density5-small50-lod8-draw50-v1';
export function validTrees(s:TreeSettings){const ranges:Record<Exclude<keyof TreeSettings,'enabled'>,[number,number]>={density:[0,.12],spacing:[2,12],scaleMin:[.5,2],scaleMax:[.5,2],large:[0,100],medium:[0,100],small:[0,100],lodDistance:[5,80],lodBand:[0,20],drawDistance:[10,180],seed:[0,4294967295]};
  return !!s&&typeof s.enabled==='boolean'&&Object.entries(ranges).every(([key,[a,b]])=>{const n=s[key as keyof typeof ranges];return Number.isFinite(n)&&n>=a&&n<=b;})&&s.scaleMax>=s.scaleMin&&s.drawDistance>s.lodDistance&&s.large+s.medium+s.small>0&&Number.isInteger(s.seed);}
export function createTreePlacement(terrain:TerrainData,exclusions:GrassExclusion[],settings:TreeSettings=TREE_DEFAULTS){
  const map=createInstallationBiomes(),area=INSTALLATION_GROUND,trees:Array<{x:number;y:number;z:number;yaw:number;scale:number;variant:number;chunkX:number;chunkZ:number}>=[];
  let seed=settings.seed;const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  const groupCounts=[0,0,0],groupOffsets=[-1,-1,-1];
  for(let z=-47;z<32;z+=2)for(let x=-47;x<32;x+=2){const px=x+(random()-.5)*1.7,pz=z+(random()-.5)*1.7,roll=random(),mix=random(),sub=Math.floor(random()*3),yaw=random()*Math.PI*2,scale=settings.scaleMin+random()*(settings.scaleMax-settings.scaleMin);
    if(!settings.enabled||px>FENCE_YARD.minX-1.5&&px<FENCE_YARD.maxX+1.5&&pz>FENCE_YARD.minZ-1.5&&pz<FENCE_YARD.maxZ+1.5)continue;
    if(exclusions.some(b=>px>b.minX-2&&px<b.maxX+2&&pz>b.minZ-2&&pz<b.maxZ+2))continue;
    const col=Math.round((px-area.minX)/(area.maxX-area.minX)*(map.size-1)),row=Math.round((area.maxZ-pz)/(area.maxZ-area.minZ)*(map.size-1)),forest=map.mask[(row*map.size+col)*4+1]/255;
    if(forest<.35||roll>settings.density*4*forest||trees.some(t=>Math.hypot(t.x-px,t.z-pz)<settings.spacing))continue;
    const total=settings.large+settings.medium+settings.small,group=mix*total<settings.large?0:mix*total<settings.large+settings.medium?1:2;
    // Cycle silhouettes from a seeded starting variant to retain variety even
    // in a small forest. Keep the random draws independent of density edits.
    if(groupOffsets[group]<0)groupOffsets[group]=sub;
    const variant=group*3+(groupCounts[group]++ +groupOffsets[group])%3;
    trees.push({x:px,y:sampleHeight(terrain,px,pz)-.05,z:pz,yaw,scale,variant,chunkX:Math.floor((px+48)/16)*16-40,chunkZ:Math.floor((pz+48)/16)*16-40});
  }return trees;
}
