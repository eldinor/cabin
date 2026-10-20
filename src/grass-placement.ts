import {sampleHeight,type TerrainData} from './terrain';
import {createInstallationBiomes} from './installation-biomes';
import {INSTALLATION_GROUND} from './installation-terrain';
import {GRASS_DEFAULTS,type GrassSettings} from './vegetation-settings';

export const GRASS_CHUNK_SIZE=8,GRASS_LOD_DISTANCE=12,GRASS_DRAW_DISTANCE=35;
export interface GrassExclusion{minX:number;maxX:number;minZ:number;maxZ:number}
export interface LushGrassArea{x:number;z:number;radius:number}
export function createGrassPlacement(terrain:TerrainData,exclusions:GrassExclusion[],settings:GrassSettings=GRASS_DEFAULTS,lushAreas:readonly LushGrassArea[]=[]){
  const biome=createInstallationBiomes(),area=INSTALLATION_GROUND;
  let seed=settings.seed;const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  const spacing=Math.sqrt(1/20),weights=[settings.fresh,settings.aged,settings.dry,settings.tall],total=weights.reduce((a,b)=>a+b,0);
  const chunks:Array<{x:number;z:number;tufts:Array<{x:number;y:number;z:number;yaw:number;scale:number;variant:number;rotation?:[number,number,number,number]}>}>=[];
  for(let cz=-32;cz<0;cz+=8)for(let cx=-24;cx<8;cx+=8){
    const tufts:typeof chunks[number]['tufts']=[];
    for(let dz=spacing/2;dz<8;dz+=spacing)for(let dx=spacing/2;dx<8;dx+=spacing){
      const x=cx+Math.min(7.97,Math.max(.03,dx+(random()-.5)*spacing*settings.jitter)),z=cz+Math.min(7.97,Math.max(.03,dz+(random()-.5)*spacing*settings.jitter));
      const roll=random(),variation=random(),yaw=random()*Math.PI*2,scale=settings.scaleMin+random()*(settings.scaleMax-settings.scaleMin);
      if(!settings.enabled)continue;
      if(exclusions.some(b=>x>b.minX&&x<b.maxX&&z>b.minZ&&z<b.maxZ))continue;
      const col=Math.round((x-area.minX)/(area.maxX-area.minX)*(biome.size-1)),row=Math.round((area.maxZ-z)/(area.maxZ-area.minZ)*(biome.size-1)),i=(row*biome.size+col)*4;
      const rock=biome.mask[i+2]/255,grass=biome.mask[i+3]/255*(1-rock),forest=biome.mask[i+1]/255;
      const lush=lushAreas.reduce((weight,area)=>Math.max(weight,Math.max(0,1-((x-area.x)**2+(z-area.z)**2)/area.radius**2)**2),0)*(1-rock);
      const patch=1-settings.patchiness+settings.patchiness*Math.sin(x*.8+Math.sin(z*.6));
      if(roll<=settings.density/20*Math.max(grass*.9+forest*.9*settings.forestDensity,lush*.95)*Math.max(0,patch,lush*.85)){
        let variant=0,cumulative=weights[0];while(variant<3&&variation*total>=cumulative)cumulative+=weights[++variant];
        tufts.push({x,y:sampleHeight(terrain,x,z)-.025,z,yaw,scale,variant});
      }
      const noise=Math.sin((cx+dx)*127.1+(cz+dz)*311.7+settings.seed)*43758.5453,flowerRoll=noise-Math.floor(noise);
      const neighborForest=Math.max(...[[-4,0],[4,0],[0,-4],[0,4]].map(([dx,dz])=>{
        const c=Math.max(0,Math.min(biome.size-1,col+dx)),r=Math.max(0,Math.min(biome.size-1,row+dz));return biome.mask[(r*biome.size+c)*4+1]/255;}));
      const clearingEdge=grass*neighborForest,flowerPatch=.5+.5*Math.sin(x*.35+Math.cos(z*.42));
      if(flowerRoll<settings.flowerDensity/20*(grass*.65+clearingEdge*1.35)*flowerPatch)
        tufts.push({x,y:sampleHeight(terrain,x,z)-.01,z,yaw,scale:settings.flowerScale*(.85+variation*.3),variant:4+Math.min(4,Math.floor(variation*5))});
      // Independent hash keeps existing grass and flowers stable when tuning clover.
      const cloverNoise=Math.sin((cx+dx)*269.5+(cz+dz)*183.3+settings.seed)*43758.5453,cloverRoll=cloverNoise-Math.floor(cloverNoise);
      const cloverPatch=.25+.75*(.5+.5*Math.sin(x*.65+Math.cos(z*.53)));
      if(cloverRoll<settings.cloverDensity/20*(grass*.9+forest*.25)*(1-rock)*cloverPatch*(1+lush)){
        const cloverScale=settings.cloverScale*(.85+variation*.3),radius=.22*cloverScale;
        const nx=(sampleHeight(terrain,x-radius,z)-sampleHeight(terrain,x+radius,z))/(2*radius);
        const nz=(sampleHeight(terrain,x,z-radius)-sampleHeight(terrain,x,z+radius))/(2*radius),length=Math.hypot(nx,1,nz);
        const qw=Math.sqrt((1+1/length)/2),qx=nz/length/(2*qw),qz=-nx/length/(2*qw),s=Math.sin(yaw/2),c=Math.cos(yaw/2);
        const patchVariant=Math.min(2,Math.floor(variation*3)),flowering=variation*3-patchVariant<.2;
        tufts.push({x,y:sampleHeight(terrain,x,z)+.002,z,yaw,scale:cloverScale,variant:9+patchVariant*2+Number(flowering),rotation:[qx*c-qz*s,qw*s,qx*s+qz*c,qw*c]});
      }
    }
    chunks.push({x:cx+4,z:cz+4,tufts});
  }return chunks;
}
