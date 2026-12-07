import {createAudioEngineAsync,unlockAudioEngineAsync,disposeAudioEngine,physicsRaycast,type PhysicsWorld,type PhysicsBody,type SceneNode} from '@babylonjs/lite';
import type {LiteCharacterController,LiteCCSnapshot} from '@bjs-cc/litecc';
import {createFootsteps,createFoliageRustle,createFoliageContactIndex,type FoliageBounds,type FoliagePlacement} from './footsteps';
import {createFootstepAudio} from './footsteps/babylon-audio';
import {createDemoFootstepBanks} from './footsteps-demo-banks';
import {createInstallationBiomes} from './installation-biomes';
import {INSTALLATION_GROUND} from './installation-terrain';
import {INSTALLATION_WATER_LEVEL,installationLakeDistance} from './installation-lake';
import {installationTerrainSound,installationWaterContact} from './installation-footstep-surfaces';
import {createRunningStepTravel} from './footsteps/running-travel';

interface FoliageSource {readonly placements:readonly FoliagePlacement[];readonly foliageBounds:ReadonlyMap<number,FoliageBounds>;readonly settings:{enabled:boolean}}
export async function createInstallationFootsteps(options:{world:PhysicsWorld;character:LiteCharacterController;groundBody:PhysicsBody;
  surfaceNodes:ReadonlyMap<string,string>;stairBody:()=>PhysicsBody;soilCoverage:(x:number,z:number)=>number;terrainHeight:(x:number,z:number)=>number;foliage:readonly FoliageSource[];isActive:()=>boolean}){
  const engine=await createAudioEngineAsync({resumeOnInteraction:false,resumeOnPause:false});
  const audio=createFootstepAudio(engine),rustleAudio=createFootstepAudio(engine,{maxVoices:2});
  const {leaves:forestBank,...groundBanks}=createDemoFootstepBanks(`${import.meta.env.BASE_URL}footsteps/`);
  // Fir-only forest uses grass recordings, retaining its quieter biome gain.
  const banks={...groundBanks,forest:{...groundBanks.grass,gain:forestBank.gain}},map=createInstallationBiomes();
  const samples=Array.from({length:3},(_,i)=>`${import.meta.env.BASE_URL}footsteps/Footsteps_Grass/Foley_Grass/Footsteps_Grass_Tall_Movement_${String(i+1).padStart(2,'0')}.wav`);
  let armed=false,impact=0,disposed=false,enabled=true,landings=true,bushEnabled=true,volume=1,bushVolume=.65;
  let steps=0,rustles=0,lastSurface='dirt';
  const heights=()=>{const c=options.character;return c.stance==='crawling'?c.config.crawlingHeight:c.stance==='crouching'?c.config.crouchingHeight:c.config.standingHeight;};
  function resolveSurface(){
    const p=options.character.physics.getPosition(),feet=p.y-heights()/2;
    const shoreDistance=installationLakeDistance(p.x,p.z),radius=options.character.config.radius;
    if(installationWaterContact(feet,INSTALLATION_WATER_LEVEL,shoreDistance,radius))return lastSurface='water';
    const hit=physicsRaycast(options.world,{x:p.x,y:feet+.25,z:p.z},{x:p.x,y:feet-.45,z:p.z},{membership:1,collideWith:~4});
    if(hit.body&&hit.body!==options.groundBody){
      if(hit.body===options.stairBody())return lastSurface='wood';
      for(let n:SceneNode|null=hit.body.node;n;n=n.parent as SceneNode|null){const surface=options.surfaceNodes.get(n.name);if(surface)return lastSurface=surface;}
      return lastSurface='rock'; // Unclassified solid props must not inherit grass beneath them.
    }
    return lastSurface=installationTerrainSound(map,INSTALLATION_GROUND,p.x,p.z,feet,INSTALLATION_WATER_LEVEL,options.soilCoverage(p.x,p.z),shoreDistance,radius);
  }
  const gait=createFootsteps({banks,fallbackSurface:'dirt',resolveSurface,play:event=>{if(audio.play(event))steps++;}});
  const runningTravel=createRunningStepTravel();
  const offJump=options.character.events.on('jumped',()=>runningTravel.reset());
  const foliage=createFoliageRustle({samples,play:event=>{if(rustleAudio.play(event))rustles++;}});
  const sources=options.foliage.map(source=>({source,previous:source.placements,index:createFoliageContactIndex(source.placements,source.foliageBounds)}));
  const offLanding=options.character.events.on('landed',({velocity})=>{
    if(options.isActive()&&enabled&&landings&&armed)gait.land(Math.max(0,-velocity,impact));impact=0;
  });
  function reset(){audio.stop();rustleAudio.stop();gait.reset();runningTravel.reset();foliage.reset();armed=false;impact=0;}
  function dispose(){if(disposed)return;disposed=true;offLanding();offJump();gait.dispose();audio.dispose();rustleAudio.dispose();disposeAudioEngine(engine);}
  try{await Promise.all([audio.preload(banks),rustleAudio.preload({bush:{walk:samples}})]);}catch(error){dispose();throw error;}
  return {
    unlock(){return unlockAudioEngineAsync(engine);},reset,dispose,resolveSurface,
    get settings(){return {enabled,landings,bushEnabled,volume,bushVolume};},
    get stats(){return {steps,rustles,surface:lastSurface,clips:audio.loadedCount+rustleAudio.loadedCount,state:engine.state};},
    update(next:Partial<{enabled:boolean;landings:boolean;bushEnabled:boolean;volume:number;bushVolume:number}>){
      enabled=next.enabled??enabled;landings=next.landings??landings;bushEnabled=next.bushEnabled??bushEnabled;
      volume=next.volume??volume;bushVolume=next.bushVolume??bushVolume;
      gait.update({enabled,volume});foliage.setEnabled(enabled&&bushEnabled);foliage.setVolume(Math.min(2,bushVolume*volume));
      if(!enabled){audio.stop();rustleAudio.stop();}else if(!bushEnabled)rustleAudio.stop();
    },
    advance(dt:number,previous:LiteCCSnapshot,snapshot:LiteCCSnapshot,moving:boolean,sprinting:boolean){
      const active=options.isActive();
      if(snapshot.grounded){armed=true;impact=0;}else impact=Math.max(impact,-snapshot.velocity.y);
      const distance=Math.hypot(snapshot.position.x-previous.position.x,snapshot.position.z-previous.position.z);
      const running=sprinting&&snapshot.stance==='standing';
      let surfaceRise=0,onTerrain=false;
      if(running&&active&&moving&&snapshot.grounded){
        const p=snapshot.position,prior=previous.position,ground=options.terrainHeight(p.x,p.z),oldGround=options.terrainHeight(prior.x,prior.z);
        const previousHeight=previous.stance==='crouching'?options.character.config.crouchingHeight:previous.stance==='crawling'?options.character.config.crawlingHeight:options.character.config.standingHeight;
        onTerrain=Math.abs(p.y-heights()/2-ground)<.18&&Math.abs(prior.y-previousHeight/2-oldGround)<.18;
        surfaceRise=ground-oldGround;
      }
      const stepDistance=runningTravel.advance(dt,{distance,surfaceRise,onTerrain,running,grounded:snapshot.grounded,moving,active});
      gait.advance(dt,{distance:stepDistance,moving,active,grounded:snapshot.grounded,sliding:snapshot.sliding,sprinting,stance:snapshot.stance});
      // Index only changes when placement changes; a tick checks the player's one nearby cell.
      const p=snapshot.position,height=heights();let contact=false;
      if(active&&enabled&&bushEnabled&&moving)for(const entry of sources){
        if(!entry.source.settings.enabled)continue;
        if(entry.previous!==entry.source.placements){entry.previous=entry.source.placements;entry.index=createFoliageContactIndex(entry.previous,entry.source.foliageBounds);}
        if(entry.index.touches(p.x,p.z,p.y-height/2,p.y+height/2,options.character.config.radius)){contact=true;break;}
      }
      foliage.advance(dt,{distance,moving,active,contact});
    },
  };
}
