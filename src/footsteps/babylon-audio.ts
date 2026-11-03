import {createSoundAsync,disposeSound,playSound,stopSound,type AudioEngine,type StaticSound} from '@babylonjs/lite';
import type {FootstepBanks,FootstepEvent} from './types';

/** Optional Lite playback adapter. The host owns/unlocks/disposes the audio engine. */
export function createFootstepAudio(engine:AudioEngine,options:{maxVoices?:number}={}){
  const maxVoices=options.maxVoices??8;
  if(!Number.isInteger(maxVoices)||maxVoices<1)throw Error('Invalid footsteps voice limit');
  const sounds=new Map<string,StaticSound>(),pending=new Map<string,Promise<void>>();let disposed=false;
  function load(url:string){
    const existing=pending.get(url);if(existing)return existing;
    const job=createSoundAsync(engine,url,{autoplay:false,maxInstances:2}).then(sound=>{
      if(disposed){disposeSound(sound);return;}sounds.set(url,sound);
    }).catch(error=>{pending.delete(url);throw error;});pending.set(url,job);return job;
  }
  return {
    async preload(banks:FootstepBanks){
      if(disposed)throw Error('Footsteps audio is disposed');
      const files=[...new Set(Object.values(banks).flatMap(b=>[...b.walk,...(b.run??[]),...(b.land??[])]))];let next=0;
      await Promise.all(Array.from({length:Math.min(4,files.length)},async()=>{while(next<files.length&&!disposed)await load(files[next++]);}));
    },
    play(event:Pick<FootstepEvent,'sample'|'volume'|'playbackRate'>){
      if(disposed||engine.state!=='running'||event.volume<=0)return false;
      const sound=sounds.get(event.sample);if(!sound)return false;
      const voices=[...sounds.values()].reduce((sum,s)=>sum+s.instanceCount,0);if(voices>=maxVoices)return false;
      playSound(sound,{volume:event.volume,playbackRate:event.playbackRate});return true;
    },
    stop(){for(const sound of sounds.values())stopSound(sound);},
    get loadedCount(){return sounds.size;},
    get decodedBytes(){return [...sounds.values()].reduce((sum,s)=>sum+s.buffer.length*s.buffer.channelCount*4,0);},
    dispose(){if(disposed)return;disposed=true;for(const sound of sounds.values())disposeSound(sound);sounds.clear();pending.clear();},
  };
}
