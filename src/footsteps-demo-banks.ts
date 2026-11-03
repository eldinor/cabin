import type {FootstepBanks} from './footsteps';

export const FOOTSTEP_DEMO_SURFACES=[
  {id:'dirt',label:'Soil',color:[.43,.32,.22],gain:1.1,folder:'Footsteps_DirtyGround',walk:'Footsteps_DirtyGround_Walk/Footsteps_DirtyGround_Walk',run:'Footsteps_DirtyGround_Run/Footsteps_DirtyGround_Run',land:'Footsteps_DirtyGround_Land/Footsteps_DirtyGround_Jump_Land',landIndex:2},
  {id:'grass',label:'Grass',color:[.31,.48,.24],gain:1.4,folder:'Footsteps_Grass',walk:'Footsteps_Grass_Walk/Footsteps_Walk_Grass_Mono',run:'Footsteps_Grass_Run/Footsteps_Grass_Run',land:'Footsteps_Grass_Jump/Footsteps_Grass_Jump_Land'},
  {id:'leaves',label:'Forest leaves',color:[.48,.37,.17],gain:1,folder:'Footsteps_Leaves',walk:'Footsteps_Leaves_Walk/Footsteps_Leaves_Walk',run:'Footsteps_Leaves_Run/Footsteps_Leaves_Run',land:'Footsteps_Leaves_Jump/Footsteps_Leaves_Jump_Land'},
  {id:'gravel',label:'Gravel',color:[.48,.48,.44],gain:.75,folder:'Footsteps_Gravel',walk:'Footsteps_Gravel_Walk/Footsteps_Gravel_Walk',run:'Footsteps_Gravel_Run/Footsteps_Gravel_Run',land:'Footsteps_Gravel_Jump/Footsteps_Jump_Land'},
  {id:'rock',label:'Rock',color:[.36,.4,.43],gain:1,folder:'Footsteps_Rock',walk:'Footsteps_Rock_Walk/Footsteps_Rock_Walk',run:'Footsteps_Rock_Run/Footsteps_Rock_Run',land:'Footsteps_Rock_Jump/Footsteps_Rock_Jump_Land'},
  {id:'mud',label:'Mud',color:[.26,.21,.15],gain:1.2,folder:'Footsteps_Mud',walk:'Footsteps_Mud_Walk/Footsteps_Mud_Walk',run:'Footsteps_Mud_Run/Footsteps_Mud_Run',land:'Footsteps_Mud_Jump/Footsteps_Mud_Jump_Land'},
  {id:'wood',label:'Wood',color:[.54,.37,.22],gain:1.1,folder:'Footsteps_Wood',walk:'Footsteps_Wood_Walk/Footsteps_Wood_Walk',run:'Footsteps_Wood_Run/Footsteps_Wood_Run',land:'Footsteps_Wood_Jump/Footsteps_Wood_Jump_Land'},
  {id:'metal',label:'Metal',color:[.45,.53,.59],gain:1.2,folder:'Footsteps_Metal',walk:'Footsteps_Metal_Walk/Footsteps_MetalV2_Walk',run:'Footsteps_Metal_Run/Footsteps_MetalV2_Run',land:'Footsteps_Metal_Jump/Footsteps_MetalV2_Jump_Land'},
  {id:'water',label:'Shallow water',color:[.16,.43,.51],gain:.8,folder:'Footsteps_Water',walk:'Footsteps_Water_Walk/Footsteps_WaterV1_Walk',run:'Footsteps_Water_Run/Footsteps_Water_Run',land:'Footsteps_Water_Jump/Footsteps_Water_Jump_Light'},
] as const;

/** Curated 54-file demo subset; no scan or dependency on the other 425 recordings. */
export function createDemoFootstepBanks(base:string):FootstepBanks{
  return Object.fromEntries(FOOTSTEP_DEMO_SURFACES.map(s=>{
    const files=(prefix:string,count:number,start=1)=>Array.from({length:count},(_,i)=>`${base}${s.folder}/${prefix}_${String(i+start).padStart(2,'0')}.wav`);
    return [s.id,{gain:s.gain,walk:files(s.walk,3),run:files(s.run,2),land:files(s.land,1,'landIndex' in s?s.landIndex:1)}];
  }));
}
