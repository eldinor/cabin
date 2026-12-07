import {setMeshVisible,setPhysicsBodyMotionType,PhysicsMotionType,setPhysicsShapeFilterCollideMask,
  setPhysicsBodyTransform,setPhysicsBodyLinearVelocity,setPhysicsBodyAngularVelocity,physicsRaycast,shapeCast,shapeProximity,
  createPhysicsShape,PhysicsShapeType,releasePhysicsShape,type Mesh,type PhysicsBody,type PhysicsShape} from '@babylonjs/lite';
import type {LootWorldAdapter} from './world';
import type {LootVector as Vec3} from './types';

export interface BabylonLootHandle {mesh:Mesh;body:PhysicsBody;shape:PhysicsShape}
/** Explicit Lite/Havok bridge. No dependency on LiteCC or app input. */
export function createBabylonLootAdapter(world:Parameters<typeof physicsRaycast>[0],options:{
  ignoreBody?:()=>PhysicsBody|undefined;
  /** Full local-space collision dimensions; only required for items, not containers. */
  dimensions:(handle:BabylonLootHandle)=>Vec3;
  /** Restored after holding/stashing. Configure to exclude the player's collision group. */
  worldCollideMask?:number;
}):LootWorldAdapter<BabylonLootHandle,PhysicsBody>{
  const probes=new Map<BabylonLootHandle,PhysicsShape>();
  function probe(handle:BabylonLootHandle){
    let value=probes.get(handle);if(!value){value=createPhysicsShape(world,{type:PhysicsShapeType.BOX,parameters:{extents:options.dimensions(handle)}});probes.set(handle,value);}return value;
  }
  function zero(handle:BabylonLootHandle){setPhysicsBodyLinearVelocity(world,handle.body,{x:0,y:0,z:0});setPhysicsBodyAngularVelocity(world,handle.body,{x:0,y:0,z:0});}
  return {
    key:handle=>handle.body,
    pose(handle){const p=handle.mesh.position,q=handle.mesh.rotationQuaternion;return {position:{x:p.x,y:p.y,z:p.z},rotation:{x:q.x,y:q.y,z:q.z,w:q.w}};},
    setPose:(handle,p,q)=>setPhysicsBodyTransform(world,handle.body,p,q),
    stash(handle){setMeshVisible(handle.mesh,false);setPhysicsShapeFilterCollideMask(world,handle.shape,0);setPhysicsBodyMotionType(world,handle.body,PhysicsMotionType.STATIC);
      setPhysicsBodyTransform(world,handle.body,{x:0,y:-100,z:0},{x:0,y:0,z:0,w:1});zero(handle);},
    hold(handle){setPhysicsBodyMotionType(world,handle.body,PhysicsMotionType.ANIMATED);setPhysicsShapeFilterCollideMask(world,handle.shape,0);zero(handle);},
    release(handle,p,q){setMeshVisible(handle.mesh,true);setPhysicsBodyTransform(world,handle.body,p,q);setPhysicsBodyMotionType(world,handle.body,PhysicsMotionType.DYNAMIC);
      setPhysicsShapeFilterCollideMask(world,handle.shape,options.worldCollideMask??~0);zero(handle);},
    raycast(start,end){const hit=physicsRaycast(world,start,end);return hit.hasHit?(hit.body??undefined):undefined;},
    sweep:(handle,rotation,start,end)=>shapeCast(world,{shape:probe(handle),rotation,startPosition:start,endPosition:end,ignoreBody:options.ignoreBody?.()}),
    proximity:(handle,rotation,position,maxDistance)=>shapeProximity(world,{shape:probe(handle),rotation,position,maxDistance}),
    dispose(handle){const value=probes.get(handle);if(value){releasePhysicsShape(world,value);probes.delete(handle);}},
  };
}
