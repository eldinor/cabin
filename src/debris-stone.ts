import {createSphereData} from '@babylonjs/lite';

/** Low-cost chipped stone silhouette; smooth normals are rebuilt after deformation. */
export function debrisStoneData(variant:number){
  const data=createSphereData({diameter:1,segments:3}),p=data.positions,original=data.normals,phase=variant*1.73;
  for(let i=0;i<p.length;i+=3){
    const x=p[i],y=p[i+1],z=p[i+2];
    const radial=1+.22*Math.sin(x*8+z*5+phase)+.12*Math.cos(z*11-y*6-phase);
    p[i]=x*radial+y*.16;p[i+2]=z*radial-x*.11;
    p[i+1]=Math.max(-.37,Math.min(.31+variant*.025,y*(.88+.14*Math.sin(x*9+phase))+x*.12-z*.08));
  }
  // Weld normal contributions across the sphere's duplicate seam/pole vertices.
  const sums=new Map<string,number[]>(),keys=Array.from({length:p.length/3},(_,i)=>[p[i*3],p[i*3+1],p[i*3+2]].map(v=>Math.round(v*1e5)).join(':'));
  for(let i=0;i<data.indices.length;i+=3){
    const a=data.indices[i]*3,b=data.indices[i+1]*3,c=data.indices[i+2]*3;
    const u=[p[b]-p[a],p[b+1]-p[a+1],p[b+2]-p[a+2]],v=[p[c]-p[a],p[c+1]-p[a+1],p[c+2]-p[a+2]];
    const n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
    const sign=n[0]*original[a]+n[1]*original[a+1]+n[2]*original[a+2]<0?-1:1;
    for(const vertex of [a/3,b/3,c/3]){const key=keys[vertex],sum=sums.get(key)??[0,0,0];for(let axis=0;axis<3;axis++)sum[axis]+=n[axis]*sign;sums.set(key,sum);}
  }
  for(let i=0;i<keys.length;i++){const n=sums.get(keys[i])!,length=Math.hypot(...n);if(length>1e-8)data.normals.set(n.map(v=>v/length),i*3);}
  return data;
}
