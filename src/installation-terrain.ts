import { FENCE_YARD } from './fence';
import { buildTerrain,smoothstep } from './terrain';
import {INSTALLATION_WATER_LEVEL,installationLakeDistance} from './installation-lake';

export const INSTALLATION_BORDER=50;
export const INSTALLATION_GROUND={minX:FENCE_YARD.minX-INSTALLATION_BORDER,maxX:FENCE_YARD.maxX+INSTALLATION_BORDER,
  minZ:FENCE_YARD.minZ-INSTALLATION_BORDER,maxZ:FENCE_YARD.maxZ+INSTALLATION_BORDER};

function hill(x:number,z:number,cx:number,cz:number,rx:number,rz:number,height:number){
  return height*Math.exp(-(((x-cx)/rx)**2+((z-cz)/rz)**2));
}

export function createInstallationTerrain(){
  const size=231,heights=new Float32Array(size*size),area=INSTALLATION_GROUND;
  let highest=0;
  // Local hills separated by low woodland, rather than one elevated plateau
  // surrounding the yard. The far western edge drops back down again.
  for(let row=0;row<size;row++)for(let col=0;col<size;col++){
    const x=area.minX+col/(size-1)*(area.maxX-area.minX),z=area.maxZ-row/(size-1)*(area.maxZ-area.minZ);
    const land=.25+.18*Math.sin(x/9)*Math.cos(z/11)
      +hill(x,z,-34,12,15,18,4.9)
      +hill(x,z,-24,-43,17,12,3.2)
      +hill(x,z,-48,-24,10,14,1.35)
      +hill(x,z,-8,36,13,12,2.1);
    const distance=Math.hypot(Math.max(FENCE_YARD.minX-x,0,x-FENCE_YARD.maxX),Math.max(FENCE_YARD.minZ-z,0,z-FENCE_YARD.maxZ));
    const height=land*smoothstep(1,8,distance);
    heights[row*size+col]=height;highest=Math.max(highest,height);
  }
  // Keep the requested eight-metre span, including the two-metre lake depth.
  const scale=(INSTALLATION_WATER_LEVEL+6)/highest;
  for(let row=0;row<size;row++)for(let col=0;col<size;col++){
    const x=area.minX+col/(size-1)*(area.maxX-area.minX),z=area.maxZ-row/(size-1)*(area.maxZ-area.minZ);
    const distance=Math.hypot(Math.max(FENCE_YARD.minX-x,0,x-FENCE_YARD.maxX),Math.max(FENCE_YARD.minZ-z,0,z-FENCE_YARD.maxZ));
    // A one-metre zero-height apron keeps triangles crossing the outline flat.
    const hills=heights[row*size+col]*scale;
    const shore=installationLakeDistance(x,z),lakeBlend=smoothstep(-7,-3,shore);
    const bank=shore<0?INSTALLATION_WATER_LEVEL-shore*.16:INSTALLATION_WATER_LEVEL-2*smoothstep(0,18,shore);
    heights[row*size+col]=distance<=1?hills:hills*(1-lakeBlend)+bank*lakeBlend;
  }
  return buildTerrain(heights,size,area);
}
