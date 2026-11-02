import type {LootRotation as Quat,LootOrientation} from './types';

/** Camera-relative yaw that points the authored front back toward the viewer. */
export function lootFacingRotation(orientation?:LootOrientation):Quat{
  const front=orientation?.front??{x:0,y:0,z:1};
  return lootCameraRotation(Math.PI-Math.atan2(front.x,front.z));
}

/** Shortest-arc quaternion interpolation, including nearly identical rotations. */
export function interpolateLootRotation(from:Quat,to:Quat,amount:number):Quat{
  const t=Math.max(0,Math.min(1,amount));
  const dot=from.x*to.x+from.y*to.y+from.z*to.z+from.w*to.w;
  const sign=dot<0?-1:1,cos=Math.min(1,Math.abs(dot));
  let a=1-t,b=t;
  if(cos<.9995){const angle=Math.acos(cos),sin=Math.sin(angle);a=Math.sin((1-t)*angle)/sin;b=Math.sin(t*angle)/sin;}
  b*=sign;
  const q={x:a*from.x+b*to.x,y:a*from.y+b*to.y,z:a*from.z+b*to.z,w:a*from.w+b*to.w};
  const length=Math.hypot(q.x,q.y,q.z,q.w);
  return {x:q.x/length,y:q.y/length,z:q.z/length,w:q.w/length};
}

export function multiplyLootRotation(a:Quat,b:Quat):Quat{
  return {x:a.w*b.x+a.x*b.w+a.y*b.z-a.z*b.y,
    y:a.w*b.y-a.x*b.z+a.y*b.w+a.z*b.x,
    z:a.w*b.z+a.x*b.y-a.y*b.x+a.z*b.w,
    w:a.w*b.w-a.x*b.x-a.y*b.y-a.z*b.z};
}
/** Held objects follow camera yaw only; their up axis stays world-up. */
export function lootCameraRotation(yaw:number):Quat{
  return {x:0,y:Math.sin(yaw/2),z:0,w:Math.cos(yaw/2)};
}
/** Strip pitch and roll while keeping the object's projected heading. */
export function levelLootRotation(item:Quat):Quat{
  const forwardX=2*(item.x*item.z+item.w*item.y),forwardZ=1-2*(item.x*item.x+item.y*item.y);
  const rightX=1-2*(item.y*item.y+item.z*item.z),rightZ=2*(item.x*item.z-item.w*item.y);
  const yaw=Math.hypot(forwardX,forwardZ)>.00001?Math.atan2(forwardX,forwardZ):Math.atan2(-rightZ,rightX);
  return lootCameraRotation(yaw);
}
/** Store once at pickup; current camera yaw preserves this horizontal angle. */
export function lootRelativeRotation(camera:Quat,item:Quat):Quat{
  return multiplyLootRotation({x:-camera.x,y:-camera.y,z:-camera.z,w:camera.w},item);
}
