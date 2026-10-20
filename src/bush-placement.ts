import {sampleHeight,type TerrainData} from './terrain';
import {createInstallationBiomes} from './installation-biomes';
import {INSTALLATION_GROUND} from './installation-terrain';
import {type GrassExclusion} from './grass-placement';
import {FENCE_YARD} from './fence';

export interface BushSettings{enabled:boolean;density:number;scale:number;spacing:number;lodDistance:number;lodBand:number;drawDistance:number;seed:number;thinningStart:number;thinningEnd:number;farDensity:number}
export const BUSH_DEFAULTS:BushSettings={enabled:true,density:6,scale:1,spacing:2.2,lodDistance:6,lodBand:2,drawDistance:20,seed:19251,thinningStart:6,thinningEnd:18,farDensity:.6};
export const BUSH_STORAGE='installation-lilac-settings';
export const BUSH_DENSITY_REVISION='triple-bush-density-v1';
export const BUSH_RENDER_REVISION='density6-lod6-band2-distance20-v1';
export function validBushes(s:BushSettings){return !!s&&typeof s.enabled==='boolean'&&Number.isFinite(s.density)&&s.density>=0&&s.density<=6
  &&Number.isFinite(s.scale)&&s.scale>=.25&&s.scale<=2&&Number.isFinite(s.spacing)&&s.spacing>=1&&s.spacing<=6
  &&Number.isFinite(s.lodDistance)&&s.lodDistance>=2&&s.lodDistance<=50&&Number.isFinite(s.lodBand)&&s.lodBand>=0&&s.lodBand<=12
  &&Number.isFinite(s.drawDistance)&&s.drawDistance>s.lodDistance&&s.drawDistance<=100&&Number.isInteger(s.seed)&&s.seed>=0&&s.seed<=4294967295
  &&Number.isFinite(s.thinningStart)&&s.thinningStart>=0&&s.thinningStart<=80&&Number.isFinite(s.thinningEnd)&&s.thinningEnd>s.thinningStart&&s.thinningEnd<=100
  &&Number.isFinite(s.farDensity)&&s.farDensity>=.2&&s.farDensity<=1;}
export function createBushPlacement(terrain:TerrainData,exclusions:GrassExclusion[],settings:BushSettings=BUSH_DEFAULTS){
  const anchors=[[-18,-9],[-18,-13],[-18,-18],[-12,-22],[-7,-23],[2,-17],[2,-12],[1,-6]],map=createInstallationBiomes(),area=INSTALLATION_GROUND;
  const bushes:Array<{x:number;y:number;z:number;yaw:number;scale:number;variant:number;chunkX:number;chunkZ:number}>=[];
  let seed=settings.seed;const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  if(!settings.enabled)return bushes;
  for(let i=0;i<Math.round(settings.density*8);i++){
    const anchor=anchors[i%8],group=Math.floor(i/8),ax=anchor[0]+(group?group*2:0),az=anchor[1]+(group?group*1.5:0);
    const variant=[3,4,0,5,3,1,4,2][i%8],scale=(variant<3?.55+random()*.15:.4+random()*.15)*settings.scale,yaw=random()*Math.PI*2;
    const candidates:Array<{x:number;z:number;score:number}>=[];
    for(let dz=-3;dz<=3;dz+=.5)for(let dx=-3;dx<=3;dx+=.5){
      const x=ax+dx,z=az+dz,padding=scale*(variant<3?.8:1.9)+.25;
      if(x<-31||x>15||z<-31||z>-1)continue;
      if([FENCE_YARD,...exclusions].some(b=>x>=b.minX-padding&&x<=b.maxX+padding&&z>=b.minZ-padding&&z<=b.maxZ+padding))continue;
      if(bushes.some(b=>Math.hypot(b.x-x,b.z-z)<settings.spacing*settings.scale))continue;
      const col=Math.round((x-area.minX)/(area.maxX-area.minX)*(map.size-1)),row=Math.round((area.maxZ-z)/(area.maxZ-area.minZ)*(map.size-1)),p=(row*map.size+col)*4;
      const forest=map.mask[p+1]/255,rock=map.mask[p+2]/255,grass=map.mask[p+3]/255*(1-rock);
      if(rock>.2||forest+grass*.4<.25)continue;
      candidates.push({x,z,score:Math.hypot(dx,dz)+(1-forest)*.8});
    }
    const best=candidates.sort((a,b)=>a.score-b.score)[0];if(!best)continue;
    bushes.push({x:best.x,y:sampleHeight(terrain,best.x,best.z)-.03,z:best.z,yaw,scale,variant,
      chunkX:Math.floor((best.x+32)/16)*16-24,chunkZ:Math.floor((best.z+32)/16)*16-24});
  }return bushes;
}
