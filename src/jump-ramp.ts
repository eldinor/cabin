/** Circular transition tangent to the 60-degree slide, ending in a 20-degree lip. */
export const JUMP_RAMP={x:-12,width:3,startZ:-7.5,startY:1.5*Math.tan(Math.PI/3),radius:3.5,
  startAngle:-Math.PI/3,endAngle:20*Math.PI/180};
export function jumpRampPoint(angle:number){
  const r=JUMP_RAMP;
  return {z:r.startZ+r.radius*(Math.sin(angle)-Math.sin(r.startAngle)),
    y:r.startY+r.radius*(Math.cos(r.startAngle)-Math.cos(angle))};
}
export const JUMP_LIP=jumpRampPoint(JUMP_RAMP.endAngle);
export function jumpRampAngle(z:number){
  return Math.asin(Math.max(-1,Math.min(1,(z-JUMP_RAMP.startZ)/JUMP_RAMP.radius+Math.sin(JUMP_RAMP.startAngle))));
}
export function jumpRampGeometry(){
  const r=JUMP_RAMP,segments=48,positions:number[]=[],indices:number[]=[];
  for(let i=0;i<=segments;i++){
    const p=jumpRampPoint(r.startAngle+(r.endAngle-r.startAngle)*i/segments);
    positions.push(r.x-r.width/2,p.y,p.z,r.x+r.width/2,p.y,p.z,
      r.x-r.width/2,p.y-.25,p.z,r.x+r.width/2,p.y-.25,p.z);
  }
  for(let i=0;i<segments;i++){
    const b=i*4,n=b+4;
    indices.push(b,n,b+1,b+1,n,n+1,b+2,b+3,n+2,b+3,n+3,n+2,
      b,b+2,n,b+2,n+2,n,b+1,n+1,b+3,b+3,n+1,n+3);
  }
  const end=segments*4;
  indices.push(0,1,2,1,3,2,end,end+2,end+1,end+1,end+2,end+3);
  const normals=new Float32Array(positions.length);
  for(let i=0;i<indices.length;i+=3){
    const a=indices[i]*3,b=indices[i+1]*3,c=indices[i+2]*3;
    const ux=positions[b]-positions[a],uy=positions[b+1]-positions[a+1],uz=positions[b+2]-positions[a+2];
    const vx=positions[c]-positions[a],vy=positions[c+1]-positions[a+1],vz=positions[c+2]-positions[a+2];
    const nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx;
    for(const k of [a,b,c]){normals[k]+=nx;normals[k+1]+=ny;normals[k+2]+=nz;}
  }
  for(let i=0;i<normals.length;i+=3){const length=Math.hypot(normals[i],normals[i+1],normals[i+2])||1;
    normals[i]/=length;normals[i+1]/=length;normals[i+2]/=length;}
  return {positions:new Float32Array(positions),normals,indices:new Uint32Array(indices)};
}
