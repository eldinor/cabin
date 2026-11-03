import type {MapleDescriptor,MaplePlacement} from './maple-placement';

export interface FirDimensions {variant:number;height:number}
/** Same roots/headings/heights; rendered through the existing fir species batches. */
export function replaceMaplesWithFirs(maples:readonly MaplePlacement[],mapleDimensions:readonly MapleDescriptor[],firs:readonly FirDimensions[]){
  return maples.map((tree,index)=>{
    const height=mapleDimensions[tree.variant].height*tree.scale;
    // Tall maples -> mature firs, smaller maples -> medium firs, saplings -> young firs.
    const group=tree.variant<2?0:tree.variant===2?3:6,variant=group+index%3;
    const descriptor=firs.find(d=>d.variant===variant);
    if(!descriptor||descriptor.height<=0)throw Error(`Missing fir replacement variant ${variant}`);
    return {x:tree.x,y:tree.y,z:tree.z,yaw:tree.yaw,scale:height/descriptor.height,variant,
      chunkX:Math.floor((tree.x+48)/16)*16-40,chunkZ:Math.floor((tree.z+48)/16)*16-40};
  });
}
