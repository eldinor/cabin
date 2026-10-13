import {type StoredModel} from './model-store';

export const OLD_WOODEN_SHED:StoredModel={
  id:'1e9f7ca6-9e15-4471-9d0c-a8f54e26dc89',filename:'old_wooden_shed.glb',source:'glb/old_wooden_shed.glb',
  position:[-13.849778152168573,-.04,-3.3693095563169093],
  rotation:[0,180,0],scale:[.01,.01,.01],pivot:'bottom-center',layoutRevision:'cabin-back-5m',
};

export const INSTALLATION_HEIGHT_FIXES={
  [OLD_WOODEN_SHED.id]:{from:.08300021480542363,to:-.04},
};

export const LOG_PILE:StoredModel={
  id:'458f474a-5c07-4224-8014-0b984b866ae8',filename:'log_pile_game_ready__2k_pbr.glb',source:'glb/log_pile_game_ready__2k_pbr.glb',
  position:[-11.646075248718262,.029999999329447746,-3.3694168244889666],
  rotation:[-180,79.9999997168944,-180],scale:[1,1,1],pivot:'bottom-center',layoutRevision:'cabin-back-5m',placementRevision:'log-pile-position-v2',
};

export const WHEELBARROW:StoredModel={
  id:'a814ad93-f9ac-47fd-8309-f55692a4878a',filename:'rusty_wheelbarrow.glb',source:'glb/rusty_wheelbarrow.glb',
  position:[-14.916410477039044,.5013484003191601,-5.161755196844059],
  rotation:[90,0,0],scale:[1,1,1],pivot:'bottom-center',layoutRevision:'cabin-back-5m',
};
