import { FENCE_YARD } from './fence';
import { INSTALLATION_GROUND } from './installation-terrain';
import { smoothstep } from './terrain';
import {installationRockCoverage,INSTALLATION_ROCK_REGIONS} from './installation-rock-regions';
import {installationDryVegetation,installationPebbleCoverage,installationLakeDistance} from './installation-lake';

const cache=new Map<number,ReturnType<typeof buildInstallationBiomes>>();
export function createInstallationBiomes(size=512){let map=cache.get(size);if(!map){map=buildInstallationBiomes(size);cache.set(size,map);}return map;}

function buildInstallationBiomes(size:number){
  const scores=new Float32Array(size*size),yard:number[]=[];
  const area=INSTALLATION_GROUND;
  for(let row=0;row<size;row++)for(let col=0;col<size;col++){
    const x=area.minX+col/(size-1)*(area.maxX-area.minX),z=area.maxZ-row/(size-1)*(area.maxZ-area.minZ);
    const score=.5+.20*Math.sin(x*.44+Math.sin(z*.27))+.14*Math.cos(z*.55-x*.18)+.09*Math.sin((x+z)*1.13);
    scores[row*size+col]=score;
    if(x>=FENCE_YARD.minX&&x<=FENCE_YARD.maxX&&z>=FENCE_YARD.minZ&&z<=FENCE_YARD.maxZ)yard.push(score);
  }
  yard.sort((a,b)=>a-b);const grassLimit=yard[Math.floor(yard.length*.5)];
  const mask=new Uint8Array(size*size*4),colors=new Uint8Array(mask.length),preview=new Uint8Array(mask.length),shore=new Uint8Array(mask.length);
  let grassPixels=0,forestPixels=0,rockPixels=0;
  for(let row=0;row<size;row++)for(let col=0;col<size;col++){
    const x=area.minX+col/(size-1)*(area.maxX-area.minX),z=area.maxZ-row/(size-1)*(area.maxZ-area.minZ);
    const cell=row*size+col,score=scores[cell],rock=installationRockCoverage(x,z);
    const conditionalGrass=1-smoothstep(grassLimit-.025,grassLimit+.025,score),grass=conditionalGrass*(1-rock),forest=(1-conditionalGrass)*(1-rock),index=cell*4;
    // Start with a fully textured forest floor; sequential grass and rock layers
    // then produce the intended normalized blend, without an untextured gap.
    mask.set([255,Math.round(forest*255),Math.round(rock*255),Math.round(grass/Math.max(1-rock,.001)*255)],index);
    const rgb=[grass*.43+forest*.35+rock*.51,grass*.56+forest*.31+rock*.50,grass*.25+forest*.21+rock*.46].map(v=>Math.round(v*255));
    colors.set([...rgb,255],index);preview.set([...rgb,255],index);shore.set([0,0,0,255],index);

    const dry=installationDryVegetation(x,z),pebbles=installationPebbleCoverage(x,z),water=installationLakeDistance(x,z)>=0;
    mask[index+1]=Math.round(mask[index+1]*dry);mask[index+2]=Math.round(mask[index+2]*dry);mask[index+3]=Math.round(mask[index+3]*dry);
    shore.set([Math.round(pebbles*255),0,0,255],index);
    const shoreRGB=water?[44,78,83]:[130,131,117];
    for(let c=0;c<3;c++)preview[index+c]=Math.round(preview[index+c]*(1-pebbles)+shoreRGB[c]*pebbles);
    if(x>=FENCE_YARD.minX&&x<=FENCE_YARD.maxX&&z>=FENCE_YARD.minZ&&z<=FENCE_YARD.maxZ){if(rock>=.5)rockPixels++;else if(score<grassLimit)grassPixels++;else forestPixels++;}
  }
  return {size,mask,colors,preview,shore,rockRegions:INSTALLATION_ROCK_REGIONS,coverage:{grass:grassPixels/yard.length,forest:forestPixels/yard.length,rock:rockPixels/yard.length}};
}
