import {readFileSync} from 'node:fs';
import {expect,it} from 'vitest';
import HavokPhysics from '@babylonjs/havok';
import {createNullEngine,createSceneContext,createHavokWorld,createTransformNode,createPhysicsBody,createPhysicsShape,
  setPhysicsBodyShape,PhysicsMotionType,PhysicsShapeType,onPhysicsAfterStep,runHeadlessSteps,disposePhysics,disposeScene} from '@babylonjs/lite';
import {LiteCharacterController} from '../packages/LiteCC/src/index';
import {CHARACTER_PHYSICS} from '../src/character-physics';

it('preserves jump height under Earth gravity with a longer natural flight',async()=>{
  const wasmBinary=Uint8Array.from(readFileSync(new URL(import.meta.resolve('@babylonjs/havok/lib/esm/HavokPhysics.wasm')))).buffer;
  const havok=await HavokPhysics({wasmBinary});
  function measure(gravity:number,jumpSpeed:number){
    const engine=createNullEngine(),scene=createSceneContext(engine,{defaultRenderTask:false}),world=createHavokWorld(scene,havok,{x:0,y:-gravity,z:0});
    const body=createPhysicsBody(world,createTransformNode('ground',0,-.25,0),PhysicsMotionType.STATIC);
    setPhysicsBodyShape(world,body,createPhysicsShape(world,{type:PhysicsShapeType.BOX,parameters:{extents:{x:10,y:.5,z:10}}}));
    const player=new LiteCharacterController(world,{x:0,y:1.1,z:0},{standingHeight:1.65,radius:.25,gravity,jumpSpeed});
    let jump=false,record=false,peak=0,airtime=0;
    onPhysicsAfterStep(world,dt=>{const s=player.step(dt,{move:{x:0,y:0,z:0},jumpPressed:jump});jump=false;
      if(record){peak=Math.max(peak,s.position.y);if(!s.grounded)airtime+=dt;}});
    try{runHeadlessSteps(engine,scene,45);const start=player.snapshot().position.y;
      record=true;jump=true;runHeadlessSteps(engine,scene,150);
      expect(player.snapshot().grounded).toBe(true);return {height:peak-start,airtime};
    }finally{player.dispose();disposePhysics(world);disposeScene(scene);}
  }
  const old=measure(22,8.5),current=measure(CHARACTER_PHYSICS.gravity,CHARACTER_PHYSICS.jumpSpeed);
  expect(current.height).toBeGreaterThan(1.4);expect(current.height).toBeLessThan(1.8);
  expect(Math.abs(current.height-old.height)).toBeLessThan(.08);
  expect(current.airtime).toBeGreaterThan(old.airtime*1.3);
});
