import {addToScene,createBoxData,createMeshFromData,createPbrMaterial,getMaterialSource,
  composeMat4,setThinInstances,setThinInstanceCount,enableThinInstanceDynamicDrawCount,enableThinInstanceWorldBounds,
  setMeshVisible,onBeforeRender,getCameraPosition,type EngineContext,type SceneContext,type SceneNode,type Mesh,type PbrMaterialProps} from '@babylonjs/lite';
import {sampleHeight,smoothstep,type TerrainData} from './terrain';
import type {DoorPlane} from './door-interaction';
import {ENTRANCE_DETAILS_ENABLED,entranceDetailLayout} from './entrance-detail-layout';
import {debrisStoneData} from './debris-stone';

export function addEntranceDetails(engine:EngineContext,scene:SceneContext,terrain:TerrainData,door:()=>DoorPlane,woodSource:SceneNode,stoneMaterial:PbrMaterialProps){
  const sources:PbrMaterialProps[]=[];
  function visit(n:SceneNode){if('boundMin' in n){const m=(n as Mesh).material;if(m){const source=getMaterialSource(m) as PbrMaterialProps;if(source.baseColorTexture)sources.push(source);}}n.children.forEach(visit);}visit(woodSource);
  const source=sources[0];
  const woodMaterial=createPbrMaterial({baseColorTexture:source?.baseColorTexture,normalTexture:source?.normalTexture,ormTexture:source?.ormTexture,
    baseColorFactor:source?[.8,.76,.69,1]:[.23,.16,.09,1],metallicFactor:0,roughnessFactor:1,reflectance:.025,normalTextureScale:.5});
  const box=createBoxData({width:1,height:1,depth:1});
  // A tapered broken end keeps every fragment from reading as a perfect rectangle.
  for(let i=0;i<box.positions.length;i+=3)if(box.positions[i+2]>.4){box.positions[i]*=.65;box.positions[i+2]+=.16*box.positions[i];}
  const wood=createMeshFromData(engine,'entrance-debris-wood',box.positions,box.normals,box.indices,box.uvs);wood.material=woodMaterial;
  const stones=Array.from({length:3},(_,variant)=>{const data=debrisStoneData(variant),mesh=createMeshFromData(engine,`entrance-debris-stone-${variant}`,data.positions,data.normals,data.indices,data.uvs);mesh.material=stoneMaterial;return {mesh,kind:'stone' as const,variant,count:0,active:-1};});
  const batches=[{mesh:wood,kind:'wood' as const,variant:undefined as number|undefined,count:0,active:-1},...stones];
  for(const {mesh}of batches){mesh.pickable=false;mesh.receiveShadows=true;setThinInstances(mesh,new Float32Array(0),0);enableThinInstanceWorldBounds(mesh);enableThinInstanceDynamicDrawCount(mesh);setMeshVisible(mesh,false);addToScene(scene,mesh);}
  function refresh(){
    const layout=ENTRANCE_DETAILS_ENABLED?entranceDetailLayout(door()).debris:[];
    for(const batch of batches){const selected=layout.filter(p=>p.kind===batch.kind&&p.variant===batch.variant).sort((a,b)=>b.width*b.depth-a.width*a.depth),matrices=new Float32Array(selected.length*16);
      selected.forEach((p,i)=>matrices.set(composeMat4(p.x,sampleHeight(terrain,p.x,p.z)+p.height*(p.kind==='stone'?.12:.30),p.z,0,Math.sin(p.yaw/2),0,Math.cos(p.yaw/2),p.width,p.height,p.depth),i*16));
      batch.count=selected.length;batch.active=-1;setThinInstances(batch.mesh,matrices,selected.length);setMeshVisible(batch.mesh,selected.length>0);
    }
  }refresh();
  onBeforeRender(scene,()=>{if(!scene.camera)return;const eye=getCameraPosition(scene.camera),p=door().center,distance=Math.hypot(eye.x-p.x,eye.y-p.y,eye.z-p.z);
    const fraction=1-smoothstep(7,22,distance);
    for(const batch of batches){const count=Math.round(batch.count*fraction);if(count===batch.active)continue;batch.active=count;setThinInstanceCount(batch.mesh,count);setMeshVisible(batch.mesh,count>0);}
  });
  return {refresh,get stats(){return {instances:batches.reduce((n,b)=>n+b.count,0),batches:batches.filter(b=>b.count).length,active:batches.reduce((n,b)=>n+Math.max(0,b.active),0)};}};
}
