import {readFileSync} from 'node:fs';
import {expect,it} from 'vitest';
import HavokPhysics from '@babylonjs/havok';
import {createNullEngine,createSceneContext,createHavokWorld,createTransformNode,createPhysicsBody,createPhysicsShape,
  setPhysicsBodyShape,PhysicsMotionType,PhysicsShapeType,onPhysicsAfterStep,onBeforeRender,runHeadlessSteps,disposePhysics,disposeScene,type Mesh} from '@babylonjs/lite';
import {LiteCharacterController} from '../packages/LiteCC/src/index';
import {StepCameraSmoothing} from '../src/step-camera';

it('walks over a pine-sized convex stone without an abrupt eye-height correction',async()=>{
  const wasmBinary=Uint8Array.from(readFileSync(new URL(import.meta.resolve('@babylonjs/havok/lib/esm/HavokPhysics.wasm')))).buffer;
  const havok=await HavokPhysics({wasmBinary}),engine=createNullEngine(),scene=createSceneContext(engine,{defaultRenderTask:false}),world=createHavokWorld(scene,havok,{x:0,y:-22,z:0});
  const ground=createTransformNode('ground',0,-.25,0),groundBody=createPhysicsBody(world,ground,PhysicsMotionType.STATIC);
  setPhysicsBodyShape(world,groundBody,createPhysicsShape(world,{type:PhysicsShapeType.BOX,parameters:{extents:{x:10,y:.5,z:10}}}));
  const stone=Object.assign(createTransformNode('stone'),{_gpu:{},_cpuPositions:new Float32Array([-.34,.02,-.37,.34,.02,-.37,.34,.02,.37,-.34,.02,.37,-.25,.45,-.28,.25,.45,-.28,.25,.45,.28,-.25,.45,.28])}) as unknown as Mesh;
  setPhysicsBodyShape(world,createPhysicsBody(world,stone,PhysicsMotionType.STATIC),createPhysicsShape(world,{type:PhysicsShapeType.CONVEX_HULL,mesh:stone}));
  const character=new LiteCharacterController(world,{x:0,y:1.1,z:-1.5},{standingHeight:1.65,radius:.25,walkSpeed:3});
  const smoothing=new StepCameraSmoothing(character.config.maxStepHeight+character.config.stepSkin+character.config.radius);
  let snapshot=character.snapshot(),walking=false,previousEye:number|undefined,maxRise=0,maxBody=0,maxAirRise=0;
  character.events.on('stepped',({height})=>smoothing.correct(height+character.config.stepSkin));
  character.events.on('snappedDown',({distance})=>smoothing.correct(-distance+character.config.stepSkin));
  character.events.on('jumped',()=>smoothing.reset());
  onPhysicsAfterStep(world,dt=>{const previous=snapshot;smoothing.beginStep();snapshot=character.step(dt,{move:{x:0,y:0,z:walking&&snapshot.position.z<2?1:0}});
    smoothing.finishStep(snapshot.position.y-previous.position.y,snapshot.velocity.y*dt,previous.grounded||snapshot.grounded);});
  onBeforeRender(scene,delta=>{const eye=snapshot.position.y+.65+smoothing.update(delta/1000);
    if(walking){if(previousEye!==undefined)maxRise=Math.max(maxRise,eye-previousEye);
      if(!snapshot.grounded)maxAirRise=Math.max(maxAirRise,snapshot.velocity.y);maxBody=Math.max(maxBody,snapshot.position.y);}previousEye=eye;});
  try{runHeadlessSteps(engine,scene,60);walking=true;runHeadlessSteps(engine,scene,180);
    expect(snapshot.position.z).toBeGreaterThan(2);expect(maxBody).toBeGreaterThan(1.2);
    expect(maxRise).toBeLessThan(.03);expect(maxAirRise).toBe(0);
  }finally{character.dispose();disposePhysics(world);disposeScene(scene);}
});

it('retains full jump height after leaving floor contact',async()=>{
  const wasmBinary=Uint8Array.from(readFileSync(new URL(import.meta.resolve('@babylonjs/havok/lib/esm/HavokPhysics.wasm')))).buffer;
  const havok=await HavokPhysics({wasmBinary}),engine=createNullEngine(),scene=createSceneContext(engine,{defaultRenderTask:false}),world=createHavokWorld(scene,havok,{x:0,y:-22,z:0});
  const ground=createTransformNode('ground',0,-.25,0),body=createPhysicsBody(world,ground,PhysicsMotionType.STATIC);
  setPhysicsBodyShape(world,body,createPhysicsShape(world,{type:PhysicsShapeType.BOX,parameters:{extents:{x:10,y:.5,z:10}}}));
  const character=new LiteCharacterController(world,{x:0,y:1.1,z:0},{standingHeight:1.65,radius:.25,jumpSpeed:8.5});
  let snapshot=character.snapshot(),jump=false,peak=-Infinity;
  onPhysicsAfterStep(world,dt=>{snapshot=character.step(dt,{move:{x:0,y:0,z:0},jumpPressed:jump});jump=false;peak=Math.max(peak,snapshot.position.y);});
  try{runHeadlessSteps(engine,scene,60);const start=snapshot.position.y;jump=true;peak=start;runHeadlessSteps(engine,scene,90);
    expect(peak-start).toBeGreaterThan(1.4);expect(peak-start).toBeLessThan(1.8);expect(snapshot.grounded).toBe(true);
    const impulseStart=snapshot.position.y;peak=impulseStart;character.addImpulse({x:0,y:8.5,z:0});runHeadlessSteps(engine,scene,90);
    expect(peak-impulseStart).toBeGreaterThan(1.4);expect(snapshot.grounded).toBe(true);
  }finally{character.dispose();disposePhysics(world);disposeScene(scene);}
});
