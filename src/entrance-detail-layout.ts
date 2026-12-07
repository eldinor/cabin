import type {DoorPlane} from './door-interaction';

export const ENTRANCE_DETAILS_ENABLED=true;
export interface EntranceDebris {kind:'stone'|'wood';variant?:number;x:number;z:number;width:number;height:number;depth:number;yaw:number}
/** Stable, metre-scale dressing; the central approach and stair ramp stay clear. */
export function entranceDetailLayout(door:DoorPlane){
  let seed=73129;const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  const forward={x:-door.normal.x,z:-door.normal.z},right=door.right;
  const point=(along:number,side:number)=>({x:door.center.x+forward.x*along+right.x*side,z:door.center.z+forward.z*along+right.z*side});
  const debris:EntranceDebris[]=[];
  for(let i=0;i<46;i++){
    // Keep six draws per stone so the approved wood layout stays identical.
    const a=random(),b=random(),c=random(),d=random(),e=random(),f=random();
    const cluster=[[3.1,-.95],[4.6,-1.4],[5.8,1.05],[3.9,.95],[5.2,-1.1]][i%5];
    const side=cluster[1]+(b-.5)*.45,along=cluster[0]+(a-.5)*.9;
    const size=.018+c*c*.065;
    debris.push({kind:'stone',variant:i%3,...point(along,side),width:size,height:size*(.2+d*.45),depth:size*(.55+e*.9),yaw:f*Math.PI*2});
  }
  // Wood is clustered on one shoulder, rather than littering the full path.
  for(let i=0;i<23;i++){
    const board=i<5,along=3.05+random()*1.8,side=-1.05-random()*.65;
    debris.push({kind:'wood',...point(along,side),width:board?.035+random()*.035:.012+random()*.02,
      height:board?.012+random()*.012:.006+random()*.008,depth:board?.16+random()*.20:.04+random()*.075,
      yaw:Math.atan2(forward.x,forward.z)+(random()-.5)*(board?1.6:5)});
  }
  // Add detail without moving any of the existing approved fragments.
  for(let i=0;i<46;i++){
    const a=random(),b=random(),c=random(),d=random(),e=random(),f=random();
    const cluster=[[3.25,-1.45],[4.3,1.2],[6.6,-1.0],[7.4,.95],[5.5,-1.45]][i%5];
    const size=.018+c*c*.065;
    debris.push({kind:'stone',variant:i%3,...point(cluster[0]+(a-.5)*.9,cluster[1]+(b-.5)*.45),
      width:size,height:size*(.2+d*.45),depth:size*(.55+e*.9),yaw:f*Math.PI*2});
  }
  for(let i=0;i<22;i++){
    const board=i<13,along=3.1+random()*2.8,side=-(1.0+random()*.8);
    debris.push({kind:'wood',...point(along,side),width:board?.035+random()*.035:.012+random()*.02,
      height:board?.012+random()*.012:.006+random()*.008,depth:board?.16+random()*.20:.04+random()*.075,
      yaw:Math.atan2(forward.x,forward.z)+(random()-.5)*(board?2.2:5)});
  }
  const patches=[
    {...point(2.8,0),width:1.75,depth:1.35,angle:Math.atan2(-forward.x,forward.z)+.12},
    {...point(3.65,-.6),width:1.05,depth:1.45,angle:Math.atan2(-forward.x,forward.z)-.4},
    {...point(4.6,.62),width:.95,depth:1.25,angle:Math.atan2(-forward.x,forward.z)+.55},
  ];
  const clearance=[];
  for(let along=0;along<12;along+=.4){
    const halfWidth=along<2.8?.68:.58+.07*Math.sin(along*2.3),offset=along<2.8?0:.06*Math.sin(along*1.7);
    const corners=[along,along+.4].flatMap(d=>[-halfWidth,halfWidth].map(s=>point(d,s+offset)));
    clearance.push({minX:Math.min(...corners.map(p=>p.x)),maxX:Math.max(...corners.map(p=>p.x)),minZ:Math.min(...corners.map(p=>p.z)),maxZ:Math.max(...corners.map(p=>p.z))});
  }
  return {debris,patches,clearance};
}
