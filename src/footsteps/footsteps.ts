import type {FootstepBanks,FootstepEvent,FootstepKind,FootstepMotion,FootstepSettings} from './types';

export const FOOTSTEP_DEFAULTS:Readonly<FootstepSettings>={enabled:true,volume:1,walkDistance:1.3,runDistance:1.9,crouchDistance:1,
  crouchGain:.4,runGain:1.1,pitchVariation:.025,volumeVariation:.08,minSpeed:.12,minInterval:.15,maxSpeed:12,landingMinSpeed:2};

/** Distance-driven gait. No renderer, audio engine, DOM or LiteCC dependency. */
export function createFootsteps(options:{banks:FootstepBanks;fallbackSurface:string;resolveSurface:()=>string;
  play:(event:FootstepEvent)=>void;settings?:Partial<FootstepSettings>;random?:()=>number}){
  const {banks}=options,random=options.random??Math.random;
  if(!Object.hasOwn(banks,options.fallbackSurface))throw Error('Footsteps fallback surface is missing');
  for(const [surface,bank] of Object.entries(banks)){
    if(!bank.walk.length||!Number.isFinite(bank.gain??1)||(bank.gain??1)<0)throw Error(`Invalid footstep bank: ${surface}`);
    for(const list of [bank.walk,bank.run??[],bank.land??[]])if(list.some(url=>!url))throw Error(`Empty footstep sample: ${surface}`);
  }
  let settings={...FOOTSTEP_DEFAULTS,...options.settings},progress=.5,time=0,lastStep=-Infinity,lastLand=-Infinity,left=true,disposed=false,runInterruption=0;
  const bags=new Map<string,{remaining:string[];last?:string}>();
  function validate(value:FootstepSettings){
    for(const key of ['walkDistance','runDistance','crouchDistance','maxSpeed'] as const)if(!Number.isFinite(value[key])||value[key]<=0)throw Error(`Invalid footstep setting: ${key}`);
    for(const key of ['volume','crouchGain','runGain','minSpeed','minInterval','landingMinSpeed'] as const)if(!Number.isFinite(value[key])||value[key]<0)throw Error(`Invalid footstep setting: ${key}`);
    for(const key of ['pitchVariation','volumeVariation'] as const)if(!Number.isFinite(value[key])||value[key]<0||value[key]>.5)throw Error(`Invalid footstep setting: ${key}`);
  }
  validate(settings);
  const rand=()=>Math.max(0,Math.min(.999999,random()));
  function alive(){if(disposed)throw Error('Footsteps module is disposed');}
  function pick(key:string,files:readonly string[]){
    let bag=bags.get(key);if(!bag){bag={remaining:[]};bags.set(key,bag);}
    if(!bag.remaining.length){
      bag.remaining=[...new Set(files)];
      for(let i=bag.remaining.length-1;i>0;i--){const j=Math.floor(rand()*(i+1));[bag.remaining[i],bag.remaining[j]]=[bag.remaining[j],bag.remaining[i]];}
      const last=bag.remaining.length-1;
      if(last>0&&bag.remaining[last]===bag.last)[bag.remaining[last],bag.remaining[0]]=[bag.remaining[0],bag.remaining[last]];
    }
    bag.last=bag.remaining.pop()!;return bag.last;
  }
  function emit(kind:FootstepKind,gain:number){
    const requested=options.resolveSurface(),surface=Object.hasOwn(banks,requested)?requested:options.fallbackSurface,bank=banks[surface];
    const files=kind==='run'&&bank.run?.length?bank.run:kind==='land'&&bank.land?.length?bank.land:bank.walk;
    const sample=pick(`${surface}:${kind}`,files),side=kind==='land'?'both':left?'left':'right';
    if(kind!=='land')left=!left;
    options.play({kind,surface,sample,side,volume:settings.volume*(bank.gain??1)*gain*(1+(rand()*2-1)*settings.volumeVariation),
      playbackRate:1+(rand()*2-1)*settings.pitchVariation});
  }
  return {
    get settings():Readonly<FootstepSettings>{return {...settings};},
    advance(dt:number,motion:FootstepMotion){
      alive();if(!Number.isFinite(dt)||dt<=0)return;time+=Math.min(dt,.25);
      const crouching=motion.stance==='crouching',running=motion.sprinting&&!crouching;
      if(!settings.enabled||!motion.active||!motion.moving||motion.sliding||motion.stance==='crawling'||
        !Number.isFinite(motion.distance)||motion.distance>settings.maxSpeed*dt*2+.05){progress=.5;runInterruption=0;return;}
      if(!motion.grounded||motion.distance<settings.minSpeed*dt){
        // Freeze the phase across a short running support/contact gap. Never play
        // in the air or add hypothetical travel; longer stops/jumps reset normally.
        runInterruption+=dt;if(!running||runInterruption>.1)progress=.5;return;
      }
      runInterruption=0;
      const spacing=crouching?settings.crouchDistance:running?settings.runDistance:settings.walkDistance;
      progress+=motion.distance/spacing;
      if(progress>=1&&time-lastStep>=settings.minInterval){
        progress%=1;lastStep=time;emit(running?'run':'walk',crouching?settings.crouchGain:running?settings.runGain:1);
      }
    },
    /** Positive downward impact speed. Host calls this once for a real landing. */
    land(impactSpeed:number){
      alive();
      if(!settings.enabled||!Number.isFinite(impactSpeed)||impactSpeed<settings.landingMinSpeed||time-lastLand<.25)return;
      progress=.5;runInterruption=0;
      lastLand=time;lastStep=time;emit('land',Math.max(.35,Math.min(1.5,impactSpeed/6)));
    },
    reset(){alive();progress=.5;runInterruption=0;lastStep=-Infinity;lastLand=-Infinity;left=true;},
    update(next:Partial<FootstepSettings>){alive();const candidate={...settings,...next};validate(candidate);settings=candidate;if(!settings.enabled)progress=.5;},
    dispose(){disposed=true;bags.clear();},
  };
}
