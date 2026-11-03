/** Body/foliage contact sounds, independent of the ground footstep cadence. */
export interface FoliageSound {sample:string;volume:number;playbackRate:number}
export function createFoliageRustle(options:{samples:readonly string[];play:(event:FoliageSound)=>void;random?:()=>number}){
  if(!options.samples.length)throw Error('Foliage needs at least one sample');
  const random=options.random??Math.random;
  let elapsed=1,travel=0,inside=false,last=-1,enabled=true,volume=.65;
  return {
    advance(dt:number,motion:{distance:number;moving:boolean;active:boolean;contact:boolean}){
      if(!Number.isFinite(dt)||dt<=0)return;
      elapsed+=Math.min(dt,.1);
      const moving=enabled&&motion.active&&motion.moving&&motion.contact&&Number.isFinite(motion.distance)&&motion.distance>=.12*dt&&motion.distance<=12*dt+.05;
      if(!moving){travel=0;inside=false;return;}
      travel+=motion.distance;
      if(elapsed<.55||(inside&&travel<.85))return;
      // One layer regardless of how many bush volumes overlap. No immediate repeats.
      const count=options.samples.length;
      const index=count===1?0:last<0?Math.floor(random()*count):(last+1+Math.floor(random()*(count-1)))%count;
      last=index;elapsed=0;travel=0;inside=true;
      const speed=motion.distance/dt;
      options.play({sample:options.samples[index],volume:volume*Math.min(1.2,.45+speed*.16)*(.95+random()*.1),playbackRate:.97+random()*.06});
    },
    setEnabled(value:boolean){enabled=value;travel=0;inside=false;},
    setVolume(value:number){if(!Number.isFinite(value)||value<0||value>2)throw Error('Invalid foliage volume');volume=value;},
    reset(){travel=0;inside=false;elapsed=1;},
  };
}
