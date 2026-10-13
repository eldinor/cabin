import {sampleHeight,type TerrainData} from './terrain';

export function isGroundedPine(source:string){return /(?:^|\/)pine_wood_stone_[13](?:-opt)?\.glb$/i.test(source);}

// A footprint-sized normal keeps the litter skirt on the overall slope rather
// than tilting it towards tiny changes between individual terrain triangles.
export function pineGroundPose(data:TerrainData,x:number,z:number,yaw:number,width:number,depth:number){
  const radius=Math.max(.25,Math.min(width,depth)*.4);
  const nx=sampleHeight(data,x-radius,z)-sampleHeight(data,x+radius,z);
  const nz=sampleHeight(data,x,z-radius)-sampleHeight(data,x,z+radius);
  const length=Math.hypot(nx,2*radius,nz),up=[nx/length,2*radius/length,nz/length];
  const qLength=Math.hypot(up[2],-up[0],1+up[1]);
  const tx=up[2]/qLength,tz=-up[0]/qLength,tw=(1+up[1])/qLength;
  const sy=Math.sin(yaw/2),cy=Math.cos(yaw/2);
  const rotation={x:tx*cy-tz*sy,y:tw*sy,z:tx*sy+tz*cy,w:tw*cy};
  function rotate(v:number[]){const q=[rotation.x,rotation.y,rotation.z],t=[2*(q[1]*v[2]-q[2]*v[1]),2*(q[2]*v[0]-q[0]*v[2]),2*(q[0]*v[1]-q[1]*v[0])];
    return [v[0]+rotation.w*t[0]+q[1]*t[2]-q[2]*t[1],v[1]+rotation.w*t[1]+q[2]*t[0]-q[0]*t[2],v[2]+rotation.w*t[2]+q[0]*t[1]-q[1]*t[0]];}
  const offsets=[[0,0,0],[-width*.4,0,-depth*.4],[width*.4,0,depth*.4],[-width*.4,0,depth*.4],[width*.4,0,-depth*.4]].map(rotate);
  const y=Math.min(...offsets.map(p=>sampleHeight(data,x+p[0],z+p[2])-p[1]))-.035;
  return {rotation,y,up};
}
