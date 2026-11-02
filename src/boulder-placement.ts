import {INSTALLATION_ROCK_REGIONS,installationRockCoverage,distanceOutsideYard} from './installation-rock-regions';
import {installationLakeDistance,INSTALLATION_WATER_LEVEL} from './installation-lake';
import {sampleHeight,type TerrainData} from './terrain';

export function boulderPlacement(terrain:TerrainData,index:number,width:number,depth:number,occupied:readonly {x:number;z:number}[]){
  const [a,b,c]=INSTALLATION_ROCK_REGIONS[index].path;
  let best:{x:number;z:number;y:number;yaw:number;coverage:number}|undefined,score=-Infinity;
  for(let i=3;i<=29;i++){
    const t=i/32,s=1-t,x=s*s*a[0]+2*s*t*b[0]+t*t*c[0],z=s*s*a[1]+2*s*t*b[1]+t*t*c[1];
    if(occupied.some(p=>Math.hypot(x-p.x,z-p.z)<4.5))continue;
    const dx=2*s*(b[0]-a[0])+2*t*(c[0]-b[0]),dz=2*s*(b[1]-a[1])+2*t*(c[1]-b[1]),yaw=Math.atan2(-dz,dx);
    const points=[[-.45,-.45],[-.45,.45],[.45,-.45],[.45,.45],[0,0]].map(([u,v])=>({
      x:x+Math.cos(yaw)*u*width+Math.sin(yaw)*v*depth,z:z-Math.sin(yaw)*u*width+Math.cos(yaw)*v*depth}));
    if(points.some(p=>distanceOutsideYard(p.x,p.z)<2||installationLakeDistance(p.x,p.z)>-2||sampleHeight(terrain,p.x,p.z)<INSTALLATION_WATER_LEVEL+.5))continue;
    const coverage=Math.min(...points.map(p=>installationRockCoverage(p.x,p.z)));
    if(coverage<.4)continue;
    const heights=points.map(p=>sampleHeight(terrain,p.x,p.z)),relief=Math.max(...heights)-Math.min(...heights);
    const value=coverage-relief*.15-Math.abs(t-.5)*.02;
    if(value>score){score=value;best={x,z,y:Math.min(...heights)-.18,yaw,coverage};}
  }
  if(!best)throw Error(`No dry rocky footprint for generated boulder ${index+1}`);
  return best;
}
