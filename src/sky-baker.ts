import {type LightingProfile} from './lighting-settings';
import {type bakeSky} from './sky-model';
export type SkyBake=ReturnType<typeof bakeSky>;
export function createSkyBaker(){
  const worker=new Worker(new URL('./sky-worker.ts',import.meta.url),{type:'module'});
  let id=0,disposed=false;
  const pending=new Map<number,{resolve:(value:{bake:SkyBake;half:Uint16Array<ArrayBuffer>})=>void;reject:(error:Error)=>void}>();
  worker.onmessage=(event:MessageEvent<{id:number;bake:SkyBake;half:Uint16Array<ArrayBuffer>;error?:string}>)=>{
    const result=pending.get(event.data.id);if(!result)return;pending.delete(event.data.id);
    if(event.data.error)result.reject(new Error(event.data.error));else result.resolve(event.data);
  };
  worker.onerror=event=>{for(const job of pending.values())job.reject(new Error(event.message));pending.clear();};
  return {
    bake(profile:LightingProfile){return new Promise<{bake:SkyBake;half:Uint16Array<ArrayBuffer>}>((resolve,reject)=>{
      if(disposed){reject(new Error('Sky baker disposed'));return;}const request=++id;pending.set(request,{resolve,reject});worker.postMessage({id:request,profile});
    });},
    dispose(){disposed=true;worker.terminate();for(const job of pending.values())job.reject(new Error('Sky baker disposed'));pending.clear();}
  };
}
