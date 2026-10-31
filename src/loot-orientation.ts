import type {Quat} from '@babylonjs/lite';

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
