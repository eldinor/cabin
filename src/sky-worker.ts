import {bakeSky,float16} from './sky-model';
import {type LightingProfile} from './lighting-settings';

self.onmessage=(event:MessageEvent<{id:number;profile:LightingProfile}>)=>{
  const {id,profile}=event.data;
  try{
    const bake=bakeSky(profile),half=Uint16Array.from(bake.data,float16);
    self.postMessage({id,bake,half},{transfer:[bake.data.buffer,bake.polynomial.buffer,bake.sh.buffer,half.buffer]});
  }catch(error){self.postMessage({id,error:String(error)});}
};
