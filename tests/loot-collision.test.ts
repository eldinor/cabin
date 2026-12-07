import {readFileSync} from 'node:fs';
import HavokPhysics from '@babylonjs/havok';
import {expect,it} from 'vitest';
import {createNullEngine,createSceneContext,createHavokWorld,createTransformNode,createPhysicsBody,createPhysicsShape,
  setPhysicsBodyShape,setPhysicsBodyMass,setPhysicsShapeFilterMembershipMask,setPhysicsShapeFilterCollideMask,
  PhysicsShapeType,PhysicsMotionType,onPhysicsAfterStep,runHeadlessSteps,disposePhysics,physicsRaycast,type Mesh} from '@babylonjs/lite';
import {LiteCharacterController} from '../packages/LiteCC/src/character-controller';
import {createBabylonLootAdapter} from '../src/looting/babylon';

it('keeps released loot solid to the world, pickable, and ignored by walking and crouching',async()=>{
  const wasmBinary=Uint8Array.from(readFileSync(new URL(import.meta.resolve('@babylonjs/havok/lib/esm/HavokPhysics.wasm')))).buffer;
  const havok=await HavokPhysics({wasmBinary}),engine=createNullEngine(),scene=createSceneContext(engine,{defaultRenderTask:false});
  const world=createHavokWorld(scene,havok,{x:0,y:-9.81,z:0});
  const box=(name:string,x:number,y:number,z:number,w:number,h:number,d:number,dynamic=false)=>{
    const mesh=createTransformNode(name,x,y,z),body=createPhysicsBody(world,mesh,dynamic?PhysicsMotionType.DYNAMIC:PhysicsMotionType.STATIC);
    const shape=createPhysicsShape(world,{type:PhysicsShapeType.BOX,parameters:{extents:{x:w,y:h,z:d}}});
    setPhysicsBodyShape(world,body,shape);if(dynamic)setPhysicsBodyMass(world,body,.35);
    return {mesh:mesh as Mesh,body,shape};
  };
  box('ground',0,-.25,0,14,.5,14);box('wall',0,1,4,6,2,.3);
  const loot=box('dropped-loot',0,1,1.5,.5,.3,.5,true);
  setPhysicsShapeFilterMembershipMask(world,loot.shape,2);setPhysicsShapeFilterCollideMask(world,loot.shape,~4);
  const character=new LiteCharacterController(world,{x:0,y:1,z:0},{standingHeight:1.65,radius:.25,gravity:9.81,walkSpeed:3,
    collisionMembershipMask:4,collisionCollideMask:~2});
  const adapter=createBabylonLootAdapter(world,{dimensions:()=>({x:.5,y:.3,z:.5}),worldCollideMask:~4});
  let move=0,crouch=false,steps=0;
  character.events.on('stepped',()=>steps++);
  onPhysicsAfterStep(world,dt=>character.step(dt,{move:{x:0,y:0,z:move},crouch}));
  try{
    // Exercise the same stash -> inventory drop -> G hold/drop filter restoration.
    adapter.stash(loot);adapter.release(loot,{x:0,y:1,z:1.5},{x:0,y:0,z:0,w:1});
    adapter.hold(loot);adapter.release(loot,{x:0,y:1,z:1.5},{x:0,y:0,z:0,w:1});
    runHeadlessSteps(engine,scene,120);
    expect(loot.mesh.position.y).toBeGreaterThan(.1);expect(loot.mesh.position.y).toBeLessThan(.22);
    expect(physicsRaycast(world,{x:0,y:1,z:1.5},{x:0,y:.02,z:1.5}).body).toBe(loot.body);
    const restY=character.snapshot().position.y;
    move=1;runHeadlessSteps(engine,scene,90);move=0;
    expect(character.snapshot().position.z).toBeGreaterThan(2.8);
    expect(character.snapshot().position.z).toBeLessThan(3.7); // Wall still blocks movement.
    expect(character.snapshot().position.y).toBeCloseTo(restY,1);expect(steps).toBe(0);
    expect(Math.abs(loot.mesh.position.z-1.5)).toBeLessThan(.05); // Player did not kick it.
    crouch=true;move=-1;runHeadlessSteps(engine,scene,120);move=0;
    expect(character.stance).toBe('crouching');expect(character.snapshot().position.z).toBeLessThan(.5);expect(steps).toBe(0);
    crouch=false;runHeadlessSteps(engine,scene,15);move=1;runHeadlessSteps(engine,scene,90);
    expect(character.stance).toBe('standing');expect(character.snapshot().position.z).toBeGreaterThan(2.8);expect(steps).toBe(0);
    expect(Math.abs(loot.mesh.position.z-1.5)).toBeLessThan(.05);
  }finally{adapter.dispose?.(loot);character.dispose();disposePhysics(world);}
});
