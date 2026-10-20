import {smoothstep} from './terrain';

/** Fixed spatial rank; independent of the camera, time and placement density. */
export function grassPriority(x:number,z:number,variant:number,seed:number){
  let h=(Math.round(x*1000)^Math.imul(Math.round(z*1000),374761393)^Math.imul(variant+1,668265263)^seed)>>>0;
  h=Math.imul(h^(h>>>13),1274126177);return (h^(h>>>16))>>>0;
}
/** Chunk-nearest distance protects the entire foreground, including its corners. */
export function grassDensityFraction(distance:number,start:number,end:number,minimum:number){
  return 1-(1-minimum)*smoothstep(start,end,distance);
}
